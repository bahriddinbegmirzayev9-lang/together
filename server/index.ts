/**
 * TOGETHER realtime server — private two-person watch rooms.
 *
 *   POST /api/rooms                      create a room (caller becomes host)
 *   POST /api/rooms/:id/invite           host: new invite link (revokes the old one)
 *   POST /api/rooms/:id/join             redeem an invite → member token
 *   GET  /api/rooms/:id                  room state (members only)
 *   PUT  /api/rooms/:id/video            members: upload the video to watch
 *   GET  /api/rooms/:id/video?key=…      members: stream it (HTTP Range)
 *   WS   /ws?room=…&token=…              chat, reactions, presence, playback sync
 *
 * Security model: every secret is 192-bit random and compared in constant time; an
 * invite is single-use, expires, and can be revoked; a room never holds more than two
 * members; knowing a room id grants nothing. State is kept in memory, videos on disk,
 * idle rooms are purged after 24 h. Run with: node server/index.ts
 */
import crypto from 'node:crypto'
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { WebSocketServer, WebSocket } from 'ws'

const PORT = Number(process.env.PORT ?? 8787)
const HOST = process.env.HOST ?? '0.0.0.0'
const ROOT = path.resolve(import.meta.dirname, '..')
const UPLOADS = path.join(ROOT, 'server-data', 'uploads')
const DIST = path.join(ROOT, 'dist')
const MAX_MEMBERS = 2
const INVITE_TTL = 24 * 3600_000
const ROOM_IDLE_TTL = 24 * 3600_000
const MAX_VIDEO = 4 * 1024 ** 3
const REACTIONS = new Set(['❤️', '😂', '😮', '😢', '🔥', '👏'])

fs.mkdirSync(UPLOADS, { recursive: true })

/* ------------------------------------------------------------------ model */

interface Member {
  id: string
  role: 'host' | 'guest'
  token: string
  mediaKey: string
  sockets: Set<WebSocket>
  joinedAt: number
}
interface Playback {
  playing: boolean
  position: number
  updatedAt: number
  by: string | null
}
interface ChatMsg {
  id: string
  from: string
  text: string
  at: number
}
interface Room {
  id: string
  createdAt: number
  lastActive: number
  invite: { token: string; expiresAt: number } | null
  members: Member[]
  playback: Playback
  video: { file: string; name: string; size: number; mime: string; version: number } | null
  messages: ChatMsg[]
  uploads: Map<string, Upload>
}
interface Upload {
  file: string
  name: string
  size: number
  mime: string
  received: number
  by: string
  startedAt: number
}

const rooms = new Map<string, Room>()
const secret = (bytes = 24) => crypto.randomBytes(bytes).toString('base64url')
const same = (a: string, b: string) => {
  const x = Buffer.from(a)
  const y = Buffer.from(b)
  return x.length === y.length && crypto.timingSafeEqual(x, y)
}
const memberBy = (room: Room, token: string | null | undefined) => (token ? room.members.find((m) => same(m.token, token)) : undefined)
const online = (m: Member) => m.sockets.size > 0
const publicRoom = (room: Room, me: Member) => ({
  id: room.id,
  you: me.id,
  role: me.role,
  mediaKey: me.mediaKey,
  members: room.members.map((m) => ({ id: m.id, role: m.role, online: online(m) })),
  full: room.members.length >= MAX_MEMBERS,
  invite: me.role === 'host' && room.invite ? { token: room.invite.token, expiresAt: room.invite.expiresAt } : null,
  playback: room.playback,
  video: room.video ? { name: room.video.name, size: room.video.size, version: room.video.version } : null,
  messages: room.messages,
  serverTime: Date.now(),
})

function broadcast(room: Room, msg: object, except?: WebSocket) {
  const data = JSON.stringify(msg)
  for (const m of room.members) for (const ws of m.sockets) if (ws !== except && ws.readyState === WebSocket.OPEN) ws.send(data)
}
const presence = (room: Room) =>
  broadcast(room, { type: 'presence', members: room.members.map((m) => ({ id: m.id, role: m.role, online: online(m) })), full: room.members.length >= MAX_MEMBERS })

/* ------------------------------------------------------------- rate limit */

const buckets = new Map<string, { n: number; reset: number }>()
function limited(key: string, max: number, windowMs = 10 * 60_000) {
  const now = Date.now()
  const b = buckets.get(key)
  if (!b || b.reset < now) {
    buckets.set(key, { n: 1, reset: now + windowMs })
    return false
  }
  return ++b.n > max
}

/* ------------------------------------------------------------------ http */

const send = (res: http.ServerResponse, status: number, body: unknown) => {
  res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' })
  res.end(JSON.stringify(body))
}
const fail = (res: http.ServerResponse, status: number, error: string) => send(res, status, { error })

async function readJson(req: http.IncomingMessage, limit = 4096): Promise<Record<string, unknown>> {
  let size = 0
  const chunks: Buffer[] = []
  for await (const c of req) {
    size += (c as Buffer).length
    if (size > limit) throw new Error('body too large')
    chunks.push(c as Buffer)
  }
  if (!size) return {}
  return JSON.parse(Buffer.concat(chunks).toString('utf8'))
}

const bearer = (req: http.IncomingMessage) => {
  const h = req.headers.authorization
  return h?.startsWith('Bearer ') ? h.slice(7) : null
}
const TRUST_PROXY = process.env.TRUST_PROXY === '1'
/** Behind a tunnel/load balancer every request comes from the proxy; use the forwarded client IP. */
const ipOf = (req: http.IncomingMessage) => {
  if (TRUST_PROXY) {
    const cf = req.headers['cf-connecting-ip']
    if (typeof cf === 'string') return cf
    const xff = req.headers['x-forwarded-for']
    if (typeof xff === 'string') return xff.split(',')[0].trim()
  }
  return req.socket.remoteAddress ?? 'unknown'
}

function streamVideo(req: http.IncomingMessage, res: http.ServerResponse, room: Room) {
  const v = room.video!
  const file = path.join(UPLOADS, v.file)
  const size = fs.statSync(file).size
  const range = req.headers.range?.match(/bytes=(\d*)-(\d*)/)
  const headers = { 'content-type': v.mime, 'accept-ranges': 'bytes', 'cache-control': 'private, no-store' }
  if (!range) {
    res.writeHead(200, { ...headers, 'content-length': size })
    fs.createReadStream(file).pipe(res)
    return
  }
  let start = range[1] ? Number(range[1]) : size - Number(range[2])
  let end = range[1] && range[2] ? Number(range[2]) : size - 1
  if (!range[1]) end = size - 1
  start = Math.max(0, start)
  end = Math.min(end, size - 1)
  if (start > end) {
    res.writeHead(416, { 'content-range': `bytes */${size}` })
    res.end()
    return
  }
  res.writeHead(206, { ...headers, 'content-range': `bytes ${start}-${end}/${size}`, 'content-length': end - start + 1 })
  fs.createReadStream(file, { start, end }).pipe(res)
}

function publishVideo(room: Room, me: Member, v: { file: string; name: string; size: number; mime: string }) {
  if (room.video) fs.rm(path.join(UPLOADS, room.video.file), () => {})
  room.video = { ...v, version: (room.video?.version ?? 0) + 1 }
  room.playback = { playing: false, position: 0, updatedAt: Date.now(), by: me.id }
  room.lastActive = Date.now()
  broadcast(room, { type: 'video', video: { name: v.name, size: v.size, version: room.video.version }, by: me.id })
  broadcast(room, { type: 'playback', ...room.playback })
}

const cleanName = (raw: unknown) =>
  decodeURIComponent(String(raw ?? 'video')).replace(/[^\p{L}\p{N} ._()-]/gu, '').slice(0, 120) || 'video'
const CHUNK_MAX = 64 * 1024 ** 2

/**
 * Chunked upload: proxies such as Cloudflare cap one request at 100 MB, films are larger.
 * POST …/upload {name,size,mime} → id; then PUT …/upload/:id?offset=N with ≤64 MB bodies
 * in order; the last chunk publishes the video to the room.
 */
async function uploadInit(req: http.IncomingMessage, res: http.ServerResponse, room: Room, me: Member) {
  const body = await readJson(req)
  const mime = String(body.mime ?? '')
  const size = Number(body.size)
  if (!/^video\/[\w.+-]+$/.test(mime)) return fail(res, 415, 'Only video files can be shared')
  if (!Number.isSafeInteger(size) || size <= 0) return fail(res, 400, 'Bad size')
  if (size > MAX_VIDEO) return fail(res, 413, 'Video is larger than 4 GB')
  for (const [id, u] of room.uploads) if (u.by === me.id) (fs.rm(path.join(UPLOADS, u.file), () => {}), room.uploads.delete(id))
  const id = secret(9)
  const file = `${room.id}-${secret(9)}`
  fs.writeFileSync(path.join(UPLOADS, file), '')
  room.uploads.set(id, { file, name: cleanName(body.name), size, mime, received: 0, by: me.id, startedAt: Date.now() })
  send(res, 201, { uploadId: id, chunkSize: 32 * 1024 ** 2 })
}

async function uploadChunk(req: http.IncomingMessage, res: http.ServerResponse, room: Room, me: Member, id: string, offset: number) {
  const up = room.uploads.get(id)
  if (!up || up.by !== me.id) return fail(res, 404, 'Upload not found')
  if (offset !== up.received) return send(res, 409, { error: 'Out of order', received: up.received })
  const chunks: Buffer[] = []
  let size = 0
  for await (const c of req) {
    size += (c as Buffer).length
    if (size > CHUNK_MAX || up.received + size > up.size) return fail(res, 413, 'Chunk too large')
    chunks.push(c as Buffer)
  }
  fs.appendFileSync(path.join(UPLOADS, up.file), Buffer.concat(chunks))
  up.received += size
  room.lastActive = Date.now()
  if (up.received < up.size) return send(res, 200, { received: up.received, done: false })
  room.uploads.delete(id)
  publishVideo(room, me, up)
  send(res, 201, { received: up.received, done: true, video: { name: up.name, size: up.size, version: room.video!.version } })
}

async function uploadVideo(req: http.IncomingMessage, res: http.ServerResponse, room: Room, me: Member) {
  const mime = String(req.headers['content-type'] ?? '')
  if (!/^video\/[\w.+-]+$/.test(mime)) return fail(res, 415, 'Only video files can be shared')
  const declared = Number(req.headers['content-length'] ?? 0)
  if (declared > MAX_VIDEO) return fail(res, 413, 'Video is larger than 4 GB')
  const name = cleanName(req.headers['x-filename'])
  const file = `${room.id}-${secret(9)}`
  const dest = path.join(UPLOADS, file)
  const out = fs.createWriteStream(dest)
  let size = 0
  let aborted = false
  req.on('data', (c: Buffer) => {
    size += c.length
    if (size > MAX_VIDEO && !aborted) {
      aborted = true
      req.unpipe(out)
      out.destroy()
      fs.rm(dest, () => {})
      fail(res, 413, 'Video is larger than 4 GB')
      req.destroy()
    }
  })
  req.pipe(out)
  out.on('finish', () => {
    if (aborted) return
    publishVideo(room, me, { file, name, size, mime })
    send(res, 201, { ok: true, video: { name, size, version: room.video!.version } })
  })
  out.on('error', () => !aborted && fail(res, 500, 'Could not store the video'))
}

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.glb': 'model/gltf-binary',
  '.gltf': 'model/gltf+json',
  '.bin': 'application/octet-stream',
  '.jpg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.hdr': 'application/octet-stream',
  '.woff2': 'font/woff2',
  '.svg': 'image/svg+xml',
}

function serveStatic(req: http.IncomingMessage, res: http.ServerResponse) {
  if (!fs.existsSync(DIST)) return fail(res, 404, 'Not found')
  const url = new URL(req.url ?? '/', 'http://x')
  let file = path.normalize(path.join(DIST, decodeURIComponent(url.pathname)))
  if (!file.startsWith(DIST)) return fail(res, 403, 'Forbidden')
  if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(DIST, 'index.html')
  const rel = path.relative(DIST, file)
  const cache = rel.startsWith('assets' + path.sep)
    ? 'public, max-age=31536000, immutable' // content-hashed bundles
    : rel === 'index.html'
      ? 'no-cache'
      : 'public, max-age=86400' // models, textures, HDRIs
  res.writeHead(200, { 'content-type': MIME[path.extname(file)] ?? 'application/octet-stream', 'cache-control': cache })
  fs.createReadStream(file).pipe(res)
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url ?? '/', 'http://x')
    const parts = url.pathname.split('/').filter(Boolean)
    if (parts[0] !== 'api') return serveStatic(req, res)
    res.setHeader('x-content-type-options', 'nosniff')

    // GET /api/info — LAN addresses, so links made on "localhost" work on other devices
    if (req.method === 'GET' && parts[1] === 'info') {
      const lan = Object.values(os.networkInterfaces())
        .flat()
        .filter((a) => a && a.family === 'IPv4' && !a.internal)
        .map((a) => a!.address)
      return send(res, 200, { lan })
    }

    // POST /api/rooms
    if (req.method === 'POST' && parts.length === 2 && parts[1] === 'rooms') {
      if (limited('create:' + ipOf(req), 20)) return fail(res, 429, 'Too many rooms created, try again later')
      const host: Member = { id: secret(6), role: 'host', token: secret(), mediaKey: secret(), sockets: new Set(), joinedAt: Date.now() }
      const room: Room = {
        id: secret(9),
        createdAt: Date.now(),
        lastActive: Date.now(),
        invite: { token: secret(), expiresAt: Date.now() + INVITE_TTL },
        members: [host],
        playback: { playing: false, position: 0, updatedAt: Date.now(), by: null },
        video: null,
        messages: [],
        uploads: new Map(),
      }
      rooms.set(room.id, room)
      return send(res, 201, { token: host.token, room: publicRoom(room, host) })
    }

    if (parts[1] !== 'rooms' || !parts[2]) return fail(res, 404, 'Not found')
    const room = rooms.get(parts[2])
    // Same answer for "no such room" and "wrong credentials" so ids can't be probed.
    if (!room) return fail(res, 404, 'Room not found or link expired')
    const action = parts[3]

    // POST /api/rooms/:id/join
    if (req.method === 'POST' && action === 'join') {
      if (limited('join:' + ipOf(req), 30)) return fail(res, 429, 'Too many attempts, try again later')
      const body = await readJson(req)
      const invite = typeof body.invite === 'string' ? body.invite : ''
      if (!room.invite || !same(room.invite.token, invite)) return fail(res, 404, 'Room not found or link expired')
      if (room.invite.expiresAt < Date.now()) return fail(res, 410, 'This invite link has expired')
      if (room.members.length >= MAX_MEMBERS) return fail(res, 409, 'This room already has two people')
      const guest: Member = { id: secret(6), role: 'guest', token: secret(), mediaKey: secret(), sockets: new Set(), joinedAt: Date.now() }
      room.members.push(guest)
      room.invite = null // single use
      room.lastActive = Date.now()
      presence(room)
      return send(res, 201, { token: guest.token, room: publicRoom(room, guest) })
    }

    // GET /api/rooms/:id/video?key=
    if (req.method === 'GET' && action === 'video') {
      const key = url.searchParams.get('key') ?? ''
      if (!room.members.some((m) => same(m.mediaKey, key)) || !room.video) return fail(res, 404, 'Room not found or link expired')
      return streamVideo(req, res, room)
    }

    const me = memberBy(room, bearer(req))
    if (!me) return fail(res, 404, 'Room not found or link expired')
    room.lastActive = Date.now()

    if (req.method === 'GET' && !action) return send(res, 200, publicRoom(room, me))
    if (req.method === 'PUT' && action === 'video') return uploadVideo(req, res, room, me)
    if (req.method === 'POST' && action === 'upload' && !parts[4]) return uploadInit(req, res, room, me)
    if (req.method === 'PUT' && action === 'upload' && parts[4]) return uploadChunk(req, res, room, me, parts[4], Number(url.searchParams.get('offset')))
    if (req.method === 'POST' && action === 'invite') {
      if (me.role !== 'host') return fail(res, 403, 'Only the host can invite')
      if (room.members.length >= MAX_MEMBERS) return fail(res, 409, 'This room already has two people')
      room.invite = { token: secret(), expiresAt: Date.now() + INVITE_TTL }
      return send(res, 201, { invite: room.invite })
    }
    if (req.method === 'DELETE' && action === 'invite') {
      if (me.role !== 'host') return fail(res, 403, 'Only the host can revoke invites')
      room.invite = null
      return send(res, 200, { ok: true })
    }
    return fail(res, 404, 'Not found')
  } catch (e) {
    console.error('[api]', e)
    if (!res.headersSent) fail(res, 400, 'Bad request')
  }
})

/* -------------------------------------------------------------- realtime */

const wss = new WebSocketServer({ noServer: true, maxPayload: 8 * 1024 })

server.on('upgrade', (req, socket, head) => {
  const url = new URL(req.url ?? '/', 'http://x')
  if (url.pathname !== '/ws') return socket.destroy()
  const room = rooms.get(url.searchParams.get('room') ?? '')
  const me = room && memberBy(room, url.searchParams.get('token'))
  if (!room || !me) {
    socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n')
    return socket.destroy()
  }
  wss.handleUpgrade(req, socket, head, (ws) => attach(ws, room, me))
})

function attach(ws: WebSocket, room: Room, me: Member) {
  me.sockets.add(ws)
  room.lastActive = Date.now()
  ws.send(JSON.stringify({ type: 'hello', room: publicRoom(room, me) }))
  presence(room)
  let alive = true
  ws.on('pong', () => (alive = true))
  const beat = setInterval(() => {
    if (!alive) return ws.terminate()
    alive = false
    ws.ping()
  }, 20_000)

  ws.on('message', (raw) => {
    let msg: Record<string, unknown>
    try {
      msg = JSON.parse(String(raw))
    } catch {
      return
    }
    room.lastActive = Date.now()
    switch (msg.type) {
      case 'ping':
        ws.send(JSON.stringify({ type: 'pong', t: msg.t, server: Date.now() }))
        break
      case 'chat': {
        const text = typeof msg.text === 'string' ? msg.text.trim().slice(0, 500) : ''
        if (!text) return
        const m: ChatMsg = { id: secret(8), from: me.id, text, at: Date.now() }
        room.messages = [...room.messages.slice(-199), m]
        broadcast(room, { type: 'chat', message: m })
        break
      }
      case 'reaction':
        if (typeof msg.emoji === 'string' && REACTIONS.has(msg.emoji)) broadcast(room, { type: 'reaction', emoji: msg.emoji, from: me.id, id: secret(6) })
        break
      case 'playback': {
        const position = Number(msg.position)
        if (typeof msg.playing !== 'boolean' || !Number.isFinite(position) || position < 0 || position > 1e6) return
        room.playback = { playing: msg.playing, position, updatedAt: Date.now(), by: me.id }
        broadcast(room, { type: 'playback', ...room.playback })
        break
      }
      case 'buffering':
        // a stalled viewer asks everyone to hold; resume is a normal playback message
        broadcast(room, { type: 'buffering', from: me.id, on: !!msg.on }, ws)
        break
    }
  })

  ws.on('close', () => {
    clearInterval(beat)
    me.sockets.delete(ws)
    presence(room)
  })
}

/* --------------------------------------------------------------- cleanup */

setInterval(() => {
  const now = Date.now()
  for (const [id, room] of rooms) {
    const anyone = room.members.some(online)
    for (const [uid, u] of room.uploads)
      if (now - u.startedAt > 6 * 3600_000) (fs.rm(path.join(UPLOADS, u.file), () => {}), room.uploads.delete(uid))
    if (!anyone && now - room.lastActive > ROOM_IDLE_TTL) {
      for (const u of room.uploads.values()) fs.rm(path.join(UPLOADS, u.file), () => {})
      if (room.video) fs.rm(path.join(UPLOADS, room.video.file), () => {})
      rooms.delete(id)
    }
  }
  for (const [k, b] of buckets) if (b.reset < now) buckets.delete(k)
}, 10 * 60_000).unref()

server.listen(PORT, HOST, () => console.log(`[together] realtime server on http://${HOST}:${PORT}`))

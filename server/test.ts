/**
 * End-to-end checks for the realtime server: run with `npm run test:server`.
 * Spawns a fresh server on a spare port and drives it like two (and a third) devices.
 */
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { WebSocket } from 'ws'

const PORT = 18787 + Math.floor(Math.random() * 1000)
const base = `http://127.0.0.1:${PORT}`
const srv = spawn(process.execPath, ['server/index.ts'], { env: { ...process.env, PORT: String(PORT), HOST: '127.0.0.1' }, stdio: 'pipe' })
await new Promise<void>((ok, bad) => {
  srv.stdout!.on('data', (d) => String(d).includes('realtime server') && ok())
  srv.on('exit', () => bad(new Error('server exited')))
})

let passed = 0
async function check(name: string, fn: () => Promise<void>) {
  try {
    await fn()
    passed++
    console.log('  ✓', name)
  } catch (e) {
    console.error('  ✗', name, '\n   ', (e as Error).message)
    process.exitCode = 1
  }
}
const j = async (path: string, init: RequestInit = {}, token?: string) => {
  const res = await fetch(base + path, {
    ...init,
    headers: { ...(init.body ? { 'content-type': 'application/json' } : {}), ...(token ? { authorization: `Bearer ${token}` } : {}), ...(init.headers as object) },
  })
  return { status: res.status, body: (await res.json().catch(() => ({}))) as Record<string, any> }
}
function socket(room: string, token: string) {
  const ws = new WebSocket(`ws://127.0.0.1:${PORT}/ws?room=${room}&token=${token}`)
  const inbox: Record<string, any>[] = []
  const waiters: [(m: Record<string, any>) => boolean, (m: Record<string, any>) => void][] = []
  ws.on('message', (d) => {
    const m = JSON.parse(String(d))
    inbox.push(m)
    for (const w of [...waiters]) if (w[0](m)) (waiters.splice(waiters.indexOf(w), 1), w[1](m))
  })
  const next = (pred: (m: Record<string, any>) => boolean, ms = 3000) =>
    new Promise<Record<string, any>>((ok, bad) => {
      const hit = inbox.find(pred)
      if (hit) return ok(hit)
      const t = setTimeout(() => bad(new Error('timed out waiting for message')), ms)
      waiters.push([pred, (m) => (clearTimeout(t), ok(m))])
    })
  return { ws, next, open: new Promise((ok, bad) => (ws.once('open', ok), ws.once('error', bad))) }
}

console.log('TOGETHER realtime server')
let roomId = ''
let hostToken = ''
let inviteToken = ''
let guestToken = ''

await check('host creates a private room with an invite', async () => {
  const r = await j('/api/rooms', { method: 'POST' })
  assert.equal(r.status, 201)
  roomId = r.body.room.id
  hostToken = r.body.token
  inviteToken = r.body.room.invite.token
  assert.ok(roomId.length >= 12 && hostToken.length >= 32 && inviteToken.length >= 32)
})

await check('room state is invisible without credentials', async () => {
  assert.equal((await j(`/api/rooms/${roomId}`)).status, 404)
  assert.equal((await j(`/api/rooms/${roomId}`, {}, 'x'.repeat(32))).status, 404)
})

await check('a wrong invite token is rejected', async () => {
  const r = await j(`/api/rooms/${roomId}/join`, { method: 'POST', body: JSON.stringify({ invite: 'nope' }) })
  assert.equal(r.status, 404)
})

await check('partner joins with the invite', async () => {
  const r = await j(`/api/rooms/${roomId}/join`, { method: 'POST', body: JSON.stringify({ invite: inviteToken }) })
  assert.equal(r.status, 201)
  guestToken = r.body.token
  assert.equal(r.body.room.role, 'guest')
  assert.equal(r.body.room.members.length, 2)
})

await check('the invite is single-use', async () => {
  const r = await j(`/api/rooms/${roomId}/join`, { method: 'POST', body: JSON.stringify({ invite: inviteToken }) })
  assert.equal(r.status, 404)
})

await check('a full room refuses new invites (no third person)', async () => {
  const r = await j(`/api/rooms/${roomId}/invite`, { method: 'POST' }, hostToken)
  assert.equal(r.status, 409)
})

await check('only the host may invite', async () => {
  const r = await j(`/api/rooms/${roomId}/invite`, { method: 'POST' }, guestToken)
  assert.equal(r.status, 403)
})

await check('websocket rejects a bad token', async () => {
  const s = socket(roomId, 'bad')
  await assert.rejects(s.open)
})

const host = socket(roomId, hostToken)
const guest = socket(roomId, guestToken)
await Promise.all([host.open, guest.open])

await check('both devices receive hello + presence (2 online)', async () => {
  await host.next((m) => m.type === 'hello')
  await guest.next((m) => m.type === 'hello')
  await host.next((m) => m.type === 'presence' && m.members.filter((x: any) => x.online).length === 2)
})

await check('chat reaches the partner', async () => {
  guest.ws.send(JSON.stringify({ type: 'chat', text: 'salom 💛' }))
  const m = await host.next((x) => x.type === 'chat')
  assert.equal(m.message.text, 'salom 💛')
})

await check('play/pause/seek is server-stamped and shared', async () => {
  const before = Date.now()
  host.ws.send(JSON.stringify({ type: 'playback', playing: true, position: 42.5 }))
  const m = await guest.next((x) => x.type === 'playback' && x.position === 42.5)
  assert.equal(m.playing, true)
  assert.ok(m.updatedAt >= before)
})

await check('invalid playback messages are ignored', async () => {
  let bad = false
  guest.ws.on('message', (d) => {
    const m = JSON.parse(String(d))
    if (m.type === 'playback' && (m.position === -5 || m.playing === 'yes')) bad = true
  })
  host.ws.send(JSON.stringify({ type: 'playback', playing: 'yes', position: -5 }))
  host.ws.send(JSON.stringify({ type: 'chat', text: 'marker-after-invalid' }))
  await guest.next((x) => x.type === 'chat' && x.message.text === 'marker-after-invalid')
  assert.equal(bad, false)
})

await check('clock sync ping answers with server time', async () => {
  host.ws.send(JSON.stringify({ type: 'ping', t: 1 }))
  const m = await host.next((x) => x.type === 'pong')
  assert.ok(Math.abs(m.server - Date.now()) < 2000)
})

let mediaKey = ''
await check('non-video uploads are refused', async () => {
  const res = await fetch(`${base}/api/rooms/${roomId}/video`, { method: 'PUT', headers: { authorization: `Bearer ${hostToken}`, 'content-type': 'text/html' }, body: '<script>' })
  assert.equal(res.status, 415)
})

await check('a member uploads a video; partner is notified', async () => {
  const bytes = new Uint8Array(4096).map((_, i) => i % 256)
  const res = await fetch(`${base}/api/rooms/${roomId}/video`, {
    method: 'PUT',
    headers: { authorization: `Bearer ${hostToken}`, 'content-type': 'video/mp4', 'x-filename': encodeURIComponent('bizning kino.mp4') },
    body: bytes,
  })
  assert.equal(res.status, 201)
  const m = await guest.next((x) => x.type === 'video')
  assert.equal(m.video.size, 4096)
  mediaKey = (await j(`/api/rooms/${roomId}`, {}, guestToken)).body.mediaKey
})

await check('chunked upload: out-of-order chunks are refused, last chunk publishes', async () => {
  const total = 3000
  const init = await j(`/api/rooms/${roomId}/upload`, { method: 'POST', body: JSON.stringify({ name: 'katta film.mp4', size: total, mime: 'video/mp4' }) }, guestToken)
  assert.equal(init.status, 201)
  const id = init.body.uploadId
  const put = (offset: number, n: number) =>
    fetch(`${base}/api/rooms/${roomId}/upload/${id}?offset=${offset}`, { method: 'PUT', headers: { authorization: `Bearer ${guestToken}` }, body: new Uint8Array(n).fill(7) })
  assert.equal((await put(1000, 1000)).status, 409)
  assert.equal((await put(0, 1000)).status, 200)
  assert.equal((await put(1000, 1000)).status, 200)
  const last = await put(2000, 1000)
  assert.equal(last.status, 201)
  const m = await host.next((x) => x.type === 'video' && x.video.size === total)
  assert.equal(m.video.version, 2)
})

await check('only the uploader can feed an upload', async () => {
  const init = await j(`/api/rooms/${roomId}/upload`, { method: 'POST', body: JSON.stringify({ name: 'x.mp4', size: 10, mime: 'video/mp4' }) }, guestToken)
  const r = await fetch(`${base}/api/rooms/${roomId}/upload/${init.body.uploadId}?offset=0`, { method: 'PUT', headers: { authorization: `Bearer ${hostToken}` }, body: new Uint8Array(10) })
  assert.equal(r.status, 404)
})

await check('partner streams it with HTTP Range', async () => {
  const res = await fetch(`${base}/api/rooms/${roomId}/video?key=${mediaKey}`, { headers: { range: 'bytes=100-199' } })
  assert.equal(res.status, 206)
  assert.equal(res.headers.get('content-range'), 'bytes 100-199/3000')
  const buf = new Uint8Array(await res.arrayBuffer())
  assert.equal(buf.length, 100)
  assert.equal(buf[0], 7)
})

await check('the video is private to the room', async () => {
  const res = await fetch(`${base}/api/rooms/${roomId}/video?key=wrong`)
  assert.equal(res.status, 404)
})

host.ws.close()
await check('partner sees the host go offline', async () => {
  await guest.next((m) => m.type === 'presence' && m.members.some((x: any) => x.role === 'host' && !x.online))
})

guest.ws.close()
srv.kill()
console.log(`\n${passed} checks passed${process.exitCode ? ', some FAILED' : ''}`)
process.exit(process.exitCode ?? 0)

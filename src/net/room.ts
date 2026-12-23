import { create } from 'zustand'

/*
 * Client side of a private watch room: REST for create/join/upload, one WebSocket for
 * everything live. Credentials stay in localStorage (per room) so a reload rejoins.
 */

export interface Member {
  id: string
  role: 'host' | 'guest'
  online: boolean
}
export interface Playback {
  playing: boolean
  position: number
  updatedAt: number
  by: string | null
}
export interface RoomVideo {
  name: string
  size: number
  version: number
}
export interface RoomMessage {
  id: string
  from: string
  text: string
  at: number
}

type Status = 'idle' | 'creating' | 'joining' | 'connecting' | 'online' | 'reconnecting' | 'error'

interface RoomState {
  status: Status
  error: string | null
  roomId: string | null
  token: string | null
  you: string | null
  role: 'host' | 'guest' | null
  mediaKey: string | null
  members: Member[]
  full: boolean
  invite: { token: string; expiresAt: number } | null
  playback: Playback | null
  video: RoomVideo | null
  /** server clock − local clock, ms */
  offset: number
  upload: number | null
}

export const useRoom = create<RoomState>(() => ({
  status: 'idle',
  error: null,
  roomId: null,
  token: null,
  you: null,
  role: null,
  mediaKey: null,
  members: [],
  full: false,
  invite: null,
  playback: null,
  video: null,
  offset: 0,
  upload: null,
}))

type Listener = (msg: Record<string, unknown>) => void
const listeners = new Set<Listener>()
export const onRoomMessage = (fn: Listener) => {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

const KEY = (id: string) => `together:room:${id}`
let ws: WebSocket | null = null
let retry = 0
let failedHandshakes = 0
let retryTimer = 0
let pingTimer = 0

async function api<T>(path: string, init: RequestInit & { json?: unknown } = {}): Promise<T> {
  const { token } = useRoom.getState()
  const headers: Record<string, string> = { ...(init.headers as Record<string, string>) }
  if (token) headers.authorization = `Bearer ${token}`
  if (init.json !== undefined) headers['content-type'] = 'application/json'
  const res = await fetch(path, { ...init, headers, body: init.json !== undefined ? JSON.stringify(init.json) : init.body })
  const body = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(body.error ?? `Request failed (${res.status})`)
  return body as T
}

function applyRoom(room: Record<string, unknown>, token?: string) {
  const r = room as {
    id: string
    you: string
    role: 'host' | 'guest'
    mediaKey: string
    members: Member[]
    full: boolean
    invite: RoomState['invite']
    playback: Playback
    video: RoomVideo | null
    serverTime: number
  }
  useRoom.setState({
    roomId: r.id,
    you: r.you,
    role: r.role,
    mediaKey: r.mediaKey,
    members: r.members,
    full: r.full,
    invite: r.invite,
    playback: r.playback,
    video: r.video,
    ...(token ? { token } : {}),
  })
  const s = useRoom.getState()
  if (s.token) localStorage.setItem(KEY(r.id), JSON.stringify({ token: s.token }))
}

/** Origin other devices can reach: swaps localhost for this machine's LAN address. */
let shareOrigin = location.origin
if (/^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname)) {
  fetch('/api/info')
    .then((r) => r.json())
    .then(({ lan }: { lan: string[] }) => {
      const ip = lan.find((a) => a.startsWith('192.168.')) ?? lan.find((a) => a.startsWith('10.')) ?? lan[0]
      if (ip) {
        shareOrigin = `${location.protocol}//${ip}${location.port ? ':' + location.port : ''}`
        useRoom.setState({}) // re-render invite UIs
      }
    })
    .catch(() => {})
}

export function inviteLink() {
  const { roomId, invite } = useRoom.getState()
  if (!roomId || !invite) return null
  return `${shareOrigin}${location.pathname}#/cinema?room=${roomId}&invite=${invite.token}`
}

export async function createRoom() {
  useRoom.setState({ status: 'creating', error: null })
  try {
    const { token, room } = await api<{ token: string; room: Record<string, unknown> }>('/api/rooms', { method: 'POST' })
    applyRoom(room, token)
    history.replaceState(null, '', `#/cinema?room=${room.id}`)
    connect()
  } catch (e) {
    useRoom.setState({ status: 'error', error: (e as Error).message })
  }
}

let joining: string | null = null
export async function joinRoom(roomId: string, invite: string) {
  // an invite is single-use: never redeem it twice (e.g. React StrictMode double effects)
  if (joining === invite) return
  joining = invite
  useRoom.setState({ status: 'joining', error: null })
  try {
    const { token, room } = await api<{ token: string; room: Record<string, unknown> }>(`/api/rooms/${roomId}/join`, { method: 'POST', json: { invite } })
    applyRoom(room, token)
    history.replaceState(null, '', `#/cinema?room=${roomId}`) // never keep the invite in the address bar
    connect()
  } catch (e) {
    history.replaceState(null, '', '#/cinema')
    useRoom.setState({ status: 'error', error: (e as Error).message })
  }
}

/** Rejoin a room this browser already belongs to. */
export function resumeRoom(roomId: string) {
  const saved = localStorage.getItem(KEY(roomId))
  if (!saved) return false
  const { token } = JSON.parse(saved) as { token: string }
  useRoom.setState({ roomId, token })
  connect()
  return true
}

export async function newInvite() {
  const { roomId } = useRoom.getState()
  const { invite } = await api<{ invite: RoomState['invite'] }>(`/api/rooms/${roomId}/invite`, { method: 'POST' })
  useRoom.setState({ invite })
}

/** Leave the current room. `forget` also drops this browser's membership credentials. */
export function leaveRoom(forget = true) {
  const { roomId } = useRoom.getState()
  if (roomId && forget) localStorage.removeItem(KEY(roomId))
  clearTimeout(retryTimer)
  clearInterval(pingTimer)
  ws?.close(1000)
  ws = null
  useRoom.setState({ status: 'idle', roomId: null, token: null, you: null, role: null, mediaKey: null, members: [], invite: null, playback: null, video: null, error: null })
  if (forget) history.replaceState(null, '', '#/cinema')
}

function connect() {
  const { roomId, token } = useRoom.getState()
  if (!roomId || !token) return
  clearTimeout(retryTimer)
  ws?.close()
  useRoom.setState({ status: retry ? 'reconnecting' : 'connecting' })
  const proto = location.protocol === 'https:' ? 'wss' : 'ws'
  const sock = new WebSocket(`${proto}://${location.host}/ws?room=${encodeURIComponent(roomId)}&token=${encodeURIComponent(token)}`)
  ws = sock
  let opened = false
  sock.onopen = () => {
    opened = true
    retry = 0
    failedHandshakes = 0
    useRoom.setState({ status: 'online', error: null })
    const ping = () => sock.readyState === 1 && sock.send(JSON.stringify({ type: 'ping', t: Date.now() }))
    ping()
    clearInterval(pingTimer)
    pingTimer = window.setInterval(ping, 10_000)
  }
  sock.onmessage = (e) => {
    const msg = JSON.parse(e.data) as Record<string, unknown>
    switch (msg.type) {
      case 'hello':
        applyRoom(msg.room as Record<string, unknown>)
        break
      case 'pong': {
        // NTP-style estimate: assume symmetric latency
        const now = Date.now()
        const rtt = now - (msg.t as number)
        const offset = (msg.server as number) + rtt / 2 - now
        useRoom.setState((s) => ({ offset: s.offset ? s.offset * 0.7 + offset * 0.3 : offset }))
        break
      }
      case 'presence':
        useRoom.setState({ members: msg.members as Member[], full: msg.full as boolean, invite: (msg.full as boolean) ? null : useRoom.getState().invite })
        break
      case 'playback':
        useRoom.setState({ playback: msg as unknown as Playback })
        break
      case 'video':
        useRoom.setState({ video: msg.video as RoomVideo })
        break
    }
    listeners.forEach((l) => l(msg))
  }
  sock.onclose = (e) => {
    clearInterval(pingTimer)
    if (ws !== sock || e.code === 1000) return
    if (!opened && ++failedHandshakes >= 5) {
      // the server keeps refusing us: the room expired or these credentials are gone
      const err = 'This room is no longer available'
      leaveRoom()
      useRoom.setState({ status: 'error', error: err })
      return
    }
    retry++
    useRoom.setState({ status: 'reconnecting' })
    retryTimer = window.setTimeout(connect, Math.min(15_000, 500 * 2 ** retry))
  }
}

export function sendRoom(msg: Record<string, unknown>) {
  if (ws?.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(msg))
    return true
  }
  return false
}

export const inRoom = () => useRoom.getState().status === 'online'
export const serverNow = () => Date.now() + useRoom.getState().offset

/** Where playback should be right now according to the shared, server-stamped state. */
export function expectedPosition(p: Playback) {
  return p.playing ? p.position + Math.max(0, serverNow() - p.updatedAt) / 1000 : p.position
}

export function videoUrl() {
  const { roomId, mediaKey, video } = useRoom.getState()
  if (!roomId || !mediaKey || !video) return null
  return `/api/rooms/${roomId}/video?key=${encodeURIComponent(mediaKey)}&v=${video.version}`
}

/** Chunked upload (works through proxies that cap request size, e.g. Cloudflare's 100 MB). */
export async function uploadVideo(file: File) {
  const { roomId } = useRoom.getState()
  if (!roomId) return
  useRoom.setState({ upload: 0, error: null })
  try {
    const { uploadId, chunkSize } = await api<{ uploadId: string; chunkSize: number }>(`/api/rooms/${roomId}/upload`, {
      method: 'POST',
      json: { name: file.name, size: file.size, mime: file.type || 'video/mp4' },
    })
    let offset = 0
    while (offset < file.size) {
      const part = file.slice(offset, offset + chunkSize)
      let attempt = 0
      for (;;) {
        try {
          await putChunk(roomId, uploadId, offset, part, (sent) => useRoom.setState({ upload: (offset + sent) / file.size }))
          break
        } catch (e) {
          if (++attempt >= 4) throw e
          await new Promise((r) => setTimeout(r, 800 * attempt)) // flaky mobile networks
        }
      }
      offset += part.size
    }
    useRoom.setState({ upload: null })
  } catch (e) {
    useRoom.setState({ upload: null, error: (e as Error).message || 'Upload failed' })
  }
}

function putChunk(roomId: string, uploadId: string, offset: number, part: Blob, progress: (sent: number) => void) {
  return new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    xhr.open('PUT', `/api/rooms/${roomId}/upload/${uploadId}?offset=${offset}`)
    xhr.setRequestHeader('authorization', `Bearer ${useRoom.getState().token}`)
    xhr.setRequestHeader('content-type', 'application/octet-stream')
    xhr.upload.onprogress = (e) => progress(e.loaded)
    xhr.onload = () => {
      if (xhr.status < 300) return resolve()
      let msg = 'Upload failed'
      try {
        msg = JSON.parse(xhr.responseText).error ?? msg
      } catch {
        /* keep default */
      }
      reject(new Error(msg))
    }
    xhr.onerror = () => reject(new Error('Upload failed — check the connection'))
    xhr.send(part)
  })
}

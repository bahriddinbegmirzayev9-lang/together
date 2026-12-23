import { useEffect, useRef, useState } from 'react'
import { create } from 'zustand'
import { seek, togglePlay, unlock, usePlaybackSync, usePlayerUi } from '../net/player'
import { createRoom, inRoom, inviteLink, joinRoom, leaveRoom, newInvite, onRoomMessage, resumeRoom, sendRoom, uploadVideo, useRoom } from '../net/room'
import { useStore } from '../store'

/*
 * Cinema controls, private-room flow and the watch-party chat.
 * In a room, chat/reactions/playback go through the realtime server and reach the
 * partner's device. Alone, chat still works between tabs of this browser.
 */

export interface ChatMessage {
  id: string
  author: string
  text: string
  at: number
  kind: 'text' | 'reaction'
}

const localId = (() => {
  const k = 'together:chat-id'
  let id = sessionStorage.getItem(k)
  if (!id) {
    id = Math.random().toString(36).slice(2, 8)
    sessionStorage.setItem(k, id)
  }
  return id
})()
const me = () => useRoom.getState().you ?? localId

interface ChatState {
  open: boolean
  unread: number
  messages: ChatMessage[]
  floating: { id: string; emoji: string; x: number }[]
  choice: 'ask' | 'alone' | 'together'
  setOpen: (v: boolean) => void
  push: (m: ChatMessage) => void
  reset: (m: ChatMessage[]) => void
}

const channel = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('together-cinema') : null

export const useChat = create<ChatState>((set, get) => ({
  open: false,
  unread: 0,
  messages: [],
  floating: [],
  choice: 'ask',
  setOpen: (open) => set({ open, unread: open ? 0 : get().unread }),
  reset: (messages) => set({ messages }),
  push: (m) => {
    if (get().messages.some((x) => x.id === m.id)) return
    set((s) => ({
      messages: m.kind === 'text' ? [...s.messages.slice(-199), m] : s.messages,
      unread: s.open || m.author === me() || m.kind !== 'text' ? s.unread : s.unread + 1,
      floating: m.kind === 'reaction' ? [...s.floating, { id: m.id, emoji: m.text, x: 20 + Math.random() * 60 }] : s.floating,
    }))
    if (m.kind === 'reaction') setTimeout(() => set((s) => ({ floating: s.floating.filter((f) => f.id !== m.id) })), 2600)
  },
}))

channel?.addEventListener('message', (e) => !inRoom() && useChat.getState().push(e.data as ChatMessage))

onRoomMessage((m) => {
  const chat = useChat.getState()
  if (m.type === 'hello') {
    const room = m.room as { messages: { id: string; from: string; text: string; at: number }[] }
    chat.reset(room.messages.map((x) => ({ id: x.id, author: x.from, text: x.text, at: x.at, kind: 'text' })))
  } else if (m.type === 'chat') {
    const x = m.message as { id: string; from: string; text: string; at: number }
    chat.push({ id: x.id, author: x.from, text: x.text, at: x.at, kind: 'text' })
  } else if (m.type === 'reaction') {
    chat.push({ id: m.id as string, author: m.from as string, text: m.emoji as string, at: Date.now(), kind: 'reaction' })
  }
})

function send(text: string, kind: ChatMessage['kind'] = 'text') {
  if (inRoom()) {
    sendRoom(kind === 'text' ? { type: 'chat', text } : { type: 'reaction', emoji: text })
    return
  }
  const m: ChatMessage = { id: localId + Date.now() + Math.random().toString(36).slice(2, 5), author: localId, text, at: Date.now(), kind }
  useChat.getState().push(m)
  channel?.postMessage(m)
}

const REACTIONS = ['❤️', '😂', '😮', '😢', '🔥', '👏']
const fmt = (t: number) => {
  if (!Number.isFinite(t)) return '0:00'
  const s = Math.floor(t)
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const ss = String(s % 60).padStart(2, '0')
  return h ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`
}

/* ------------------------------------------------------------------ chat */

function ChatPanel() {
  const { open, messages, setOpen } = useChat()
  const status = useRoom((s) => s.status)
  const members = useRoom((s) => s.members)
  const [text, setText] = useState('')
  const list = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLInputElement>(null)
  useEffect(() => {
    list.current?.scrollTo({ top: list.current.scrollHeight, behavior: 'smooth' })
  }, [messages.length, open])
  useEffect(() => {
    if (open) input.current?.focus()
  }, [open])
  if (!open) return null
  const partner = members.find((m) => m.id !== useRoom.getState().you)
  return (
    <aside className="chat" aria-label="Room chat">
      <header className="chat-head">
        <span className={'chat-dot' + (status === 'online' && partner?.online ? '' : ' is-off')} aria-hidden />
        <span>{status === 'online' ? (partner?.online ? 'Together now' : partner ? 'Partner away' : 'Waiting for your partner') : 'Chat'}</span>
        <button className="chat-x" onClick={() => setOpen(false)} aria-label="Close chat">
          ×
        </button>
      </header>
      <div className="chat-list" ref={list} aria-live="polite">
        {messages.length === 0 && <p className="chat-empty">Say hi — messages appear here while you watch.</p>}
        {messages.map((m) => (
          <div key={m.id} className={'msg' + (m.author === me() ? ' is-me' : '')}>
            <span className="msg-text">{m.text}</span>
            <time>{new Date(m.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</time>
          </div>
        ))}
      </div>
      <div className="chat-react">
        {REACTIONS.map((r) => (
          <button key={r} onClick={() => send(r, 'reaction')} aria-label={`React ${r}`}>
            {r}
          </button>
        ))}
      </div>
      <form
        className="chat-form"
        onSubmit={(e) => {
          e.preventDefault()
          const t = text.trim()
          if (!t) return
          send(t.slice(0, 500))
          setText('')
        }}
      >
        <input ref={input} value={text} onChange={(e) => setText(e.target.value)} placeholder="Message…" aria-label="Message" maxLength={500} />
        <button type="submit" disabled={!text.trim()} aria-label="Send">
          ➤
        </button>
      </form>
      {status !== 'online' && <p className="chat-note">Not in a shared room — messages stay on this device. Use “Watch together” to invite someone.</p>}
    </aside>
  )
}

function FloatingReactions() {
  const floating = useChat((s) => s.floating)
  return (
    <div className="reactions" aria-hidden>
      {floating.map((f) => (
        <span key={f.id} style={{ left: `${f.x}%` }}>
          {f.emoji}
        </span>
      ))}
    </div>
  )
}

/* ---------------------------------------------------------- room panels */

function ChoiceCard() {
  const choice = useChat((s) => s.choice)
  const status = useRoom((s) => s.status)
  const error = useRoom((s) => s.error)
  if (choice !== 'ask' || (status !== 'idle' && status !== 'error')) return null
  return (
    <div className="cine-choice" role="dialog" aria-labelledby="cine-choice-title">
      <h2 id="cine-choice-title">How would you like to watch?</h2>
      {error && <p className="cine-error">{error}</p>}
      <div className="cine-choice-row">
        <button onClick={() => useChat.setState({ choice: 'alone' })}>
          <b>Watch alone</b>
          <span>Just you and the screen</span>
        </button>
        <button
          className="is-primary"
          onClick={() => {
            useChat.setState({ choice: 'together' })
            createRoom()
          }}
        >
          <b>Watch together</b>
          <span>Private room for two, with a link to send</span>
        </button>
      </div>
    </div>
  )
}

function InviteCard() {
  const role = useRoom((s) => s.role)
  const invite = useRoom((s) => s.invite)
  const full = useRoom((s) => s.full)
  const status = useRoom((s) => s.status)
  const [copied, setCopied] = useState(false)
  const [hidden, setHidden] = useState(false)
  useRoom() // re-render when the shareable origin resolves
  const link = invite ? inviteLink() : null
  if (status !== 'online' || role !== 'host' || full || hidden) return null
  return (
    <div className="cine-invite" role="region" aria-label="Invite">
      <div className="cine-invite-head">
        <b>Send this link to your person</b>
        <button className="chat-x" onClick={() => setHidden(true)} aria-label="Hide invite">
          ×
        </button>
      </div>
      <p>Only one person can use it, and it expires in 24 hours. Nobody else can enter this room.</p>
      {link ? (
        <div className="cine-link">
          <input readOnly value={link} onFocus={(e) => e.currentTarget.select()} aria-label="Invite link" />
          <button
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(link)
              } catch {
                /* clipboard blocked on http: the field is selectable */
              }
              setCopied(true)
              setTimeout(() => setCopied(false), 1800)
            }}
          >
            {copied ? 'Copied' : 'Copy'}
          </button>
        </div>
      ) : (
        <button className="cine-plain" onClick={() => newInvite()}>
          Create a new link
        </button>
      )}
      <span className="cine-wait">Waiting for them to join…</span>
    </div>
  )
}

function StatusChip() {
  const status = useRoom((s) => s.status)
  const members = useRoom((s) => s.members)
  const error = useRoom((s) => s.error)
  const upload = useRoom((s) => s.upload)
  if (status === 'idle' && !error) return null
  const online = members.filter((m) => m.online).length
  const label =
    upload !== null
      ? `Uploading ${Math.round(upload * 100)}%`
      : status === 'online'
        ? `Private room · ${online}/2 here`
        : status === 'reconnecting'
          ? 'Reconnecting…'
          : status === 'creating'
            ? 'Creating room…'
            : status === 'joining'
              ? 'Joining…'
              : status === 'connecting'
                ? 'Connecting…'
                : error ?? ''
  return (
    <div className={'cine-status' + (status === 'error' || (error && status !== 'online') ? ' is-error' : '')} aria-live="polite">
      <span className="chat-dot" aria-hidden />
      {label}
      {status === 'online' && error && <em> — {error}</em>}
    </div>
  )
}

/* ------------------------------------------------------------------ bar */

export function CinemaBar() {
  usePlaybackSync()
  const playing = useStore((s) => s.cinemaPlaying)
  const video = useStore((s) => s.cinemaVideo)
  const lights = useStore((s) => s.houseLights)
  const set = useStore((s) => s.set)
  const navigate = useStore((s) => s.navigate)
  const { open, unread, setOpen } = useChat()
  const status = useRoom((s) => s.status)
  const { time, duration, needsGesture } = usePlayerUi()
  const together = status === 'online' || status === 'reconnecting'

  // deep links: #/cinema?room=…&invite=…  (join)  or  #/cinema?room=…  (resume)
  useEffect(() => {
    const handle = () => {
      const q = new URLSearchParams(location.hash.split('?')[1] ?? '')
      const room = q.get('room')
      const invite = q.get('invite')
      const cur = useRoom.getState()
      if (!room || (cur.roomId === room && cur.status !== 'error' && !invite)) return
      if (cur.roomId && cur.roomId !== room) leaveRoom(false)
      useChat.setState({ choice: 'together' })
      if (invite) joinRoom(room, invite)
      else if (!resumeRoom(room)) {
        history.replaceState(null, '', '#/cinema')
        useChat.setState({ choice: 'ask' })
      }
    }
    handle()
    addEventListener('hashchange', handle)
    return () => removeEventListener('hashchange', handle)
  }, [])

  return (
    <>
      <FloatingReactions />
      <ChoiceCard />
      <InviteCard />
      <StatusChip />
      <ChatPanel />
      {needsGesture && (
        <button className="cine-unlock" onClick={unlock}>
          ▶ Tap to join playback
        </button>
      )}
      <nav className="cine-bar" aria-label="Cinema controls">
        <button onClick={() => navigate('home')} aria-label="Back to the hall">
          ←
        </button>
        <label className="cine-file">
          {video ? 'Change video' : 'Load video'}
          <input
            type="file"
            accept="video/*"
            onChange={(e) => {
              const f = e.target.files?.[0]
              e.target.value = ''
              if (!f) return
              if (together) return uploadVideo(f)
              if (video?.startsWith('blob:')) URL.revokeObjectURL(video)
              set({ cinemaVideo: URL.createObjectURL(f), cinemaPlaying: true })
            }}
          />
        </label>
        <button onClick={togglePlay} aria-label={playing ? 'Pause' : 'Play'} disabled={!video}>
          {playing ? '❚❚' : '▶'}
        </button>
        {video && duration > 0 && (
          <label className="cine-seek">
            <span>{fmt(time)}</span>
            <input type="range" min={0} max={duration} step={0.1} value={time} onChange={(e) => seek(+e.target.value)} aria-label="Seek" />
            <span>{fmt(duration)}</span>
          </label>
        )}
        <label className="cine-lights" title="House lights">
          <span aria-hidden>☀</span>
          <input type="range" min={0} max={1} step={0.01} value={lights} onChange={(e) => set({ houseLights: +e.target.value })} aria-label="House lights" />
        </label>
        {together ? (
          <button onClick={() => leaveRoom()} title="Leave the private room">
            Leave
          </button>
        ) : (
          <button
            onClick={() => {
              useChat.setState({ choice: 'together' })
              createRoom()
            }}
          >
            Watch together
          </button>
        )}
        <button className={'cine-chat' + (open ? ' is-on' : '')} onClick={() => setOpen(!open)} aria-pressed={open}>
          Chat
          {unread > 0 && <span className="badge">{unread}</span>}
        </button>
      </nav>
    </>
  )
}

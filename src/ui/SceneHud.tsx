import { useEffect, useState } from 'react'
import { MODULES } from '../engine/scenes'
import { CinemaBar } from './CinemaChat'
import { useGame } from '../scenes/gameState'
import { useStore, type CouplesTheme, type PartyTheme } from '../store'

function Countdown() {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(id)
  }, [])
  const year = new Date(now).getFullYear() + 1
  const diff = Math.max(0, new Date(year, 0, 1).getTime() - now)
  const d = Math.floor(diff / 864e5)
  const h = Math.floor((diff / 36e5) % 24)
  const m = Math.floor((diff / 6e4) % 60)
  const s = Math.floor((diff / 1e3) % 60)
  return (
    <div className="countdown" aria-live="off">
      <span className="cd-label">Until {year}</span>
      <span className="cd-digits">
        {[d, h, m, s].map((v, i) => (
          <span key={i}>
            <b>{String(v).padStart(2, '0')}</b>
            <small>{['days', 'hrs', 'min', 'sec'][i]}</small>
          </span>
        ))}
      </span>
    </div>
  )
}

function CouplesHud() {
  const theme = useStore((s) => s.couplesTheme)
  const set = useStore((s) => s.set)
  const themes: [CouplesTheme, string][] = [
    ['rose', 'Rose dusk'],
    ['moonlit', 'Moonlit'],
    ['golden', 'Golden hour'],
  ]
  return (
    <div className="chips" role="radiogroup" aria-label="Atmosphere">
      {themes.map(([id, label]) => (
        <button key={id} role="radio" aria-checked={theme === id} className={theme === id ? 'is-on' : ''} onClick={() => set({ couplesTheme: id })}>
          {label}
        </button>
      ))}
    </div>
  )
}

function CinemaHud() {
  const playing = useStore((s) => s.cinemaPlaying)
  const video = useStore((s) => s.cinemaVideo)
  const lights = useStore((s) => s.houseLights)
  const set = useStore((s) => s.set)
  return (
    <div className="chips">
      <label className="btn-file">
        {video ? 'Change video' : 'Load a video'}
        <input
          type="file"
          accept="video/*"
          onChange={(e) => {
            const f = e.target.files?.[0]
            if (!f) return
            if (video) URL.revokeObjectURL(video)
            set({ cinemaVideo: URL.createObjectURL(f), cinemaPlaying: true })
          }}
        />
      </label>
      <button onClick={() => set({ cinemaPlaying: !playing })}>{playing ? 'Pause' : 'Play'}</button>
      <label className="slider">
        House lights
        <input type="range" min={0} max={1} step={0.01} value={lights} onChange={(e) => set({ houseLights: +e.target.value })} />
      </label>
    </div>
  )
}

function NewYearHud() {
  const set = useStore((s) => s.set)
  return (
    <>
      <Countdown />
      <div className="chips">
        <button onClick={() => set({ fireworks: useStore.getState().fireworks + 1 })}>Launch fireworks</button>
        <span className="hint">or click the sky</span>
      </div>
    </>
  )
}

function GamesHud() {
  const { scores, turn, matched, total, reset, message } = useGame()
  return (
    <div className="game-hud">
      <div className="scores">
        {scores.map((s, i) => (
          <div key={i} className={'score' + (turn === i ? ' is-turn' : '')}>
            <span>Player {i + 1}</span>
            <b>{s}</b>
          </div>
        ))}
      </div>
      <p className="hint" aria-live="polite">
        {matched === total ? message : `Flip two cards. Find a pair to go again.`}
      </p>
      <div className="chips">
        <button onClick={reset}>New round</button>
      </div>
    </div>
  )
}

function MemoryHud() {
  const memories = useStore((s) => s.memories)
  const index = useStore((s) => s.memoryIndex)
  const set = useStore((s) => s.set)
  const m = memories[index]
  const go = (d: number) => set({ memoryIndex: (index + d + memories.length) % memories.length })
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') go(1)
      if (e.key === 'ArrowLeft') go(-1)
    }
    addEventListener('keydown', onKey)
    return () => removeEventListener('keydown', onKey)
  })
  return (
    <>
      {m && (
        <div className="caption" aria-live="polite">
          <span className="cap-date">{m.date}</span>
          <span className="cap-title">{m.title}</span>
        </div>
      )}
      <div className="chips">
        <button onClick={() => go(-1)} aria-label="Previous memory">
          ←
        </button>
        <span className="hint">
          {index + 1} / {memories.length}
        </span>
        <button onClick={() => go(1)} aria-label="Next memory">
          →
        </button>
        <label className="btn-file">
          Add photos
          <input
            type="file"
            accept="image/*"
            multiple
            onChange={(e) => {
              const files = Array.from(e.target.files ?? [])
              if (!files.length) return
              const cur = useStore.getState().memories
              const added = files.map((f, i) => ({
                id: 'u' + Date.now() + i,
                url: URL.createObjectURL(f),
                title: f.name.replace(/\.[^.]+$/, ''),
                date: new Date(f.lastModified).toLocaleDateString(undefined, { month: 'long', year: 'numeric' }),
                userProvided: true,
              }))
              // user photos replace the sample memories first
              const samples = cur.filter((c) => !c.userProvided)
              const mine = [...cur.filter((c) => c.userProvided), ...added]
              const next = [...mine, ...samples].slice(0, Math.max(cur.length, mine.length))
              set({ memories: next, memoryIndex: mine.length - added.length })
            }}
          />
        </label>
      </div>
    </>
  )
}

function PartyHud() {
  const theme = useStore((s) => s.partyTheme)
  const beams = useStore((s) => s.partyBeams)
  const set = useStore((s) => s.set)
  const themes: [PartyTheme, string][] = [
    ['neon', 'Neon'],
    ['sunset', 'Sunset'],
    ['ice', 'Ice'],
    ['gold', 'Gold'],
  ]
  return (
    <div className="chips">
      {themes.map(([id, label]) => (
        <button key={id} className={theme === id ? 'is-on' : ''} aria-pressed={theme === id} onClick={() => set({ partyTheme: id })}>
          {label}
        </button>
      ))}
      <button aria-pressed={beams} onClick={() => set({ partyBeams: !beams })}>
        Beams {beams ? 'on' : 'off'}
      </button>
      <button onClick={() => set({ confetti: useStore.getState().confetti + 1 })}>Confetti</button>
    </div>
  )
}

const HUDS = {
  couples: CouplesHud,
  cinema: CinemaHud,
  newyear: NewYearHud,
  games: GamesHud,
  memory: MemoryHud,
  party: PartyHud,
}

export function SceneHud() {
  const route = useStore((s) => s.route)
  const navigate = useStore((s) => s.navigate)
  if (route === 'home') return null
  if (route === 'cinema') return <CinemaBar />
  const mod = MODULES.find((m) => m.id === route)!
  const Hud = HUDS[route]
  return (
    <section className="hud" aria-label={`${mod.title} controls`} style={{ ['--accent' as string]: mod.color }}>
      <div className="hud-head">
        <button className="back" onClick={() => navigate('home')}>
          ← Hall
        </button>
        <div>
          <h2>{mod.title}</h2>
          <p>{mod.tagline}</p>
        </div>
      </div>
      <Hud />
    </section>
  )
}

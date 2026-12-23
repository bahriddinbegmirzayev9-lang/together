import gsap from 'gsap'
import { useEffect, useRef } from 'react'
import { MODULES, prefetchScene } from '../engine/scenes'
import { QUALITY, TIERS, type Tier } from '../quality/tiers'
import { useStore, useTier, type Route } from '../store'
import { SceneHud } from './SceneHud'

export function Curtain() {
  const phase = useStore((s) => s.phase)
  const reduced = useStore((s) => s.reducedMotion)
  const route = useStore((s) => s.route)
  const pending = useStore((s) => s.pendingRoute)
  const name = MODULES.find((m) => m.id === (pending ?? route))?.title ?? 'TOGETHER'
  return (
    <div
      className={'curtain' + (phase === 'idle' ? '' : ' is-closed') + (reduced ? ' is-reduced' : '')}
      aria-hidden={phase === 'idle'}
    >
      <div className="curtain-inner">
        <span className="curtain-name">{name}</span>
        <span className="curtain-bar" />
      </div>
    </div>
  )
}

function Nav() {
  const route = useStore((s) => s.route)
  const navigate = useStore((s) => s.navigate)
  const set = useStore((s) => s.set)
  return (
    <header className="topbar">
      <button className="brand" onClick={() => navigate('home')} aria-label="TOGETHER home">
        <span className="brand-mark" aria-hidden>
          ◎
        </span>
        TOGETHER
      </button>
      <nav className="modnav" aria-label="Spaces">
        {MODULES.map((m) => (
          <button
            key={m.id}
            className={route === m.id ? 'is-active' : ''}
            aria-current={route === m.id ? 'page' : undefined}
            onMouseEnter={() => prefetchScene(m.id)}
            onFocus={() => prefetchScene(m.id)}
            onClick={() => navigate(m.id as Route)}
            style={{ ['--accent' as string]: m.color }}
          >
            {m.title}
          </button>
        ))}
      </nav>
      <button className="gear" onClick={() => set({ settingsOpen: true })} aria-label="Graphics settings">
        <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden>
          <path
            fill="currentColor"
            d="M19.4 13a7.5 7.5 0 0 0 0-2l2-1.6-2-3.4-2.4 1a7.6 7.6 0 0 0-1.7-1L15 3.5h-4l-.4 2.5a7.6 7.6 0 0 0-1.7 1l-2.4-1-2 3.4 2 1.6a7.5 7.5 0 0 0 0 2l-2 1.6 2 3.4 2.4-1c.5.4 1.1.7 1.7 1l.4 2.5h4l.4-2.5c.6-.3 1.2-.6 1.7-1l2.4 1 2-3.4zM12 15.5a3.5 3.5 0 1 1 0-7 3.5 3.5 0 0 1 0 7z"
          />
        </svg>
      </button>
    </header>
  )
}

function Settings() {
  const open = useStore((s) => s.settingsOpen)
  const set = useStore((s) => s.set)
  const tierMode = useStore((s) => s.tierMode)
  const setTierMode = useStore((s) => s.setTierMode)
  const autoTier = useStore((s) => s.autoTier)
  const caps = useStore((s) => s.caps)
  const fps = useStore((s) => s.fps)
  const reduced = useStore((s) => s.reducedMotion)
  const setReduced = useStore((s) => s.setReducedMotion)
  const tier = useTier()
  const panel = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    panel.current?.querySelector<HTMLElement>('button, input')?.focus()
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && set({ settingsOpen: false })
    addEventListener('keydown', onKey)
    return () => removeEventListener('keydown', onKey)
  }, [open, set])
  if (!open) return null
  const q = QUALITY[tier]
  const options: (Tier | 'auto')[] = ['auto', ...TIERS]
  return (
    <div className="sheet-backdrop" onClick={() => set({ settingsOpen: false })}>
      <div
        className="sheet"
        role="dialog"
        aria-modal="true"
        aria-labelledby="settings-title"
        ref={panel}
        onClick={(e) => e.stopPropagation()}
      >
        <h2 id="settings-title">Graphics</h2>
        <div className="seg" role="radiogroup" aria-label="Quality">
          {options.map((o) => (
            <button
              key={o}
              role="radio"
              aria-checked={tierMode === o}
              className={tierMode === o ? 'is-on' : ''}
              onClick={() => setTierMode(o)}
            >
              {o === 'auto' ? `Auto · ${QUALITY[autoTier].label}` : QUALITY[o].label}
            </button>
          ))}
        </div>
        <dl className="specs">
          <dt>Resolution scale</dt>
          <dd>
            {q.dpr[0]}–{Math.min(q.dpr[1], devicePixelRatio).toFixed(2)}× (adaptive)
          </dd>
          <dt>Shadows</dt>
          <dd>{q.shadows ? `${q.shadowMapSize}px maps` : 'Off'}</dd>
          <dt>Ambient occlusion</dt>
          <dd>{q.ao ? `N8AO · ${q.ao}` : 'Off'}</dd>
          <dt>Reflections</dt>
          <dd>{q.reflection ? `Planar · ${q.reflection}px` : 'Environment only'}</dd>
          <dt>Volumetric light</dt>
          <dd>{q.volumetric ? 'On' : 'Off'}</dd>
          <dt>Bloom · Depth of field</dt>
          <dd>
            {q.bloom ? 'On' : 'Off'} · {q.dof ? 'On' : 'Off'}
          </dd>
          <dt>Particles</dt>
          <dd>{Math.round(q.particles * 100)}%</dd>
          <dt>Textures</dt>
          <dd>{q.textureSize}px procedural PBR</dd>
        </dl>
        <label className="toggle">
          <input type="checkbox" checked={reduced} onChange={(e) => setReduced(e.target.checked)} />
          <span>Reduce motion (no camera flights or parallax)</span>
        </label>
        <p className="device">
          {fps} fps · {caps.gpu}
          <br />
          {caps.reason}. Renderer: WebGL{caps.webgl2 ? '2' : '1'}
          {caps.webgpu ? ' — WebGPU is available on this browser but not used yet: the post-processing stack is WebGL-only.' : '.'}
        </p>
        <button className="btn" onClick={() => set({ settingsOpen: false })}>
          Done
        </button>
      </div>
    </div>
  )
}

function HomeHero() {
  const route = useStore((s) => s.route)
  const phase = useStore((s) => s.phase)
  const reduced = useStore((s) => s.reducedMotion)
  const el = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (route !== 'home' || phase !== 'idle' || !el.current) return
    const ctx = gsap.context(() => {
      gsap.from('.hero > *', {
        y: reduced ? 0 : 28,
        opacity: 0,
        duration: reduced ? 0.2 : 1.4,
        ease: 'expo.out',
        stagger: 0.12,
        delay: reduced ? 0 : 0.6,
      })
    }, el)
    return () => ctx.revert()
  }, [route, phase, reduced])
  if (route !== 'home') return null
  return (
    <div className="hero" ref={el}>
      <p className="eyebrow">Shared worlds</p>
      <h1>
        Closer, <em>together.</em>
      </h1>
      <p className="lede">Step through a portal — or pick a space above.</p>
    </div>
  )
}

export function Interface() {
  return (
    <div className="ui">
      <Nav />
      <HomeHero />
      <SceneHud />
      <Settings />
      <Curtain />
    </div>
  )
}

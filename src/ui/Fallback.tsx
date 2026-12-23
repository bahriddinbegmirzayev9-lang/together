import { MODULES } from '../engine/scenes'

/** 2D experience for devices without usable GPU support. */
export function Fallback({ reason }: { reason: string }) {
  return (
    <main className="fallback">
      <h1>TOGETHER</h1>
      <p className="lede">{reason} You are seeing the lightweight version of every space.</p>
      <ul>
        {MODULES.map((m) => (
          <li key={m.id} style={{ ['--accent' as string]: m.color }}>
            <h2>{m.title}</h2>
            <p>{m.tagline}</p>
          </li>
        ))}
      </ul>
    </main>
  )
}

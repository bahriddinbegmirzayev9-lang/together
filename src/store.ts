import { create } from 'zustand'
import { detectCapabilities, type Capabilities } from './quality/detect'
import { QUALITY, lowerTier, type QualitySettings, type Tier } from './quality/tiers'

export type Route = 'home' | 'couples' | 'cinema' | 'newyear' | 'games' | 'memory' | 'party'
export const ROUTES: Route[] = ['home', 'couples', 'cinema', 'newyear', 'games', 'memory', 'party']

export type CouplesTheme = 'rose' | 'moonlit' | 'golden'
export type PartyTheme = 'neon' | 'sunset' | 'ice' | 'gold'

export interface CameraGoal {
  position: [number, number, number]
  target: [number, number, number]
  fov?: number
  /** Parallax strength multiplier. */
  parallax?: number
  /** Seconds; 0 = cut. */
  duration?: number
  /** Start pose for an intro flight (applied instantly, then tweened to the goal). */
  from?: { position: [number, number, number]; target: [number, number, number] }
  /** Depth-of-field focus distance (world units) for Ultra. */
  focus?: number
  /** Narrow screens: 'dolly' moves the camera back (exteriors), 'fov' widens the lens (seated interiors). */
  fit?: 'dolly' | 'fov'
}

export interface Memory {
  id: string
  url: string
  title: string
  date: string
  userProvided?: boolean
}

const caps = detectCapabilities()
const saved = (() => {
  try {
    return JSON.parse(localStorage.getItem('together:prefs') || '{}') as {
      tierMode?: Tier | 'auto'
      reducedMotion?: boolean
    }
  } catch {
    return {}
  }
})()

const routeFromHash = (): Route => {
  const h = location.hash.replace(/^#\/?/, '').split('?')[0] as Route
  return ROUTES.includes(h) ? h : 'home'
}

interface State {
  caps: Capabilities
  tierMode: Tier | 'auto'
  /** Tier chosen by auto mode (detection + runtime downgrades). */
  autoTier: Tier
  reducedMotion: boolean
  route: Route
  phase: 'idle' | 'out' | 'in'
  pendingRoute: Route | null
  camera: CameraGoal
  fps: number
  settingsOpen: boolean

  couplesTheme: CouplesTheme
  partyTheme: PartyTheme
  partyBeams: boolean
  confetti: number
  memories: Memory[]
  memoryIndex: number
  cinemaVideo: string | null
  cinemaPlaying: boolean
  houseLights: number
  fireworks: number

  tier: () => Tier
  q: () => QualitySettings
  navigate: (r: Route) => void
  finishOut: () => void
  sceneReady: () => void
  setCamera: (c: CameraGoal) => void
  setTierMode: (t: Tier | 'auto') => void
  degradeAuto: () => void
  setReducedMotion: (v: boolean) => void
  set: (p: Partial<State>) => void
}

const persist = (s: Pick<State, 'tierMode' | 'reducedMotion'>) =>
  localStorage.setItem('together:prefs', JSON.stringify({ tierMode: s.tierMode, reducedMotion: s.reducedMotion }))

export const useStore = create<State>((set, get) => ({
  caps,
  tierMode: saved.tierMode ?? 'auto',
  autoTier: caps.recommended,
  reducedMotion: saved.reducedMotion ?? caps.reducedMotion,
  route: routeFromHash(),
  phase: 'in',
  pendingRoute: null,
  camera: { position: [0, 2, 12], target: [0, 1.5, 0] },
  fps: 60,
  settingsOpen: false,

  couplesTheme: 'golden',
  partyTheme: 'neon',
  partyBeams: true,
  confetti: 0,
  memories: [],
  memoryIndex: 0,
  cinemaVideo: null,
  cinemaPlaying: true,
  houseLights: 0.35,
  fireworks: 0,

  tier: () => {
    const s = get()
    return s.tierMode === 'auto' ? s.autoTier : s.tierMode
  },
  q: () => QUALITY[get().tier()],
  navigate: (r) => {
    const s = get()
    if (r === s.route || s.phase === 'out') return
    set({ phase: 'out', pendingRoute: r })
    window.setTimeout(() => get().finishOut(), s.reducedMotion ? 220 : 900)
  },
  finishOut: () => {
    const r = get().pendingRoute
    if (!r) return
    if (location.hash !== `#/${r}`) history.pushState(null, '', r === 'home' ? '#/' : `#/${r}`)
    set({ route: r, pendingRoute: null, phase: 'in' })
  },
  sceneReady: () => set({ phase: 'idle' }),
  setCamera: (camera) => set({ camera }),
  setTierMode: (tierMode) => {
    set({ tierMode })
    persist(get())
  },
  degradeAuto: () => set((s) => ({ autoTier: lowerTier(s.autoTier) })),
  setReducedMotion: (reducedMotion) => {
    set({ reducedMotion })
    persist(get())
  },
  set: (p) => set(p),
}))

/** Reactive quality settings. */
export const useQuality = () => useStore((s) => QUALITY[s.tierMode === 'auto' ? s.autoTier : s.tierMode])
export const useTier = () => useStore((s) => (s.tierMode === 'auto' ? s.autoTier : s.tierMode))

window.addEventListener('popstate', () => {
  const r = routeFromHash()
  if (r !== useStore.getState().route) useStore.getState().navigate(r)
})

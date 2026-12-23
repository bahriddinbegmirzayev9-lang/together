import { lazy, type ComponentType, type LazyExoticComponent } from 'react'
import type { Route } from '../store'

const loaders: Record<Route, () => Promise<{ default: ComponentType }>> = {
  home: () => import('../scenes/Home'),
  couples: () => import('../scenes/Couples'),
  cinema: () => import('../scenes/Cinema'),
  newyear: () => import('../scenes/NewYear'),
  games: () => import('../scenes/Games'),
  memory: () => import('../scenes/MemoryBox'),
  party: () => import('../scenes/PartyRooms'),
}

export const SCENES = Object.fromEntries(
  Object.entries(loaders).map(([k, l]) => [k, lazy(l)]),
) as Record<Route, LazyExoticComponent<ComponentType>>

const prefetched = new Set<Route>()
/** Warm a scene's code chunk (e.g. on hover) so the transition is instant. */
export function prefetchScene(r: Route) {
  if (prefetched.has(r)) return
  prefetched.add(r)
  loaders[r]().catch(() => prefetched.delete(r))
}

export const MODULES: { id: Exclude<Route, 'home'>; title: string; tagline: string; color: string }[] = [
  { id: 'couples', title: 'Couples', tagline: 'A candle-lit table for two', color: '#ff6f91' },
  { id: 'cinema', title: 'Cinema', tagline: 'Watch together, side by side', color: '#ffb347' },
  { id: 'newyear', title: 'New Year', tagline: 'Count down under the lights', color: '#8fd3ff' },
  { id: 'games', title: 'Games', tagline: 'Play a round at the table', color: '#7cf2b4' },
  { id: 'memory', title: 'Memory Box', tagline: 'Walk through your gallery', color: '#f4d58d' },
  { id: 'party', title: 'Party Rooms', tagline: 'Light up a room with friends', color: '#c38bff' },
]

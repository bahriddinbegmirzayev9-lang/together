import type { Route } from '../store'

/**
 * Production asset slots. Point a slot at an optimized GLB in /public/models to
 * replace the procedural model. `lod` lists lighter variants used on lower tiers.
 * Leave `url` null to keep the procedural fallback.
 */
export interface ModelSlot {
  url: string | null
  lod?: string[]
  scale?: number
}

export const MODELS: Record<string, ModelSlot> = {
  'home.sculpture': { url: null },
  'couples.rose': { url: null },
  'couples.pavilion': { url: null },
  'cinema.seat': { url: null },
  'newyear.tree': { url: null },
  'newyear.cottage': { url: null },
  'games.card': { url: null },
  'memory.frame': { url: null },
  'party.sofa': { url: null },
}

/** Optional HDR environment per scene (e.g. '/hdr/studio_2k.hdr'). */
export const HDR: Partial<Record<Route, string>> = {}

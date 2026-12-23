export type Tier = 'ultra' | 'high' | 'balanced' | 'performance'
export const TIERS: Tier[] = ['ultra', 'high', 'balanced', 'performance']

export interface QualitySettings {
  label: string
  /** Device-pixel-ratio range; the adaptive monitor moves within it. */
  dpr: [number, number]
  shadows: boolean
  shadowMapSize: number
  /** Ambient occlusion (N8AO). */
  ao: false | 'low' | 'medium' | 'high' | 'ultra'
  bloom: boolean
  dof: boolean
  /** Planar reflections resolution; 0 = cheap env reflections only. */
  reflection: number
  /** Volumetric spot-light cones. */
  volumetric: boolean
  /** Multiplier for particle counts (snow, petals, dust). */
  particles: number
  /** Cube-map resolution of the in-scene environment. */
  envResolution: number
  /** Procedural texture resolution. */
  textureSize: number
  /** Geometry detail multiplier (segments) — a coarse LOD bias. */
  detail: number
  antialias: 'smaa' | 'msaa' | 'none'
  filmGrain: boolean
}

export const QUALITY: Record<Tier, QualitySettings> = {
  ultra: {
    label: 'Ultra',
    dpr: [1, 2],
    shadows: true,
    shadowMapSize: 4096,
    ao: 'high',
    bloom: true,
    dof: true,
    reflection: 1024,
    volumetric: true,
    particles: 1,
    envResolution: 512,
    textureSize: 1024,
    detail: 1,
    antialias: 'smaa',
    filmGrain: true,
  },
  high: {
    label: 'High',
    dpr: [1, 1.75],
    shadows: true,
    shadowMapSize: 2048,
    ao: 'medium',
    bloom: true,
    dof: false,
    reflection: 512,
    volumetric: true,
    particles: 0.7,
    envResolution: 256,
    textureSize: 1024,
    detail: 0.8,
    antialias: 'smaa',
    filmGrain: true,
  },
  balanced: {
    label: 'Balanced',
    dpr: [0.85, 1.5],
    shadows: true,
    shadowMapSize: 1024,
    ao: false,
    bloom: true,
    dof: false,
    reflection: 256,
    volumetric: true,
    particles: 0.45,
    envResolution: 128,
    textureSize: 512,
    detail: 0.6,
    antialias: 'msaa',
    filmGrain: false,
  },
  performance: {
    label: 'Performance',
    dpr: [0.6, 1],
    shadows: false,
    shadowMapSize: 512,
    ao: false,
    bloom: false,
    dof: false,
    reflection: 0,
    volumetric: false,
    particles: 0.2,
    envResolution: 64,
    textureSize: 256,
    detail: 0.4,
    antialias: 'none',
    filmGrain: false,
  },
}

export const lowerTier = (t: Tier): Tier => TIERS[Math.min(TIERS.indexOf(t) + 1, TIERS.length - 1)]

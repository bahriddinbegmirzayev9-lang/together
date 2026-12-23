import * as THREE from 'three'

/**
 * Procedural PBR texture generator. Every texture is tileable and produced as a
 * set of albedo / normal / roughness maps at a tier-dependent resolution.
 * Replace with authored textures (KTX2) by registering them in the asset manifest.
 */

export interface PBRSet {
  map?: THREE.Texture
  normalMap: THREE.Texture
  roughnessMap: THREE.Texture
}

type Sample = (u: number, v: number, n: Noise) => { c?: [number, number, number]; h: number; r: number }

class Noise {
  private p = new Uint8Array(512)
  constructor(seed = 1) {
    let s = seed * 9301 + 49297
    const rand = () => ((s = (s * 9301 + 49297) % 233280) / 233280)
    const perm = Array.from({ length: 256 }, (_, i) => i)
    for (let i = 255; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1))
      ;[perm[i], perm[j]] = [perm[j], perm[i]]
    }
    for (let i = 0; i < 512; i++) this.p[i] = perm[i & 255]
  }
  private h(x: number, y: number) {
    return this.p[(this.p[x & 255] + y) & 511] / 255
  }
  /** Tileable value noise with period `per` lattice cells. */
  value(x: number, y: number, per: number) {
    const xi = Math.floor(x)
    const yi = Math.floor(y)
    const xf = x - xi
    const yf = y - yi
    const u = xf * xf * (3 - 2 * xf)
    const v = yf * yf * (3 - 2 * yf)
    const x0 = ((xi % per) + per) % per
    const y0 = ((yi % per) + per) % per
    const x1 = (x0 + 1) % per
    const y1 = (y0 + 1) % per
    const a = this.h(x0, y0)
    const b = this.h(x1, y0)
    const c = this.h(x0, y1)
    const d = this.h(x1, y1)
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v
  }
  /** Fractal noise on the unit square, tileable. */
  fbm(u: number, v: number, freq = 4, oct = 5) {
    let sum = 0
    let amp = 0.5
    let f = freq
    for (let i = 0; i < oct; i++) {
      sum += amp * this.value(u * f, v * f, f)
      f *= 2
      amp *= 0.5
    }
    return sum
  }
}

const cache = new Map<string, PBRSet>()

function build(key: string, size: number, sample: Sample, opts: { color: boolean; normalStrength: number; repeat?: number; seed?: number }): PBRSet {
  const id = `${key}@${size}`
  const hit = cache.get(id)
  if (hit) return hit
  const noise = new Noise(opts.seed ?? key.length * 17)
  const n = size * size
  const height = new Float32Array(n)
  const color = opts.color ? new Uint8ClampedArray(n * 4) : null
  const rough = new Uint8ClampedArray(n * 4)
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = y * size + x
      const s = sample(x / size, y / size, noise)
      height[i] = s.h
      if (color && s.c) {
        color[i * 4] = s.c[0] * 255
        color[i * 4 + 1] = s.c[1] * 255
        color[i * 4 + 2] = s.c[2] * 255
        color[i * 4 + 3] = 255
      }
      const r = s.r * 255
      rough[i * 4] = r
      rough[i * 4 + 1] = r
      rough[i * 4 + 2] = r
      rough[i * 4 + 3] = 255
    }
  }
  // Height -> tangent-space normal (Sobel, wrapped).
  const normal = new Uint8ClampedArray(n * 4)
  const k = opts.normalStrength * size / 256
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const at = (xx: number, yy: number) => height[((yy + size) % size) * size + ((xx + size) % size)]
      const dx = (at(x + 1, y - 1) + 2 * at(x + 1, y) + at(x + 1, y + 1)) - (at(x - 1, y - 1) + 2 * at(x - 1, y) + at(x - 1, y + 1))
      const dy = (at(x - 1, y + 1) + 2 * at(x, y + 1) + at(x + 1, y + 1)) - (at(x - 1, y - 1) + 2 * at(x, y - 1) + at(x + 1, y - 1))
      let nx = -dx * k
      let ny = dy * k
      let nz = 1
      const l = Math.hypot(nx, ny, nz)
      nx /= l
      ny /= l
      nz /= l
      const i = (y * size + x) * 4
      normal[i] = (nx * 0.5 + 0.5) * 255
      normal[i + 1] = (ny * 0.5 + 0.5) * 255
      normal[i + 2] = (nz * 0.5 + 0.5) * 255
      normal[i + 3] = 255
    }
  }
  const tex = (data: Uint8ClampedArray, srgb: boolean) => {
    const t = new THREE.DataTexture(new Uint8Array(data.buffer), size, size, THREE.RGBAFormat)
    t.wrapS = t.wrapT = THREE.RepeatWrapping
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace
    t.generateMipmaps = true
    t.minFilter = THREE.LinearMipmapLinearFilter
    t.magFilter = THREE.LinearFilter
    t.anisotropy = 8
    t.repeat.setScalar(opts.repeat ?? 1)
    t.needsUpdate = true
    return t
  }
  const set: PBRSet = {
    map: color ? tex(color, true) : undefined,
    normalMap: tex(normal, false),
    roughnessMap: tex(rough, false),
  }
  cache.set(id, set)
  return set
}

const mix = (a: number[], b: number[], t: number): [number, number, number] => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
]
const clamp01 = (x: number) => Math.min(1, Math.max(0, x))
const hex = (h: string) => {
  const c = new THREE.Color(h)
  return [c.r, c.g, c.b]
}

export function marble(size: number, base = '#f1ece6', vein = '#9b8f86', key = 'marble'): PBRSet {
  const b = hex(base)
  const v = hex(vein)
  return build(key + base + vein, size, (u, w, n) => {
    const turb = n.fbm(u, w, 3, 6)
    const s = Math.abs(Math.sin((u * 2 + w * 1.2 + turb * 3.2) * Math.PI * 2))
    const veinAmt = Math.pow(1 - s, 9) * 0.9 + Math.pow(1 - s, 40) * 0.6
    const cloud = n.fbm(u + 0.3, w + 0.7, 2, 4)
    const c = mix(mix(b, v, veinAmt * 0.8), b.map((x) => x * 0.92), cloud * 0.35)
    return { c, h: turb * 0.15 - veinAmt * 0.05, r: 0.08 + veinAmt * 0.18 + cloud * 0.08 }
  }, { color: true, normalStrength: 1.5 })
}

export function wood(size: number, light = '#8a5a35', dark = '#4a2b17', key = 'wood'): PBRSet {
  const l = hex(light)
  const d = hex(dark)
  return build(key + light, size, (u, w, n) => {
    const grain = n.fbm(u * 0.25, w * 4, 4, 5)
    const rings = 0.5 + 0.5 * Math.sin((u * 18 + grain * 6) * Math.PI)
    const fine = n.value(u * 2, w * 300, 2)
    const t = clamp01(rings * 0.65 + fine * 0.25 + grain * 0.2)
    return { c: mix(l, d, t), h: rings * 0.4 + fine * 0.6, r: 0.32 + t * 0.25 }
  }, { color: true, normalStrength: 1.2 })
}

export function parquet(size: number, light = '#9a6a3f', dark = '#5b371d'): PBRSet {
  const l = hex(light)
  const d = hex(dark)
  return build('parquet' + light, size, (u, w, n) => {
    const planks = 6
    const row = Math.floor(w * planks)
    const off = (row % 2) * 0.5 + row * 0.37
    const pu = (u + off) % 1
    const plank = Math.floor(pu * 2)
    const lu = (pu * 2) % 1
    const lv = (w * planks) % 1
    const seam = Math.min(lu, 1 - lu, (lv) * 6, (1 - lv) * 6)
    const gap = seam < 0.012 ? 1 : 0
    const tone = n.value(row * 3.1 + plank * 7.7, 0.5, 64)
    const grain = n.fbm(u * 0.3, w * 8 + row, 4, 5)
    const fine = n.value(u * 1, w * 260, 1)
    const t = clamp01(tone * 0.45 + grain * 0.4 + fine * 0.2)
    const c = gap ? [0.05, 0.03, 0.02] as [number, number, number] : mix(l, d, t)
    return { c, h: gap ? 0 : 0.6 + fine * 0.1, r: gap ? 0.9 : 0.22 + t * 0.2 }
  }, { color: true, normalStrength: 2.5 })
}

export function fabric(size: number, key = 'fabric', weave = 120): PBRSet {
  return build(key + weave, size, (u, w, n) => {
    const a = Math.sin(u * weave * Math.PI * 2)
    const b = Math.sin(w * weave * Math.PI * 2)
    const over = (Math.floor(u * weave) + Math.floor(w * weave)) % 2 === 0
    const h = (over ? a : b) * 0.5 + 0.5
    const fuzz = n.fbm(u, w, 32, 3)
    return { h: h * 0.6 + fuzz * 0.4, r: 0.7 + fuzz * 0.25 }
  }, { color: false, normalStrength: 0.8 })
}

export function snow(size: number): PBRSet {
  return build('snow', size, (u, w, n) => {
    const drift = n.fbm(u, w, 3, 5)
    const grain = n.value(u * 400, w * 400, 400)
    const sparkle = grain > 0.93 ? 1 : 0
    return { h: drift * 0.8 + grain * 0.12, r: sparkle ? 0.12 : 0.62 + drift * 0.2 }
  }, { color: false, normalStrength: 1.6 })
}

export function felt(size: number, color = '#0f4a3a'): PBRSet {
  const c0 = hex(color)
  return build('felt' + color, size, (u, w, n) => {
    const f = n.fbm(u, w, 64, 3)
    const c = c0.map((x) => x * (0.85 + f * 0.3)) as [number, number, number]
    return { c, h: f, r: 0.85 + f * 0.1 }
  }, { color: true, normalStrength: 0.6 })
}

export function plaster(size: number, color = '#3a2f2c', key = 'plaster'): PBRSet {
  const c0 = hex(color)
  return build(key + color, size, (u, w, n) => {
    const f = n.fbm(u, w, 6, 6)
    const c = c0.map((x) => x * (0.82 + f * 0.36)) as [number, number, number]
    return { c, h: f, r: 0.75 + f * 0.2 }
  }, { color: true, normalStrength: 1.4 })
}

export function leather(size: number, color = '#2a1712'): PBRSet {
  const c0 = hex(color)
  return build('leather' + color, size, (u, w, n) => {
    const cells = n.fbm(u, w, 48, 2)
    const crease = Math.pow(Math.abs(n.fbm(u, w, 6, 4) - 0.5) * 2, 0.6)
    const c = c0.map((x) => x * (0.8 + cells * 0.4)) as [number, number, number]
    return { c, h: cells * 0.7 + crease * 0.3, r: 0.38 + cells * 0.25 }
  }, { color: true, normalStrength: 1.2 })
}

export function carpet(size: number, color = '#3b0d14'): PBRSet {
  const c0 = hex(color)
  return build('carpet' + color, size, (u, w, n) => {
    const pile = n.value(u * 300, w * 300, 300)
    const pattern = 0.5 + 0.5 * Math.sin(u * Math.PI * 16) * Math.sin(w * Math.PI * 16)
    const c = c0.map((x) => x * (0.75 + pile * 0.3 + pattern * 0.12)) as [number, number, number]
    return { c, h: pile, r: 0.95 }
  }, { color: true, normalStrength: 0.7 })
}

/** Apply a uniform repeat to every map of a set (clones share the image). */
export function repeatSet(set: PBRSet, x: number, y = x): PBRSet {
  const r = (t?: THREE.Texture) => {
    if (!t) return t
    const c = t.clone()
    c.repeat.set(x, y)
    c.needsUpdate = true
    return c
  }
  return { map: r(set.map), normalMap: r(set.normalMap)!, roughnessMap: r(set.roughnessMap)! }
}

/** Canvas helper for text / illustration textures. */
export function canvasTexture(w: number, h: number, draw: (ctx: CanvasRenderingContext2D) => void) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  draw(c.getContext('2d')!)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 8
  return t
}

import type { Tier } from './tiers'

export interface Capabilities {
  webgl2: boolean
  webgl: boolean
  webgpu: boolean
  gpu: string
  mobile: boolean
  cores: number
  memory: number | null
  maxTextureSize: number
  screenPixels: number
  reducedMotion: boolean
  recommended: Tier
  reason: string
}

function readGpu(): { webgl: boolean; webgl2: boolean; gpu: string; maxTextureSize: number } {
  try {
    const canvas = document.createElement('canvas')
    const gl2 = canvas.getContext('webgl2')
    const gl = gl2 ?? canvas.getContext('webgl')
    if (!gl) return { webgl: false, webgl2: false, gpu: 'none', maxTextureSize: 0 }
    const ext = gl.getExtension('WEBGL_debug_renderer_info')
    const gpu = String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER))
    const maxTextureSize = gl.getParameter(gl.MAX_TEXTURE_SIZE) as number
    gl.getExtension('WEBGL_lose_context')?.loseContext()
    return { webgl: true, webgl2: !!gl2, gpu, maxTextureSize }
  } catch {
    return { webgl: false, webgl2: false, gpu: 'none', maxTextureSize: 0 }
  }
}

const SOFTWARE = /swiftshader|llvmpipe|softpipe|software|basic render|microsoft basic/i
const DISCRETE = /nvidia|geforce|rtx|quadro|radeon (rx|pro)|rx \d{3,4}|apple m\d|apple gpu.*(pro|max|ultra)|arc a\d/i
const MOBILE_HIGH = /adreno.*(7\d\d|8\d\d)|apple gpu|mali-g7[1-9]|mali-g[7-9]\d\d|immortalis/i
const MOBILE_LOW = /adreno.*[1-5]\d\d|mali-[t4]|mali-g[3-5]|powervr|videocore/i

/** Heuristic tier selection. The adaptive monitor refines it at runtime. */
export function detectCapabilities(): Capabilities {
  const { webgl, webgl2, gpu, maxTextureSize } = readGpu()
  const nav = navigator as Navigator & { deviceMemory?: number; gpu?: unknown }
  const mobile =
    matchMedia('(pointer: coarse)').matches && /android|iphone|ipad|ipod|mobile/i.test(navigator.userAgent)
  const cores = navigator.hardwareConcurrency || 4
  const memory = nav.deviceMemory ?? null
  const screenPixels = screen.width * screen.height * devicePixelRatio ** 2
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches

  let recommended: Tier = 'balanced'
  let reason = 'Integrated or unknown GPU'
  if (!webgl) {
    recommended = 'performance'
    reason = 'WebGL unavailable'
  } else if (SOFTWARE.test(gpu)) {
    recommended = 'performance'
    reason = 'Software rendering detected'
  } else if (mobile) {
    if (MOBILE_HIGH.test(gpu) && (memory ?? 4) >= 4) {
      recommended = 'balanced'
      reason = 'Modern mobile GPU'
    } else if (MOBILE_LOW.test(gpu) || (memory !== null && memory < 4)) {
      recommended = 'performance'
      reason = 'Entry-level mobile GPU'
    } else {
      recommended = 'performance'
      reason = 'Mobile device'
    }
  } else if (DISCRETE.test(gpu)) {
    recommended = cores >= 8 && (memory ?? 8) >= 8 ? 'ultra' : 'high'
    reason = 'Dedicated / high-end GPU'
  } else if (/intel.*(iris xe|arc)|radeon(?! rx)|apple/i.test(gpu)) {
    recommended = 'high'
    reason = 'Capable integrated GPU'
  }
  if (!webgl2 && recommended !== 'performance') {
    recommended = 'balanced'
    reason += ' (WebGL1 only)'
  }

  return {
    webgl,
    webgl2,
    webgpu: 'gpu' in nav,
    gpu,
    mobile,
    cores,
    memory,
    maxTextureSize,
    screenPixels,
    reducedMotion,
    recommended,
    reason,
  }
}

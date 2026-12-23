import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef, type MutableRefObject } from 'react'
import * as THREE from 'three'
import { useQuality, useStore } from '../store'

/* ------------------------------------------------------------- Snowfall */

const snowVert = /* glsl */ `
uniform float time; uniform float pixelRatio; attribute float seed;
varying float vA;
void main(){
  vec3 p = position;
  float fall = time * (0.6 + seed * 0.8);
  p.y = mod(p.y - fall, 30.0);
  p.x += sin(time * 0.5 + seed * 30.0) * 0.8 + time * 0.25;
  p.z += cos(time * 0.4 + seed * 20.0) * 0.6;
  p.x = mod(p.x + 40.0, 80.0) - 40.0;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = (2.0 + seed * 4.0) * pixelRatio * (12.0 / -mv.z);
  vA = smoothstep(60.0, 5.0, -mv.z);
}`
const snowFrag = /* glsl */ `
varying float vA;
void main(){ float d = length(gl_PointCoord - 0.5); gl_FragColor = vec4(vec3(1.0), smoothstep(0.5, 0.1, d) * vA * 0.9); }`

export function Snowfall() {
  const q = useQuality()
  const reduced = useStore((s) => s.reducedMotion)
  const n = Math.round(14000 * q.particles) + 500
  const geo = useMemo(() => {
    const g = new THREE.BufferGeometry()
    const p = new Float32Array(n * 3)
    const s = new Float32Array(n)
    for (let i = 0; i < n; i++) {
      p.set([(Math.random() - 0.5) * 80, Math.random() * 30, (Math.random() - 0.5) * 70], i * 3)
      s[i] = Math.random()
    }
    g.setAttribute('position', new THREE.BufferAttribute(p, 3))
    g.setAttribute('seed', new THREE.BufferAttribute(s, 1))
    return g
  }, [n])
  const mat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: snowVert,
        fragmentShader: snowFrag,
        transparent: true,
        depthWrite: false,
        uniforms: { time: { value: 0 }, pixelRatio: { value: Math.min(devicePixelRatio, 2) } },
      }),
    [],
  )
  useFrame((_, dt) => (mat.uniforms.time.value += dt * (reduced ? 0.25 : 1)))
  return <points geometry={geo} material={mat} frustumCulled={false} />
}

/* ------------------------------------------------------------ Fireworks */

const fwVert = /* glsl */ `
attribute vec3 color; attribute float life; uniform float pixelRatio;
varying vec3 vColor; varying float vLife;
void main(){
  vColor = color; vLife = life;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = life > 0.0 ? (3.0 + life * 7.0) * pixelRatio * (40.0 / -mv.z) : 0.0;
}`
const fwFrag = /* glsl */ `
varying vec3 vColor; varying float vLife;
void main(){
  float d = length(gl_PointCoord - 0.5);
  float a = smoothstep(0.5, 0.0, d);
  gl_FragColor = vec4(vColor * (2.0 + vLife * 6.0) * a, a * clamp(vLife * 1.5, 0.0, 1.0));
}`

export function Fireworks({ launchAt }: { launchAt: MutableRefObject<((p?: THREE.Vector3) => void) | null> }) {
  const q = useQuality()
  const reduced = useStore((s) => s.reducedMotion)
  const signal = useStore((s) => s.fireworks)
  const POOL = Math.round(9000 * Math.max(0.3, q.particles))
  const sys = useMemo(() => {
    const pos = new Float32Array(POOL * 3)
    const vel = new Float32Array(POOL * 3)
    const col = new Float32Array(POOL * 3)
    const life = new Float32Array(POOL)
    const decay = new Float32Array(POOL)
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage))
    g.setAttribute('color', new THREE.BufferAttribute(col, 3))
    g.setAttribute('life', new THREE.BufferAttribute(life, 1).setUsage(THREE.DynamicDrawUsage))
    return { pos, vel, col, life, decay, g, cursor: 0, rockets: [] as { p: THREE.Vector3; v: THREE.Vector3; c: THREE.Color; fuse: number }[] }
  }, [POOL])
  const mat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: fwVert,
        fragmentShader: fwFrag,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        uniforms: { pixelRatio: { value: Math.min(devicePixelRatio, 2) } },
      }),
    [],
  )
  const flash = useRef<THREE.PointLight>(null!)
  const spawn = (p: THREE.Vector3, v: THREE.Vector3, c: THREE.Color, l: number, d: number) => {
    const i = sys.cursor
    sys.cursor = (sys.cursor + 1) % POOL
    sys.pos.set([p.x, p.y, p.z], i * 3)
    sys.vel.set([v.x, v.y, v.z], i * 3)
    sys.col.set([c.r, c.g, c.b], i * 3)
    sys.life[i] = l
    sys.decay[i] = d
  }
  const palette = ['#ff4d6d', '#ffd166', '#06d6a0', '#4cc9f0', '#f72585', '#ffffff', '#c77dff']
  const launch = (target?: THREE.Vector3) => {
    const p = new THREE.Vector3((Math.random() - 0.5) * 50, 0, -40 - Math.random() * 20)
    const apex = target ?? new THREE.Vector3(p.x + (Math.random() - 0.5) * 8, 26 + Math.random() * 12, p.z)
    const v = apex.clone().sub(p).normalize().multiplyScalar(28)
    sys.rockets.push({ p, v, c: new THREE.Color(palette[Math.floor(Math.random() * palette.length)]), fuse: apex.distanceTo(p) / 28 })
  }
  launchAt.current = launch
  useEffect(() => {
    if (signal) for (let i = 0; i < 4; i++) setTimeout(() => launch(), i * 220)
  }, [signal]) // eslint-disable-line react-hooks/exhaustive-deps
  const timer = useRef(1)
  const tmp = useMemo(() => new THREE.Vector3(), [])
  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.05)
    timer.current -= dt
    if (timer.current < 0) {
      launch()
      timer.current = reduced ? 9 : 3.5 + Math.random() * 4
    }
    let flashI = 0
    sys.rockets = sys.rockets.filter((r) => {
      r.fuse -= dt
      r.p.addScaledVector(r.v, dt)
      spawn(r.p, tmp.set((Math.random() - 0.5) * 0.6, -1, (Math.random() - 0.5) * 0.6), new THREE.Color('#ffcf8a'), 0.6, 1.8)
      if (r.fuse > 0) return true
      const n = Math.round(420 * Math.max(0.35, q.particles))
      const ring = Math.random() < 0.3
      for (let i = 0; i < n; i++) {
        const u = Math.random() * 2 - 1
        const th = Math.random() * Math.PI * 2
        const s = Math.sqrt(1 - u * u)
        const dir = ring ? tmp.set(Math.cos(th), Math.sin(th) * 0.15, Math.sin(th)) : tmp.set(s * Math.cos(th), u, s * Math.sin(th))
        const speed = (ring ? 9 : 5 + Math.random() * 5)
        const c = i % 7 === 0 ? new THREE.Color('#ffffff') : r.c
        spawn(r.p, dir.multiplyScalar(speed), c, 1, 0.45 + Math.random() * 0.25)
      }
      flash.current.position.copy(r.p)
      flash.current.color.copy(r.c)
      flashI = 400
      return false
    })
    for (let i = 0; i < POOL; i++) {
      if (sys.life[i] <= 0) continue
      const k = i * 3
      sys.vel[k + 1] -= 4.2 * dt
      sys.vel[k] *= 1 - 1.4 * dt
      sys.vel[k + 1] *= 1 - 1.4 * dt
      sys.vel[k + 2] *= 1 - 1.4 * dt
      sys.pos[k] += sys.vel[k] * dt
      sys.pos[k + 1] += sys.vel[k + 1] * dt
      sys.pos[k + 2] += sys.vel[k + 2] * dt
      sys.life[i] -= sys.decay[i] * dt
    }
    sys.g.attributes.position.needsUpdate = true
    sys.g.attributes.life.needsUpdate = true
    sys.g.attributes.color.needsUpdate = true
    flash.current.intensity = Math.max(flashI, flash.current.intensity * (1 - dt * 4))
  })
  return (
    <>
      <points geometry={sys.g} material={mat} frustumCulled={false} />
      <pointLight ref={flash} distance={80} decay={1.2} intensity={0} />
    </>
  )
}


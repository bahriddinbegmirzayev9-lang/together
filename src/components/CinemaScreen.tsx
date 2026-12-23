import { useFrame } from '@react-three/fiber'
import { easing } from 'maath'
import { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { RectAreaLightUniformsLib } from 'three/examples/jsm/lights/RectAreaLightUniformsLib.js'
import { canvasTexture } from '../engine/textures'
import { inRoom } from '../net/room'
import { player } from '../net/player'
import { useStore } from '../store'

RectAreaLightUniformsLib.init()

/* ----------------------------------------------------------------- Screen */

const screenFrag = /* glsl */ `
uniform float time; uniform sampler2D title; uniform sampler2D photo; uniform float ready; varying vec2 vUv;
float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233))) * 43758.5453); }
void main(){
  vec2 uv = vUv;
  // 2.39:1 scope crop of a 16:9 frame, with a slow Ken Burns push-in and drift
  float z = 1.0 + 0.06 * (0.5 - 0.5 * cos(time * 0.035));
  vec2 c = vec2(0.5 + 0.03 * sin(time * 0.021), 0.52);
  vec2 p = (vec2(uv.x, (uv.y - 0.5) * (16.0 / 9.0) / 2.35 + 0.5) - c) / z + c;
  vec3 col = texture2D(photo, p).rgb * ready;
  // fade in from black after each loop of the title card
  vec4 tt = texture2D(title, uv);
  float card = smoothstep(0.0, 4.0, time) * (1.0 - smoothstep(9.0, 12.0, time));
  col = mix(col, col * 0.55, card);
  col = mix(col, vec3(1.0, 0.97, 0.92), tt.a * card);
  col += (hash(uv * 900.0 + fract(time) * 50.0) - 0.5) * 0.035;
  gl_FragColor = vec4(col, 1.0);
}`

export function Screen({ SCREEN }: { SCREEN: { w: number; h: number; y: number; z: number } }) {
  const video = useStore((s) => s.cinemaVideo)
  const playing = useStore((s) => s.cinemaPlaying)
  const light = useRef<THREE.RectAreaLight>(null!)
  const spill = useRef(new THREE.Color('#ffb48a'))
  const title = useMemo(
    () =>
      canvasTexture(2048, 868, (ctx) => {
        ctx.clearRect(0, 0, 2048, 868)
        ctx.fillStyle = '#fff'
        ctx.textAlign = 'center'
        ctx.font = '300 150px "Fraunces Variable", Georgia, serif'
        ctx.fillText('TOGETHER', 1024, 470)
        ctx.font = '400 34px "Inter Variable", sans-serif'
        ctx.globalAlpha = 0.8
        ctx.fillText('T O N I G H T ’ S   S C R E E N I N G', 1024, 560)
      }),
    [],
  )
  const shader = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
        fragmentShader: screenFrag,
        uniforms: { time: { value: 0 }, title: { value: title }, photo: { value: null }, ready: { value: 0 } },
        toneMapped: false,
      }),
    [title],
  )
  useEffect(() => {
    new THREE.TextureLoader().load('/refs/ref_newyear_village.webp', (t) => {
      t.colorSpace = THREE.SRGBColorSpace
      t.anisotropy = 16
      shader.uniforms.photo.value = t
      shader.uniforms.ready.value = 1
    })
  }, [shader])
  const el = useMemo(() => {
    if (!video) return null
    const v = document.createElement('video')
    v.src = video
    v.loop = !inRoom() // shared rooms stop at the end together
    v.playsInline = true
    v.preload = 'auto'
    v.crossOrigin = 'anonymous'
    return v
  }, [video])
  useEffect(() => {
    player.el = el
    player.version++
    return () => {
      if (player.el === el) player.el = null
    }
  }, [el])
  const vtex = useMemo(() => {
    if (!el) return null
    const t = new THREE.VideoTexture(el)
    t.colorSpace = THREE.SRGBColorSpace
    return t
  }, [el])
  useEffect(() => {
    if (!el) return
    if (inRoom()) return // the room sync drives playback
    if (playing) el.play().catch(() => useStore.setState({ cinemaPlaying: false }))
    else el.pause()
  }, [el, playing])
  useEffect(() => () => el?.pause(), [el])
  // Sample the picture's average colour to tint the light spilling into the room.
  const sampler = useMemo(() => {
    const c = document.createElement('canvas')
    c.width = c.height = 4
    return c.getContext('2d', { willReadFrequently: true })!
  }, [])
  const frame = useRef(0)
  useFrame((s, dt) => {
    if (playing) shader.uniforms.time.value += dt
    const target = spill.current
    if (el && el.readyState >= 2 && frame.current++ % 6 === 0) {
      sampler.drawImage(el, 0, 0, 4, 4)
      const d = sampler.getImageData(0, 0, 4, 4).data
      let r = 0, g = 0, b = 0
      for (let i = 0; i < d.length; i += 4) {
        r += d[i]
        g += d[i + 1]
        b += d[i + 2]
      }
      target.setRGB(r / 4080, g / 4080, b / 4080, THREE.SRGBColorSpace)
    } else if (!el) {
      const t = s.clock.elapsedTime * 0.05
      target.setHSL(0.03 + Math.sin(t) * 0.05, 0.6, 0.6)
    }
    easing.dampC(light.current.color, target, 0.3, dt)
  })
  return (
    <group position={[0, SCREEN.y, SCREEN.z + 0.3]}>
      {/* masking frame */}
      <mesh position-z={-0.02}>
        <planeGeometry args={[SCREEN.w + 0.5, SCREEN.h + 0.5]} />
        <meshStandardMaterial color="#020202" roughness={1} />
      </mesh>
      <mesh material={vtex ? undefined : shader}>
        <planeGeometry args={[SCREEN.w, SCREEN.h]} />
        {vtex && <meshBasicMaterial map={vtex} toneMapped={false} />}
      </mesh>
      <rectAreaLight ref={light} width={SCREEN.w} height={SCREEN.h} intensity={14} position-z={0.05} rotation-y={0} />
    </group>
  )
}


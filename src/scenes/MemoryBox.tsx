import { Lightformer } from '@react-three/drei'
import { useFrame } from '@react-three/fiber'
import { easing } from 'maath'
import { useEffect, useMemo, useState } from 'react'
import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { Dust, Floor, StudioEnv, VolSpot, useShot } from '../components/Atmosphere'
import { ModelSlot } from '../engine/ModelSlot'
import { leather, parquet, plaster, repeatSet, wood } from '../engine/textures'
import { useQuality, useStore, type Memory } from '../store'

const SPACING = 4.2
const WALL_X = 3.4
const PW = 1.7
const PH = 1.25
const EYE = 1.72

const frameSlot = (i: number) => {
  const side = i % 2 === 0 ? -1 : 1
  const z = -Math.floor(i / 2) * SPACING - (side > 0 ? SPACING / 2 : 0)
  return { side, z }
}

/* ------------------------------------------------- Sample memories (art) */

type Painter = (ctx: CanvasRenderingContext2D, w: number, h: number) => void
const grad = (ctx: CanvasRenderingContext2D, h: number, stops: [number, string][]) => {
  const g = ctx.createLinearGradient(0, 0, 0, h)
  stops.forEach(([o, c]) => g.addColorStop(o, c))
  return g
}
const hills = (ctx: CanvasRenderingContext2D, w: number, h: number, y: number, amp: number, color: string, seed: number) => {
  ctx.fillStyle = color
  ctx.beginPath()
  ctx.moveTo(0, h)
  for (let x = 0; x <= w; x += 8) ctx.lineTo(x, y + Math.sin(x * 0.006 + seed) * amp + Math.sin(x * 0.017 + seed * 2) * amp * 0.4)
  ctx.lineTo(w, h)
  ctx.fill()
}

const PAINTINGS: { title: string; date: string; paint: Painter }[] = [
  {
    title: 'Sunset by the sea',
    date: 'June 2021',
    paint: (ctx, w, h) => {
      ctx.fillStyle = grad(ctx, h, [[0, '#2b1b4a'], [0.45, '#f08a5d'], [0.6, '#ffd39a'], [0.61, '#3a4f7a'], [1, '#111a33']])
      ctx.fillRect(0, 0, w, h)
      ctx.fillStyle = '#ffe2b0'
      ctx.beginPath()
      ctx.arc(w * 0.5, h * 0.58, h * 0.09, Math.PI, 0)
      ctx.fill()
      for (let i = 0; i < 40; i++) {
        ctx.globalAlpha = 0.5 - i / 90
        ctx.fillRect(w * 0.5 - (60 - i) * 2, h * 0.62 + i * 7, (60 - i) * 4, 2)
      }
      ctx.globalAlpha = 1
    },
  },
  {
    title: 'The mountain lake',
    date: 'August 2022',
    paint: (ctx, w, h) => {
      ctx.fillStyle = grad(ctx, h, [[0, '#8fb8de'], [0.55, '#e8f0f2'], [1, '#2c4a52']])
      ctx.fillRect(0, 0, w, h)
      ctx.fillStyle = '#5d6d7e'
      ctx.beginPath()
      ctx.moveTo(0, h * 0.6)
      ctx.lineTo(w * 0.25, h * 0.22)
      ctx.lineTo(w * 0.42, h * 0.45)
      ctx.lineTo(w * 0.6, h * 0.15)
      ctx.lineTo(w, h * 0.58)
      ctx.lineTo(w, h * 0.6)
      ctx.fill()
      ctx.fillStyle = '#fff'
      ctx.beginPath()
      ctx.moveTo(w * 0.6, h * 0.15)
      ctx.lineTo(w * 0.53, h * 0.26)
      ctx.lineTo(w * 0.66, h * 0.24)
      ctx.fill()
      hills(ctx, w, h, h * 0.6, 10, '#1f3b2f', 2)
      ctx.fillStyle = 'rgba(120,160,190,0.6)'
      ctx.fillRect(0, h * 0.68, w, h * 0.32)
    },
  },
  {
    title: 'City lights, first date',
    date: 'February 2020',
    paint: (ctx, w, h) => {
      ctx.fillStyle = grad(ctx, h, [[0, '#0b0f2a'], [0.7, '#3b2a5a'], [1, '#120a1a']])
      ctx.fillRect(0, 0, w, h)
      for (let i = 0; i < 26; i++) {
        const bw = 30 + ((i * 37) % 50)
        const bh = h * (0.25 + ((i * 53) % 40) / 100)
        const x = (i / 26) * w
        ctx.fillStyle = '#0a0a18'
        ctx.fillRect(x, h - bh, bw, bh)
        for (let k = 0; k < 30; k++) {
          ctx.fillStyle = (k * i) % 3 ? 'rgba(255,200,120,0.9)' : 'rgba(255,240,200,0.4)'
          ctx.fillRect(x + 4 + ((k * 7) % (bw - 8)), h - bh + 8 + Math.floor(k / 4) * 14, 3, 5)
        }
      }
    },
  },
  {
    title: 'Under the desert stars',
    date: 'October 2023',
    paint: (ctx, w, h) => {
      ctx.fillStyle = grad(ctx, h, [[0, '#050818'], [0.75, '#2a2050'], [1, '#c27a4a']])
      ctx.fillRect(0, 0, w, h)
      for (let i = 0; i < 500; i++) {
        ctx.fillStyle = `rgba(255,255,255,${Math.random() * 0.9})`
        ctx.fillRect(Math.random() * w, Math.random() * h * 0.75, 1.5, 1.5)
      }
      hills(ctx, w, h, h * 0.8, 24, '#3a2014', 5)
    },
  },
  {
    title: 'The forest path',
    date: 'May 2022',
    paint: (ctx, w, h) => {
      ctx.fillStyle = grad(ctx, h, [[0, '#d9e8b0'], [1, '#26401f']])
      ctx.fillRect(0, 0, w, h)
      for (let i = 0; i < 18; i++) {
        const x = (i / 18) * w + Math.sin(i) * 20
        ctx.fillStyle = `rgba(30,45,25,${0.4 + (i % 3) * 0.2})`
        ctx.fillRect(x, 0, 14 + (i % 4) * 6, h)
      }
      ctx.fillStyle = '#c9b48a'
      ctx.beginPath()
      ctx.moveTo(w * 0.47, h * 0.55)
      ctx.lineTo(w * 0.53, h * 0.55)
      ctx.lineTo(w * 0.8, h)
      ctx.lineTo(w * 0.2, h)
      ctx.fill()
    },
  },
  {
    title: 'Lanterns over the river',
    date: 'September 2024',
    paint: (ctx, w, h) => {
      ctx.fillStyle = grad(ctx, h, [[0, '#120c24'], [0.6, '#3a1f3a'], [1, '#0b0a14']])
      ctx.fillRect(0, 0, w, h)
      for (let i = 0; i < 60; i++) {
        const x = Math.random() * w
        const y = Math.random() * h * 0.8
        const r = 3 + Math.random() * 7
        const g = ctx.createRadialGradient(x, y, 0, x, y, r * 4)
        g.addColorStop(0, 'rgba(255,190,100,0.9)')
        g.addColorStop(1, 'rgba(255,120,60,0)')
        ctx.fillStyle = g
        ctx.fillRect(x - r * 4, y - r * 4, r * 8, r * 8)
      }
    },
  },
  {
    title: 'First snow together',
    date: 'December 2023',
    paint: (ctx, w, h) => {
      ctx.fillStyle = grad(ctx, h, [[0, '#9fb3c8'], [1, '#e9eef5']])
      ctx.fillRect(0, 0, w, h)
      hills(ctx, w, h, h * 0.7, 18, '#ffffff', 1)
      for (let i = 0; i < 8; i++) {
        const x = (i / 8) * w + 30
        ctx.fillStyle = '#2f4a3a'
        ctx.beginPath()
        ctx.moveTo(x, h * 0.4)
        ctx.lineTo(x - 30, h * 0.72)
        ctx.lineTo(x + 30, h * 0.72)
        ctx.fill()
      }
      for (let i = 0; i < 300; i++) {
        ctx.fillStyle = 'rgba(255,255,255,0.9)'
        ctx.beginPath()
        ctx.arc(Math.random() * w, Math.random() * h, Math.random() * 2.5, 0, Math.PI * 2)
        ctx.fill()
      }
    },
  },
  {
    title: 'Golden fields',
    date: 'July 2025',
    paint: (ctx, w, h) => {
      ctx.fillStyle = grad(ctx, h, [[0, '#f6c27a'], [0.5, '#fde2a7'], [0.51, '#d9a441'], [1, '#7a5a1a']])
      ctx.fillRect(0, 0, w, h)
      for (let i = 0; i < 800; i++) {
        const x = Math.random() * w
        const y = h * 0.5 + Math.random() * h * 0.5
        ctx.strokeStyle = `rgba(120,80,20,${Math.random() * 0.5})`
        ctx.beginPath()
        ctx.moveTo(x, y)
        ctx.lineTo(x + 2, y - 10 - (y - h * 0.5) * 0.05)
        ctx.stroke()
      }
    },
  },
]

function sampleMemories(): Memory[] {
  return PAINTINGS.map((p, i) => {
    const c = document.createElement('canvas')
    c.width = 1024
    c.height = 768
    const ctx = c.getContext('2d')!
    p.paint(ctx, 1024, 768)
    // painterly grain
    const img = ctx.getImageData(0, 0, 1024, 768)
    for (let k = 0; k < img.data.length; k += 4) {
      const n = (Math.random() - 0.5) * 14
      img.data[k] += n
      img.data[k + 1] += n
      img.data[k + 2] += n
    }
    ctx.putImageData(img, 0, 0)
    return { id: 's' + i, url: c.toDataURL('image/jpeg', 0.9), title: p.title, date: p.date + ' · sample' }
  })
}

/* --------------------------------------------------------------- Frames */

function usePhoto(url: string) {
  const [tex, setTex] = useState<THREE.Texture | null>(null)
  useEffect(() => {
    let alive = true
    new THREE.TextureLoader().load(url, (t) => {
      if (!alive) return
      t.colorSpace = THREE.SRGBColorSpace
      t.anisotropy = 8
      // cover-fit into the frame aspect
      const img = t.image as HTMLImageElement
      const ia = img.width / img.height
      const fa = PW / PH
      if (ia > fa) {
        t.repeat.set(fa / ia, 1)
        t.offset.set((1 - fa / ia) / 2, 0)
      } else {
        t.repeat.set(1, ia / fa)
        t.offset.set(0, (1 - ia / fa) / 2)
      }
      setTex(t)
    })
    return () => {
      alive = false
    }
  }, [url])
  return tex
}

function useFrameGeometry(detail: number) {
  return useMemo(() => {
    const ow = PW + 0.7
    const oh = PH + 0.7
    const outer = new THREE.Shape()
    outer.moveTo(-ow / 2, -oh / 2)
    outer.lineTo(ow / 2, -oh / 2)
    outer.lineTo(ow / 2, oh / 2)
    outer.lineTo(-ow / 2, oh / 2)
    const hole = new THREE.Path()
    const iw = PW + 0.36
    const ih = PH + 0.36
    hole.moveTo(-iw / 2, -ih / 2)
    hole.lineTo(-iw / 2, ih / 2)
    hole.lineTo(iw / 2, ih / 2)
    hole.lineTo(iw / 2, -ih / 2)
    outer.holes.push(hole)
    const frame = new THREE.ExtrudeGeometry(outer, {
      depth: 0.08,
      bevelEnabled: true,
      bevelThickness: 0.07,
      bevelSize: 0.07,
      bevelSegments: Math.round(8 * detail) + 2,
    })
    // ornament: sinuous relief along the moulding
    const p = frame.attributes.position
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i)
      const y = p.getY(i)
      const z = p.getZ(i)
      if (z > 0.1) p.setZ(i, z + Math.sin(x * 22) * Math.sin(y * 22) * 0.012 + Math.sin((x + y) * 40) * 0.006)
    }
    frame.computeVertexNormals()
    const lip = new RoundedBoxGeometry(PW + 0.4, PH + 0.4, 0.04, 2, 0.015)
    return { frame, lip }
  }, [detail])
}

function Frame({ memory, index, active }: { memory: Memory; index: number; active: boolean }) {
  const q = useQuality()
  const tex = usePhoto(memory.url)
  const { frame, lip } = useFrameGeometry(q.detail)
  const { side, z } = frameSlot(index)
  const set = useStore((s) => s.set)
  const [hover, setHover] = useState(false)
  const wash = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
        fragmentShader: `uniform float k; varying vec2 vUv; void main(){ vec2 p = vUv - vec2(0.5, 1.0); float a = exp(-pow(p.x*2.2,2.0)) * exp(-pow(p.y*1.4,2.0)); gl_FragColor = vec4(vec3(1.0,0.86,0.68) * a * k, 1.0); }`,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        uniforms: { k: { value: 0.4 } },
      }),
    [],
  )
  useFrame((_, dt) => easing.damp(wash.uniforms.k, 'value', active ? 0.12 : hover ? 0.6 : 0.4, 0.3, dt))
  return (
    <group position={[side * WALL_X, EYE + 0.05, z]} rotation-y={(-side * Math.PI) / 2}>
      <ModelSlot name="memory.frame">
        <mesh geometry={frame} position-z={-0.02} castShadow receiveShadow>
          <meshPhysicalMaterial color="#d2a24c" metalness={1} roughness={0.32} clearcoat={0.3} clearcoatRoughness={0.4} />
        </mesh>
        <mesh geometry={lip} position-z={0.05}>
          <meshPhysicalMaterial color="#8a6424" metalness={1} roughness={0.4} />
        </mesh>
      </ModelSlot>
      {/* passe-partout mat */}
      <mesh position-z={0.075}>
        <planeGeometry args={[PW + 0.34, PH + 0.34]} />
        <meshStandardMaterial color="#f3eee6" roughness={0.95} />
      </mesh>
      <mesh
        position-z={0.08}
        onPointerOver={(e) => {
          e.stopPropagation()
          setHover(true)
          document.body.style.cursor = 'pointer'
        }}
        onPointerOut={() => {
          setHover(false)
          document.body.style.cursor = ''
        }}
        onClick={(e) => {
          e.stopPropagation()
          set({ memoryIndex: index })
        }}
      >
        <planeGeometry args={[PW, PH]} />
        <meshStandardMaterial map={tex} color={tex ? '#ffffff' : '#222'} roughness={0.6} />
      </mesh>
      {/* glazing: catches reflections */}
      <mesh position-z={0.1}>
        <planeGeometry args={[PW + 0.34, PH + 0.34]} />
        <meshPhysicalMaterial color="#ffffff" transparent opacity={0.08} roughness={0.02} metalness={0} clearcoat={1} envMapIntensity={1.5} depthWrite={false} />
      </mesh>
      {/* picture light */}
      <group position={[0, PH / 2 + 0.55, 0.25]}>
        <mesh rotation-z={Math.PI / 2}>
          <cylinderGeometry args={[0.035, 0.035, 0.9, 24]} />
          <meshPhysicalMaterial color="#b58a3c" metalness={1} roughness={0.25} />
        </mesh>
        <mesh position={[0, -0.04, 0.01]}>
          <boxGeometry args={[0.8, 0.01, 0.03]} />
          <meshStandardMaterial color="#000" emissive="#ffe0b0" emissiveIntensity={4} toneMapped={false} />
        </mesh>
      </group>
      <mesh position={[0, 0.2, 0.03]} material={wash}>
        <planeGeometry args={[3.4, 2.6]} />
      </mesh>
    </group>
  )
}

function Hall({ length }: { length: number }) {
  const q = useQuality()
  const walls = useMemo(() => repeatSet(plaster(q.textureSize, '#3a2a26', 'gallery'), 6, 2), [q.textureSize])
  const floor = useMemo(() => repeatSet(parquet(q.textureSize, '#8a5a32', '#4a2a14'), 3, 8), [q.textureSize])
  const bench = useMemo(() => leather(q.textureSize, '#3a1d14'), [q.textureSize])
  const oak = useMemo(() => wood(q.textureSize, '#7a4a2a', '#3a1f0c', 'oak'), [q.textureSize])
  const zc = -length / 2 + 4
  return (
    <group>
      <group position-z={zc}>
        <Floor size={[WALL_X * 2, length + 10]} set={floor} mirror={0.35} roughness={0.45} blur={[300, 80]} />
      </group>
      {[-1, 1].map((s) => (
        <group key={s}>
          <mesh position={[s * (WALL_X + 0.02), 2.5, zc]} rotation-y={(-s * Math.PI) / 2} receiveShadow>
            <planeGeometry args={[length + 10, 5]} />
            <meshStandardMaterial map={walls.map} normalMap={walls.normalMap} roughnessMap={walls.roughnessMap} />
          </mesh>
          {/* dado rail + skirting */}
          <mesh position={[s * (WALL_X - 0.02), 0.08, zc]}>
            <boxGeometry args={[0.06, 0.16, length + 10]} />
            <meshPhysicalMaterial map={oak.map} clearcoat={0.6} />
          </mesh>
          <mesh position={[s * (WALL_X - 0.02), 0.95, zc]}>
            <boxGeometry args={[0.05, 0.05, length + 10]} />
            <meshPhysicalMaterial map={oak.map} clearcoat={0.6} />
          </mesh>
        </group>
      ))}
      <mesh position={[0, 5, zc]} rotation-x={Math.PI / 2}>
        <planeGeometry args={[WALL_X * 2, length + 10]} />
        <meshStandardMaterial color="#1a1412" roughness={1} />
      </mesh>
      {/* skylight strip */}
      <mesh position={[0, 4.98, zc]} rotation-x={Math.PI / 2}>
        <planeGeometry args={[0.8, length + 8]} />
        <meshStandardMaterial color="#000" emissive="#fff1dc" emissiveIntensity={1.4} toneMapped={false} />
      </mesh>
      <mesh position={[0, 2.5, -length - 1]} receiveShadow>
        <planeGeometry args={[WALL_X * 2, 5]} />
        <meshStandardMaterial map={walls.map} normalMap={walls.normalMap} />
      </mesh>
      {/* benches */}
      {[-SPACING * 0.75, -SPACING * 2.75].map((z) => (
        <group key={z} position={[0, 0, z]}>
          <mesh position-y={0.45} castShadow receiveShadow>
            <primitive object={new RoundedBoxGeometry(0.6, 0.14, 1.8, 3, 0.05)} attach="geometry" />
            <meshPhysicalMaterial map={bench.map} normalMap={bench.normalMap} roughnessMap={bench.roughnessMap} clearcoat={0.3} />
          </mesh>
          {[-0.75, 0.75].map((dz) => (
            <mesh key={dz} position={[0, 0.2, dz]} castShadow>
              <boxGeometry args={[0.5, 0.4, 0.06]} />
              <meshPhysicalMaterial map={oak.map} normalMap={oak.normalMap} clearcoat={0.8} />
            </mesh>
          ))}
        </group>
      ))}
    </group>
  )
}

export default function MemoryBox() {
  const memories = useStore((s) => s.memories)
  const index = useStore((s) => s.memoryIndex)
  useEffect(() => {
    if (!useStore.getState().memories.length) useStore.setState({ memories: sampleMemories(), memoryIndex: 0 })
  }, [])
  const cur = frameSlot(Math.min(index, Math.max(0, memories.length - 1)))
  const first = memories.length > 0
  useShot(
    {
      position: [-cur.side * 1.5, EYE, cur.z + 0.5],
      target: [cur.side * WALL_X, EYE + 0.02, cur.z],
      duration: 2.2,
      fov: 42,
      parallax: 0.5,
      focus: WALL_X + 1.5,
    },
    [index, first],
  )
  // establishing move on entry
  useEffect(() => {
    useStore.getState().setCamera({
      position: [-cur.side * 1.5, EYE, cur.z + 0.5],
      target: [cur.side * WALL_X, EYE, cur.z],
      from: { position: [0, 2.2, 9], target: [0, 1.8, -10] },
      duration: 3.4,
      fov: 42,
      parallax: 0.5,
      focus: WALL_X + 1.5,
    })
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  const length = Math.ceil(Math.max(memories.length, 8) / 2) * SPACING + SPACING
  return (
    <>
      <color attach="background" args={['#0d0908']} />
      <fog attach="fog" args={['#0d0908', 10, 30]} />
      <StudioEnv route="memory">
        <Lightformer form="rect" intensity={2} color="#fff1dc" position={[0, 5, -6]} scale={[1, 20, 1]} rotation-x={Math.PI / 2} />
        <Lightformer form="rect" intensity={0.6} color="#ffcf9a" position={[3, 2, 2]} scale={[2, 3, 1]} rotation-y={-Math.PI / 2} />
      </StudioEnv>
      <hemisphereLight args={['#ffe6c8', '#2a1a12', 0.25]} />
      <Hall length={length} />
      {memories.map((m, i) => (
        <Frame key={m.id} memory={m} index={i} active={i === index} />
      ))}
      <VolSpot
        position={[cur.side * (WALL_X - 1.6), 4.9, cur.z]}
        target={[cur.side * WALL_X, EYE, cur.z]}
        color="#ffe6c4"
        intensity={9}
        angle={0.42}
        penumbra={0.7}
        distance={8}
        castShadow
        opacity={0.1}
      />
      <Dust count={300} box={[6, 5, 30]} position={[0, 0, -12]} color="#ffe6c4" size={0.05} speed={0.25} />
    </>
  )
}

import { useTexture } from '@react-three/drei'
import { useEffect, useMemo, useRef, useState } from 'react'
import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { useShot } from '../components/Atmosphere'
import { Prop, RealPlace } from '../components/RealPlace'
import { useQuality, useStore, type Memory } from '../store'

/*
 * Memory Box — an exhibition set up in a photographed ballroom. Every memory hangs in a
 * scanned gilt frame on its own velvet-covered museum panel; the hall shows between them.
 */

const SPACING = 2.75
const PANEL = { w: 2.1, h: 2.55, d: 0.16 }
const EYE = 1.52
/** Two scanned frames; `w`/`h` is the picture opening after scaling. */
const FRAMES = {
  wide: { name: 'fancy_picture_frame_01', scale: 2.6, w: 0.545 * 2.6, h: 0.405 * 2.6, z: 0.013 * 2.6 },
  tall: { name: 'fancy_picture_frame_02', scale: 2.05, w: 0.405 * 2.05, h: 0.505 * 2.05, z: 0.016 * 2.05 },
} as const

const sample = (file: string, title: string): Memory => ({ id: 's-' + file, url: `/memories/${file}.webp`, title, date: 'Sample photo' })
const SAMPLES: Memory[] = [
  sample('the_sky_is_on_fire', 'The sky on fire'),
  sample('venice_sunset', 'Sunset in Venice'),
  sample('snowy_forest_path_01', 'First snow'),
  sample('lakeside_night', 'Stars over the lake'),
  sample('symmetrical_garden_02', 'The garden walk'),
  sample('old_hall', 'The old hall'),
  sample('kiara_1_dawn', 'Mountain dawn'),
  sample('lilienstein', 'Morning field'),
]

function usePhoto(url: string) {
  const [tex, setTex] = useState<THREE.Texture | null>(null)
  useEffect(() => {
    let alive = true
    let loaded: THREE.Texture | null = null
    new THREE.TextureLoader().load(url, (t) => {
      if (!alive) return t.dispose()
      t.colorSpace = THREE.SRGBColorSpace
      t.anisotropy = 16
      loaded = t
      setTex(t)
    })
    return () => {
      alive = false
      loaded?.dispose()
    }
  }, [url])
  return tex
}

function Exhibit({ memory, index, active }: { memory: Memory; index: number; active: boolean }) {
  const tex = usePhoto(memory.url)
  const set = useStore((s) => s.set)
  const velvet = useTexture({
    map: '/textures/velour_velvet/velour_velvet_diff.webp',
    normalMap: '/textures/velour_velvet/velour_velvet_nor.webp',
    roughnessMap: '/textures/velour_velvet/velour_velvet_rough.webp',
  })
  const walnut = useTexture({
    map: '/textures/black_walnut_veneer_01/black_walnut_veneer_01_diff.webp',
    normalMap: '/textures/black_walnut_veneer_01/black_walnut_veneer_01_nor.webp',
    roughnessMap: '/textures/black_walnut_veneer_01/black_walnut_veneer_01_rough.webp',
  })
  useMemo(() => {
    for (const [k, t] of [...Object.entries(velvet), ...Object.entries(walnut)]) {
      t.wrapS = t.wrapT = THREE.RepeatWrapping
      t.anisotropy = 16
      if (k === 'map') t.colorSpace = THREE.SRGBColorSpace
    }
  }, [velvet, walnut])
  const panel = useMemo(() => new RoundedBoxGeometry(PANEL.w, PANEL.h, PANEL.d, 3, 0.02), [])
  const base = useMemo(() => new RoundedBoxGeometry(PANEL.w + 0.1, 0.16, 0.42, 3, 0.015), [])
  const img = tex?.image as { width: number; height: number } | undefined
  const f = img && img.height > img.width ? FRAMES.tall : FRAMES.wide
  // cover-fit the photo into the opening
  const geo = useMemo(() => {
    const g = new THREE.PlaneGeometry(f.w, f.h)
    if (img) {
      const ia = img.width / img.height
      const fa = f.w / f.h
      const sx = ia > fa ? fa / ia : 1
      const sy = ia > fa ? 1 : ia / fa
      const uv = g.attributes.uv
      for (let i = 0; i < uv.count; i++) uv.setXY(i, 0.5 + (uv.getX(i) - 0.5) * sx, 0.5 + (uv.getY(i) - 0.5) * sy)
    }
    return g
  }, [f, img])
  const spot = useRef<THREE.SpotLight>(null!)
  const q = useQuality()
  useEffect(() => {
    if (!active) return
    const s = spot.current
    s.target.position.set(index * SPACING, EYE - 0.1, 0)
    s.target.updateMatrixWorld()
  }, [active, index])
  return (
    <group position={[index * SPACING, 0, 0]} rotation-y={0}>
      <mesh geometry={panel} position={[0, PANEL.h / 2 + 0.14, -PANEL.d / 2]} castShadow receiveShadow>
        <meshPhysicalMaterial {...velvet} color="#6b1626" roughness={1} sheen={0.7} sheenRoughness={0.5} sheenColor="#d8697c" />
      </mesh>
      <mesh geometry={base} position={[0, 0.08, -PANEL.d / 2]} castShadow receiveShadow>
        <meshPhysicalMaterial {...walnut} color="#a8683f" clearcoat={0.6} clearcoatRoughness={0.25} />
      </mesh>
      <Prop
        key={f.name}
        name={f.name}
        position={[0, EYE, 0.005]}
        scale={f.scale}
        adjust={(m, mesh) => {
          if (m.name.includes('canvas')) mesh.visible = false
        }}
      />
      <mesh
        geometry={geo}
        position={[0, EYE, f.z + 0.006]}
        onPointerOver={(e) => {
          e.stopPropagation()
          document.body.style.cursor = 'pointer'
        }}
        onPointerOut={() => (document.body.style.cursor = '')}
        onClick={(e) => {
          e.stopPropagation()
          set({ memoryIndex: index })
        }}
      >
        <meshPhysicalMaterial key={tex ? 'photo' : 'empty'} map={tex} color={tex ? '#ffffff' : '#2a2522'} roughness={0.45} clearcoat={0.35} clearcoatRoughness={0.15} />
      </mesh>
      {active && (
        <spotLight
          ref={spot}
          position={[0, 3.3, 1.7]}
          angle={0.52}
          penumbra={0.9}
          intensity={16}
          distance={6}
          decay={1.8}
          color="#ffe9cc"
          castShadow={q.shadows}
          shadow-mapSize={[1024, 1024]}
          shadow-bias={-0.0004}
          shadow-normalBias={0.02}
        />
      )}
    </group>
  )
}

function Plinth({ position }: { position: [number, number, number] }) {
  const walnut = useTexture({
    map: '/textures/black_walnut_veneer_01/black_walnut_veneer_01_diff.webp',
    normalMap: '/textures/black_walnut_veneer_01/black_walnut_veneer_01_nor.webp',
    roughnessMap: '/textures/black_walnut_veneer_01/black_walnut_veneer_01_rough.webp',
  })
  const body = useMemo(() => new RoundedBoxGeometry(0.34, 1, 0.34, 3, 0.008), [])
  return (
    <group position={position}>
      <mesh geometry={body} position-y={0.5} castShadow receiveShadow>
        <meshPhysicalMaterial {...walnut} color="#a8683f" clearcoat={0.6} clearcoatRoughness={0.25} />
      </mesh>
      <Prop name="marble_bust_01" center position={[0, 1, 0]} rotation-y={-0.35} scale={1.05} />
    </group>
  )
}

export default function MemoryBox() {
  const memories = useStore((s) => s.memories)
  const index = useStore((s) => s.memoryIndex)
  useEffect(() => {
    if (!useStore.getState().memories.length) useStore.setState({ memories: SAMPLES, memoryIndex: 0 })
  }, [])
  const x = Math.min(index, Math.max(0, memories.length - 1)) * SPACING
  const entered = useRef(false)
  useShot(
    {
      position: [x + 0.55, 1.56, 3.05],
      target: [x + 0.12, 1.42, 0],
      from: entered.current ? undefined : { position: [x + 3.4, 2, 6], target: [x + 0.8, 1.5, 0] },
      duration: entered.current ? 1.9 : 3.6,
      fov: 44,
      parallax: 0.45,
      focus: 3.05,
    },
    [x],
  )
  useEffect(() => void (entered.current = true), [])
  return (
    <>
      {/* the hall travels with the visitor, so the photo is always seen from where it was taken */}
      <group position={[x, 0, 2.2]}>
        <RealPlace name="ballroom" face={0.62} height={1.6} radius={11} light={0.62} shadow={0.5} tint="#e6ddd2" />
      </group>
      {memories.map((m, i) =>
        Math.abs(i - index) <= 3 ? <Exhibit key={m.id} memory={m} index={i} active={i === index} /> : null,
      )}
      <Plinth position={[x + SPACING / 2, 0, -0.45]} />
    </>
  )
}

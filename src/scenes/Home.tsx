import { Html, useTexture } from '@react-three/drei'
import { useFrame } from '@react-three/fiber'
import { easing } from 'maath'
import { useMemo, useRef, useState } from 'react'
import * as THREE from 'three'
import { useShot } from '../components/Atmosphere'
import { CandleLight, Prop, RealPlace, glowingFlame } from '../components/RealPlace'
import { MODULES, prefetchScene } from '../engine/scenes'
import { useQuality, useStore } from '../store'

/*
 * The hall — a photographed frescoed hall. Six scanned gilt frames stand in an arc; each
 * holds a picture of the space it opens.
 */

const SCALE = 3
const W = 0.545 * SCALE
const H = 0.405 * SCALE
const FRAME_H = 0.46 * SCALE
const RADIUS = 6

function Doorway({ id, title, tagline, angle }: (typeof MODULES)[number] & { angle: number }) {
  const navigate = useStore((s) => s.navigate)
  const [hover, setHover] = useState(false)
  const picture = useTexture(`/previews/${id}.webp`)
  const mat = useRef<THREE.MeshStandardMaterial>(null!)
  const group = useRef<THREE.Group>(null!)
  useMemo(() => {
    picture.colorSpace = THREE.SRGBColorSpace
    picture.anisotropy = 16
  }, [picture])
  useFrame((_, dt) => {
    easing.damp(mat.current, 'emissiveIntensity', hover ? 0.95 : 0.5, 0.25, dt)
    easing.damp(group.current.position, 'z', hover ? 0.28 : 0, 0.3, dt)
  })
  return (
    <group position={[Math.sin(angle) * RADIUS, 0, 1.6 - Math.cos(angle) * RADIUS]} rotation-y={-angle}>
      <group ref={group}>
        <group position-y={FRAME_H / 2 + 0.01} rotation-x={-0.07}>
          <Prop
            name="fancy_picture_frame_01"
            scale={[SCALE, SCALE, SCALE * 1.6]}
            adjust={(m, mesh) => {
              if (m.name.includes('canvas')) mesh.visible = false
            }}
          />
          <mesh
            position-z={0.085}
            onPointerOver={(e) => {
              e.stopPropagation()
              setHover(true)
              prefetchScene(id)
              document.body.style.cursor = 'pointer'
            }}
            onPointerOut={() => {
              setHover(false)
              document.body.style.cursor = ''
            }}
            onClick={(e) => {
              e.stopPropagation()
              document.body.style.cursor = ''
              navigate(id)
            }}
          >
            <planeGeometry args={[W, H]} />
            <meshStandardMaterial ref={mat} map={picture} color="#777" emissive="#ffffff" emissiveMap={picture} emissiveIntensity={0.5} roughness={0.55} />
          </mesh>
        </group>
        <Html position={[0, FRAME_H + 0.2, 0]} center zIndexRange={[1, 0]} style={{ pointerEvents: 'none' }}>
          <div className={'portal-label' + (hover ? ' is-hover' : '')}>
            <span className="portal-title">{title}</span>
            <span className="portal-tag">{tagline}</span>
          </div>
        </Html>
      </group>
    </group>
  )
}

export default function Home() {
  const q = useQuality()
  useShot({
    position: [0, 1.65, 4.9],
    target: [0, 1.25, -3],
    from: { position: [0, 2.6, 7.5], target: [0, 2.2, -3] },
    duration: 3.8,
    fov: 50,
    fit: 'fov',
    parallax: 0.9,
    focus: 8,
  })
  const step = 0.335
  return (
    <>
      <RealPlace name="old_hall" face={0.25} height={1.7} radius={15} tint="#b3a595" light={0.6} shadow={0.55} />
      <directionalLight
        key={q.shadowMapSize}
        position={[3.5, 6, 3]}
        color="#ffe3bd"
        intensity={1.1}
        castShadow={q.shadows}
        shadow-mapSize={[q.shadowMapSize, q.shadowMapSize]}
        shadow-camera-left={-7}
        shadow-camera-right={7}
        shadow-camera-top={6}
        shadow-camera-bottom={-6}
        shadow-bias={-0.0004}
        shadow-normalBias={0.02}
        shadow-radius={5}
      />
      {MODULES.map((m, i) => (
        <Doorway key={m.id} {...m} angle={(i - (MODULES.length - 1) / 2) * step} />
      ))}
      {[-1, 1].map((s) => (
        <group key={s}>
          <Prop name="brass_candleholders" node="brass_candleholder_03" center position={[s * 1.15, 0, -2.2]} scale={1.05} adjust={glowingFlame} />
          <CandleLight position={[s * 1.15, 1, -2.1]} intensity={1.1} distance={4} />
        </group>
      ))}
    </>
  )
}

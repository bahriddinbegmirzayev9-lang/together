import { useFrame } from '@react-three/fiber'
import { easing } from 'maath'
import { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { VolSpot, useShot } from '../components/Atmosphere'
import { MirrorBall } from '../components/Emblems'
import { Prop, RealPlace } from '../components/RealPlace'
import { useQuality, useStore, type PartyTheme } from '../store'

/*
 * Party Rooms — a photographed dance hall with the house lights down. Seating, drinks and
 * the boombox are scanned props; beams, mirror ball and confetti follow the theme.
 */

const PALETTES: Record<PartyTheme, { lights: string[]; tint: string }> = {
  neon: { lights: ['#ff2bd6', '#2bb9ff', '#8a2bff', '#2bffb1'], tint: '#6b58a6' },
  sunset: { lights: ['#ff6b3d', '#ffb347', '#ff3d77', '#ffd36b'], tint: '#a05f50' },
  ice: { lights: ['#7fe7ff', '#b8f3ff', '#4a7dff', '#ffffff'], tint: '#5d80ad' },
  gold: { lights: ['#ffd36b', '#ffb347', '#fff1c1', '#ff9a3d'], tint: '#a8824f' },
}
const ROOM = { h: 4.4 }
const BALL = new THREE.Vector3(0, 3.15, -2.6)

/** Light flecks the mirror ball throws across the floor. */
function Flecks({ colors }: { colors: string[] }) {
  const q = useQuality()
  const reduced = useStore((s) => s.reducedMotion)
  const n = Math.round(240 * Math.max(0.3, q.particles))
  const ref = useRef<THREE.InstancedMesh>(null!)
  const rays = useMemo(() => Array.from({ length: n }, (_, i) => ({ a: i * 2.39996, r: 0.6 + Math.sqrt((i + 0.5) / n) * 6.5 })), [n])
  const geo = useMemo(() => new THREE.CircleGeometry(0.05, 16).rotateX(-Math.PI / 2), [])
  const o = useMemo(() => new THREE.Object3D(), [])
  const c = useMemo(() => new THREE.Color(), [])
  useEffect(() => {
    rays.forEach((_, i) => ref.current.setColorAt(i, c.set(colors[i % colors.length])))
    ref.current.instanceColor!.needsUpdate = true
  }, [colors, rays, c])
  useFrame(({ clock }) => {
    const spin = clock.elapsedTime * (reduced ? 0.03 : 0.25)
    rays.forEach(({ a, r }, i) => {
      o.position.set(BALL.x + Math.cos(a + spin) * r, 0.012, BALL.z + Math.sin(a + spin) * r)
      o.rotation.y = -(a + spin)
      o.scale.set(0.8 + r * 0.32, 1, 0.8 + r * 0.1) // stretched by the grazing angle
      o.updateMatrix()
      ref.current.setMatrixAt(i, o.matrix)
    })
    ref.current.instanceMatrix.needsUpdate = true
  })
  return (
    <instancedMesh ref={ref} args={[geo, undefined, n]} frustumCulled={false}>
      <meshBasicMaterial transparent opacity={0.4} blending={THREE.AdditiveBlending} depthWrite={false} />
    </instancedMesh>
  )
}

/* ------------------------------------------------------------- Beams */

function Beam({ index, color }: { index: number; color: string }) {
  const corner = useMemo<[number, number, number]>(() => [index % 2 ? 4.6 : -4.6, ROOM.h, index < 2 ? -5.5 : -1.5], [index])
  const target = useRef<[number, number, number]>([0, 0, 0])
  const holder = useRef<THREE.Group>(null!)
  const reduced = useStore((s) => s.reducedMotion)
  useFrame((s) => {
    const t = s.clock.elapsedTime * (reduced ? 0.15 : 0.6) + index * 1.7
    target.current = [Math.sin(t) * 3, 0, -2 + Math.cos(t * 1.3) * 2]
    const spot = holder.current.children.find((c) => (c as THREE.SpotLight).isSpotLight) as THREE.SpotLight | undefined
    if (spot) {
      spot.target.position.set(...target.current)
      spot.target.updateMatrixWorld()
      spot.color.set(color)
    }
  })
  return (
    <group ref={holder}>
      <VolSpot position={corner} target={[0, 0, -1]} color={color} intensity={90} angle={0.11} penumbra={0.5} distance={13} opacity={0.08} radiusTop={0.06} />
    </group>
  )
}

/* -------------------------------------------------------------- Confetti */

function Confetti({ palette }: { palette: string[] }) {
  const q = useQuality()
  const signal = useStore((s) => s.confetti)
  const n = Math.round(900 * Math.max(0.3, q.particles))
  const ref = useRef<THREE.InstancedMesh>(null!)
  const geo = useMemo(() => new THREE.PlaneGeometry(0.06, 0.1), [])
  const parts = useMemo(
    () => Array.from({ length: n }, () => ({ p: new THREE.Vector3(0, -10, 0), v: new THREE.Vector3(), r: new THREE.Vector3(), w: Math.random() * 10 })),
    [n],
  )
  const o = useMemo(() => new THREE.Object3D(), [])
  useEffect(() => {
    if (!signal) return
    const c = new THREE.Color()
    parts.forEach((pt, i) => {
      pt.p.set((Math.random() - 0.5) * 2, ROOM.h - 0.4, -1 + (Math.random() - 0.5) * 2)
      pt.v.set((Math.random() - 0.5) * 7, Math.random() * 2, (Math.random() - 0.5) * 7)
      pt.r.set(Math.random() * 6, Math.random() * 6, Math.random() * 6)
      ref.current.setColorAt(i, c.set(palette[i % palette.length]))
    })
    ref.current.instanceColor!.needsUpdate = true
  }, [signal]) // eslint-disable-line react-hooks/exhaustive-deps
  useFrame((s, raw) => {
    const dt = Math.min(raw, 0.05)
    const t = s.clock.elapsedTime
    ref.current.visible = signal > 0
    if (!signal) return
    parts.forEach((pt, i) => {
      if (pt.p.y > 0.02) {
        pt.v.y -= 2.2 * dt
        pt.v.multiplyScalar(1 - 1.8 * dt)
        pt.v.y = Math.max(pt.v.y, -1.1)
        pt.p.addScaledVector(pt.v, dt)
        pt.p.x += Math.sin(t * 3 + pt.w) * 0.01
      } else pt.p.y = Math.max(pt.p.y, 0.09)
      o.position.copy(pt.p)
      const flying = pt.p.y > 0.1
      o.rotation.set(flying ? t * pt.r.x : -Math.PI / 2, flying ? t * pt.r.y : pt.w, flying ? t * pt.r.z : 0)
      o.updateMatrix()
      ref.current.setMatrixAt(i, o.matrix)
    })
    ref.current.instanceMatrix.needsUpdate = true
  })
  return (
    <instancedMesh
      ref={(m) => {
        if (!m) return
        ref.current = m
        if (!m.instanceColor) {
          const c = new THREE.Color('#fff')
          for (let i = 0; i < n; i++) m.setColorAt(i, c)
        }
      }}
      args={[geo, undefined, n]}
      frustumCulled={false}
      castShadow
    >
      <meshPhysicalMaterial side={THREE.DoubleSide} metalness={0.7} roughness={0.25} iridescence={0.5} />
    </instancedMesh>
  )
}

/* ----------------------------------------------------------------- Scene */

export default function PartyRooms() {
  const theme = useStore((s) => s.partyTheme)
  const beams = useStore((s) => s.partyBeams)
  const { lights, tint } = PALETTES[theme]
  useShot({
    position: [0.5, 1.5, 3.1],
    target: [0, 1.25, -2],
    from: { position: [2.4, 2.6, 5.4], target: [0, 1.8, -2.5] },
    duration: 3.6,
    fov: 48,
    parallax: 0.5,
    focus: 3.4,
  })
  const wash = useRef<THREE.PointLight>(null!)
  useFrame(({ clock }, dt) => easing.dampC(wash.current.color, lights[Math.floor(clock.elapsedTime / 2.5) % lights.length], 0.5, dt))
  return (
    <>
      <RealPlace name="dancing_hall" face={0.12} height={1.55} radius={13} tint={tint} light={0.4} shadow={0.6} />
      <group position={BALL}>
        <mesh position-y={1.1}>
          <cylinderGeometry args={[0.008, 0.008, 1.6]} />
          <meshStandardMaterial color="#555" metalness={1} roughness={0.4} />
        </mesh>
        <MirrorBall radius={0.42} spin={0.25} />
      </group>
      <VolSpot position={[1.6, 4.3, 0.6]} target={[BALL.x, BALL.y, BALL.z]} color="#ffffff" intensity={22} angle={0.13} distance={6} opacity={0.1} radiusTop={0.04} />
      <Flecks colors={lights} />
      <pointLight ref={wash} position={[0, 2.3, 0.6]} intensity={5} distance={9} decay={1.7} />
      <pointLight position={[-3.2, 1.6, 0.4]} color={lights[0]} intensity={9} distance={7} decay={2} />
      <pointLight position={[3.2, 1.6, 0.4]} color={lights[1]} intensity={9} distance={7} decay={2} />
      <VolSpot position={[0, 4.2, 1]} target={[0, 0, -0.8]} color="#ffe6cf" intensity={34} angle={0.6} penumbra={1} distance={7} castShadow opacity={0.02} />
      {beams && lights.map((c, i) => <Beam key={i} index={i} color={c} />)}
      <Prop name="sofa_02" position={[-1.75, 0, -0.75]} rotation-y={0.85} />
      <Prop name="sofa_02" position={[1.75, 0, -0.8]} rotation-y={-0.85} />
      <Prop name="modern_coffee_table_01" position={[0, 0, -0.55]} rotation-y={Math.PI / 2} />
      <Prop name="boombox" position={[-0.26, 0.39, -0.62]} rotation-y={0.16} scale={0.75} />
      <Prop name="wine_bottles_01" node="wine_bottles_01_champagne" center position={[0.2, 0.39, -0.62]} />
      <Prop name="wine_bottles_01" node="wine_bottles_01_alsace" center position={[0.31, 0.39, -0.68]} />
      <Prop name="brass_goblets" node="brass_goblet_02" center position={[0.36, 0.39, -0.46]} scale={0.6} />
      <Prop name="brass_goblets" node="brass_goblet_03" center position={[0.5, 0.39, -0.56]} scale={0.6} />
      <Prop name="potted_plant_02" position={[-2.9, 0, -1.6]} />
      <Prop name="potted_plant_02" position={[2.95, 0, -1.65]} rotation-y={2} />
      <Confetti palette={lights} />
    </>
  )
}

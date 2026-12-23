import { useFrame } from '@react-three/fiber'
import { useMemo, useRef } from 'react'
import * as THREE from 'three'
import { useShot } from '../components/Atmosphere'
import { CandleLight, Prop, RealPlace, glowingFlame } from '../components/RealPlace'
import { useQuality, useStore, type CouplesTheme } from '../store'

/*
 * Couples — a candle-lit table for two in a real photographed place. Each theme is a
 * different location; furniture, candelabra, goblets and wine are scanned props.
 */

const PLACES: Record<CouplesTheme, { name: string; face: number; height: number; tint: string; light: number; sun: string; sunI: number; candle: number }> = {
  rose: { name: 'the_sky_is_on_fire', face: 0.667, height: 1.7, tint: '#fff4f0', light: 1.05, sun: '#ff9a6b', sunI: 1.1, candle: 1.5 },
  moonlit: { name: 'lakeside_night', face: 0.4, height: 1.7, tint: '#c3c9e6', light: 0.5, sun: '#9fb6ff', sunI: 0.35, candle: 2.2 },
  golden: { name: 'venice_sunset', face: 0.585, height: 1.7, tint: '#ffffff', light: 0.85, sun: '#ffc07a', sunI: 1.5, candle: 1.1 },
}
const TOP = 0.76

/** Rose petals: cupped, instanced, drifting down slowly; the rest already lie on the ground. */
function Petals() {
  const q = useQuality()
  const reduced = useStore((s) => s.reducedMotion)
  const ref = useRef<THREE.InstancedMesh>(null!)
  const n = Math.round(170 * Math.max(0.35, q.particles))
  const geo = useMemo(() => {
    const g = new THREE.PlaneGeometry(0.036, 0.042, 6, 6)
    const p = g.attributes.position
    for (let i = 0; i < p.count; i++) {
      const u = p.getX(i) / 0.018
      const v = p.getY(i) / 0.021
      const w = Math.sqrt(Math.max(0, 1 - Math.pow(Math.abs(v), 2.6))) * (0.78 + 0.22 * v)
      p.setXYZ(i, u * 0.018 * w, p.getY(i), (u * u + v * v * 0.6) * 0.007)
    }
    g.computeVertexNormals()
    return g
  }, [])
  const petals = useMemo(
    () =>
      Array.from({ length: n }, (_, i) => {
        const a = Math.random() * Math.PI * 2
        const r = 0.9 + Math.sqrt(Math.random()) * 2.6
        return { x: Math.cos(a) * r, z: Math.sin(a) * r - 0.3, y: Math.random() * 3, falls: i % 5 === 0, s: 0.8 + Math.random() * 0.6, k: Math.random() * 10, yaw: a * 3 }
      }),
    [n],
  )
  const o = useMemo(() => new THREE.Object3D(), [])
  useFrame(({ clock }, dt) => {
    const t = clock.elapsedTime
    petals.forEach((p, i) => {
      if (p.falls && !reduced) {
        p.y -= Math.min(dt, 0.05) * 0.24
        if (p.y < 0.01) p.y = 3
        o.position.set(p.x + Math.sin(t * 0.9 + p.k) * 0.16, p.y, p.z + Math.cos(t * 0.7 + p.k) * 0.12)
        o.rotation.set(t * 0.9 + p.k, p.yaw, Math.sin(t + p.k))
      } else {
        o.position.set(p.x, 0.008, p.z)
        o.rotation.set(-Math.PI / 2 + Math.sin(p.k) * 0.2, 0, p.yaw)
      }
      o.scale.setScalar(p.s)
      o.updateMatrix()
      ref.current.setMatrixAt(i, o.matrix)
    })
    ref.current.instanceMatrix.needsUpdate = true
  })
  return (
    <instancedMesh ref={ref} args={[geo, undefined, n]} frustumCulled={false} castShadow>
      <meshPhysicalMaterial color="#8f0f22" side={THREE.DoubleSide} roughness={0.6} sheen={0.8} sheenColor="#ff8fa0" sheenRoughness={0.5} />
    </instancedMesh>
  )
}

export default function Couples() {
  const q = useQuality()
  const theme = useStore((s) => s.couplesTheme)
  const p = PLACES[theme]
  useShot({
    position: [0.35, 1.5, 3.3],
    target: [0, 1.02, 0],
    from: { position: [2.6, 2.1, 5.4], target: [0, 1.1, -0.5] },
    duration: 3.8,
    fov: 40,
    parallax: 0.45,
    focus: 3.3,
  })
  return (
    <>
      <RealPlace key={p.name} name={p.name} face={p.face} height={p.height} radius={16} tint={p.tint} light={p.light} shadow={0.45} />
      <directionalLight
        key={q.shadowMapSize}
        position={[1.6, 2.4, -5]}
        color={p.sun}
        intensity={p.sunI}
        castShadow={q.shadows}
        shadow-mapSize={[q.shadowMapSize, q.shadowMapSize]}
        shadow-camera-left={-4}
        shadow-camera-right={4}
        shadow-camera-top={4}
        shadow-camera-bottom={-4}
        shadow-bias={-0.0004}
        shadow-normalBias={0.02}
        shadow-radius={5}
      />
      <Prop name="round_wooden_table_01" scale={[0.82, TOP, 0.82]} />
      <Prop name="ArmChair_01" position={[-1.12, 0, 0.05]} rotation-y={Math.PI / 2 - 0.25} />
      <Prop name="ArmChair_01" position={[1.12, 0, 0.05]} rotation-y={-Math.PI / 2 + 0.25} />
      <Prop name="brass_candleholders" node="brass_candleholder_03" center position={[0, TOP, -0.12]} scale={0.8} adjust={glowingFlame} />
      <CandleLight position={[0, TOP + 0.72, -0.1]} intensity={p.candle} shadow />
      <Prop name="brass_goblets" node="brass_goblet_01" center position={[-0.32, TOP, 0.12]} scale={0.72} />
      <Prop name="brass_goblets" node="brass_goblet_03" center position={[0.32, TOP, 0.14]} scale={0.72} />
      <Prop name="wine_bottles_01" node="wine_bottles_01_champagne" center position={[0.2, TOP, -0.24]} rotation-y={0.4} />
      <Prop name="potted_plant_01" position={[-2.15, 0, -0.75]} />
      <Prop name="potted_plant_01" position={[2.2, 0, -0.8]} rotation-y={2.2} scale={0.92} />
      <Petals />
    </>
  )
}

import { Lightformer } from '@react-three/drei'
import { useFrame } from '@react-three/fiber'
import { easing } from 'maath'
import { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { Dust, StudioEnv, VolSpot, useShot } from '../components/Atmosphere'
import { MirrorBall } from '../components/Emblems'
import { ModelSlot } from '../engine/ModelSlot'
import { fabric, plaster, repeatSet, wood } from '../engine/textures'
import { useQuality, useStore, type PartyTheme } from '../store'

const PALETTES: Record<PartyTheme, string[]> = {
  neon: ['#ff2bd6', '#2bd9ff', '#8a2bff', '#2bffb1'],
  sunset: ['#ff6b3d', '#ffb347', '#ff3d77', '#ffd36b'],
  ice: ['#7fe7ff', '#b8f3ff', '#4a7dff', '#ffffff'],
  gold: ['#ffd36b', '#ffb347', '#fff1c1', '#ff9a3d'],
}
const ROOM = { w: 16, d: 14, h: 6 }
const BALL = new THREE.Vector3(0, 4.4, -1)

/* ------------------------------------------------------------ Dance floor */

function DanceFloor({ palette }: { palette: string[] }) {
  const N = 10
  const ref = useRef<THREE.InstancedMesh>(null!)
  const glow = useRef<THREE.InstancedMesh>(null!)
  const plane = useMemo(() => new THREE.PlaneGeometry(0.5, 0.5).rotateX(-Math.PI / 2), [])
  const cols = useMemo(() => palette.map((c) => new THREE.Color(c)), [palette])
  const tmp = useMemo(() => new THREE.Color(), [])
  const geo = useMemo(() => new RoundedBoxGeometry(0.58, 0.08, 0.58, 2, 0.02), [])
  const reduced = useStore((s) => s.reducedMotion)
  useEffect(() => {
    const o = new THREE.Object3D()
    for (let i = 0; i < N * N; i++) {
      o.position.set((i % N) * 0.6 - (N - 1) * 0.3, 0.04, Math.floor(i / N) * 0.6 - (N - 1) * 0.3)
      o.updateMatrix()
      ref.current.setMatrixAt(i, o.matrix)
      ref.current.setColorAt(i, cols[0])
      o.position.y = 0.085
      o.updateMatrix()
      glow.current.setMatrixAt(i, o.matrix)
      glow.current.setColorAt(i, cols[0])
    }
    ref.current.instanceMatrix.needsUpdate = true
    glow.current.instanceMatrix.needsUpdate = true
    ref.current.computeBoundingSphere()
  }, [cols])
  useFrame((s) => {
    const t = s.clock.elapsedTime * (reduced ? 0.2 : 1)
    for (let i = 0; i < N * N; i++) {
      const x = (i % N) - N / 2
      const z = Math.floor(i / N) - N / 2
      const wave = Math.sin(Math.hypot(x, z) * 0.9 - t * 3)
      const pick = Math.floor((x + z + 40 + Math.floor(t * 1.5)) % cols.length)
      const k = Math.max(0, wave) * 2.4 + 0.15
      tmp.copy(cols[(pick + cols.length) % cols.length]).multiplyScalar(k)
      ref.current.setColorAt(i, tmp)
      glow.current.setColorAt(i, tmp.multiplyScalar(0.8))
    }
    ref.current.instanceColor!.needsUpdate = true
    glow.current.instanceColor!.needsUpdate = true
  })
  return (
    <group position={[0, 0, -1]}>
      <instancedMesh ref={ref} args={[geo, undefined, N * N]} receiveShadow>
        <meshPhysicalMaterial color="#ffffff" roughness={0.15} clearcoat={1} />
      </instancedMesh>
      <instancedMesh ref={glow} args={[plane, undefined, N * N]} frustumCulled={false}>
        <meshBasicMaterial toneMapped={false} transparent opacity={0.85} blending={THREE.AdditiveBlending} depthWrite={false} />
      </instancedMesh>
    </group>
  )
}

/* ---------------------------------------------- Mirror-ball light flecks */

function Flecks({ palette }: { palette: string[] }) {
  const q = useQuality()
  const n = Math.round(160 * Math.max(0.3, q.particles))
  const ref = useRef<THREE.InstancedMesh>(null!)
  const dirs = useMemo(
    () =>
      Array.from({ length: n }, () => {
        const u = Math.random() * 1.6 - 0.9
        const th = Math.random() * Math.PI * 2
        const s = Math.sqrt(1 - u * u)
        return new THREE.Vector3(s * Math.cos(th), u, s * Math.sin(th))
      }),
    [n],
  )
  const geo = useMemo(() => new THREE.CircleGeometry(0.07, 12), [])
  const o = useMemo(() => new THREE.Object3D(), [])
  const rot = useMemo(() => new THREE.Matrix4(), [])
  const d = useMemo(() => new THREE.Vector3(), [])
  const c = useMemo(() => new THREE.Color(), [])
  useFrame((s) => {
    rot.makeRotationY(s.clock.elapsedTime * 0.25)
    dirs.forEach((dir, i) => {
      d.copy(dir).applyMatrix4(rot)
      // ray from ball to room box
      const tx = d.x > 0 ? (ROOM.w / 2 - 0.01 - BALL.x) / d.x : (-ROOM.w / 2 + 0.01 - BALL.x) / d.x
      const ty = d.y > 0 ? (ROOM.h - 0.01 - BALL.y) / d.y : (0.01 - BALL.y) / d.y
      const tz = d.z > 0 ? (ROOM.d / 2 - 0.01 - BALL.z) / d.z : (-ROOM.d / 2 + 0.01 - BALL.z) / d.z
      const t = Math.min(tx, ty, tz)
      o.position.copy(BALL).addScaledVector(d, t)
      if (t === tx) o.rotation.set(0, d.x > 0 ? -Math.PI / 2 : Math.PI / 2, 0)
      else if (t === ty) o.rotation.set(d.y > 0 ? Math.PI / 2 : -Math.PI / 2, 0, 0)
      else o.rotation.set(0, d.z > 0 ? Math.PI : 0, 0)
      o.scale.setScalar(0.6 + t * 0.12)
      o.updateMatrix()
      ref.current.setMatrixAt(i, o.matrix)
      ref.current.setColorAt(i, c.set(palette[i % palette.length]).multiplyScalar(2.2))
    })
    ref.current.instanceMatrix.needsUpdate = true
    ref.current.instanceColor!.needsUpdate = true
  })
  return (
    <instancedMesh ref={ref} args={[geo, undefined, n]} frustumCulled={false}>
      <meshBasicMaterial toneMapped={false} transparent opacity={0.8} blending={THREE.AdditiveBlending} depthWrite={false} />
    </instancedMesh>
  )
}

/* ------------------------------------------------------------- Beams */

function Beam({ index, color }: { index: number; color: string }) {
  const corner = useMemo<[number, number, number]>(() => [index % 2 ? 6.8 : -6.8, ROOM.h - 0.3, index < 2 ? -5.8 : 3.5], [index])
  const target = useRef<[number, number, number]>([0, 0, 0])
  const holder = useRef<THREE.Group>(null!)
  const reduced = useStore((s) => s.reducedMotion)
  useFrame((s) => {
    const t = s.clock.elapsedTime * (reduced ? 0.15 : 0.6) + index * 1.7
    target.current = [Math.sin(t) * 4, 0, -1 + Math.cos(t * 1.3) * 3.5]
    const spot = holder.current.children.find((c) => (c as THREE.SpotLight).isSpotLight) as THREE.SpotLight | undefined
    if (spot) {
      spot.target.position.set(...target.current)
      spot.target.updateMatrixWorld()
      spot.color.set(color)
    }
  })
  return (
    <group ref={holder}>
      <VolSpot position={corner} target={[0, 0, -1]} color={color} intensity={70} angle={0.13} penumbra={0.4} distance={16} opacity={0.4} radiusTop={0.06} />
      <mesh position={corner}>
        <sphereGeometry args={[0.15, 16, 12]} />
        <meshStandardMaterial color="#000" emissive={color} emissiveIntensity={5} toneMapped={false} />
      </mesh>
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

/* ------------------------------------------------------------- Lounge */

function Lounge({ accent }: { accent: string }) {
  const q = useQuality()
  const velvet = useMemo(() => repeatSet(fabric(q.textureSize, 'sofa', 140), 3), [q.textureSize])
  const walnut = useMemo(() => wood(q.textureSize, '#5a341c', '#26130a', 'bar'), [q.textureSize])
  const sofa = useMemo(() => {
    const seat = new RoundedBoxGeometry(1, 0.38, 1, 4, 0.12)
    const back = new RoundedBoxGeometry(1, 0.6, 0.3, 4, 0.12)
    const cushion = new RoundedBoxGeometry(0.62, 0.5, 0.18, 4, 0.09)
    return { seat, back, cushion }
  }, [])
  const strip = useRef<THREE.MeshStandardMaterial[]>([])
  useFrame((_, dt) => strip.current.forEach((m) => m && easing.dampC(m.emissive, accent, 0.5, dt)))
  const bottles = useMemo(() => {
    const pts = [[0.001, 0], [0.09, 0], [0.09, 0.32], [0.05, 0.42], [0.03, 0.52], [0.035, 0.56], [0.001, 0.56]].map(([x, y]) => new THREE.Vector2(x, y))
    return new THREE.LatheGeometry(pts, 32)
  }, [])
  return (
    <ModelSlot name="party.sofa">
      <group>
        {/* U-shaped booth along the back */}
        {Array.from({ length: 7 }, (_, i) => (
          <group key={i} position={[(i - 3) * 1.02, 0, -ROOM.d / 2 + 0.85]}>
            <mesh geometry={sofa.seat} position-y={0.25} castShadow receiveShadow>
              <meshPhysicalMaterial color="#2a0f3a" normalMap={velvet.normalMap} roughness={0.9} sheen={1} sheenColor="#b26bff" sheenRoughness={0.3} />
            </mesh>
            <mesh geometry={sofa.back} position={[0, 0.7, -0.38]} castShadow>
              <meshPhysicalMaterial color="#2a0f3a" normalMap={velvet.normalMap} roughness={0.9} sheen={1} sheenColor="#b26bff" sheenRoughness={0.3} />
            </mesh>
            {i % 2 === 0 && (
              <mesh geometry={sofa.cushion} position={[0, 0.65, -0.15]} rotation-x={-0.2} castShadow>
                <meshPhysicalMaterial color="#c9a2ff" roughness={0.8} sheen={1} sheenColor="#ffffff" />
              </mesh>
            )}
          </group>
        ))}
        {/* glass cocktail tables */}
        {[-2.2, 2.2].map((x) => (
          <group key={x} position={[x, 0, -ROOM.d / 2 + 2.3]}>
            <mesh position-y={0.48} castShadow>
              <cylinderGeometry args={[0.55, 0.55, 0.03, 64]} />
              <meshPhysicalMaterial color="#ffffff" transmission={1} thickness={0.05} roughness={0.03} ior={1.5} />
            </mesh>
            <mesh position-y={0.24}>
              <cylinderGeometry args={[0.04, 0.12, 0.48, 24]} />
              <meshPhysicalMaterial color="#d6a957" metalness={1} roughness={0.2} />
            </mesh>
          </group>
        ))}
        {/* bar */}
        <group position={[ROOM.w / 2 - 1.1, 0, 0.5]}>
          <mesh position-y={0.55} castShadow receiveShadow>
            <boxGeometry args={[0.9, 1.1, 5]} />
            <meshPhysicalMaterial map={walnut.map} normalMap={walnut.normalMap} roughnessMap={walnut.roughnessMap} clearcoat={1} clearcoatRoughness={0.08} />
          </mesh>
          <mesh position-y={1.12}>
            <boxGeometry args={[1.05, 0.05, 5.2]} />
            <meshPhysicalMaterial color="#111" roughness={0.08} clearcoat={1} metalness={0.3} />
          </mesh>
          <mesh position={[-0.47, 0.1, 0]}>
            <boxGeometry args={[0.02, 0.04, 5]} />
            <meshStandardMaterial ref={(m) => void (m && (strip.current[0] = m))} color="#000" emissive={accent} emissiveIntensity={4} toneMapped={false} />
          </mesh>
          {Array.from({ length: 9 }, (_, i) => (
            <mesh key={i} geometry={bottles} position={[0.6, 1.6, -2 + i * 0.5]}>
              <meshPhysicalMaterial
                color={['#2a7a3a', '#7a3a1a', '#d8e8ff', '#5a1a4a'][i % 4]}
                transmission={0.9}
                thickness={0.1}
                roughness={0.05}
                attenuationColor={['#1a5a2a', '#7a3a0a', '#ffffff', '#4a0a3a'][i % 4]}
                attenuationDistance={0.2}
              />
            </mesh>
          ))}
          <mesh position={[0.72, 1.55, 0]}>
            <boxGeometry args={[0.3, 0.04, 5]} />
            <meshPhysicalMaterial color="#d6a957" metalness={1} roughness={0.25} />
          </mesh>
        </group>
        {/* ceiling LED coves */}
        {[
          [0, ROOM.h - 0.05, -ROOM.d / 2 + 0.1, ROOM.w, 0],
          [0, ROOM.h - 0.05, ROOM.d / 2 - 0.1, ROOM.w, 0],
          [-ROOM.w / 2 + 0.1, ROOM.h - 0.05, 0, ROOM.d, Math.PI / 2],
          [ROOM.w / 2 - 0.1, ROOM.h - 0.05, 0, ROOM.d, Math.PI / 2],
        ].map(([x, y, z, l, r], i) => (
          <mesh key={i} position={[x, y, z]} rotation-y={r}>
            <boxGeometry args={[l, 0.05, 0.05]} />
            <meshStandardMaterial ref={(m) => void (m && (strip.current[i + 1] = m))} color="#000" emissive={accent} emissiveIntensity={5} toneMapped={false} />
          </mesh>
        ))}
      </group>
    </ModelSlot>
  )
}

function RoomShell() {
  const q = useQuality()
  const walls = useMemo(() => repeatSet(plaster(q.textureSize, '#1a1424', 'club'), 4, 2), [q.textureSize])
  return (
    <group>
      <mesh rotation-x={-Math.PI / 2} receiveShadow>
        <planeGeometry args={[ROOM.w, ROOM.d]} />
        <meshPhysicalMaterial color="#0b0910" roughness={0.25} clearcoat={1} clearcoatRoughness={0.1} metalness={0.2} />
      </mesh>
      <mesh position-y={ROOM.h} rotation-x={Math.PI / 2}>
        <planeGeometry args={[ROOM.w, ROOM.d]} />
        <meshStandardMaterial color="#07060a" roughness={1} />
      </mesh>
      {[
        [0, -ROOM.d / 2, 0, ROOM.w],
        [0, ROOM.d / 2, Math.PI, ROOM.w],
        [-ROOM.w / 2, 0, Math.PI / 2, ROOM.d],
        [ROOM.w / 2, 0, -Math.PI / 2, ROOM.d],
      ].map(([x, z, r, w], i) => (
        <mesh key={i} position={[x, ROOM.h / 2, z]} rotation-y={r} receiveShadow>
          <planeGeometry args={[w, ROOM.h]} />
          <meshStandardMaterial map={walls.map} normalMap={walls.normalMap} roughnessMap={walls.roughnessMap} />
        </mesh>
      ))}
    </group>
  )
}

/* ----------------------------------------------------------------- Scene */

export default function PartyRooms() {
  const theme = useStore((s) => s.partyTheme)
  const beams = useStore((s) => s.partyBeams)
  const palette = PALETTES[theme]
  useShot({
    position: [-2.5, 2.1, 6.2],
    target: [0.5, 1.8, -2.5],
    from: { position: [0, 5.2, 6.8], target: [0, 4, -1] },
    duration: 3.6,
    fov: 50,
    parallax: 1.4,
    focus: 8,
  })
  const ballLight = useRef<THREE.PointLight>(null!)
  useFrame((s, dt) => easing.dampC(ballLight.current.color, palette[Math.floor(s.clock.elapsedTime / 2) % palette.length], 0.4, dt))
  return (
    <>
      <color attach="background" args={['#040307']} />
      <fog attach="fog" args={['#07050c', 10, 26]} />
      <StudioEnv route="party">
        <Lightformer form="ring" intensity={4} color={palette[0]} position={[-4, 3, 2]} scale={3} />
        <Lightformer form="ring" intensity={4} color={palette[1]} position={[4, 3, 2]} scale={3} />
        <Lightformer form="rect" intensity={1} color="#ffffff" position={[0, 6, 0]} scale={[8, 8, 1]} rotation-x={Math.PI / 2} />
      </StudioEnv>
      <ambientLight intensity={0.05} />
      <RoomShell />
      <DanceFloor palette={palette} />
      <Lounge accent={palette[2]} />
      <group position={BALL}>
        <mesh position-y={0.9}>
          <cylinderGeometry args={[0.01, 0.01, 1.2]} />
          <meshStandardMaterial color="#222" />
        </mesh>
        <MirrorBall radius={0.55} spin={0.25} />
        <pointLight ref={ballLight} intensity={8} distance={10} decay={1.5} />
      </group>
      <VolSpot position={[0, ROOM.h - 0.1, 3]} target={BALL.toArray() as [number, number, number]} color="#ffffff" intensity={60} angle={0.08} distance={8} opacity={0.2} radiusTop={0.04} />
      <Flecks palette={palette} />
      {beams && palette.map((c, i) => <Beam key={i} index={i} color={c} />)}
      <Confetti palette={palette} />
      <Dust count={500} box={[14, 6, 12]} position={[0, 0, -1]} color="#ffffff" size={0.05} speed={0.4} />
    </>
  )
}

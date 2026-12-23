import { RoundedBox } from '@react-three/drei'
import { useFrame } from '@react-three/fiber'
import { useMemo, useRef } from 'react'
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { useQuality } from '../store'

/* Detailed hero objects used both as portal emblems and inside their scenes. */

export function heartShape(s = 1) {
  const sh = new THREE.Shape()
  sh.moveTo(0, -0.9 * s)
  sh.bezierCurveTo(0.15 * s, -0.7 * s, 1.0 * s, -0.15 * s, 1.0 * s, 0.35 * s)
  sh.bezierCurveTo(1.0 * s, 0.85 * s, 0.4 * s, 1.0 * s, 0, 0.55 * s)
  sh.bezierCurveTo(-0.4 * s, 1.0 * s, -1.0 * s, 0.85 * s, -1.0 * s, 0.35 * s)
  sh.bezierCurveTo(-1.0 * s, -0.15 * s, -0.15 * s, -0.7 * s, 0, -0.9 * s)
  return sh
}

export function Heart({ color = '#ff4d79', scale = 1 }: { color?: string; scale?: number }) {
  const q = useQuality()
  const geo = useMemo(() => {
    const g = new THREE.ExtrudeGeometry(heartShape(0.5), {
      depth: 0.18,
      bevelEnabled: true,
      bevelThickness: 0.16,
      bevelSize: 0.12,
      bevelSegments: Math.round(10 * q.detail),
      curveSegments: Math.round(48 * q.detail),
    })
    g.center()
    g.computeVertexNormals()
    return g
  }, [q.detail])
  return (
    <mesh geometry={geo} scale={scale} castShadow>
      <meshPhysicalMaterial
        color={color}
        transmission={q.reflection > 0 ? 0.85 : 0}
        thickness={0.6}
        roughness={0.06}
        ior={1.55}
        attenuationColor={color}
        attenuationDistance={1.4}
        sheen={0.4}
        sheenColor="#ffffff"
        clearcoat={1}
        iridescence={0.25}
        emissive={color}
        emissiveIntensity={0.15}
      />
    </mesh>
  )
}

export function FilmReel({ scale = 1 }: { scale?: number }) {
  const q = useQuality()
  const geo = useMemo(() => {
    const s = new THREE.Shape()
    s.absarc(0, 0, 0.8, 0, Math.PI * 2, false)
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2
      const h = new THREE.Path()
      h.absarc(Math.cos(a) * 0.45, Math.sin(a) * 0.45, 0.17, 0, Math.PI * 2, true)
      s.holes.push(h)
    }
    const hub = new THREE.Path()
    hub.absarc(0, 0, 0.08, 0, Math.PI * 2, true)
    s.holes.push(hub)
    const g = new THREE.ExtrudeGeometry(s, {
      depth: 0.06,
      bevelEnabled: true,
      bevelThickness: 0.02,
      bevelSize: 0.02,
      bevelSegments: 4,
      curveSegments: Math.round(64 * q.detail),
    })
    const back = g.clone().translate(0, 0, -0.32)
    const core = new THREE.CylinderGeometry(0.2, 0.2, 0.3, 48).rotateX(Math.PI / 2).translate(0, 0, -0.12)
    const merged = mergeGeometries([g.toNonIndexed(), back.toNonIndexed(), core.toNonIndexed()])!
    merged.center()
    return merged
  }, [q.detail])
  return (
    <group scale={scale}>
      <mesh geometry={geo} castShadow>
        <meshPhysicalMaterial color="#c9ccd1" metalness={1} roughness={0.22} clearcoat={0.6} />
      </mesh>
      {/* wound film */}
      <mesh rotation-x={Math.PI / 2}>
        <cylinderGeometry args={[0.66, 0.66, 0.22, 64, 1, true]} />
        <meshPhysicalMaterial color="#1a120c" roughness={0.25} clearcoat={1} side={THREE.DoubleSide} />
      </mesh>
    </group>
  )
}

export function Snowflake({ scale = 1, color = '#cfefff' }: { scale?: number; color?: string }) {
  const geo = useMemo(() => {
    const parts: THREE.BufferGeometry[] = []
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2
      const arm = new THREE.BoxGeometry(0.08, 1.6, 0.06).translate(0, 0.8, 0)
      parts.push(arm.clone().rotateZ(a))
      for (const [y, l] of [[0.45, 0.35], [0.85, 0.28], [1.2, 0.18]] as const) {
        for (const side of [-1, 1]) {
          const b = new THREE.BoxGeometry(0.05, l, 0.05)
            .translate(0, l / 2, 0)
            .rotateZ((side * Math.PI) / 3.2)
            .translate(0, y, 0)
            .rotateZ(a)
          parts.push(b)
        }
      }
    }
    const hex = new THREE.CylinderGeometry(0.22, 0.22, 0.07, 6).rotateX(Math.PI / 2)
    parts.push(hex)
    return mergeGeometries(parts.map((p) => p.toNonIndexed()))!
  }, [])
  return (
    <mesh geometry={geo} scale={scale * 0.6} castShadow>
      <meshPhysicalMaterial
        color={color}
        transmission={0.9}
        thickness={0.3}
        roughness={0.04}
        ior={1.31}
        emissive={color}
        emissiveIntensity={0.35}
        iridescence={0.6}
        clearcoat={1}
      />
    </mesh>
  )
}

export function Die({ scale = 1, color = '#f4f1ea' }: { scale?: number; color?: string }) {
  const pips = useMemo(() => {
    const out: [number, number, number][] = []
    const f = 0.51
    const o = 0.24
    const faces: [THREE.Vector3, THREE.Vector3, THREE.Vector3, [number, number][]][] = [
      [new THREE.Vector3(0, 0, 1), new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0), [[0, 0]]],
      [new THREE.Vector3(0, 0, -1), new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0), [[-1, -1], [-1, 0], [-1, 1], [1, -1], [1, 0], [1, 1]]],
      [new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 1, 0), [[-1, -1], [1, 1]]],
      [new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 1, 0), [[-1, -1], [1, 1], [-1, 1], [1, -1], [0, 0]]],
      [new THREE.Vector3(0, 1, 0), new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 0, 1), [[-1, -1], [0, 0], [1, 1]]],
      [new THREE.Vector3(0, -1, 0), new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 0, 1), [[-1, -1], [1, 1], [-1, 1], [1, -1]]],
    ]
    for (const [n, u, v, list] of faces)
      for (const [a, b] of list) {
        const p = n.clone().multiplyScalar(f).addScaledVector(u, a * o).addScaledVector(v, b * o)
        out.push([p.x, p.y, p.z])
      }
    return out
  }, [])
  return (
    <group scale={scale}>
      <RoundedBox args={[1, 1, 1]} radius={0.14} smoothness={6} castShadow>
        <meshPhysicalMaterial color={color} roughness={0.18} clearcoat={1} clearcoatRoughness={0.05} sheen={0.2} />
      </RoundedBox>
      {pips.map((p, i) => (
        <mesh key={i} position={p}>
          <sphereGeometry args={[0.075, 20, 12]} />
          <meshPhysicalMaterial color="#9b111e" roughness={0.3} clearcoat={1} />
        </mesh>
      ))}
    </group>
  )
}

export function MiniFrame({ scale = 1, glow = '#f4d58d' }: { scale?: number; glow?: string }) {
  return (
    <group scale={scale}>
      <RoundedBox args={[1.3, 1.0, 0.12]} radius={0.04} smoothness={4} castShadow>
        <meshPhysicalMaterial color="#c99a3d" metalness={1} roughness={0.28} clearcoat={0.5} />
      </RoundedBox>
      <mesh position-z={0.065}>
        <planeGeometry args={[1.04, 0.74]} />
        <meshStandardMaterial color="#111" emissive={glow} emissiveIntensity={1.4} />
      </mesh>
    </group>
  )
}

/** Mirror ball: instanced mirror tiles over a sphere. */
export function MirrorBall({ radius = 1, spin = 0.25 }: { radius?: number; spin?: number }) {
  const q = useQuality()
  const ref = useRef<THREE.Group>(null!)
  const inst = useMemo(() => {
    const rows = Math.round(28 * Math.max(0.5, q.detail))
    const mats: THREE.Matrix4[] = []
    const m = new THREE.Matrix4()
    const quat = new THREE.Quaternion()
    const tile = (Math.PI * radius) / rows
    for (let r = 1; r < rows; r++) {
      const phi = (r / rows) * Math.PI
      const ring = Math.max(1, Math.round((2 * Math.PI * radius * Math.sin(phi)) / tile))
      for (let i = 0; i < ring; i++) {
        const th = (i / ring) * Math.PI * 2
        const n = new THREE.Vector3(Math.sin(phi) * Math.cos(th), Math.cos(phi), Math.sin(phi) * Math.sin(th))
        quat.setFromUnitVectors(new THREE.Vector3(0, 0, 1), n)
        m.compose(n.clone().multiplyScalar(radius), quat, new THREE.Vector3(1, 1, 1))
        mats.push(m.clone())
      }
    }
    const geo = new THREE.BoxGeometry(tile * 0.9, tile * 0.9, tile * 0.25)
    const mat = new THREE.MeshPhysicalMaterial({ color: '#ffffff', metalness: 1, roughness: 0.04 })
    const mesh = new THREE.InstancedMesh(geo, mat, mats.length)
    mats.forEach((mm, i) => {
      // tiny random tilt so tiles catch light differently
      const jitter = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler((Math.random() - 0.5) * 0.08, (Math.random() - 0.5) * 0.08, 0))
      mesh.setMatrixAt(i, mm.multiply(jitter))
    })
    mesh.castShadow = true
    return mesh
  }, [q.detail, radius])
  useFrame((_, dt) => (ref.current.rotation.y += dt * spin))
  return (
    <group ref={ref}>
      <primitive object={inst} />
      <mesh>
        <sphereGeometry args={[radius * 0.97, 32, 16]} />
        <meshStandardMaterial color="#111" roughness={0.8} />
      </mesh>
    </group>
  )
}

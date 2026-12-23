import { Lightformer, Sparkles } from '@react-three/drei'
import { useFrame } from '@react-three/fiber'
import { easing } from 'maath'
import { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { Dust, Floor, KeyLight, Sky, StudioEnv, VolSpot, useShot } from '../components/Atmosphere'
import { Heart } from '../components/Emblems'
import { ModelSlot } from '../engine/ModelSlot'
import { marble, plaster, repeatSet } from '../engine/textures'
import { useQuality, useStore, type CouplesTheme } from '../store'

const THEMES: Record<CouplesTheme, {
  sky: [string, string, string]; fog: string; key: string; fill: string; lantern: string; petal: string; rose: string; heart: string; stars: number; keyI: number
}> = {
  rose: { sky: ['#1a0d24', '#a24a6b', '#2a1420'], fog: '#3a1a2a', key: '#ffb3a1', fill: '#6b4a9a', lantern: '#ffb070', petal: '#ff7d9c', rose: '#c2183f', heart: '#ff3d6e', stars: 0.4, keyI: 1.6 },
  moonlit: { sky: ['#02040c', '#1d2a4d', '#070912'], fog: '#0c1224', key: '#a9c4ff', fill: '#1d2a55', lantern: '#ffc98a', petal: '#e8ecff', rose: '#f0eef6', heart: '#9fb8ff', stars: 1, keyI: 1.1 },
  golden: { sky: ['#2b2140', '#f29a52', '#3a2318'], fog: '#5a3420', key: '#ffc27a', fill: '#7a4a6a', lantern: '#ffd39a', petal: '#ffb36b', rose: '#e8452c', heart: '#ff7a3d', stars: 0, keyI: 2.4 },
}

/* --------------------------------------------------------- Rose geometry */

/** One cupped petal: a curved parametric surface. */
function petalGeometry(w: number, h: number, cup: number, curl: number, seg: number) {
  const g = new THREE.PlaneGeometry(w, h, seg, seg).translate(0, h / 2, 0)
  const p = g.attributes.position
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i)
    const y = p.getY(i)
    const t = Math.min(1, Math.max(0, y / h))
    // rounded petal outline
    const width = Math.sin(Math.min(1, t * 1.15) * Math.PI * 0.92) * (0.35 + 0.65 * Math.sqrt(t))
    const nx = x * width
    const z = -(nx * nx) * cup * 6 + Math.pow(t, 2.2) * curl * h
    p.setXYZ(i, nx, y, z)
  }
  g.computeVertexNormals()
  // vertex colour: darker at the base
  const col = new Float32Array(p.count * 3)
  for (let i = 0; i < p.count; i++) {
    const t = Math.max(0, p.getY(i) / h)
    const v = 0.45 + 0.55 * Math.pow(t, 0.6)
    col.set([v, v, v], i * 3)
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3))
  return g
}

function roseHeadGeometry(detail: number) {
  const seg = Math.max(4, Math.round(10 * detail))
  const parts: THREE.BufferGeometry[] = []
  const count = Math.round(26 * Math.max(0.6, detail))
  const golden = Math.PI * (3 - Math.sqrt(5))
  for (let i = 0; i < count; i++) {
    const t = i / (count - 1)
    const size = 0.07 + t * 0.13
    const g = petalGeometry(size * 1.05, size, 0.75 - t * 0.35, 0.05 + t * t * 0.9, seg)
    const open = 0.04 + Math.pow(t, 2.2) * 1.05 // inner petals stay closed, outer ones open
    const m = new THREE.Matrix4()
      .makeRotationY(i * golden)
      .multiply(new THREE.Matrix4().makeTranslation(0, -t * 0.05, 0.008 + t * 0.035))
      .multiply(new THREE.Matrix4().makeRotationX(open))
    g.applyMatrix4(m)
    parts.push(g.toNonIndexed())
  }
  const head = mergeGeometries(parts)!
  head.computeVertexNormals()
  return head
}

function leafGeometry(detail: number) {
  const seg = Math.max(3, Math.round(8 * detail))
  const g = new THREE.PlaneGeometry(0.12, 0.22, seg, seg).translate(0, 0.11, 0)
  const p = g.attributes.position
  for (let i = 0; i < p.count; i++) {
    const t = Math.min(1, Math.max(0, p.getY(i) / 0.22))
    const x = p.getX(i) * Math.sin(t * Math.PI) * 1.2
    const z = -Math.abs(x) * 0.6 + t * t * 0.05
    p.setXYZ(i, x, p.getY(i), z)
  }
  g.computeVertexNormals()
  return g
}

/** Instanced rose bushes: heads, leaves and stems in three draw calls. */
function RoseBeds({ color, positions }: { color: string; positions: [number, number, number][] }) {
  const q = useQuality()
  const headMat = useRef<THREE.MeshPhysicalMaterial>(null!)
  const { head, leaf, stem, heads, leaves, stems } = useMemo(() => {
    const head = roseHeadGeometry(q.detail)
    const leaf = leafGeometry(q.detail)
    const stem = new THREE.CylinderGeometry(0.008, 0.012, 1, 6).translate(0, 0.5, 0)
    const heads: THREE.Matrix4[] = []
    const leaves: THREE.Matrix4[] = []
    const stems: THREE.Matrix4[] = []
    const perBed = Math.round(30 * Math.max(0.35, q.detail))
    let seed = 7
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
    for (const [bx, by, bz] of positions) {
      for (let i = 0; i < perBed; i++) {
        const a = rnd() * Math.PI * 2
        const r = Math.sqrt(rnd()) * 1.1
        const x = bx + Math.cos(a) * r
        const z = bz + Math.sin(a) * r * 0.6
        const h = 0.45 + rnd() * 0.5
        const lean = new THREE.Euler((rnd() - 0.5) * 0.4, rnd() * Math.PI * 2, (rnd() - 0.5) * 0.4)
        const base = new THREE.Matrix4().compose(new THREE.Vector3(x, by, z), new THREE.Quaternion().setFromEuler(lean), new THREE.Vector3(1, 1, 1))
        stems.push(base.clone().multiply(new THREE.Matrix4().makeScale(1, h, 1)))
        const s = 0.8 + rnd() * 0.5
        heads.push(base.clone().multiply(new THREE.Matrix4().compose(new THREE.Vector3(0, h, 0), new THREE.Quaternion(), new THREE.Vector3(s, s, s))))
        for (let l = 0; l < 4; l++) {
          const ly = h * (0.25 + l * 0.17)
          const lq = new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.9 + rnd() * 0.3, l * 2.4 + rnd(), 0))
          leaves.push(base.clone().multiply(new THREE.Matrix4().compose(new THREE.Vector3(0, ly, 0), lq, new THREE.Vector3(1, 1, 1).multiplyScalar(0.8 + rnd() * 0.4))))
        }
      }
    }
    return { head, leaf, stem, heads, leaves, stems }
  }, [q.detail, positions])
  const setup = (mesh: THREE.InstancedMesh | null, list: THREE.Matrix4[]) => {
    if (!mesh) return
    list.forEach((m, i) => mesh.setMatrixAt(i, m))
    mesh.instanceMatrix.needsUpdate = true
    mesh.computeBoundingSphere()
  }
  useFrame((_, dt) => easing.dampC(headMat.current.color, color, 0.6, dt))
  return (
    <group>
      <ModelSlot name="couples.rose">
        <instancedMesh ref={(m) => setup(m, heads)} args={[head, undefined, heads.length]} castShadow receiveShadow>
          <meshPhysicalMaterial ref={headMat} vertexColors side={THREE.DoubleSide} roughness={0.55} sheen={1} sheenRoughness={0.4} sheenColor="#ffb3c4" />
        </instancedMesh>
      </ModelSlot>
      <instancedMesh ref={(m) => setup(m, leaves)} args={[leaf, undefined, leaves.length]} castShadow>
        <meshPhysicalMaterial color="#1f4a25" side={THREE.DoubleSide} roughness={0.45} clearcoat={0.4} sheen={0.3} sheenColor="#6fae6a" />
      </instancedMesh>
      <instancedMesh ref={(m) => setup(m, stems)} args={[stem, undefined, stems.length]} castShadow>
        <meshStandardMaterial color="#2a4a22" roughness={0.7} />
      </instancedMesh>
    </group>
  )
}

/* -------------------------------------------------------------- Pavilion */

function columnGeometry(h: number, detail: number) {
  // lathe profile: plinth, torus base, fluted-ish shaft (via segments), capital
  const pts: THREE.Vector2[] = []
  const push = (r: number, y: number) => pts.push(new THREE.Vector2(r, y))
  push(0, 0)
  push(0.34, 0)
  push(0.34, 0.12)
  push(0.3, 0.14)
  for (let i = 0; i <= 8; i++) push(0.27 + Math.sin((i / 8) * Math.PI) * 0.04, 0.14 + (i / 8) * 0.1)
  push(0.22, 0.26)
  for (let i = 0; i <= 12; i++) {
    const t = i / 12
    push(0.22 - t * 0.03 + Math.sin(t * Math.PI) * 0.012, 0.26 + t * (h - 0.75))
  }
  const top = h - 0.49
  for (let i = 0; i <= 8; i++) push(0.2 + Math.sin((i / 8) * Math.PI) * 0.035, top + (i / 8) * 0.08)
  push(0.24, top + 0.12)
  push(0.33, top + 0.3)
  push(0.36, top + 0.32)
  push(0.36, top + 0.49)
  push(0, top + 0.49)
  const g = new THREE.LatheGeometry(pts, Math.round(48 * detail))
  // flutes: modulate the shaft radius around the axis
  const p = g.attributes.position
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i)
    if (y > 0.3 && y < top - 0.05) {
      const a = Math.atan2(p.getZ(i), p.getX(i))
      const k = 1 - Math.pow(Math.abs(Math.cos(a * 10)), 6) * 0.06
      p.setX(i, p.getX(i) * k)
      p.setZ(i, p.getZ(i) * k)
    }
  }
  g.computeVertexNormals()
  return g
}

function Pavilion({ lantern }: { lantern: string }) {
  const q = useQuality()
  const lanterns = useRef<THREE.Group>(null!)
  const H = 4.2
  const R = 3.2
  const stone = useMemo(() => marble(q.textureSize, '#f3ede6', '#b6a79a'), [q.textureSize])
  const col = useMemo(() => columnGeometry(H, q.detail), [q.detail])
  const dome = useMemo(() => {
    const pts: THREE.Vector2[] = []
    for (let i = 0; i <= 32; i++) {
      const t = (i / 32) * (Math.PI / 2)
      pts.push(new THREE.Vector2(Math.cos(t) * (R + 0.4), Math.sin(t) * 1.9))
    }
    return new THREE.LatheGeometry(pts, Math.round(96 * q.detail))
  }, [q.detail])
  const ribs = useMemo(() => {
    const parts: THREE.BufferGeometry[] = []
    for (let i = 0; i < 8; i++) {
      const curve = new THREE.EllipseCurve(0, 0, R + 0.42, 1.92, 0, Math.PI / 2, false)
      const pts = curve.getPoints(32).map((p) => new THREE.Vector3(p.x, p.y, 0))
      const tube = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 48, 0.05, 8).rotateY((i / 8) * Math.PI * 2)
      parts.push(tube)
    }
    return mergeGeometries(parts)!
  }, [])
  useFrame((s) => {
    lanterns.current.children.forEach((c, i) => {
      c.rotation.z = Math.sin(s.clock.elapsedTime * 0.8 + i) * 0.04
    })
  })
  const cols = Array.from({ length: 8 }, (_, i) => (i / 8) * Math.PI * 2 + Math.PI / 8)
  return (
    <ModelSlot name="couples.pavilion">
      <group>
        {/* stepped floor */}
        {[0, 1, 2].map((i) => (
          <mesh key={i} position-y={0.1 + i * 0.18} castShadow receiveShadow>
            <cylinderGeometry args={[R + 1.2 - i * 0.4, R + 1.25 - i * 0.4, 0.2, Math.round(96 * q.detail)]} />
            <meshPhysicalMaterial map={stone.map} normalMap={stone.normalMap} roughnessMap={stone.roughnessMap} clearcoat={0.5} clearcoatRoughness={0.2} />
          </mesh>
        ))}
        <group position-y={0.56}>
          {cols.map((a, i) => (
            <mesh key={i} geometry={col} position={[Math.cos(a) * R, 0, Math.sin(a) * R]} castShadow receiveShadow>
              <meshPhysicalMaterial map={stone.map} normalMap={stone.normalMap} roughnessMap={stone.roughnessMap} clearcoat={0.3} />
            </mesh>
          ))}
          {/* entablature ring */}
          <mesh position-y={H + 0.12} castShadow>
            <cylinderGeometry args={[R + 0.45, R + 0.45, 0.34, Math.round(96 * q.detail), 1, true]} />
            <meshPhysicalMaterial map={stone.map} normalMap={stone.normalMap} side={THREE.DoubleSide} />
          </mesh>
          <mesh position-y={H + 0.3} rotation-x={Math.PI / 2}>
            <torusGeometry args={[R + 0.46, 0.04, 10, Math.round(160 * q.detail)]} />
            <meshPhysicalMaterial color="#d8ab5a" metalness={1} roughness={0.2} />
          </mesh>
          <group position-y={H + 0.29}>
            <mesh geometry={dome} castShadow>
              <meshPhysicalMaterial color="#fff6ee" transmission={0.55} thickness={0.2} roughness={0.25} side={THREE.DoubleSide} transparent opacity={0.6} />
            </mesh>
            <mesh geometry={ribs}>
              <meshPhysicalMaterial color="#d8ab5a" metalness={1} roughness={0.22} />
            </mesh>
            <mesh position-y={1.95}>
              <sphereGeometry args={[0.12, 32, 16]} />
              <meshPhysicalMaterial color="#d8ab5a" metalness={1} roughness={0.15} />
            </mesh>
          </group>
          {/* hanging lanterns */}
          <group ref={lanterns}>
            {cols.map((a, i) => (
              <group key={i} position={[Math.cos(a + Math.PI / 8) * (R - 0.4), H - 0.2, Math.sin(a + Math.PI / 8) * (R - 0.4)]}>
                <mesh position-y={-0.35}>
                  <cylinderGeometry args={[0.005, 0.005, 0.7]} />
                  <meshStandardMaterial color="#222" />
                </mesh>
                <mesh position-y={-0.8}>
                  <sphereGeometry args={[0.13, 24, 16]} />
                  <meshStandardMaterial color="#000" emissive={lantern} emissiveIntensity={6} toneMapped={false} />
                </mesh>
                {i % 2 === 0 && <pointLight position-y={-0.8} color={lantern} intensity={3} distance={5} decay={2} />}
              </group>
            ))}
          </group>
        </group>
      </group>
    </ModelSlot>
  )
}

/* ---------------------------------------------------------------- Petals */

function Petals({ color }: { color: string }) {
  const q = useQuality()
  const reduced = useStore((s) => s.reducedMotion)
  const n = Math.max(40, Math.round(500 * q.particles))
  const ref = useRef<THREE.InstancedMesh>(null!)
  const mat = useRef<THREE.MeshPhysicalMaterial>(null!)
  const geo = useMemo(() => petalGeometry(0.07, 0.09, 0.5, 0.3, 4), [])
  const data = useMemo(
    () =>
      Array.from({ length: n }, () => ({
        x: (Math.random() - 0.5) * 18,
        y: Math.random() * 9,
        z: (Math.random() - 0.5) * 14,
        s: 0.25 + Math.random() * 0.4,
        r: Math.random() * 10,
        w: 0.5 + Math.random(),
      })),
    [n],
  )
  const o = useMemo(() => new THREE.Object3D(), [])
  useFrame((st, dt) => {
    const t = st.clock.elapsedTime
    const k = reduced ? 0.15 : 1
    data.forEach((d, i) => {
      d.y -= dt * d.s * k
      if (d.y < 0) d.y = 9
      o.position.set(d.x + Math.sin(t * d.w + d.r) * 0.6, d.y, d.z + Math.cos(t * 0.7 * d.w + d.r) * 0.4)
      o.rotation.set(t * d.w + d.r, t * 0.6 + d.r, Math.sin(t + d.r))
      o.updateMatrix()
      ref.current.setMatrixAt(i, o.matrix)
    })
    ref.current.instanceMatrix.needsUpdate = true
    easing.dampC(mat.current.color, color, 0.6, dt)
  })
  return (
    <instancedMesh ref={ref} args={[geo, undefined, n]} frustumCulled={false} castShadow>
      <meshPhysicalMaterial ref={mat} vertexColors side={THREE.DoubleSide} roughness={0.5} sheen={1} sheenColor="#ffd0dc" transmission={0.2} thickness={0.05} />
    </instancedMesh>
  )
}

/* -------------------------------------------------------- Theme lights */

function ThemeLights({ theme }: { theme: CouplesTheme }) {
  const t = THEMES[theme]
  const key = useRef<THREE.Group>(null!)
  const hemi = useRef<THREE.HemisphereLight>(null!)
  useFrame((_, dt) => {
    const l = key.current.children[0] as THREE.DirectionalLight | undefined
    if (l?.isDirectionalLight) {
      easing.dampC(l.color, t.key, 0.8, dt)
      easing.damp(l, 'intensity', t.keyI, 0.8, dt)
    }
    easing.dampC(hemi.current.color, t.fill, 0.8, dt)
  })
  return (
    <>
      <hemisphereLight ref={hemi} args={[t.fill, '#160a10', 0.6]} />
      <group ref={key}>
        <KeyLight position={[8, 9, -6]} color={t.key} intensity={t.keyI} extent={9} />
      </group>
    </>
  )
}

function FogColor({ color }: { color: string }) {
  const target = useMemo(() => new THREE.Color(), [])
  useEffect(() => void target.set(color), [color, target])
  useFrame(({ scene }, dt) => {
    if (scene.fog) easing.dampC((scene.fog as THREE.Fog).color, target, 0.8, dt)
    if (scene.background instanceof THREE.Color) easing.dampC(scene.background, target, 0.8, dt)
  })
  return null
}

/* ----------------------------------------------------------------- Scene */

export default function Couples() {
  const q = useQuality()
  const theme = useStore((s) => s.couplesTheme)
  const t = THEMES[theme]
  useShot({
    position: [0, 2.3, 10.5],
    target: [0, 2.2, 0],
    from: { position: [6, 8, 22], target: [0, 3, 0] },
    duration: 3.4,
    parallax: 1.4,
    focus: 10.5,
  })
  const ground = useMemo(() => repeatSet(plaster(q.textureSize, '#2b2a22', 'moss'), 10), [q.textureSize])
  const beds = useMemo<[number, number, number][]>(
    () => [
      [-5.6, 0, -1],
      [5.6, 0, -1],
      [-4.8, 0, 3],
      [4.8, 0, 3],
      [-3, 0, -5],
      [3, 0, -5],
    ],
    [],
  )
  return (
    <>
      <color attach="background" args={[t.fog]} />
      <fog attach="fog" args={[t.fog, 12, 42]} />
      <FogColor color={t.fog} />
      <Sky top={t.sky[0]} mid={t.sky[1]} bottom={t.sky[2]} stars={t.stars} />
      <StudioEnv route="couples">
        <Lightformer form="rect" intensity={2.5} color="#ffd3c4" position={[0, 8, 0]} scale={[8, 8, 1]} rotation-x={Math.PI / 2} />
        <Lightformer form="ring" intensity={3} color="#ff8fb1" position={[6, 2, 4]} scale={3} />
        <Lightformer form="rect" intensity={1.5} color="#a9c4ff" position={[-6, 3, -4]} scale={[4, 6, 1]} />
      </StudioEnv>
      <ThemeLights theme={theme} />
      <VolSpot position={[0, 12, 0]} target={[0, 0, 0]} color={t.lantern} intensity={70} angle={0.3} distance={16} castShadow opacity={0.18} />
      <Pavilion lantern={t.lantern} />
      {/* the centrepiece: a floating glass heart over the pavilion floor */}
      <group position={[0, 2.4, 0]}>
        <FloatingHeart color={t.heart} />
      </group>
      <RoseBeds color={t.rose} positions={beds} />
      <Petals color={t.petal} />
      <Sparkles count={Math.round(70 * q.particles) + 8} scale={[16, 5, 12]} position={[0, 2.5, 0]} size={4} speed={0.25} color={t.lantern} />
      <Dust count={400} box={[24, 8, 20]} color={t.lantern} size={0.1} speed={0.6} />
      <Floor size={[80, 80]} set={ground} color="#8a8f7a" mirror={0.15} roughness={0.9} blur={[200, 60]} />
    </>
  )
}

function FloatingHeart({ color }: { color: string }) {
  const ref = useRef<THREE.Group>(null!)
  useFrame((s) => {
    ref.current.rotation.y = s.clock.elapsedTime * 0.5
    ref.current.position.y = Math.sin(s.clock.elapsedTime * 1.2) * 0.12
  })
  return (
    <group ref={ref}>
      <Heart color={color} scale={0.9} />
      <pointLight color={color} intensity={4} distance={4} />
    </group>
  )
}

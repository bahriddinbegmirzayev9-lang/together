import { Environment, useTexture } from '@react-three/drei'
import { useFrame } from '@react-three/fiber'
import { useLayoutEffect, useMemo, useRef, type JSX } from 'react'
import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { Dust, VolSpot, useShot } from '../components/Atmosphere'
import { Screen } from '../components/CinemaScreen'
import { useQuality, useStore } from '../store'

/*
 * Cinema — a private screening room for two.
 * Real CC0 materials: velour_velvet + black_walnut_veneer_01 (Poly Haven, 2K),
 * Carpet012 (ambientCG, 2K); image-based lighting from the cinema_hall HDRI.
 * The view is framed on the screen alone; the room only frames it. See ASSET_MANIFEST.md.
 */

const ROOM = { w: 10.4, d: 15, h: 4.6 }
const SCREEN = { w: 7.4, h: 3.15, y: 2.35, z: -7.2 }
const ROWS = 4
const ROW_DEPTH = 1.85
const RISE = 0.58
const rowZ = (r: number) => -0.8 + r * ROW_DEPTH
const rowY = (r: number) => r * RISE

type MapSet = Record<'map' | 'normalMap' | 'roughnessMap', THREE.Texture>

function useMaps(paths: Record<string, string>, repeat: [number, number]) {
  const tex = useTexture(paths) as unknown as MapSet & { aoMap?: THREE.Texture }
  return useMemo(() => {
    const out: Record<string, THREE.Texture> = {}
    Object.entries(tex).forEach(([k, t]) => {
      const c = t.clone()
      c.wrapS = c.wrapT = THREE.RepeatWrapping
      c.repeat.set(...repeat)
      c.anisotropy = 16
      c.colorSpace = k === 'map' ? THREE.SRGBColorSpace : THREE.NoColorSpace
      c.needsUpdate = true
      out[k] = c
    })
    return out as unknown as MapSet & { aoMap?: THREE.Texture }
  }, [tex, repeat[0], repeat[1]]) // eslint-disable-line react-hooks/exhaustive-deps
}

const VELVET = {
  map: '/textures/velour_velvet/velour_velvet_diff.webp',
  normalMap: '/textures/velour_velvet/velour_velvet_nor.webp',
  roughnessMap: '/textures/velour_velvet/velour_velvet_rough.webp',
}
const WALNUT = {
  map: '/textures/black_walnut_veneer_01/black_walnut_veneer_01_diff.webp',
  normalMap: '/textures/black_walnut_veneer_01/black_walnut_veneer_01_nor.webp',
  roughnessMap: '/textures/black_walnut_veneer_01/black_walnut_veneer_01_rough.webp',
}
const CARPET = {
  map: '/textures/carpet012/carpet012_Color.webp',
  normalMap: '/textures/carpet012/carpet012_NormalGL.webp',
  roughnessMap: '/textures/carpet012/carpet012_Roughness.webp',
  aoMap: '/textures/carpet012/carpet012_AmbientOcclusion.webp',
}

/* ---------------------------------------------------------- Room shell */

function Risers() {
  const carpet = useMaps(CARPET, [3, 1])
  const geo = useMemo(() => {
    const g = new THREE.BoxGeometry(ROOM.w, 1, ROW_DEPTH)
    g.setAttribute('uv2', g.attributes.uv)
    return g
  }, [])
  return (
    <group>
      {Array.from({ length: ROWS }, (_, r) =>
        r === 0 ? null : (
          <group key={r}>
            <mesh geometry={geo} position={[0, rowY(r) / 2, rowZ(r)]} scale={[1, rowY(r), 1]} receiveShadow castShadow>
              <meshStandardMaterial {...carpet} aoMapIntensity={0.8} color="#cfd2dc" />
            </mesh>
            {/* LED step nosing */}
            <mesh position={[0, rowY(r) - 0.012, rowZ(r) - ROW_DEPTH / 2 - 0.004]}>
              <boxGeometry args={[ROOM.w - 0.2, 0.012, 0.012]} />
              <meshBasicMaterial color="#ffb36b" toneMapped={false} />
            </mesh>
          </group>
        ),
      )}
    </group>
  )
}

/** Vertical walnut slats with warm wall-wash grazing light — a classic acoustic finish. */
function SlatWall({ side }: { side: -1 | 1 }) {
  const walnut = useMaps(WALNUT, [0.12, 1.6])
  const count = 64
  const slat = useMemo(() => new RoundedBoxGeometry(0.06, ROOM.h - 0.5, 0.05, 2, 0.01), [])
  const mats = useMemo(
    () =>
      Array.from({ length: count }, (_, i) =>
        new THREE.Matrix4().makeTranslation(side * (ROOM.w / 2 - 0.05), (ROOM.h - 0.5) / 2 + 0.25, -ROOM.d / 2 + 1.2 + (i / count) * (ROOM.d - 2.4)),
      ),
    [side],
  )
  return (
    <group>
      {/* acoustic felt behind the slats */}
      <mesh position={[side * (ROOM.w / 2), ROOM.h / 2, 0]} rotation-y={(-side * Math.PI) / 2} receiveShadow>
        <planeGeometry args={[ROOM.d, ROOM.h]} />
        <meshStandardMaterial color="#0c0b0b" roughness={1} />
      </mesh>
      <instancedMesh
        ref={(m) => {
          if (!m) return
          mats.forEach((mm, i) => m.setMatrixAt(i, mm.clone().multiply(new THREE.Matrix4().makeRotationY(Math.PI / 2))))
          m.instanceMatrix.needsUpdate = true
          m.computeBoundingSphere()
        }}
        args={[slat, undefined, count]}
        castShadow
        receiveShadow
      >
        <meshPhysicalMaterial {...walnut} clearcoat={0.5} clearcoatRoughness={0.3} />
      </instancedMesh>
      {/* recessed warm LED cove at the base and top of the slats */}
      {[0.2, ROOM.h - 0.2].map((y) => (
        <mesh key={y} position={[side * (ROOM.w / 2 - 0.12), y, 0]}>
          <boxGeometry args={[0.02, 0.02, ROOM.d - 2.4]} />
          <meshBasicMaterial color="#ffb070" toneMapped={false} />
        </mesh>
      ))}
    </group>
  )
}

/** Spot light whose target is placed and kept in world space. */
function Spot({ from, to, ...props }: { from: [number, number, number]; to: [number, number, number] } & Omit<JSX.IntrinsicElements['spotLight'], 'position'>) {
  const ref = useRef<THREE.SpotLight>(null!)
  useLayoutEffect(() => {
    ref.current.target.position.set(...to)
    ref.current.target.updateMatrixWorld()
  }, [to])
  return <spotLight ref={ref} position={from} {...props} />
}

const washMat = (k: number) =>
  new THREE.ShaderMaterial({
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    // scallop of light fanning up and down from a sconce
    fragmentShader: `uniform float k; varying vec2 vUv;
      void main(){ vec2 p = vUv - 0.5; float y = abs(p.y) * 2.0;
        float w = 0.08 + y * 0.32; float a = exp(-pow(p.x / w, 2.0) * 2.5) * (1.0 - smoothstep(0.15, 1.0, y)) * smoothstep(0.0, 0.06, y);
        gl_FragColor = vec4(vec3(1.0, 0.74, 0.48) * a * k, 1.0); }`,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    uniforms: { k: { value: k } },
  })

function WallWash({ side, level }: { side: -1 | 1; level: number }) {
  const zs = [-4.6, -1.2, 2.2, 5.6]
  const x = side * (ROOM.w / 2 - 0.16)
  const mat = useMemo(() => washMat(1), [])
  useFrame(() => (mat.uniforms.k.value = 0.35 + level * 1.6))
  return (
    <>
      {zs.map((z, i) => (
        <group key={z}>
          {/* brass up/down sconce */}
          <mesh position={[x, 2.3, z]}>
            <cylinderGeometry args={[0.072, 0.072, 0.36, 32]} />
            <meshPhysicalMaterial color="#b88a3e" metalness={1} roughness={0.28} />
          </mesh>
          {[2.49, 2.11].map((y) => (
            <mesh key={y} position={[x, y, z]} rotation-x={y > 2.3 ? -Math.PI / 2 : Math.PI / 2}>
              <circleGeometry args={[0.066, 24]} />
              <meshBasicMaterial color="#ffcf9a" toneMapped={false} />
            </mesh>
          ))}
          <mesh position={[side * (ROOM.w / 2 - 0.1), 2.3, z]} rotation-y={(-side * Math.PI) / 2} material={mat}>
            <planeGeometry args={[1.6, ROOM.h]} />
          </mesh>
          {/* real light for every other sconce: lights seats and carpet */}
          {i % 2 === 1 && <Spot from={[x, 2.1, z]} to={[x * 0.6, 0, z]} angle={0.75} penumbra={1} intensity={6 + level * 45} distance={5} decay={1.5} color="#ffc58f" />}
        </group>
      ))}
    </>
  )
}

function Curtain({ x, w }: { x: number; w: number }) {
  const q = useQuality()
  const velvet = useMaps(VELVET, [2.5, 4])
  const h = ROOM.h
  const geo = useMemo(() => {
    const g = new THREE.PlaneGeometry(w, h, Math.round(140 * q.detail), 24)
    const p = g.attributes.position
    for (let i = 0; i < p.count; i++) {
      const u = p.getX(i) / w
      const v = (p.getY(i) + h / 2) / h
      const fold = Math.sin(u * Math.PI * 11) * 0.1 + Math.sin(u * Math.PI * 29 + 1.3) * 0.025
      p.setZ(i, fold * (0.7 + (1 - v) * 0.5))
    }
    g.computeVertexNormals()
    return g
  }, [w, h, q.detail])
  return (
    <mesh geometry={geo} position={[x, h / 2, SCREEN.z + 0.25]} castShadow receiveShadow>
      <meshPhysicalMaterial {...velvet} color="#8e0f1f" roughness={1} sheen={1} sheenRoughness={0.4} sheenColor="#ff6b7d" side={THREE.DoubleSide} />
    </mesh>
  )
}

function Shell() {
  const level = useStore((s) => s.houseLights)
  const carpet = useMaps(CARPET, [5, 2.2])
  const floorGeo = useMemo(() => {
    const g = new THREE.PlaneGeometry(ROOM.w, 4.4)
    g.setAttribute('uv2', g.attributes.uv)
    return g
  }, [])
  const downlights = useMemo(() => {
    const out: [number, number][] = []
    for (let z = -5; z <= 6; z += 2.2) for (const x of [-3, 0, 3]) out.push([x, z])
    return out
  }, [])
  const glow = useRef<THREE.MeshBasicMaterial>(null!)
  useFrame(() => glow.current && glow.current.color.setScalar(0.15 + level * 2.2))
  return (
    <group>
      {/* front floor (below the first row) */}
      <mesh geometry={floorGeo} rotation-x={-Math.PI / 2} position={[0, 0, SCREEN.z + 2.6]} receiveShadow>
        <meshStandardMaterial {...carpet} aoMapIntensity={0.8} color="#cfd2dc" />
      </mesh>
      <mesh rotation-x={-Math.PI / 2} position={[0, 0, 2]} receiveShadow>
        <planeGeometry args={[ROOM.w, 10]} />
        <meshStandardMaterial {...carpet} color="#cfd2dc" />
      </mesh>
      <SlatWall side={-1} />
      <SlatWall side={1} />
      <WallWash side={-1} level={level} />
      <WallWash side={1} level={level} />
      {/* screen wall, back wall, ceiling */}
      <mesh position={[0, ROOM.h / 2, SCREEN.z - 0.05]}>
        <planeGeometry args={[ROOM.w, ROOM.h]} />
        <meshStandardMaterial color="#050404" roughness={1} />
      </mesh>
      <mesh position={[0, ROOM.h / 2 + rowY(ROWS - 1) / 2, ROOM.d / 2 - 1]} rotation-y={Math.PI}>
        <planeGeometry args={[ROOM.w, ROOM.h + rowY(ROWS - 1)]} />
        <meshStandardMaterial color="#0d0b0b" roughness={1} />
      </mesh>
      <mesh position={[0, ROOM.h + 0.6, 0]} rotation-x={Math.PI / 2}>
        <planeGeometry args={[ROOM.w, ROOM.d]} />
        <meshStandardMaterial color="#070606" roughness={1} />
      </mesh>
      {/* pin-hole downlights */}
      <instancedMesh
        ref={(m) => {
          if (!m) return
          const o = new THREE.Object3D()
          downlights.forEach(([x, z], i) => {
            o.position.set(x, ROOM.h + 0.59, z)
            o.rotation.x = Math.PI / 2
            o.updateMatrix()
            m.setMatrixAt(i, o.matrix)
          })
          m.instanceMatrix.needsUpdate = true
        }}
        args={[undefined, undefined, downlights.length]}
      >
        <circleGeometry args={[0.05, 24]} />
        <meshBasicMaterial ref={glow} toneMapped={false} />
      </instancedMesh>
      {downlights
        .filter((_, i) => i % 6 === 4)
        .map(([x, z], i) => (
          <Spot key={i} from={[x, ROOM.h + 0.55, z]} to={[x, 0, z]} angle={0.5} penumbra={0.9} intensity={level * 14} distance={7} decay={1.7} color="#ffd8b0" />
        ))}
      <Curtain x={-SCREEN.w / 2 - 0.75} w={1.9} />
      <Curtain x={SCREEN.w / 2 + 0.75} w={1.9} />
      {/* screen masking + low stage */}
      <mesh position={[0, 0.2, SCREEN.z + 0.6]} receiveShadow castShadow>
        <boxGeometry args={[ROOM.w, 0.4, 1.1]} />
        <meshStandardMaterial color="#0a0908" roughness={0.6} />
      </mesh>
      <ambientLight intensity={0.02 + level * 0.12} color="#ffd8b8" />
    </group>
  )
}

/* ----------------------------------------------------------------- Scene */

export default function Cinema() {
  const q = useQuality()
  // Frame the screen edge-to-edge (plus the inner curtain folds) for a 1.6:1 view;
  // narrower windows keep that width by widening the lens.
  const fov = 40
  const hfov = 2 * Math.atan(Math.tan((fov * Math.PI) / 360) * 1.6)
  const dist = (SCREEN.w / 2 + 0.35) / Math.tan(hfov / 2)
  useShot({
    position: [0, SCREEN.y, SCREEN.z + dist],
    target: [0, SCREEN.y, SCREEN.z],
    from: { position: [0, SCREEN.y + 0.8, SCREEN.z + dist + 5], target: [0, SCREEN.y, SCREEN.z] },
    duration: 3.5,
    fov,
    fit: 'fov',
    parallax: 0.25,
    focus: dist,
  })
  return (
    <>
      <color attach="background" args={['#020101']} />
      <fogExp2 attach="fog" args={['#060404', 0.018]} />
      {/* real cinema auditorium HDRI: reflections and soft fill only, never seen directly */}
      <Environment files="/hdr/cinema_hall_2k.hdr" environmentIntensity={0.14} resolution={q.envResolution} />
      <Shell />
      <Risers />
      <Screen SCREEN={SCREEN} />
      {/* projector beam from the booth port */}
      <VolSpot
        position={[0, ROOM.h + rowY(ROWS - 1) * 0.5, ROOM.d / 2 - 1.1]}
        target={[0, SCREEN.y, SCREEN.z]}
        color="#dfe6ff"
        intensity={3}
        angle={0.2}
        penumbra={0.3}
        distance={20}
        opacity={0.07}
        radiusTop={0.04}
      />
      <Dust count={700} box={[7, 4.5, 14]} color="#d8e0ff" size={0.045} speed={0.25} />
    </>
  )
}

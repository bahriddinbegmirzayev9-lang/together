import { Environment, useGLTF, useTexture } from '@react-three/drei'
import { useFrame, type ThreeEvent } from '@react-three/fiber'
import { useMemo, useRef } from 'react'
import * as THREE from 'three'
import { MeshSurfaceSampler } from 'three/examples/jsm/math/MeshSurfaceSampler.js'
import { KeyLight, useShot } from '../components/Atmosphere'
import { Fireworks, Snowfall } from '../components/WinterFx'
import { useQuality, useTier } from '../store'

/*
 * New Year — a snowy forest clearing at night.
 * Real assets (Poly Haven, CC0): fir_tree_01 (photoscanned, 3 LODs built from the
 * 7.4M-triangle source), street_lamp_01, wooden_lantern_01, tree_stump_01,
 * snow_02 PBR set, kloppenheim_02_puresky HDRI. See ASSET_MANIFEST.md.
 */

const HERO = {
  ultra: '/models/web/fir_sapling_full.glb', // untouched scan geometry (1.5M tris)
  high: '/models/web/fir_sapling_full.glb',
  balanced: '/models/web/fir_sapling_lod1.glb',
  performance: '/models/web/fir_sapling_lod1.glb',
} as const
const FOREST_TALL = {
  ultra: '/models/web/fir_tree_01_high.glb',
  high: '/models/web/fir_tree_01_high.glb',
  balanced: '/models/web/fir_tree_01_low.glb',
  performance: '/models/web/fir_tree_01_low.glb',
} as const
const FOREST_YOUNG = '/models/web/fir_sapling_lod1.glb'
const HERO_SCALE = 1.3 // sapling "a" is 8.7 m tall in the source; ~11.3 m here

const rand = (() => {
  let s = 1234
  return () => ((s = (s * 16807) % 2147483647) / 2147483647)
})()

/* ------------------------------------------------------------ helpers */

/** Accumulated snow on upward-facing surfaces (world-space normal). */
function addSnow(material: THREE.Material, amount: number) {
  const m = material as THREE.MeshStandardMaterial
  if (m.userData.snowy) return m
  m.userData.snowy = true
  m.onBeforeCompile = (shader) => {
    shader.uniforms.snowAmount = { value: amount }
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vSnowN;')
      .replace(
        '#include <beginnormal_vertex>',
        `#include <beginnormal_vertex>
        mat3 snowM = mat3(modelMatrix);
        #ifdef USE_INSTANCING
          snowM = snowM * mat3(instanceMatrix);
        #endif
        vSnowN = normalize(snowM * objectNormal);`,
      )
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vSnowN;\nuniform float snowAmount;')
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        float snowy = smoothstep(0.25, 0.75, normalize(vSnowN).y) * snowAmount;
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.86, 0.9, 0.97), snowy);`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        roughnessFactor = mix(roughnessFactor, 0.55, smoothstep(0.25, 0.75, normalize(vSnowN).y) * snowAmount);`,
      )
  }
  m.customProgramCacheKey = () => 'snow' + amount
  m.needsUpdate = true
  return m
}

/** Prepare scanned materials: needles are real geometry, so render them opaque. */
function prepareTreeMaterials(root: THREE.Object3D, snow: number) {
  root.traverse((o) => {
    const mesh = o as THREE.Mesh
    if (!mesh.isMesh) return
    mesh.castShadow = true
    mesh.receiveShadow = true
    const mat = mesh.material as THREE.MeshStandardMaterial
    mat.transparent = false
    mat.depthWrite = true
    mat.alphaTest = 0
    mat.side = THREE.DoubleSide
    mat.envMapIntensity = 0.9
    addSnow(mat, mat.name.includes('twig') ? snow : snow * 0.7)
  })
}

/** Offset that stands a (possibly quantized) tree variant on its trunk base at the origin. */
function groundOffset(variant: THREE.Object3D) {
  variant.updateMatrixWorld(true)
  const box = new THREE.Box3()
  variant.traverse((o) => {
    const m = o as THREE.Mesh
    const n = (m.material as THREE.Material | undefined)?.name ?? ''
    if (m.isMesh && (n.includes('trunk') || (n.endsWith('branches') && !n.includes('dead')))) box.expandByObject(m)
  })
  const c = box.getCenter(new THREE.Vector3())
  return new THREE.Vector3(-c.x, -box.min.y, -c.z)
}

/* --------------------------------------------------------------- Ground */

function SnowGround() {
  const q = useQuality()
  const tex = useTexture({
    map: '/textures/snow_02/snow_02_diff.webp',
    normalMap: '/textures/snow_02/snow_02_nor.webp',
    roughnessMap: '/textures/snow_02/snow_02_rough.webp',
    displacementMap: '/textures/snow_02/snow_02_disp.webp',
  })
  useMemo(() => {
    Object.entries(tex).forEach(([k, t]) => {
      t.wrapS = t.wrapT = THREE.RepeatWrapping
      t.repeat.set(36, 36)
      t.anisotropy = 16
      t.colorSpace = k === 'map' ? THREE.SRGBColorSpace : THREE.NoColorSpace
      t.needsUpdate = true
    })
  }, [tex])
  const geo = useMemo(() => {
    const seg = Math.round(420 * q.detail)
    const g = new THREE.PlaneGeometry(220, 220, seg, seg).rotateX(-Math.PI / 2)
    const p = g.attributes.position
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i)
      const z = p.getZ(i)
      const r = Math.hypot(x, z)
      // soft drifts away from the clearing, a gentle mound around the tree
      const drift =
        (Math.sin(x * 0.11 + Math.cos(z * 0.07) * 2) * 0.45 + Math.sin(z * 0.17 + x * 0.05) * 0.3) *
          THREE.MathUtils.smoothstep(r, 9, 30) +
        Math.exp(-(r * r) / 18) * 0.35
      p.setY(i, drift)
    }
    g.computeVertexNormals()
    return g
  }, [q.detail])
  return (
    <mesh geometry={geo} receiveShadow>
      <meshStandardMaterial
        {...tex}
        displacementScale={0.12}
        displacementBias={-0.06}
        normalScale={new THREE.Vector2(0.9, 0.9)}
        color="#f2f6ff"
        envMapIntensity={0.7}
      />
    </mesh>
  )
}

/* ------------------------------------------------------------ Hero tree */

function HeroTree() {
  const tier = useTier()
  const q = useQuality()
  const gltf = useGLTF(HERO[tier], true, true)
  const bulbs = useRef<THREE.InstancedMesh>(null!)
  const { tree, deco } = useMemo(() => {
    // Three scanned saplings share one trunk line, rotated 120° apart: a full, lush
    // Christmas-tree silhouette made only of real scanned branches.
    const variant = new THREE.Group()
    let targetH = 0
    ;(['a', 'b', 'c'] as const).forEach((id, i) => {
      const v = gltf.scene.getObjectByName(`fir_sapling_medium_${id}_LOD0`)!.clone(true)
      v.parent = null
      v.position.add(groundOffset(v))
      v.updateMatrixWorld(true)
      const h = new THREE.Box3().setFromObject(v).max.y
      if (i === 0) targetH = h
      const holder = new THREE.Group()
      holder.add(v)
      holder.scale.setScalar(targetH / h)
      holder.rotation.y = (i * Math.PI * 2) / 3 + 0.3
      variant.add(holder)
    })
    variant.traverse((o) => {
      const m = o as THREE.Mesh
      if (m.isMesh) m.material = (m.material as THREE.Material).clone()
    })
    prepareTreeMaterials(variant, 0.32)
    variant.traverse((o) => {
      const m = o as THREE.Mesh
      if (m.isMesh && (m.material as THREE.Material).name.includes('twig')) (m.material as THREE.MeshStandardMaterial).envMapIntensity = 1.6
    })
    variant.updateMatrixWorld(true)
    // Sample the outer shell of the real foliage to hang ornaments where branches are.
    const samples: THREE.Vector3[] = []
    variant.traverse((o) => {
      const mesh = o as THREE.Mesh
      if (!mesh.isMesh || !(mesh.material as THREE.Material).name.includes('twig')) return
      const sampler = new MeshSurfaceSampler(mesh).build()
      const rel = mesh.matrixWorld
      const v = new THREE.Vector3()
      for (let i = 0; i < 4000; i++) {
        sampler.sample(v)
        samples.push(v.clone().applyMatrix4(rel))
      }
    })
    // Keep only the outermost points per height band.
    const bands = new Map<number, number>()
    for (const p of samples) {
      const b = Math.floor(p.y * 2)
      bands.set(b, Math.max(bands.get(b) ?? 0, Math.hypot(p.x, p.z)))
    }
    const top = Math.max(...samples.map((p) => p.y))
    const outer = samples.filter((p) => {
      const r = Math.hypot(p.x, p.z)
      return r > (bands.get(Math.floor(p.y * 2)) ?? 0) * 0.72 && p.y > top * 0.1 && p.y < top * 0.93
    })
    const pick = (n: number) => Array.from({ length: Math.min(n, outer.length) }, () => outer[Math.floor(rand() * outer.length)])
    return { tree: variant, deco: { baubles: pick(120), lights: pick(Math.round(700 * Math.max(0.5, q.detail))) } }
  }, [gltf, q.detail])

  const baubleColors = useMemo(() => ['#8e0f1f', '#c9a24a', '#d9dde3', '#6e0c18', '#b5893a'].map((c) => new THREE.Color(c)), [])
  const warm = useMemo(() => new THREE.Color('#ffd7a0'), [])
  const tmp = useMemo(() => new THREE.Color(), [])
  const phases = useMemo(() => deco.lights.map(() => rand() * Math.PI * 2), [deco])
  useFrame((s) => {
    const m = bulbs.current
    if (!m) return
    const t = s.clock.elapsedTime
    for (let i = 0; i < deco.lights.length; i++) {
      const k = 3.2 + Math.sin(t * 1.3 + phases[i]) * 0.9 + (Math.sin(t * 7 + phases[i] * 3) > 0.985 ? 2 : 0)
      m.setColorAt(i, tmp.copy(warm).multiplyScalar(k))
    }
    if (m.instanceColor) m.instanceColor.needsUpdate = true
  })

  return (
    <group scale={HERO_SCALE}>
      <primitive object={tree} />
      <instancedMesh
        ref={(m) => {
          if (!m) return
          const o = new THREE.Object3D()
          deco.baubles.forEach((p, i) => {
            o.position.copy(p).add(new THREE.Vector3(0, -0.07, 0))
            o.scale.setScalar(0.06 + rand() * 0.035)
            o.updateMatrix()
            m.setMatrixAt(i, o.matrix)
            m.setColorAt(i, baubleColors[i % baubleColors.length])
          })
          m.instanceMatrix.needsUpdate = true
          m.computeBoundingSphere()
        }}
        args={[undefined, undefined, deco.baubles.length]}
        castShadow
      >
        <sphereGeometry args={[1, 32, 24]} />
        <meshPhysicalMaterial metalness={1} roughness={0.06} clearcoat={1} clearcoatRoughness={0.03} envMapIntensity={1.6} />
      </instancedMesh>
      <instancedMesh
        ref={(m) => {
          if (!m) return
          bulbs.current = m
          const o = new THREE.Object3D()
          deco.lights.forEach((p, i) => {
            o.position.copy(p)
            o.scale.setScalar(0.022)
            o.updateMatrix()
            m.setMatrixAt(i, o.matrix)
            m.setColorAt(i, warm)
          })
          m.instanceMatrix.needsUpdate = true
          m.computeBoundingSphere()
        }}
        args={[undefined, undefined, deco.lights.length]}
      >
        <sphereGeometry args={[1, 10, 8]} />
        <meshBasicMaterial toneMapped={false} />
      </instancedMesh>
      {/* warm light the fairy lights cast into the branches and onto the snow */}
      {[
        [0, 6, 0, 5],
        [0, 3, 0, 6],
        [0, 4.2, 2.2, 4],
        [0, 1.2, 3, 6],
      ].map(([x, y, z, i], k) => (
        <pointLight key={k} position={[x, y, z]} color="#ffd1a0" intensity={i} distance={9} decay={1.8} />
      ))}
    </group>
  )
}

/* -------------------------------------------------------------- Forest */

type ForestPart = { geo: THREE.BufferGeometry; mat: THREE.Material; mats: THREE.Matrix4[] }

/** Instance every mesh of the named variants at the given spots (one draw call per mesh). */
function instanceVariants(scene: THREE.Object3D, names: string[], spots: THREE.Matrix4[], snow: number): ForestPart[] {
  const out: ForestPart[] = []
  names.forEach((name, vi) => {
    const variant = scene.getObjectByName(name)
    if (!variant) return
    const off = groundOffset(variant)
    const fix = new THREE.Matrix4().makeTranslation(off.x, off.y, off.z)
    variant.traverse((o) => {
      const mesh = o as THREE.Mesh
      if (!mesh.isMesh) return
      const local = new THREE.Matrix4().multiplyMatrices(fix, mesh.matrixWorld)
      const mat = (mesh.material as THREE.Material).clone()
      prepareTreeMaterials(new THREE.Mesh(mesh.geometry, mat), snow)
      out.push({ geo: mesh.geometry, mat, mats: spots.filter((_, i) => i % names.length === vi).map((m) => m.clone().multiply(local)) })
    })
  })
  return out
}

function scatter(count: number, rMin: number, rMax: number, sMin: number, sMax: number) {
  return Array.from({ length: count }, (_, i) => {
    const a = (i / count) * Math.PI * 2 + rand() * 0.3
    const r = rMin + rand() * (rMax - rMin)
    const s = sMin + rand() * (sMax - sMin)
    return new THREE.Matrix4().compose(
      new THREE.Vector3(Math.cos(a) * r, 0, Math.sin(a) * r),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(0, rand() * Math.PI * 2, 0)),
      new THREE.Vector3(s, s * (0.9 + rand() * 0.25), s),
    )
  }).filter((m) => {
    // keep the visitor's side of the clearing open: nothing between the camera and the tree
    const [x, z] = [m.elements[12], m.elements[14]]
    return !(z > 4 && Math.abs(x) < 15)
  })
}

function Forest() {
  const q = useQuality()
  const tier = useTier()
  const tall = useGLTF(FOREST_TALL[tier], true, true)
  const young = useGLTF(FOREST_YOUNG, true, true)
  const parts = useMemo(() => {
    const k = Math.max(0.3, q.particles)
    return [
      ...instanceVariants(tall.scene, ['fir_tree_01_a_LOD0', 'fir_tree_01_b_LOD0', 'fir_tree_01_c_LOD0'], scatter(Math.round(36 * k), 34, 75, 0.75, 1.15), 0.5),
      ...instanceVariants(young.scene, ['fir_sapling_medium_a_LOD0', 'fir_sapling_medium_b_LOD0', 'fir_sapling_medium_c_LOD0'], scatter(Math.round(30 * k), 16, 34, 0.8, 1.35), 0.45),
    ]
  }, [tall, young, q.particles])
  return (
    <group>
      {parts.map((p, i) => (
        <instancedMesh
          key={i}
          ref={(m) => {
            if (!m) return
            p.mats.forEach((mm, k) => m.setMatrixAt(k, mm))
            m.instanceMatrix.needsUpdate = true
            m.computeBoundingSphere()
          }}
          args={[p.geo, p.mat, p.mats.length]}
          castShadow
          receiveShadow
        />
      ))}
    </group>
  )
}

/* ------------------------------------------------------ Props (scanned) */

function StreetLamp({ position, rotY }: { position: [number, number, number]; rotY: number }) {
  const { scene } = useGLTF('/models/street_lamp_01/street_lamp_01.gltf')
  const { obj, bulbs } = useMemo(() => {
    const obj = scene.clone(true)
    const bulbs: THREE.Vector3[] = []
    obj.updateMatrixWorld(true)
    obj.traverse((o) => {
      const m = o as THREE.Mesh
      if (!m.isMesh) return
      m.castShadow = true
      m.receiveShadow = true
      const mat = (m.material as THREE.MeshStandardMaterial).clone()
      if (mat.name.includes('bulb')) {
        mat.emissive = new THREE.Color('#ffc988')
        mat.emissiveIntensity = 14
        mat.toneMapped = false
        const box = new THREE.Box3().setFromObject(m)
        bulbs.push(box.getCenter(new THREE.Vector3()))
      }
      if (mat.name.includes('glass')) {
        mat.emissive = new THREE.Color('#ffb56a')
        mat.emissiveIntensity = 1.2
      }
      if (!mat.name.includes('glass') && !mat.name.includes('bulb')) addSnow(mat, 0.6)
      m.material = mat
    })
    return { obj, bulbs }
  }, [scene])
  return (
    <group position={position} rotation-y={rotY}>
      <primitive object={obj} />
      {bulbs.slice(0, 1).map((b, i) => (
        <pointLight key={i} position={[b.x, b.y - 0.1, b.z]} color="#ffbf7a" intensity={9} distance={11} decay={1.8} />
      ))}
    </group>
  )
}

function Lantern({ position, light }: { position: [number, number, number]; light: boolean }) {
  const { scene } = useGLTF('/models/wooden_lantern_01/wooden_lantern_01.gltf')
  const obj = useMemo(() => {
    const o = scene.clone(true)
    o.traverse((c) => {
      const m = c as THREE.Mesh
      if (!m.isMesh) return
      m.castShadow = true
      const mat = (m.material as THREE.MeshStandardMaterial).clone()
      if (mat.name.includes('glass')) {
        mat.emissive = new THREE.Color('#ff9f45')
        mat.emissiveIntensity = 2.5
      }
      m.material = mat
    })
    return o
  }, [scene])
  const flame = useRef<THREE.PointLight>(null)
  useFrame((s) => {
    if (flame.current) flame.current.intensity = 1.6 + Math.sin(s.clock.elapsedTime * 11 + position[0]) * 0.25 + Math.sin(s.clock.elapsedTime * 23) * 0.15
  })
  return (
    <group position={position} scale={1.6}>
      <primitive object={obj} />
      <mesh position={[0, 0.06, 0]}>
        <sphereGeometry args={[0.018, 12, 8]} />
        <meshBasicMaterial color="#ffb050" toneMapped={false} />
      </mesh>
      {light && <pointLight ref={flame} position={[0, 0.08, 0]} color="#ff9a3c" distance={4} decay={2} />}
    </group>
  )
}

function Stump({ position, rotY, scale }: { position: [number, number, number]; rotY: number; scale: number }) {
  const { scene } = useGLTF('/models/tree_stump_01/tree_stump_01.gltf')
  const obj = useMemo(() => {
    const o = scene.clone(true)
    o.traverse((c) => {
      const m = c as THREE.Mesh
      if (!m.isMesh) return
      m.castShadow = true
      m.receiveShadow = true
      m.material = addSnow((m.material as THREE.Material).clone(), 0.85)
    })
    return o
  }, [scene])
  return <primitive object={obj} position={position} rotation-y={rotY} scale={scale} />
}

/* ----------------------------------------------------------------- Scene */

export default function NewYear() {
  const q = useQuality()
  useShot({
    position: [2.2, 1.75, 17],
    target: [0, 5.2, 0],
    from: { position: [-6, 10, 42], target: [0, 6, 0] },
    duration: 4.5,
    fov: 42,
    parallax: 1.1,
    focus: 17,
  })
  const launchAt = useRef<((p?: THREE.Vector3) => void) | null>(null)
  const onSky = (e: ThreeEvent<MouseEvent>) => {
    if (e.point.y < 8) return
    e.stopPropagation()
    const p = e.ray.origin.clone().addScaledVector(e.ray.direction, 60)
    p.y = Math.max(p.y, 22)
    launchAt.current?.(p)
  }
  return (
    <>
      <fogExp2 attach="fog" args={['#0b1424', 0.0105]} />
      <Environment
        files="/hdr/kloppenheim_02_puresky_2k.hdr"
        background
        backgroundIntensity={0.22}
        environmentIntensity={0.5}
        backgroundRotation={[0, 1.2, 0]}
        environmentRotation={[0, 1.2, 0]}
        resolution={q.envResolution}
      />
      {/* invisible sky dome for click-to-launch */}
      <mesh onClick={onSky} visible={false}>
        <sphereGeometry args={[150, 16, 8]} />
        <meshBasicMaterial side={THREE.BackSide} />
      </mesh>
      <hemisphereLight args={['#5a74b8', '#0d1220', 0.25]} />
      <KeyLight position={[-18, 30, 14]} color="#a9bfff" intensity={0.9} extent={22} />
      <SnowGround />
      <HeroTree />
      <Forest />
      <StreetLamp position={[-6.5, 0, 6]} rotY={0.6} />
      <StreetLamp position={[6.8, 0, 5]} rotY={-0.7} />
      <StreetLamp position={[-8, 0, -6]} rotY={2.3} />
      <StreetLamp position={[8.5, 0, -5]} rotY={-2.2} />
      {[
        [-3.4, 3.6, true],
        [3.6, 3.2, true],
        [-1.3, 4.6, false],
        [1.6, 4.5, false],
        [4.9, 0.4, true],
        [-4.8, -0.2, false],
      ].map(([x, z, l], i) => (
        <Lantern key={i} position={[x as number, 0.27, z as number]} light={l as boolean} />
      ))}
      <Stump position={[-5, 0.05, 11]} rotY={0.4} scale={1.1} />
      <Stump position={[9, 0.05, 12]} rotY={2.1} scale={0.9} />
      <Stump position={[-11, 0.05, 1]} rotY={1.2} scale={1.3} />
      <Snowfall />
      <Fireworks launchAt={launchAt} />
    </>
  )
}

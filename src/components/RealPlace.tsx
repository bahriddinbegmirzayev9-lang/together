import { Environment, useGLTF, useTexture } from '@react-three/drei'
import { useFrame, useThree, type ThreeElements } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { GroundedSkybox } from 'three/examples/jsm/objects/GroundedSkybox.js'
import { useQuality, useStore, useTier } from '../store'

/**
 * A real photographed location. The 360° photo is projected onto a flat ground so scanned
 * props stand on the actual floor, the matching HDRI lights them, and a shadow-catcher
 * plane lets them cast shadows onto the photo.
 */
export function RealPlace({
  name,
  height = 1.6,
  radius = 14,
  face = 0.25,
  tint = '#ffffff',
  light = 1,
  shadow = 0.5,
}: {
  name: string
  /** Height of the photographer's camera above the floor, metres. */
  height?: number
  radius?: number
  /** Horizontal photo coordinate (0–1) that ends up straight ahead of the camera (−z). */
  face?: number
  /** Multiplies the photo: grade or dim the location. May exceed 1. */
  tint?: THREE.ColorRepresentation
  /** Image-based light intensity. */
  light?: number
  shadow?: number
}) {
  const rotation = 2 * Math.PI * (face - 0.25)
  const tier = useTier()
  const q = useQuality()
  const gl = useThree((s) => s.gl)
  const sharp = (tier === 'ultra' || tier === 'high') && gl.capabilities.maxTextureSize >= 8192
  const photo = useTexture(`/places/${name}_${sharp ? '8k' : '4k'}.webp`)
  const sky = useMemo(() => {
    photo.colorSpace = THREE.SRGBColorSpace
    photo.anisotropy = gl.capabilities.getMaxAnisotropy()
    photo.needsUpdate = true
    const s = new GroundedSkybox(photo, height, radius, 96)
    s.position.y = height
    s.renderOrder = -1
    s.raycast = () => {}
    return s
  }, [photo, height, radius, gl])
  useEffect(() => {
    const m = sky.material as THREE.MeshBasicMaterial
    m.color.set(tint)
    m.fog = false
  }, [sky, tint])
  useEffect(
    () => () => {
      sky.geometry.dispose()
      ;(sky.material as THREE.Material).dispose()
    },
    [sky],
  )
  return (
    <>
      <Environment files={`/hdr/${name}_1k.hdr`} environmentIntensity={light} environmentRotation={[0, rotation, 0]} />
      <primitive object={sky} rotation-y={rotation} />
      {q.shadows && (
        <mesh rotation-x={-Math.PI / 2} position-y={0.004} receiveShadow raycast={() => {}}>
          <planeGeometry args={[radius, radius]} />
          <shadowMaterial transparent opacity={shadow} />
        </mesh>
      )}
    </>
  )
}

/** A scanned prop from /models/props. `adjust` can tune cloned materials once. */
export function Prop({
  name,
  node,
  center = false,
  adjust,
  ...props
}: { name: string; node?: string; /** Stand the object on y=0, centred on x/z. */ center?: boolean; adjust?: (m: THREE.MeshStandardMaterial, mesh: THREE.Mesh) => void } & Omit<ThreeElements['group'], 'name'>) {
  const { scene } = useGLTF(`/models/props/${name}.glb`, false, true)
  const object = useMemo(() => {
    const src = node ? scene.getObjectByName(node) : scene
    if (!src) throw new Error(`Prop ${name}: node ${node} not found`)
    const o = src.clone(true)
    o.traverse((c) => {
      const mesh = c as THREE.Mesh
      if (!mesh.isMesh) return
      mesh.castShadow = true
      mesh.receiveShadow = true
      if (adjust) {
        const m = (mesh.material as THREE.MeshStandardMaterial).clone()
        adjust(m, mesh)
        mesh.material = m
      }
    })
    if (!center) return o
    const holder = new THREE.Group()
    holder.add(o)
    const box = new THREE.Box3().setFromObject(holder)
    const c = box.getCenter(new THREE.Vector3())
    o.position.sub(new THREE.Vector3(c.x, box.min.y, c.z))
    return holder
    // `adjust` is a one-time setup hook, not reactive
  }, [scene, node, name, center]) // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <group {...props}>
      <primitive object={object} />
    </group>
  )
}

/** Warm candle light with a natural flicker. */
export function CandleLight({ position, intensity = 1.2, distance = 5, shadow = false }: { position: [number, number, number]; intensity?: number; distance?: number; shadow?: boolean }) {
  const ref = useRef<THREE.PointLight>(null!)
  const q = useQuality()
  const reduced = useStore((s) => s.reducedMotion)
  useFrame(({ clock }) => {
    const t = clock.elapsedTime + position[0] * 7
    ref.current.intensity = intensity * (reduced ? 1 : 1 + Math.sin(t * 9) * 0.05 + Math.sin(t * 23.7) * 0.04 + Math.sin(t * 3.1) * 0.05)
  })
  return (
    <pointLight ref={ref} position={position} color="#ffa552" distance={distance} decay={2} castShadow={shadow && q.shadows} shadow-mapSize={[1024, 1024]} shadow-bias={-0.002} shadow-normalBias={0.02} shadow-radius={6} />
  )
}

export const glowingFlame = (m: THREE.MeshStandardMaterial) => {
  if (!m.name.includes('flame')) return
  m.emissive = new THREE.Color('#ffb15c')
  m.emissiveMap = m.map
  m.emissiveIntensity = 7
}

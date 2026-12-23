import { useFrame, useThree } from '@react-three/fiber'
import gsap from 'gsap'
import { useEffect, useRef } from 'react'
import * as THREE from 'three'
import { easing } from 'maath'
import { useStore } from '../store'

/**
 * Cinematic camera: GSAP drives the base pose between shots, maath damping adds
 * a soft pointer parallax on top. Scenes declare shots via `useStore.setCamera`.
 */
export function CameraRig() {
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera
  const goal = useStore((s) => s.camera)
  const phase = useStore((s) => s.phase)
  const reduced = useStore((s) => s.reducedMotion)
  const pose = useRef({ px: 0, py: 2, pz: 12, tx: 0, ty: 1.5, tz: 0, fov: 40 })
  const parallax = useRef(new THREE.Vector2())
  const tmp = useRef({ right: new THREE.Vector3(), up: new THREE.Vector3(), dir: new THREE.Vector3(), tgt: new THREE.Vector3() })

  useEffect(() => {
    const p = pose.current
    if (goal.from) {
      gsap.killTweensOf(p)
      Object.assign(p, {
        px: goal.from.position[0], py: goal.from.position[1], pz: goal.from.position[2],
        tx: goal.from.target[0], ty: goal.from.target[1], tz: goal.from.target[2],
      })
    }
    const to = {
      px: goal.position[0], py: goal.position[1], pz: goal.position[2],
      tx: goal.target[0], ty: goal.target[1], tz: goal.target[2],
      fov: goal.fov ?? 40,
    }
    const duration = reduced ? 0 : goal.duration ?? 2.6
    gsap.to(p, { ...to, duration, ease: goal.from ? 'expo.out' : 'power3.inOut', overwrite: true })
  }, [goal, reduced])

  // Exit move: push in toward the target while the curtain closes.
  useEffect(() => {
    if (phase !== 'out' || reduced) return
    const p = pose.current
    const k = 0.45
    gsap.to(p, {
      px: p.px + (p.tx - p.px) * k,
      py: p.py + (p.ty - p.py) * k,
      pz: p.pz + (p.tz - p.pz) * k,
      fov: p.fov + 12,
      duration: 0.95,
      ease: 'power2.in',
      overwrite: true,
    })
  }, [phase, reduced])

  useFrame((state, dt) => {
    const p = pose.current
    const { right, up, dir, tgt } = tmp.current
    const strength = reduced ? 0 : goal.parallax ?? 1
    easing.damp2(parallax.current, [state.pointer.x * strength, state.pointer.y * strength], 0.35, dt)
    tgt.set(p.tx, p.ty, p.tz)
    camera.position.set(p.px, p.py, p.pz)
    // Narrow / portrait screens: dolly back so the art-directed framing still fits.
    const aspect = state.size.width / state.size.height
    const narrow = Math.max(1, 1.6 / aspect)
    let fov = p.fov
    if (goal.fit === 'fov') {
      // keep the horizontal field of view of a 1.6:1 frame
      fov = Math.min(85, (2 * Math.atan(Math.tan((p.fov * Math.PI) / 360) * narrow) * 180) / Math.PI)
    } else if (narrow > 1) {
      camera.position.sub(tgt).multiplyScalar(Math.pow(narrow, 0.75)).add(tgt)
    }
    dir.subVectors(tgt, camera.position).normalize()
    right.crossVectors(dir, camera.up).normalize()
    up.crossVectors(right, dir).normalize()
    camera.position.addScaledVector(right, parallax.current.x * 0.55).addScaledVector(up, parallax.current.y * 0.28)
    camera.lookAt(tgt.addScaledVector(right, parallax.current.x * 0.12))
    if (Math.abs(camera.fov - fov) > 0.01) {
      camera.fov = fov
      camera.updateProjectionMatrix()
    }
  })
  return null
}

import { PerformanceMonitor } from '@react-three/drei'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { Suspense, useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import { useQuality, useStore, useTier } from '../store'
import { CameraRig } from './CameraRig'
import { Effects, PHOTO } from './Effects'
import { SCENES } from './scenes'

function Ready() {
  useEffect(() => {
    // Wait two frames so shaders compile behind the curtain.
    let id = requestAnimationFrame(() => (id = requestAnimationFrame(() => useStore.getState().sceneReady())))
    return () => cancelAnimationFrame(id)
  }, [])
  return null
}

function SceneSwitch() {
  const route = useStore((s) => s.route)
  const Scene = SCENES[route]
  return (
    <Suspense fallback={null}>
      <group key={route}>
        <Scene />
      </group>
      <Ready key={'r' + route} />
    </Suspense>
  )
}

/** Without the composer (Performance tier) the renderer does the tone mapping itself. */
function PlainToneMapping() {
  const gl = useThree((s) => s.gl)
  const route = useStore((s) => s.route)
  useEffect(() => {
    gl.toneMapping = PHOTO.has(route) ? THREE.NeutralToneMapping : THREE.AgXToneMapping
  }, [gl, route])
  return null
}

function FpsProbe() {
  const acc = useRef({ t: 0, n: 0 })
  useFrame((_, dt) => {
    const a = acc.current
    a.t += dt
    a.n++
    if (a.t > 1) {
      useStore.setState({ fps: Math.round(a.n / a.t) })
      a.t = 0
      a.n = 0
    }
  })
  return null
}

export function Stage() {
  const q = useQuality()
  const tier = useTier()
  const auto = useStore((s) => s.tierMode === 'auto')
  const [factor, setFactor] = useState(0.75)
  const dpr = Math.min(devicePixelRatio, q.dpr[0] + (q.dpr[1] - q.dpr[0]) * factor)
  const composer = tier !== 'performance'

  return (
    <Canvas
      key={composer ? 'fx' : 'plain'}
      className="stage"
      dpr={dpr}
      shadows={q.shadows}
      gl={{
        antialias: !composer,
        powerPreference: 'high-performance',
        alpha: false,
        stencil: false,
        toneMapping: THREE.AgXToneMapping,
        toneMappingExposure: 1,
      }}
      camera={{ fov: 40, near: 0.1, far: 500, position: [0, 2, 12] }}
      onCreated={(s) => {
        if (import.meta.env.DEV) (window as unknown as { __r3f: unknown }).__r3f = s
      }}
      aria-label="Interactive 3D environment"
      role="img"
    >
      <PerformanceMonitor
        flipflops={3}
        onChange={({ factor }) => setFactor(factor)}
        onFallback={() => auto && useStore.getState().degradeAuto()}
      />
      <CameraRig />
      <SceneSwitch />
      {composer ? <Effects /> : <PlainToneMapping />}
      <FpsProbe />
    </Canvas>
  )
}

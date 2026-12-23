import { useGLTF } from '@react-three/drei'
import { Component, Suspense, type ReactNode } from 'react'
import { MODELS } from '../assets/manifest'
import { useTier } from '../store'

class Boundary extends Component<{ fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  componentDidCatch(e: unknown) {
    console.warn('[TOGETHER] model failed to load, using procedural fallback', e)
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children
  }
}

function Gltf({ url, scale }: { url: string; scale?: number }) {
  const { scene } = useGLTF(url, true, true)
  return <primitive object={scene.clone()} scale={scale ?? 1} />
}

/** Renders an authored GLB when one is registered, otherwise the procedural fallback. */
export function ModelSlot({ name, children }: { name: string; children: ReactNode }) {
  const tier = useTier()
  const slot = MODELS[name]
  if (!slot?.url) return <>{children}</>
  const lodIndex = { ultra: -1, high: -1, balanced: 0, performance: 1 }[tier]
  const url = (lodIndex >= 0 && slot.lod?.[Math.min(lodIndex, slot.lod.length - 1)]) || slot.url
  return (
    <Boundary fallback={children}>
      <Suspense fallback={children}>
        <Gltf url={url} scale={slot.scale} />
      </Suspense>
    </Boundary>
  )
}

import { Component, type ReactNode } from 'react'
import { Stage } from './engine/Stage'
import { useStore } from './store'
import { Fallback } from './ui/Fallback'
import { Interface } from './ui/Interface'

class GLBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  componentDidCatch(e: unknown) {
    console.error('[TOGETHER] 3D renderer failed, switching to the 2D experience', e)
  }
  render() {
    return this.state.failed ? <Fallback reason="The 3D renderer stopped unexpectedly." /> : this.props.children
  }
}

export function App() {
  const webgl = useStore((s) => s.caps.webgl)
  if (!webgl) return <Fallback reason="This browser or device does not support WebGL." />
  return (
    <GLBoundary>
      <Stage />
      <Interface />
    </GLBoundary>
  )
}

import { Bloom, DepthOfField, EffectComposer, N8AO, Noise, SMAA, ToneMapping, Vignette } from '@react-three/postprocessing'
import { BlendFunction, ToneMappingMode } from 'postprocessing'
import type { ReactElement } from 'react'
import { useQuality, useStore, useTier, type Route } from '../store'

/** Art direction per environment. */
const FX: Record<Route, { bloom: number; threshold: number; ao: number; aoIntensity: number; vignette: number; range: number }> = {
  home: { bloom: 0.9, threshold: 0.82, ao: 1.2, aoIntensity: 2.2, vignette: 0.55, range: 6 },
  couples: { bloom: 1.1, threshold: 0.78, ao: 1, aoIntensity: 2, vignette: 0.5, range: 5 },
  cinema: { bloom: 0.8, threshold: 0.85, ao: 0.9, aoIntensity: 2.5, vignette: 0.7, range: 9 },
  newyear: { bloom: 1.3, threshold: 0.75, ao: 1.4, aoIntensity: 2, vignette: 0.5, range: 10 },
  games: { bloom: 0.7, threshold: 0.86, ao: 0.6, aoIntensity: 2.4, vignette: 0.65, range: 2.2 },
  memory: { bloom: 0.6, threshold: 0.88, ao: 0.8, aoIntensity: 2, vignette: 0.55, range: 2.5 },
  party: { bloom: 1.6, threshold: 0.7, ao: 1, aoIntensity: 1.8, vignette: 0.6, range: 7 },
}

/** Scenes set in photographed locations: the neutral curve keeps the photo's own colours. */
export const PHOTO = new Set<Route>(['home', 'couples', 'games', 'memory', 'party'])

export function Effects() {
  const q = useQuality()
  const tier = useTier()
  const route = useStore((s) => s.route)
  const focus = useStore((s) => s.camera.focus)
  if (tier === 'performance') return null
  const fx = FX[route]
  const effects: ReactElement[] = []
  if (q.ao)
    effects.push(
      <N8AO key="ao" quality={q.ao} aoRadius={fx.ao} intensity={fx.aoIntensity} distanceFalloff={1} halfRes={tier !== 'ultra'} depthAwareUpsampling />,
    )
  if (q.dof && focus)
    effects.push(<DepthOfField key="dof" worldFocusDistance={focus} worldFocusRange={fx.range} bokehScale={3} />)
  if (q.bloom)
    effects.push(<Bloom key="bloom" mipmapBlur intensity={fx.bloom} luminanceThreshold={fx.threshold} luminanceSmoothing={0.25} radius={0.75} />)
  effects.push(<ToneMapping key="tm" mode={PHOTO.has(route) ? ToneMappingMode.NEUTRAL : ToneMappingMode.AGX} />)
  effects.push(<Vignette key="vig" offset={0.28} darkness={fx.vignette} />)
  if (q.filmGrain && !PHOTO.has(route)) effects.push(<Noise key="grain" premultiply blendFunction={BlendFunction.SOFT_LIGHT} opacity={0.35} />)
  if (q.antialias === 'smaa') effects.push(<SMAA key="smaa" />)

  return (
    <EffectComposer key={tier} multisampling={q.antialias === 'msaa' ? 4 : 0} enableNormalPass={false}>
      {effects}
    </EffectComposer>
  )
}

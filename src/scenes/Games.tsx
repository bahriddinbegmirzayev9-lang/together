import { useFrame } from '@react-three/fiber'
import gsap from 'gsap'
import { easing } from 'maath'
import { useEffect, useMemo, useRef, useState } from 'react'
import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { VolSpot, useShot } from '../components/Atmosphere'
import { CandleLight, Prop, RealPlace, glowingFlame } from '../components/RealPlace'
import { canvasTexture } from '../engine/textures'
import { useStore } from '../store'
import { useGame, type Symbol } from './gameState'

/*
 * Games — a photographed billiard hall. The card table, chess set, seating and glassware
 * are scanned props; the memory-match game is played on the real table top.
 */

const TABLE_Y = 0.95 // card-local table height; the whole deck is scaled onto the scanned table
const TABLE_TOP = 0.535
const S = 0.2
const CW = 0.62
const CH = 0.88

/* ------------------------------------------------------------ Card art */

function drawSymbol(ctx: CanvasRenderingContext2D, s: Symbol, cx: number, cy: number, r: number) {
  ctx.beginPath()
  switch (s) {
    case 'heart':
      ctx.moveTo(cx, cy + r * 0.9)
      ctx.bezierCurveTo(cx - r * 1.3, cy, cx - r * 0.9, cy - r, cx, cy - r * 0.45)
      ctx.bezierCurveTo(cx + r * 0.9, cy - r, cx + r * 1.3, cy, cx, cy + r * 0.9)
      break
    case 'star':
      for (let i = 0; i < 10; i++) {
        const rr = i % 2 ? r * 0.42 : r
        const a = (i / 10) * Math.PI * 2 - Math.PI / 2
        ctx.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr)
      }
      break
    case 'moon':
      ctx.arc(cx, cy, r, 0.3 * Math.PI, 1.7 * Math.PI, false)
      ctx.arc(cx + r * 0.45, cy - r * 0.1, r * 0.78, 1.62 * Math.PI, 0.38 * Math.PI, true)
      break
    case 'sun':
      ctx.arc(cx, cy, r * 0.5, 0, Math.PI * 2)
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2
        ctx.moveTo(cx + Math.cos(a) * r * 0.62, cy + Math.sin(a) * r * 0.62)
        ctx.lineTo(cx + Math.cos(a + 0.12) * r, cy + Math.sin(a + 0.12) * r)
        ctx.lineTo(cx + Math.cos(a + 0.26) * r * 0.62, cy + Math.sin(a + 0.26) * r * 0.62)
      }
      break
    case 'flower':
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2
        ctx.moveTo(cx, cy)
        ctx.ellipse(cx + Math.cos(a) * r * 0.5, cy + Math.sin(a) * r * 0.5, r * 0.45, r * 0.22, a, 0, Math.PI * 2)
      }
      break
    case 'note':
      ctx.ellipse(cx - r * 0.3, cy + r * 0.55, r * 0.32, r * 0.24, -0.4, 0, Math.PI * 2)
      ctx.rect(cx - r * 0.02, cy - r * 0.9, r * 0.1, r * 1.45)
      ctx.moveTo(cx, cy - r * 0.9)
      ctx.quadraticCurveTo(cx + r * 0.8, cy - r * 0.6, cx + r * 0.5, cy - r * 0.05)
      ctx.quadraticCurveTo(cx + r * 0.55, cy - r * 0.45, cx + r * 0.08, cy - r * 0.55)
      break
  }
  ctx.closePath()
  ctx.fill('evenodd')
}

function cardFace(s: Symbol) {
  const W = 512
  const H = 728
  const art = (foilOnly: boolean) =>
    canvasTexture(W, H, (ctx) => {
      if (!foilOnly) {
        const g = ctx.createLinearGradient(0, 0, W, H)
        g.addColorStop(0, '#fbf6ec')
        g.addColorStop(1, '#efe5d2')
        ctx.fillStyle = g
      } else ctx.fillStyle = '#000'
      ctx.fillRect(0, 0, W, H)
      const foil = ctx.createLinearGradient(0, 0, W, H)
      foil.addColorStop(0, '#f6d58a')
      foil.addColorStop(0.5, '#b8862f')
      foil.addColorStop(1, '#f0cf7e')
      ctx.fillStyle = foilOnly ? '#fff' : foil
      ctx.strokeStyle = foilOnly ? '#fff' : '#b8862f'
      ctx.lineWidth = 6
      ctx.strokeRect(26, 26, W - 52, H - 52)
      ctx.lineWidth = 2
      ctx.strokeRect(40, 40, W - 80, H - 80)
      drawSymbol(ctx, s, W / 2, H / 2, 150)
      for (const [x, y] of [[80, 90], [W - 80, H - 90]]) drawSymbol(ctx, s, x, y, 26)
    })
  return { map: art(false), metal: art(true) }
}

function cardBack() {
  const W = 512
  const H = 728
  return canvasTexture(W, H, (ctx) => {
    ctx.fillStyle = '#4a0d1c'
    ctx.fillRect(0, 0, W, H)
    ctx.strokeStyle = 'rgba(232, 190, 110, 0.55)'
    ctx.lineWidth = 2
    for (let i = -H; i < W + H; i += 22) {
      ctx.beginPath()
      ctx.moveTo(i, 0)
      ctx.lineTo(i + H, H)
      ctx.moveTo(i + H, 0)
      ctx.lineTo(i, H)
      ctx.stroke()
    }
    ctx.fillStyle = '#4a0d1c'
    ctx.beginPath()
    ctx.ellipse(W / 2, H / 2, 120, 120, 0, 0, Math.PI * 2)
    ctx.fill()
    ctx.strokeStyle = '#e8be6e'
    ctx.lineWidth = 8
    ctx.strokeRect(24, 24, W - 48, H - 48)
    ctx.lineWidth = 4
    ctx.stroke()
    ctx.fillStyle = '#e8be6e'
    ctx.font = '300 120px "Fraunces Variable", Georgia, serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText('T', W / 2, H / 2 + 6)
  })
}

/* ---------------------------------------------------------------- Card */

function Card({ id, index }: { id: number; index: number }) {
  const card = useGame((s) => s.cards[id])
  const flip = useGame((s) => s.flip)
  const reduced = useStore((s) => s.reducedMotion)
  const [hover, setHover] = useState(false)
  const group = useRef<THREE.Group>(null!)
  const pivot = useRef<THREE.Group>(null!)
  const glow = useRef<THREE.MeshBasicMaterial>(null!)
  const face = useMemo(() => cardFace(card.symbol), [card.symbol])
  const back = useMemo(() => cardBack(), [])
  const body = useMemo(() => new RoundedBoxGeometry(CW, 0.018, CH, 2, 0.03), [])
  const col = index % 4
  const row = Math.floor(index / 4)
  const x = (col - 1.5) * 0.82
  const z = (row - 1) * 1.06
  const up = card.flipped || card.matched
  useEffect(() => {
    const p = pivot.current
    const d = reduced ? 0 : 0.7
    gsap.to(p.rotation, { z: up ? Math.PI : 0, duration: d, ease: 'power3.inOut' })
    gsap.to(p.position, { keyframes: [{ y: reduced ? 0 : 0.35, duration: d / 2, ease: 'power2.out' }, { y: 0, duration: d / 2, ease: 'power2.in' }] })
  }, [up, reduced])
  // deal-in animation on new rounds
  const round = useGame((s) => s.round)
  useEffect(() => {
    if (reduced) return
    gsap.fromTo(group.current.position, { y: 1.4, x: 0, z: -2.2 }, { y: TABLE_Y + 0.012, x, z, duration: 0.9, delay: index * 0.06, ease: 'expo.out' })
  }, [round]) // eslint-disable-line react-hooks/exhaustive-deps
  useFrame((s, dt) => {
    const lift = hover && !up ? 0.06 : card.matched ? 0.02 : 0
    easing.damp(group.current.position, 'y', TABLE_Y + 0.012 + lift, 0.15, dt)
    easing.damp(glow.current, 'opacity', card.matched ? 0.55 + Math.sin(s.clock.elapsedTime * 2 + index) * 0.15 : hover ? 0.25 : 0, 0.3, dt)
  })
  return (
    <group ref={group} position={[x, TABLE_Y + 0.012, z]} rotation-y={(Math.sin(index * 12.9) * 0.04)}>
      <group ref={pivot}>
        <mesh
          geometry={body}
          castShadow
          receiveShadow
          onPointerOver={(e) => {
            e.stopPropagation()
            setHover(true)
            document.body.style.cursor = 'pointer'
          }}
          onPointerOut={() => {
            setHover(false)
            document.body.style.cursor = ''
          }}
          onClick={(e) => {
            e.stopPropagation()
            flip(id)
          }}
        >
          <meshPhysicalMaterial color="#f4ecdc" roughness={0.35} clearcoat={0.6} />
        </mesh>
        {/* back faces up while the card is down */}
        <mesh rotation-x={-Math.PI / 2} position-y={0.0095}>
          <planeGeometry args={[CW - 0.03, CH - 0.03]} />
          <meshPhysicalMaterial map={back} roughness={0.32} clearcoat={1} clearcoatRoughness={0.08} />
        </mesh>
        <mesh rotation-x={Math.PI / 2} rotation-z={Math.PI} position-y={-0.0095}>
          <planeGeometry args={[CW - 0.03, CH - 0.03]} />
          <meshPhysicalMaterial map={face.map} metalnessMap={face.metal} metalness={1} roughness={0.28} clearcoat={0.8} clearcoatRoughness={0.1} />
        </mesh>
      </group>
      <mesh rotation-x={-Math.PI / 2} position-y={-0.008}>
        <planeGeometry args={[CW + 0.22, CH + 0.22]} />
        <meshBasicMaterial ref={glow} color="#7cf2b4" transparent opacity={0} blending={THREE.AdditiveBlending} depthWrite={false} toneMapped={false} />
      </mesh>
    </group>
  )
}

/* ----------------------------------------------------------------- Scene */

export default function Games() {
  useShot({
    position: [-0.05, 1.38, 1.72],
    target: [0, 0.66, -0.2],
    from: { position: [1.8, 1.9, 3.4], target: [0, 0.9, -1] },
    duration: 3.2,
    fov: 42,
    parallax: 0.22,
    focus: 1.8,
  })
  const cards = useGame((s) => s.cards)
  return (
    <>
      <RealPlace name="billiard_hall" face={0.62} height={1.5} radius={9} tint="#e2d5c6" light={0.75} shadow={0.6} />
      <VolSpot position={[0, 2.7, 0.1]} target={[0, 0.5, 0]} color="#ffe0b4" intensity={13} angle={0.62} penumbra={0.8} distance={4} castShadow opacity={0.05} radiusTop={0.12} />
      <Prop name="gothic_coffee_table" />
      <group position={[-0.27, TABLE_TOP - TABLE_Y * S, 0.1]} scale={S}>
        {cards.map((c, i) => (
          <Card key={c.id} id={c.id} index={i} />
        ))}
      </group>
      <Prop name="chess_set" position={[0.4, TABLE_TOP, -0.02]} rotation-y={0.12} scale={0.82} />
      <Prop name="brass_goblets" node="brass_goblet_01" center position={[0.5, TABLE_TOP, -0.46]} scale={0.7} />
      <Prop name="brass_goblets" node="brass_goblet_02" center position={[-0.56, TABLE_TOP, -0.5]} scale={0.7} />
      <Prop name="wine_bottles_01" node="wine_bottles_01_bordeaux" center position={[0.3, TABLE_TOP, -0.52]} />
      <Prop name="brass_candleholders" node="brass_candleholder_02" center position={[-0.2, TABLE_TOP, -0.54]} adjust={glowingFlame} />
      <CandleLight position={[-0.2, TABLE_TOP + 0.46, -0.5]} intensity={0.35} distance={2.5} />
      <Prop name="sofa_02" position={[0, 0, -1.65]} />
      <Prop name="GreenChair_01" position={[-1.55, 0, -0.3]} rotation-y={1.25} />
      <Prop name="GreenChair_01" position={[1.55, 0, -0.35]} rotation-y={-1.3} />
    </>
  )
}

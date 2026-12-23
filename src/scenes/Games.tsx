import { Lightformer } from '@react-three/drei'
import { useFrame } from '@react-three/fiber'
import gsap from 'gsap'
import { easing } from 'maath'
import { useEffect, useMemo, useRef, useState } from 'react'
import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { Dust, Floor, StudioEnv, VolSpot, useShot } from '../components/Atmosphere'
import { ModelSlot } from '../engine/ModelSlot'
import { canvasTexture, felt, leather, parquet, plaster, repeatSet, wood } from '../engine/textures'
import { useQuality, useStore } from '../store'
import { useGame, type Symbol } from './gameState'

const TABLE_Y = 0.95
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

/* --------------------------------------------------------------- Table */

function roundedRect(w: number, h: number, r: number) {
  const s = new THREE.Shape()
  s.moveTo(-w / 2 + r, -h / 2)
  s.lineTo(w / 2 - r, -h / 2)
  s.quadraticCurveTo(w / 2, -h / 2, w / 2, -h / 2 + r)
  s.lineTo(w / 2, h / 2 - r)
  s.quadraticCurveTo(w / 2, h / 2, w / 2 - r, h / 2)
  s.lineTo(-w / 2 + r, h / 2)
  s.quadraticCurveTo(-w / 2, h / 2, -w / 2, h / 2 - r)
  s.lineTo(-w / 2, -h / 2 + r)
  s.quadraticCurveTo(-w / 2, -h / 2, -w / 2 + r, -h / 2)
  return s
}

function Table() {
  const q = useQuality()
  const cloth = useMemo(() => repeatSet(felt(q.textureSize, '#0d4a3a'), 3), [q.textureSize])
  const hide = useMemo(() => repeatSet(leather(q.textureSize, '#2a1410'), 4), [q.textureSize])
  const walnut = useMemo(() => wood(q.textureSize, '#6a3f22', '#2e180a', 'walnut-table'), [q.textureSize])
  const { top, rail, apron } = useMemo(() => {
    const curve = Math.round(24 * q.detail) + 6
    const top = new THREE.ShapeGeometry(roundedRect(4.2, 3.7, 0.9), curve).rotateX(-Math.PI / 2)
    const railShape = roundedRect(4.8, 4.3, 1.15)
    railShape.holes.push(roundedRect(4.2, 3.7, 0.9) as unknown as THREE.Path)
    const rail = new THREE.ExtrudeGeometry(railShape, {
      depth: 0.06,
      bevelEnabled: true,
      bevelThickness: 0.08,
      bevelSize: 0.08,
      bevelSegments: Math.round(8 * q.detail) + 2,
      curveSegments: curve,
    }).rotateX(-Math.PI / 2)
    const apron = new THREE.ExtrudeGeometry(roundedRect(4.7, 4.2, 1.1), { depth: 0.16, bevelEnabled: true, bevelSize: 0.02, bevelThickness: 0.02, curveSegments: curve }).rotateX(-Math.PI / 2)
    return { top, rail, apron }
  }, [q.detail])
  const pedestal = useMemo(() => {
    const pts = [[0.9, 0], [0.9, 0.06], [0.5, 0.12], [0.22, 0.3], [0.18, 0.5], [0.22, 0.7], [0.16, 0.75], [0.16, 0.78], [0.4, 0.8], [0, 0.8]].map(
      ([x, y]) => new THREE.Vector2(x, y),
    )
    return new THREE.LatheGeometry(pts, Math.round(48 * q.detail) + 8)
  }, [q.detail])
  return (
    <ModelSlot name="games.card">
      <group>
        <mesh geometry={top} position-y={TABLE_Y} receiveShadow>
          <meshPhysicalMaterial map={cloth.map} normalMap={cloth.normalMap} roughness={0.95} sheen={0.8} sheenColor="#3fbf8a" />
        </mesh>
        <mesh geometry={rail} position-y={TABLE_Y - 0.02} castShadow receiveShadow>
          <meshPhysicalMaterial map={hide.map} normalMap={hide.normalMap} roughnessMap={hide.roughnessMap} clearcoat={0.4} clearcoatRoughness={0.3} />
        </mesh>
        <mesh geometry={apron} position-y={TABLE_Y - 0.2} castShadow receiveShadow>
          <meshPhysicalMaterial map={walnut.map} normalMap={walnut.normalMap} roughnessMap={walnut.roughnessMap} clearcoat={1} clearcoatRoughness={0.1} />
        </mesh>
        <mesh geometry={pedestal} castShadow>
          <meshPhysicalMaterial map={walnut.map} normalMap={walnut.normalMap} clearcoat={1} clearcoatRoughness={0.1} />
        </mesh>
      </group>
    </ModelSlot>
  )
}

function Chips() {
  const { geo, mats, colors } = useMemo(() => {
    const geo = new THREE.CylinderGeometry(0.11, 0.11, 0.03, 32)
    const mats: THREE.Matrix4[] = []
    const colors: THREE.Color[] = []
    const stacks: [number, number, number, string][] = [
      [-1.95, 1.25, 9, '#b3122e'],
      [-1.7, 1.45, 6, '#0f1f3a'],
      [1.9, -1.3, 11, '#e8e2d4'],
      [1.65, -1.5, 5, '#b3122e'],
    ]
    for (const [x, z, n, c] of stacks)
      for (let i = 0; i < n; i++) {
        mats.push(new THREE.Matrix4().makeTranslation(x + (Math.random() - 0.5) * 0.01, TABLE_Y + 0.016 + i * 0.031, z + (Math.random() - 0.5) * 0.01))
        colors.push(new THREE.Color(c))
      }
    return { geo, mats, colors }
  }, [])
  return (
    <instancedMesh
      ref={(m) => {
        if (!m) return
        mats.forEach((mm, i) => {
          m.setMatrixAt(i, mm)
          m.setColorAt(i, colors[i])
        })
        m.instanceMatrix.needsUpdate = true
        m.computeBoundingSphere()
      }}
      args={[geo, undefined, mats.length]}
      castShadow
      receiveShadow
    >
      <meshPhysicalMaterial roughness={0.35} clearcoat={0.8} />
    </instancedMesh>
  )
}

function Glass({ position }: { position: [number, number, number] }) {
  const q = useQuality()
  const geo = useMemo(() => {
    const pts: THREE.Vector2[] = []
    pts.push(new THREE.Vector2(0.001, 0), new THREE.Vector2(0.11, 0), new THREE.Vector2(0.11, 0.008), new THREE.Vector2(0.015, 0.02))
    pts.push(new THREE.Vector2(0.01, 0.16), new THREE.Vector2(0.02, 0.18))
    for (let i = 0; i <= 16; i++) {
      const t = i / 16
      pts.push(new THREE.Vector2(0.02 + Math.sin(t * Math.PI * 0.6) * 0.085, 0.18 + t * 0.2))
    }
    pts.push(new THREE.Vector2(0.078, 0.385))
    return new THREE.LatheGeometry(pts, Math.round(48 * q.detail) + 8)
  }, [q.detail])
  return (
    <group position={position}>
      <mesh geometry={geo} castShadow>
        <meshPhysicalMaterial color="#ffffff" transmission={1} thickness={0.02} roughness={0.02} ior={1.5} side={THREE.DoubleSide} transparent />
      </mesh>
      <mesh position-y={0.24}>
        <cylinderGeometry args={[0.072, 0.03, 0.08, 32]} />
        <meshPhysicalMaterial color="#6a0d1f" transmission={0.6} thickness={0.1} roughness={0.05} attenuationColor="#5a0010" attenuationDistance={0.05} />
      </mesh>
    </group>
  )
}

function Pendant() {
  const shade = useMemo(() => {
    const pts: THREE.Vector2[] = []
    for (let i = 0; i <= 24; i++) {
      const t = i / 24
      pts.push(new THREE.Vector2(0.08 + Math.pow(t, 1.8) * 0.62, 0.5 - t * 0.5))
    }
    return new THREE.LatheGeometry(pts, 64)
  }, [])
  return (
    <group position={[0, 3.3, 0]}>
      <mesh position-y={1.5}>
        <cylinderGeometry args={[0.008, 0.008, 3]} />
        <meshStandardMaterial color="#111" />
      </mesh>
      <mesh geometry={shade} castShadow>
        <meshPhysicalMaterial color="#b88a3e" metalness={1} roughness={0.25} side={THREE.DoubleSide} clearcoat={0.5} />
      </mesh>
      <mesh position-y={0.05}>
        <sphereGeometry args={[0.07, 24, 16]} />
        <meshStandardMaterial color="#000" emissive="#ffe0b0" emissiveIntensity={12} toneMapped={false} />
      </mesh>
    </group>
  )
}

/* ----------------------------------------------------------------- Scene */

export default function Games() {
  const q = useQuality()
  useShot({
    position: [0, 4.1, 4.4],
    target: [0, TABLE_Y, 0.2],
    from: { position: [3, 7, 9], target: [0, 1, 0] },
    duration: 3,
    fov: 40,
    parallax: 0.6,
    focus: 5.2,
  })
  const cards = useGame((s) => s.cards)
  const floor = useMemo(() => repeatSet(parquet(q.textureSize), 6), [q.textureSize])
  const walls = useMemo(() => repeatSet(plaster(q.textureSize, '#1e2a26', 'lounge'), 3), [q.textureSize])
  return (
    <>
      <color attach="background" args={['#050706']} />
      <fog attach="fog" args={['#050706', 8, 22]} />
      <StudioEnv route="games">
        <Lightformer form="circle" intensity={4} color="#ffe0b0" position={[0, 3, 0]} scale={2} rotation-x={Math.PI / 2} />
        <Lightformer form="rect" intensity={0.6} color="#7cf2b4" position={[-5, 2, 0]} scale={[3, 4, 1]} rotation-y={Math.PI / 2} />
        <Lightformer form="rect" intensity={0.8} color="#ffb070" position={[5, 2, 3]} scale={[3, 4, 1]} rotation-y={-Math.PI / 2} />
      </StudioEnv>
      <ambientLight intensity={0.05} />
      <VolSpot position={[0, 3.25, 0]} target={[0, 0, 0]} color="#ffe2b8" intensity={45} angle={0.75} penumbra={0.5} distance={7} castShadow opacity={0.12} radiusTop={0.1} />
      <Pendant />
      <Table />
      {cards.map((c, i) => (
        <Card key={c.id} id={c.id} index={i} />
      ))}
      <Chips />
      <Glass position={[-1.85, TABLE_Y, -1.35]} />
      <Glass position={[1.9, TABLE_Y, 1.2]} />
      <mesh position={[0, 3, -7]} receiveShadow>
        <planeGeometry args={[24, 8]} />
        <meshStandardMaterial map={walls.map} normalMap={walls.normalMap} roughnessMap={walls.roughnessMap} />
      </mesh>
      <Floor size={[30, 30]} set={floor} mirror={0.25} roughness={0.5} blur={[300, 100]} />
      <Dust count={250} box={[3, 3.2, 3]} color="#ffe2b8" size={0.04} speed={0.3} />
    </>
  )
}

import { Float, Html, Lightformer, Sparkles } from '@react-three/drei'
import { useFrame } from '@react-three/fiber'
import { easing } from 'maath'
import { useMemo, useRef, useState, type ReactNode } from 'react'
import * as THREE from 'three'
import { Dust, Floor, KeyLight, Sky, StudioEnv, VolSpot, useShot } from '../components/Atmosphere'
import { Die, FilmReel, Heart, MiniFrame, MirrorBall, Snowflake } from '../components/Emblems'
import { ModelSlot } from '../engine/ModelSlot'
import { MODULES, prefetchScene } from '../engine/scenes'
import { marble, repeatSet } from '../engine/textures'
import { useQuality, useStore } from '../store'

/* ---------------------------------------------------------------- Portal */

function archShape(w: number, h: number) {
  const s = new THREE.Shape()
  const r = w / 2
  s.moveTo(-r, 0)
  s.lineTo(-r, h - r)
  s.absarc(0, h - r, r, Math.PI, 0, true)
  s.lineTo(r, 0)
  s.lineTo(-r, 0)
  return s
}

const veilFrag = /* glsl */ `
uniform float time; uniform vec3 color; uniform float hover;
varying vec2 vUv;
float hash(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
float noise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x), mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x), f.y); }
float fbm(vec2 p){ float s=0., a=.5; for(int i=0;i<5;i++){ s+=a*noise(p); p*=2.03; a*=.5; } return s; }
void main(){
  vec2 p = vUv - vec2(0.5, 0.42);
  float r = length(p);
  float ang = atan(p.y, p.x);
  float swirl = fbm(vec2(ang * 1.5 + time * 0.15, r * 5.0 - time * 0.6));
  float core = smoothstep(0.55, 0.0, r);
  float rays = pow(fbm(vec2(ang * 6.0, time * 0.2)), 3.0) * 1.5;
  vec3 c = color * (0.25 + swirl * 0.9 + rays * core) * (0.6 + hover * 0.9);
  c += vec3(1.0) * pow(core, 4.0) * (0.25 + hover * 0.6);
  float edge = smoothstep(0.0, 0.08, vUv.x) * smoothstep(1.0, 0.92, vUv.x) * smoothstep(0.0, 0.04, vUv.y);
  gl_FragColor = vec4(c * 1.6, 0.92 * edge);
}`
const veilVert = /* glsl */ `
varying vec2 vUv;
void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`

function Portal({
  id,
  title,
  tagline,
  color,
  angle,
  radius,
  children,
}: {
  id: (typeof MODULES)[number]['id']
  title: string
  tagline: string
  color: string
  angle: number
  radius: number
  children: ReactNode
}) {
  const q = useQuality()
  const navigate = useStore((s) => s.navigate)
  const [hover, setHover] = useState(false)
  const emblem = useRef<THREE.Group>(null!)
  const light = useRef<THREE.PointLight>(null!)
  const W = 2.3
  const H = 3.7
  const { frame, veil, rim } = useMemo(() => {
    const outer = archShape(W + 0.7, H + 0.4)
    outer.holes.push(archShape(W, H) as unknown as THREE.Path)
    const frame = new THREE.ExtrudeGeometry(outer, {
      depth: 0.5,
      bevelEnabled: true,
      bevelThickness: 0.06,
      bevelSize: 0.05,
      bevelSegments: Math.round(5 * q.detail) + 1,
      curveSegments: Math.round(48 * q.detail),
    }).translate(0, 0, -0.25)
    const veil = new THREE.ShapeGeometry(archShape(W, H), 48)
    // UVs normalised to the arch bounds
    const pos = veil.attributes.position
    const uv = new Float32Array(pos.count * 2)
    for (let i = 0; i < pos.count; i++) {
      uv[i * 2] = pos.getX(i) / W + 0.5
      uv[i * 2 + 1] = pos.getY(i) / H
    }
    veil.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
    const path = new THREE.CurvePath<THREE.Vector3>()
    const r = W / 2 + 0.02
    path.add(new THREE.LineCurve3(new THREE.Vector3(-r, 0, 0.27), new THREE.Vector3(-r, H - r, 0.27)))
    const arc = new THREE.EllipseCurve(0, H - r, r, r, Math.PI, 0, true)
    const pts = arc.getPoints(48).map((p) => new THREE.Vector3(p.x, p.y, 0.27))
    path.add(new THREE.CatmullRomCurve3(pts))
    path.add(new THREE.LineCurve3(new THREE.Vector3(r, H - r, 0.27), new THREE.Vector3(r, 0, 0.27)))
    const rim = new THREE.TubeGeometry(path, 160, 0.045, 12, false)
    return { frame, veil, rim }
  }, [q.detail])
  const stone = useMemo(() => repeatSet(marble(q.textureSize, '#16141a', '#b08a46', 'blackmarble'), 0.35), [q.textureSize])
  const veilMat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: veilVert,
        fragmentShader: veilFrag,
        transparent: true,
        depthWrite: false,
        uniforms: { time: { value: Math.random() * 10 }, color: { value: new THREE.Color(color) }, hover: { value: 0 } },
      }),
    [color],
  )
  useFrame((s, dt) => {
    veilMat.uniforms.time.value += dt
    easing.damp(veilMat.uniforms.hover, 'value', hover ? 1 : 0, 0.25, dt)
    easing.damp3(emblem.current.scale, hover ? 1.2 : 1, 0.3, dt)
    emblem.current.rotation.y += dt * (hover ? 1.4 : 0.4)
    light.current.intensity = 6 + veilMat.uniforms.hover.value * 14 + Math.sin(s.clock.elapsedTime * 2 + angle * 5) * 0.6
  })
  const x = Math.sin(angle) * radius
  const z = -Math.cos(angle) * radius
  return (
    <group position={[x, 0, z]} rotation-y={-angle}>
      <mesh geometry={frame} castShadow receiveShadow>
        <meshPhysicalMaterial
          color="#ffffff"
          map={stone.map}
          normalMap={stone.normalMap}
          roughnessMap={stone.roughnessMap}
          roughness={1}
          clearcoat={0.8}
          clearcoatRoughness={0.12}
        />
      </mesh>
      <mesh geometry={rim}>
        <meshPhysicalMaterial color="#d4a556" metalness={1} roughness={0.18} clearcoat={0.4} />
      </mesh>
      <mesh
        geometry={veil}
        material={veilMat}
        position-z={0.02}
        onPointerOver={(e) => {
          e.stopPropagation()
          setHover(true)
          prefetchScene(id)
          document.body.style.cursor = 'pointer'
        }}
        onPointerOut={() => {
          setHover(false)
          document.body.style.cursor = ''
        }}
        onClick={(e) => {
          e.stopPropagation()
          document.body.style.cursor = ''
          navigate(id)
        }}
      />
      <pointLight ref={light} position={[0, 1.4, 1.2]} color={color} distance={7} decay={1.8} />
      <Float speed={2} rotationIntensity={0.25} floatIntensity={0.6}>
        <group ref={emblem} position={[0, 1.75, 0.7]}>
          {children}
        </group>
      </Float>
      <Html position={[0, -0.35, 0.6]} center transform={false} zIndexRange={[10, 0]} style={{ pointerEvents: 'none' }}>
        <div className={'portal-label' + (hover ? ' is-hover' : '')}>
          <span className="portal-title">{title}</span>
          <span className="portal-tag">{tagline}</span>
        </div>
      </Html>
    </group>
  )
}

/* ------------------------------------------------------------- Sculpture */

function Sculpture() {
  const q = useQuality()
  const a = useRef<THREE.Mesh>(null!)
  const b = useRef<THREE.Mesh>(null!)
  const core = useRef<THREE.Mesh>(null!)
  const seg = Math.round(256 * q.detail)
  const plinth = useMemo(() => marble(q.textureSize, '#efe8df', '#8d7f74'), [q.textureSize])
  useFrame((s, dt) => {
    a.current.rotation.x += dt * 0.25
    a.current.rotation.y += dt * 0.12
    b.current.rotation.y -= dt * 0.22
    b.current.rotation.z += dt * 0.1
    const k = 1 + Math.sin(s.clock.elapsedTime * 1.6) * 0.06
    core.current.scale.setScalar(k)
  })
  return (
    <group position={[0, 0, -1]}>
      {/* stepped plinth */}
      {[
        [2.6, 0.25, 0.125],
        [2.1, 0.3, 0.4],
        [1.6, 0.35, 0.725],
      ].map(([r, h, y], i) => (
        <group key={i}>
          <mesh position-y={y} castShadow receiveShadow>
            <cylinderGeometry args={[r, r + 0.05, h, Math.round(96 * q.detail)]} />
            <meshPhysicalMaterial map={plinth.map} normalMap={plinth.normalMap} roughnessMap={plinth.roughnessMap} clearcoat={0.6} clearcoatRoughness={0.15} />
          </mesh>
          <mesh position-y={y + h / 2} rotation-x={Math.PI / 2}>
            <torusGeometry args={[r - 0.01, 0.02, 8, Math.round(128 * q.detail)]} />
            <meshPhysicalMaterial color="#d6a957" metalness={1} roughness={0.2} />
          </mesh>
        </group>
      ))}
      <ModelSlot name="home.sculpture">
        <group position-y={3.2}>
          <mesh ref={a} castShadow>
            <torusGeometry args={[1.35, 0.12, Math.round(48 * q.detail), seg]} />
            <meshPhysicalMaterial color="#e8b864" metalness={1} roughness={0.12} clearcoat={1} clearcoatRoughness={0.05} />
          </mesh>
          <mesh ref={b} castShadow>
            <torusGeometry args={[1.35, 0.14, Math.round(48 * q.detail), seg]} />
            <meshPhysicalMaterial
              color="#ffe9f1"
              transmission={1}
              thickness={0.4}
              roughness={0.02}
              ior={1.5}
              iridescence={0.7}
              iridescenceIOR={1.3}
              clearcoat={1}
              attenuationColor="#ff9ec0"
              attenuationDistance={1.5}
            />
          </mesh>
          <mesh ref={core}>
            <icosahedronGeometry args={[0.32, 8]} />
            <meshStandardMaterial color="#000" emissive="#ffcf9a" emissiveIntensity={4} toneMapped={false} />
          </mesh>
          <pointLight color="#ffc58f" intensity={12} distance={9} decay={1.6} />
          <Sparkles count={Math.round(80 * q.particles) + 10} scale={[4, 4, 4]} size={3} speed={0.3} color="#ffe2b5" />
        </group>
      </ModelSlot>
    </group>
  )
}

/* ----------------------------------------------------------------- Scene */

export default function Home() {
  const q = useQuality()
  useShot({
    position: [0, 2.6, 13.5],
    target: [0, 2.3, -2],
    from: { position: [0, 9, 30], target: [0, 3, -2] },
    duration: 3.6,
    parallax: 1.3,
    focus: 14,
  })
  const floor = useMemo(() => repeatSet(marble(q.textureSize, '#121016', '#5c4a3a', 'floormarble'), 8), [q.textureSize])
  const emblems: Record<string, ReactNode> = {
    couples: <Heart scale={0.55} />,
    cinema: <FilmReel scale={0.5} />,
    newyear: <Snowflake scale={0.6} />,
    games: <Die scale={0.42} />,
    memory: <MiniFrame scale={0.55} />,
    party: <MirrorBall radius={0.38} spin={0.6} />,
  }
  const spread = 1.25
  return (
    <>
      <color attach="background" args={['#0b0910']} />
      <fog attach="fog" args={['#120d18', 16, 55]} />
      <Sky top="#05040a" mid="#2a1630" bottom="#0b0910" stars={0.8} />
      <StudioEnv route="home">
        <Lightformer form="rect" intensity={3} color="#ffd8b0" position={[0, 6, -4]} scale={[10, 2, 1]} rotation-x={Math.PI / 2} />
        <Lightformer form="ring" intensity={4} color="#ff9ec0" position={[-6, 3, 2]} scale={3} rotation-y={Math.PI / 2} />
        <Lightformer form="rect" intensity={2} color="#9fb8ff" position={[6, 2, 4]} scale={[3, 6, 1]} rotation-y={-Math.PI / 2} />
        <Lightformer form="circle" intensity={1.2} color="#ffffff" position={[0, 2, 10]} scale={4} />
      </StudioEnv>
      <hemisphereLight args={['#5b4a8a', '#140c10', 0.35]} />
      <KeyLight position={[-6, 12, 6]} color="#b8c6ff" intensity={1.2} extent={14} />
      <VolSpot position={[0, 11, -1]} target={[0, 0, -1]} color="#ffd2a1" intensity={90} angle={0.32} distance={16} castShadow opacity={0.25} />
      <Sculpture />
      {MODULES.map((m, i) => (
        <Portal key={m.id} {...m} angle={(i / (MODULES.length - 1) - 0.5) * spread * 2} radius={9}>
          {emblems[m.id]}
        </Portal>
      ))}
      <Floor set={floor} mirror={0.75} roughness={0.35} blur={[500, 140]} />
      <Dust count={900} box={[34, 12, 30]} color="#ffd6a8" />
    </>
  )
}

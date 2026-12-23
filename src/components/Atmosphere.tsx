import { Environment, MeshReflectorMaterial, SpotLight } from '@react-three/drei'
import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef, type ReactNode } from 'react'
import * as THREE from 'three'
import { HDR } from '../assets/manifest'
import type { PBRSet } from '../engine/textures'
import { useQuality, useStore } from '../store'

/* ---------------------------------------------------------------- Sky dome */

const skyVert = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = normalize(position);
  vec4 p = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * p;
  gl_Position.z = gl_Position.w; // far plane
}`
const skyFrag = /* glsl */ `
uniform vec3 top; uniform vec3 mid; uniform vec3 bottom; uniform float stars; uniform float time;
varying vec3 vDir;
float hash(vec3 p){ p = fract(p*0.3183099+.1); p*=17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
void main(){
  float h = vDir.y;
  vec3 c = mix(mid, top, smoothstep(0.0, 0.65, h));
  c = mix(c, bottom, smoothstep(0.0, -0.25, h));
  if (stars > 0.0) {
    vec3 d = vDir * 320.0;
    vec3 cell = floor(d);
    float n = hash(cell);
    float tw = 0.6 + 0.4 * sin(time * (1.0 + n * 3.0) + n * 40.0);
    float s = smoothstep(0.996, 1.0, n) * smoothstep(0.02, 0.35, h) * tw;
    c += vec3(s) * stars * 2.5;
  }
  gl_FragColor = vec4(c, 1.0);
  #include <colorspace_fragment>
}`

export function Sky({ top, mid, bottom, stars = 0 }: { top: string; mid: string; bottom: string; stars?: number }) {
  const mat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: skyVert,
        fragmentShader: skyFrag,
        side: THREE.BackSide,
        depthWrite: false,
        uniforms: {
          top: { value: new THREE.Color(top) },
          mid: { value: new THREE.Color(mid) },
          bottom: { value: new THREE.Color(bottom) },
          stars: { value: stars },
          time: { value: 0 },
        },
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  )
  const goal = useRef({ top: new THREE.Color(top), mid: new THREE.Color(mid), bottom: new THREE.Color(bottom) })
  useEffect(() => {
    goal.current.top.set(top)
    goal.current.mid.set(mid)
    goal.current.bottom.set(bottom)
    mat.uniforms.stars.value = stars
  }, [top, mid, bottom, stars, mat])
  useFrame((s, dt) => {
    mat.uniforms.time.value = s.clock.elapsedTime
    const k = 1 - Math.exp(-dt * 2)
    ;(['top', 'mid', 'bottom'] as const).forEach((n) => (mat.uniforms[n].value as THREE.Color).lerp(goal.current[n], k))
  })
  return (
    <mesh material={mat} renderOrder={-1} frustumCulled={false}>
      <sphereGeometry args={[300, 48, 24]} />
    </mesh>
  )
}

/* ------------------------------------------------------- Floating particles */

const dustVert = /* glsl */ `
uniform float time; uniform float size; uniform float pixelRatio; uniform vec3 box; uniform float speed;
attribute float seed;
varying float vAlpha;
void main(){
  vec3 p = position;
  float t = time * speed;
  p.x += sin(t * 0.3 + seed * 12.0) * 0.6;
  p.y = mod(p.y + t * (0.08 + seed * 0.12), box.y) - box.y * 0.1;
  p.z += cos(t * 0.25 + seed * 7.0) * 0.6;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = size * pixelRatio * (0.4 + seed) * (30.0 / -mv.z);
  vAlpha = (0.35 + 0.65 * sin(time * (0.8 + seed * 2.0) + seed * 30.0) * 0.5 + 0.5) * smoothstep(0.0, 2.0, p.y) * smoothstep(box.y, box.y * 0.7, p.y);
}`
const dustFrag = /* glsl */ `
uniform vec3 color; varying float vAlpha;
void main(){
  float d = length(gl_PointCoord - 0.5);
  float a = smoothstep(0.5, 0.0, d);
  gl_FragColor = vec4(color * (1.0 + a * 2.0), a * vAlpha);
}`

export function Dust({
  count = 600,
  box = [20, 10, 20],
  color = '#ffd9a8',
  size = 0.12,
  speed = 1,
  position,
}: {
  count?: number
  box?: [number, number, number]
  color?: string
  size?: number
  speed?: number
  position?: [number, number, number]
}) {
  const q = useQuality()
  const reduced = useStore((s) => s.reducedMotion)
  const n = Math.max(30, Math.round(count * q.particles))
  const geo = useMemo(() => {
    const g = new THREE.BufferGeometry()
    const p = new Float32Array(n * 3)
    const s = new Float32Array(n)
    for (let i = 0; i < n; i++) {
      p[i * 3] = (Math.random() - 0.5) * box[0]
      p[i * 3 + 1] = Math.random() * box[1]
      p[i * 3 + 2] = (Math.random() - 0.5) * box[2]
      s[i] = Math.random()
    }
    g.setAttribute('position', new THREE.BufferAttribute(p, 3))
    g.setAttribute('seed', new THREE.BufferAttribute(s, 1))
    return g
  }, [n, box[0], box[1], box[2]]) // eslint-disable-line react-hooks/exhaustive-deps
  const mat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: dustVert,
        fragmentShader: dustFrag,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        uniforms: {
          time: { value: 0 },
          size: { value: size },
          pixelRatio: { value: Math.min(devicePixelRatio, 2) },
          box: { value: new THREE.Vector3(...box) },
          color: { value: new THREE.Color(color) },
          speed: { value: speed },
        },
      }),
    [], // eslint-disable-line react-hooks/exhaustive-deps
  )
  useEffect(() => {
    ;(mat.uniforms.color.value as THREE.Color).set(color)
  }, [color, mat])
  useFrame((_, dt) => {
    mat.uniforms.time.value += dt * (reduced ? 0.15 : 1)
  })
  return <points geometry={geo} material={mat} position={position} frustumCulled={false} />
}

/* ------------------------------------------------- Volumetric spot (tiered) */

export function VolSpot({
  position,
  target,
  color = '#ffe2b8',
  intensity = 60,
  angle = 0.4,
  penumbra = 0.6,
  distance = 18,
  castShadow = false,
  opacity = 0.35,
  radiusTop = 0.15,
}: {
  position: [number, number, number]
  target: [number, number, number]
  color?: string
  intensity?: number
  angle?: number
  penumbra?: number
  distance?: number
  castShadow?: boolean
  opacity?: number
  radiusTop?: number
}) {
  const q = useQuality()
  const ref = useRef<THREE.SpotLight>(null!)
  const tgt = useMemo(() => new THREE.Object3D(), [])
  useEffect(() => {
    tgt.position.set(...target)
    tgt.updateMatrixWorld()
    if (ref.current) ref.current.target = tgt
  }, [tgt, target])
  const shadow = castShadow && q.shadows
  return (
    <>
      <primitive object={tgt} />
      <SpotLight
        ref={ref}
        position={position}
        color={color}
        intensity={intensity}
        angle={angle}
        penumbra={penumbra}
        distance={distance}
        decay={1.6}
        castShadow={shadow}
        shadow-mapSize={[q.shadowMapSize / 2, q.shadowMapSize / 2]}
        shadow-bias={-0.0002}
        shadow-normalBias={0.02}
        volumetric={q.volumetric}
        opacity={opacity}
        attenuation={distance * 0.9}
        anglePower={4}
        radiusTop={radiusTop}
      />
    </>
  )
}

/* ------------------------------------------------------ Reflective floor */

export function Floor({
  size = [60, 60],
  color = '#ffffff',
  set,
  mirror = 0.6,
  blur = [400, 120],
  roughness = 0.6,
  metalness = 0.1,
  y = 0,
}: {
  size?: [number, number]
  color?: string
  set?: PBRSet
  mirror?: number
  blur?: [number, number]
  roughness?: number
  metalness?: number
  y?: number
}) {
  const q = useQuality()
  return (
    <mesh rotation-x={-Math.PI / 2} position-y={y} receiveShadow>
      <planeGeometry args={size} />
      {q.reflection > 0 ? (
        <MeshReflectorMaterial
          resolution={q.reflection}
          mixBlur={1.2}
          mixStrength={mirror * 3}
          blur={blur}
          mirror={mirror}
          depthScale={0.6}
          minDepthThreshold={0.4}
          maxDepthThreshold={1.3}
          color={color}
          roughness={roughness}
          metalness={metalness}
          map={set?.map}
          normalMap={set?.normalMap}
          normalScale={new THREE.Vector2(0.5, 0.5)}
          roughnessMap={set?.roughnessMap}
          envMapIntensity={0.6}
        />
      ) : (
        <meshStandardMaterial
          color={color}
          roughness={roughness}
          metalness={metalness}
          map={set?.map}
          normalMap={set?.normalMap}
          roughnessMap={set?.roughnessMap}
          envMapIntensity={0.8}
        />
      )}
    </mesh>
  )
}

/* -------------------------------------------------- Studio environment */

/** Image-based lighting: an authored HDR if registered, else hand-placed light cards. */
export function StudioEnv({ children, route }: { children: ReactNode; route: keyof typeof HDR }) {
  const q = useQuality()
  const hdr = HDR[route]
  if (hdr) return <Environment files={hdr} resolution={q.envResolution} environmentIntensity={0.8} />
  return (
    <Environment resolution={q.envResolution} frames={1}>
      {children}
    </Environment>
  )
}

/** Keyed shadow-casting directional light whose map size follows the tier. */
export function KeyLight({
  position,
  color = '#ffffff',
  intensity = 2,
  extent = 12,
  target = [0, 0, 0],
}: {
  position: [number, number, number]
  color?: string
  intensity?: number
  extent?: number
  target?: [number, number, number]
}) {
  const q = useQuality()
  const ref = useRef<THREE.DirectionalLight>(null!)
  useEffect(() => {
    ref.current.target.position.set(...target)
    ref.current.target.updateMatrixWorld()
  }, [target])
  return (
    <directionalLight
      key={q.shadowMapSize}
      ref={ref}
      position={position}
      color={color}
      intensity={intensity}
      castShadow={q.shadows}
      shadow-mapSize={[q.shadowMapSize, q.shadowMapSize]}
      shadow-bias={-0.0003}
      shadow-normalBias={0.03}
      shadow-camera-left={-extent}
      shadow-camera-right={extent}
      shadow-camera-top={extent}
      shadow-camera-bottom={-extent}
      shadow-camera-near={0.5}
      shadow-camera-far={80}
    />
  )
}

/** Scenes call this on mount to declare their establishing shot. */
export function useShot(goal: Parameters<ReturnType<typeof useStore.getState>['setCamera']>[0], deps: unknown[] = []) {
  useEffect(() => {
    useStore.getState().setCamera(goal)
  }, deps) // eslint-disable-line react-hooks/exhaustive-deps
}

import { Component, Suspense, useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Environment, Lightformer, OrbitControls, Sparkles } from '@react-three/drei';
import * as THREE from 'three';
import { Rotate3D } from 'lucide-react';

type Point = [number, number, number];
type SceneProps = { playing?: boolean; resetKey?: number };

class SceneBoundary extends Component<{ children: ReactNode; fallback: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() { return this.state.failed ? this.props.fallback : this.props.children; }
}

function Tube({ points, radius, color }: { points: Point[]; radius: number; color: string }) {
  const curve = useMemo(() => new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(...p))), [points]);
  return <mesh><tubeGeometry args={[curve, 48, radius, 12, false]} /><meshPhysicalMaterial color={color} roughness={0.22} metalness={0.05} clearcoat={0.8} clearcoatRoughness={0.15} /></mesh>;
}

function Ellipsoid({ position, scale, color, rotation = [0, 0, 0] }: { position: Point; scale: Point; color: string; rotation?: Point }) {
  return <mesh position={position} scale={scale} rotation={rotation}><sphereGeometry args={[1, 48, 40]} /><meshPhysicalMaterial color={color} roughness={0.26} metalness={0.03} clearcoat={1} clearcoatRoughness={0.12} sheen={0.6} sheenColor="#ff9db0" /></mesh>;
}

/** Lub-dub pulse: two quick beats per cycle, roughly 0..1. */
function pulse(t: number) {
  const p = t % 1.15;
  return Math.exp(-(((p - 0.1) / 0.06) ** 2)) + 0.65 * Math.exp(-(((p - 0.36) / 0.07) ** 2));
}

function Heart({ beat }: { beat: RefObject<number> }) {
  const group = useRef<THREE.Group>(null);
  const geometry = useMemo(() => {
    const profile = [[0.04, -1.85], [0.33, -1.65], [0.62, -1.3], [0.86, -0.85], [1.02, -0.3], [1.05, 0.22], [0.98, 0.65], [0.72, 0.95], [0.27, 1.08], [0.04, 1.05]];
    const spline = new THREE.SplineCurve(profile.map(([x, y]) => new THREE.Vector2(x, y)));
    const geom = new THREE.LatheGeometry(spline.getPoints(70), 80);
    const p = geom.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i);
      p.setX(i, p.getX(i) + y * 0.2);
      p.setZ(i, p.getZ(i) * 0.74);
    }
    geom.computeVertexNormals();
    return geom;
  }, []);
  useEffect(() => () => geometry.dispose(), [geometry]);
  useFrame(() => { group.current?.scale.setScalar(1 + beat.current * 0.045); });
  return <group ref={group} rotation={[0.05, -0.25, -0.2]} position={[0, -0.05, 0]}>
    <mesh geometry={geometry}><meshPhysicalMaterial color="#b71e45" roughness={0.26} clearcoat={1} clearcoatRoughness={0.12} sheen={0.6} sheenColor="#ff9db0" /></mesh>
    <Ellipsoid position={[-0.58, -0.15, 0.25]} scale={[0.66, 1.1, 0.6]} rotation={[0, 0, -0.25]} color="#df3658" />
    <Ellipsoid position={[-0.65, 0.88, 0]} scale={[0.67, 0.61, 0.65]} color="#c74b67" />
    <Ellipsoid position={[0.58, 0.88, -0.18]} scale={[0.54, 0.5, 0.54]} color="#ca284d" />
    <Tube points={[[0.32, 0.55, -0.18], [0.32, 1.45, -0.24], [0.66, 1.95, -0.27], [1.12, 1.78, -0.25], [1.22, 1.1, -0.4]]} radius={0.26} color="#f14c68" />
    <Tube points={[[0.62, 1.77, -0.27], [0.64, 2.22, -0.27]]} radius={0.1} color="#f35570" />
    <Tube points={[[0.9, 1.82, -0.27], [1.01, 2.16, -0.27]]} radius={0.105} color="#ed4967" />
    <Tube points={[[1.12, 1.61, -0.24], [1.36, 1.97, -0.24]]} radius={0.1} color="#d53558" />
    <Tube points={[[-0.68, 0.9, -0.25], [-0.84, 1.55, -0.26], [-0.68, 2.2, -0.36]]} radius={0.24} color="#2d70c5" />
    <Tube points={[[0.1, 0.56, 0.43], [0.38, 1.18, 0.6], [0.83, 1.37, 0.65], [1.42, 1.19, 0.6]]} radius={0.245} color="#4d96d7" />
    <Tube points={[[0.16, 0.64, 0.65], [0.25, 0.19, 0.78], [0.29, -0.4, 0.71], [0.38, -1.1, 0.46], [0.34, -1.48, 0.22]]} radius={0.038} color="#f9b1a0" />
    <Tube points={[[0.22, 0.26, 0.77], [-0.25, 0.23, 0.87], [-0.69, -0.04, 0.76], [-0.97, -0.35, 0.54]]} radius={0.035} color="#ffc1ab" />
    <Tube points={[[0.29, -0.43, 0.72], [0.68, -0.68, 0.53], [0.7, -1.03, 0.29]]} radius={0.028} color="#ffbcaa" />
  </group>;
}

/** Small disc-shaped "blood cells" drifting around the heart (one instanced mesh). */
function BloodCells({ playing, beat }: { playing: boolean; beat: RefObject<number> }) {
  const mesh = useRef<THREE.InstancedMesh>(null);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const cells = useMemo(() => Array.from({ length: 26 }, (_, i) => ({
    radius: 2.2 + (i % 5) * 0.22,
    speed: (0.16 + (i % 4) * 0.045) * (i % 2 ? 1 : -1),
    phase: i * 2.399,
    tilt: ((i % 3) - 1) * 0.55 + 0.2,
    lift: Math.sin(i * 1.7) * 0.9,
    size: 0.09 + (i % 4) * 0.025,
  })), []);
  const time = useRef(0);
  useFrame((_, delta) => {
    const m = mesh.current;
    if (!m) return;
    if (playing) time.current += delta;
    const t = time.current;
    cells.forEach((c, i) => {
      const a = c.phase + t * c.speed * 2;
      const x = Math.cos(a) * c.radius;
      const z = Math.sin(a) * c.radius * 0.6;
      dummy.position.set(x, c.lift + Math.sin(a * 2) * 0.2 + x * Math.sin(c.tilt) * 0.25, z);
      dummy.rotation.set(a * 1.3, a, 0.4);
      dummy.scale.set(c.size, c.size * 0.42, c.size).multiplyScalar(1 + beat.current * 0.25);
      dummy.updateMatrix();
      m.setMatrixAt(i, dummy.matrix);
    });
    m.instanceMatrix.needsUpdate = true;
  });
  return <instancedMesh ref={mesh} args={[undefined, undefined, cells.length]}>
    <sphereGeometry args={[1, 20, 14]} /><meshPhysicalMaterial color="#d92c4d" roughness={0.3} clearcoat={0.8} emissive="#6b0f26" emissiveIntensity={0.6} />
  </instancedMesh>;
}

/** Drives the shared heartbeat value and a gentle float/sway of the whole model. */
function Rig({ playing, beat, children }: { playing: boolean; beat: RefObject<number>; children: ReactNode }) {
  const group = useRef<THREE.Group>(null);
  const time = useRef(0);
  useFrame((_, delta) => {
    if (playing) time.current += delta;
    beat.current = playing ? pulse(time.current) : 0;
    if (group.current && playing) {
      group.current.position.y = Math.sin(time.current * 0.9) * 0.08;
      group.current.rotation.y = Math.sin(time.current * 0.3) * 0.16;
    }
  });
  return <group ref={group}>{children}</group>;
}

function Fallback() {
  return <div className="scene-fallback"><svg viewBox="0 0 360 320" role="img" aria-label="Heart illustration">
    <defs><radialGradient id="heart-fill"><stop stopColor="#ff8391" /><stop offset="1" stopColor="#b81b4b" /></radialGradient></defs>
    <path d="M176 94C89 18 36 121 83 200l87 83c62-54 113-93 112-146-1-60-68-84-106-43Z" fill="url(#heart-fill)" /><path d="M186 94c0-66 63-76 64-19M117 94 111 39" stroke="#548edf" strokeWidth="24" fill="none" />
  </svg></div>;
}

function ResetCamera({ resetKey }: { resetKey: number }) {
  const { camera } = useThree();
  useEffect(() => {
    camera.position.set(0, 0.1, 8.4);
    camera.lookAt(0, 0, 0);
  }, [camera, resetKey]);
  return null;
}

export default function Scene({ playing = true, resetKey = 0 }: SceneProps) {
  const [supported, setSupported] = useState<boolean | null>(null);
  const beat = useRef(0);
  useEffect(() => {
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('webgl2') || canvas.getContext('webgl');
    setSupported(Boolean(context));
    if (context) (context as WebGLRenderingContext).getExtension('WEBGL_lose_context')?.loseContext();
  }, []);
  const fallback = <Fallback />;
  return <div className="scene scene-heart" role="group" aria-label="Interactive 3D heart illustration. Drag to rotate.">
    {supported === null ? <div className="scene-loading"><Rotate3D size={28} /><span>Preparing your 3D view</span></div> : !supported ? fallback : <SceneBoundary fallback={fallback}>
      <Canvas dpr={[1, 1.7]} frameloop={playing ? 'always' : 'demand'} camera={{ position: [0, 0.1, 8.4], fov: 40 }} gl={{ antialias: true, alpha: true, powerPreference: 'high-performance' }}>
        <ambientLight intensity={0.5} />
        <directionalLight position={[-3, 4, 5]} intensity={2.6} color="#fff4f6" />
        <directionalLight position={[4, 1, -2]} intensity={2.4} color="#5aa8ff" />
        <pointLight position={[0, -2, 3]} intensity={10} color="#ff7f9c" />
        <Suspense fallback={null}>
          <Environment resolution={128} frames={1}>
            <Lightformer form="rect" intensity={2.2} position={[-4, 3, 4]} scale={[6, 4, 1]} color="#ffffff" />
            <Lightformer form="rect" intensity={1.6} position={[5, 0, -3]} scale={[4, 6, 1]} color="#6cb2ff" />
            <Lightformer form="ring" intensity={1.2} position={[0, -4, 2]} scale={5} color="#ff8aa5" />
          </Environment>
        </Suspense>
        <ResetCamera resetKey={resetKey} />
        <Rig playing={playing} beat={beat}>
          <Heart beat={beat} />
          <BloodCells playing={playing} beat={beat} />
          <Sparkles count={36} scale={[6.5, 5, 4]} size={2.4} speed={playing ? 0.35 : 0} opacity={0.55} color="#9fd0ff" noise={0.6} />
        </Rig>
        <OrbitControls key={resetKey} enablePan={false} enableZoom={false} enableDamping minPolarAngle={Math.PI / 3} maxPolarAngle={Math.PI / 1.6} rotateSpeed={0.7} />
      </Canvas>
    </SceneBoundary>}
  </div>;
}

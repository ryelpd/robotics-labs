// Adegan 3D meja kerja: meja kayu, alas rakit, pencahayaan, kamera, komponen & kabel.
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { Canvas, useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { BENCH, footprint, pinWorld } from '../lab/geometry';
import { pinOf, useLab } from '../lab/store';
import { sim } from '../sim/sim';
import { std } from './kit';
import { PartView, PinTags } from './PartView';
import { Esp32UsbCable } from './parts/Esp32';
import { UsbCable } from './parts/Uno';
import { matTexture, woodTexture } from './textures';
import { PendingWire, Wires } from './Wires';
import { CarCamera, CarModel, CarWorld } from './CarScene';
import { WorldScene, worldSky } from './WorldScene';

const FOV = 30;
const BG_DARK = new THREE.Color('#15192b');
const BG_LIT = new THREE.Color('#cfd5ef');

function SimDriver() {
  useFrame((_, dt) => sim.frame(dt));
  return null;
}

function Env() {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  useEffect(() => {
    const pmrem = new THREE.PMREMGenerator(gl);
    const room = new RoomEnvironment();
    const env = pmrem.fromScene(room, 0.03).texture;
    room.dispose();
    scene.environment = env;
    return () => {
      scene.environment = null;
      env.dispose();
      pmrem.dispose();
    };
  }, [gl, scene]);
  return null;
}

/** lampu meja; kecerahan mengikuti penggeser "Lampu ruang" */
function Lights() {
  const key = useRef<THREE.SpotLight>(null!);
  const hemi = useRef<THREE.HemisphereLight>(null!);
  const rim = useRef<THREE.DirectionalLight>(null!);
  const scene = useThree((s) => s.scene);
  const cur = useRef(useLab.getState().light);
  useFrame((_, dt) => {
    // Mode Dunia dengan siang-malam: langit dunia yang menentukan terang panggung
    const goal = worldSky.day !== null ? 0.06 + 0.94 * worldSky.day : useLab.getState().light;
    cur.current += (goal - cur.current) * Math.min(1, dt * 6);
    const L = cur.current;
    key.current.intensity = 0.03 + 3.3 * L;
    hemi.current.intensity = 0.03 + 0.3 * L;
    rim.current.intensity = 0.1 + 0.32 * L;
    scene.environmentIntensity = 0.05 + 0.46 * L;
    const bg = scene.background as THREE.Color | null;
    if (bg && bg.isColor) {
      bg.copy(BG_DARK).lerp(BG_LIT, L);
      if (scene.fog) scene.fog.color.copy(bg);
    }
  });
  return (
    <>
      <hemisphereLight ref={hemi} args={['#fff4e2', '#3a2a1c', 0.5]} />
      {/* lampu meja: sorot lebar dengan tepi lembut */}
      <spotLight
        ref={key}
        color="#fff0d8"
        position={[-250, 560, 310]}
        angle={0.66}
        penumbra={0.9}
        decay={0}
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-camera-near={200}
        shadow-camera-far={1500}
        shadow-bias={-0.0004}
        shadow-normalBias={0.3}
        shadow-radius={5}
      />
      <directionalLight ref={rim} color="#9cc4ff" position={[260, 180, -320]} />
    </>
  );
}

function Desk() {
  const mats = useMemo(() => {
    const w = woodTexture();
    w.repeat.set(4, 2.75);
    const m = matTexture(BENCH.w, BENCH.d);
    m.repeat.set(1 / BENCH.w, 1 / BENCH.d);
    m.offset.set(0.5, 0.5);
    return {
      wood: new THREE.MeshStandardMaterial({ map: w, roughness: 0.58, metalness: 0 }),
      mat: [new THREE.MeshStandardMaterial({ map: m, roughness: 0.88, metalness: 0 }), std('#143c32', 0.9)],
    };
  }, []);
  const matGeo = useMemo(() => {
    const w = BENCH.w / 2;
    const d = BENCH.d / 2;
    const r = 16;
    const s = new THREE.Shape();
    s.moveTo(-w + r, -d);
    s.lineTo(w - r, -d);
    s.absarc(w - r, -d + r, r, -Math.PI / 2, 0, false);
    s.lineTo(w, d - r);
    s.absarc(w - r, d - r, r, 0, Math.PI / 2, false);
    s.lineTo(-w + r, d);
    s.absarc(-w + r, d - r, r, Math.PI / 2, Math.PI, false);
    s.lineTo(-w, -d + r);
    s.absarc(-w + r, -d + r, r, Math.PI, Math.PI * 1.5, false);
    return new THREE.ExtrudeGeometry(s, { depth: 2.4, bevelEnabled: false, curveSegments: 8 });
  }, []);
  useEffect(() => () => {
    mats.wood.dispose();
    mats.mat[0].dispose();
    mats.mat[1].dispose();
    matGeo.dispose();
  }, [mats, matGeo]);
  const onClick = (e: ThreeEvent<MouseEvent>) => {
    if (e.delta > 6) return;
    const s = useLab.getState();
    if (s.pending) s.setPending(null);
    else if (s.sel) s.select(null);
  };
  return (
    <group>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -2.4, 0]} material={mats.wood} receiveShadow onClick={onClick}>
        <planeGeometry args={[3200, 2200]} />
      </mesh>
      <mesh geometry={matGeo} material={mats.mat} rotation={[-Math.PI / 2, 0, 0]} position={[0, -2.4, 0]} castShadow receiveShadow onClick={onClick} />
    </group>
  );
}

function framing(view: 'iso' | 'top', aspect: number) {
  const s = useLab.getState();
  let x0 = Infinity;
  let x1 = -Infinity;
  let z0 = Infinity;
  let z1 = -Infinity;
  let minR = 58;
  if (s.frameKeys) {
    // fokus ke pin tertentu ("Tunjukkan pinnya")
    for (const k of s.frameKeys) {
      const r = pinOf(s.parts, k);
      if (!r) continue;
      const w = pinWorld(r.part, r.pin).p;
      x0 = Math.min(x0, w[0] - 16);
      x1 = Math.max(x1, w[0] + 16);
      z0 = Math.min(z0, w[2] - 16);
      z1 = Math.max(z1, w[2] + 16);
    }
    minR = 44;
  }
  if (!Number.isFinite(x0)) {
    for (const id of s.order) {
      const p = s.parts[id];
      if (!p) continue;
      const r = footprint(p.type, p, 6);
      x0 = Math.min(x0, r.x0);
      x1 = Math.max(x1, r.x1);
      z0 = Math.min(z0, r.z0);
      z1 = Math.max(z1, r.z1);
    }
  }
  if (!Number.isFinite(x0)) { x0 = -60; x1 = 60; z0 = -40; z1 = 40; }
  const R = Math.max(minR, 0.5 * Math.hypot(x1 - x0, z1 - z0) + 14);
  const fv = (FOV * Math.PI) / 180;
  const fh = 2 * Math.atan(Math.tan(fv / 2) * aspect);
  const dist = (R / Math.sin(Math.min(fv, fh) / 2)) * 1.1;
  const target = new THREE.Vector3((x0 + x1) / 2, 6, (z0 + z1) / 2);
  const az = -0.34;
  const el = 0.78;
  const dir = view === 'top'
    ? new THREE.Vector3(0, 1, 0.012).normalize()
    : new THREE.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el));
  return { target, pos: target.clone().addScaledVector(dir, dist) };
}

function CameraRig() {
  const controls = useRef<any>(null);
  const camera = useThree((s) => s.camera);
  const size = useThree((s) => s.size);
  const nonce = useLab((s) => s.frameNonce);
  const view = useLab((s) => s.view);
  const anim = useRef<{ t: number; p0: THREE.Vector3; p1: THREE.Vector3; t0: THREE.Vector3; t1: THREE.Vector3 } | null>(null);
  const first = useRef(true);

  useLayoutEffect(() => {
    const f = framing(view, size.width / Math.max(1, size.height));
    const c = controls.current;
    if (first.current || !c) {
      first.current = false;
      camera.position.copy(f.pos);
      camera.lookAt(f.target);
      if (c) {
        c.target.copy(f.target);
        c.update();
      }
      return;
    }
    anim.current = { t: 0, p0: camera.position.clone(), p1: f.pos, t0: c.target.clone(), t1: f.target };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nonce, view]);

  useEffect(() => {
    // setelah OrbitControls terpasang, samakan targetnya dengan bingkai awal
    const c = controls.current;
    if (!c) return;
    const f = framing(useLab.getState().view, size.width / Math.max(1, size.height));
    c.target.copy(f.target);
    camera.position.copy(f.pos);
    c.update();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useFrame((_, dt) => {
    const c = controls.current;
    const a = anim.current;
    if (a && c) {
      a.t = Math.min(1, a.t + dt / 0.7);
      const k = a.t < 0.5 ? 4 * a.t ** 3 : 1 - (-2 * a.t + 2) ** 3 / 2;
      camera.position.lerpVectors(a.p0, a.p1, k);
      c.target.lerpVectors(a.t0, a.t1, k);
      c.update();
      if (a.t >= 1) anim.current = null;
    } else if (c) {
      const t = c.target as THREE.Vector3;
      t.x = Math.max(-380, Math.min(380, t.x));
      t.z = Math.max(-300, Math.min(300, t.z));
      t.y = Math.max(0, Math.min(60, t.y));
    }
  });

  return (
    <OrbitControls
      ref={controls}
      makeDefault
      enableDamping
      dampingFactor={0.12}
      minDistance={55}
      maxDistance={1300}
      maxPolarAngle={1.47}
      screenSpacePanning={false}
      rotateSpeed={0.7}
      zoomSpeed={0.9}
      panSpeed={0.9}
      onStart={() => { anim.current = null; }}
    />
  );
}

export function Scene() {
  const order = useLab((s) => s.order);
  const uno = useLab((s) => Object.values(s.parts).find((p) => p.type === 'uno'));
  const esp32 = useLab((s) => Object.values(s.parts).find((p) => p.type === 'esp32'));
  const carOn = useLab((s) => s.car.on);
  const worldId = useLab((s) => (s.worldMode.on ? s.worldMode.id : null));
  return (
    <Canvas
      shadows="percentage"
      dpr={[1, 2]}
      camera={{ fov: FOV, near: 4, far: 5200, position: [-120, 260, 300] }}
      gl={{ antialias: true, powerPreference: 'high-performance' }}
      onCreated={({ gl }) => {
        gl.toneMapping = THREE.ACESFilmicToneMapping;
        gl.toneMappingExposure = 1.0;
      }}
    >
      <color attach="background" args={['#0f1215']} />
      <fog attach="fog" args={['#0f1215', 1000, 2700]} />
      <SimDriver />
      <Env />
      <Lights />
      {worldId ? (
        <WorldScene key={worldId} id={worldId} />
      ) : carOn ? (
        <>
          {/* Mode Mobil: robot rakitan berjalan di lapangan */}
          <CarCamera />
          <CarWorld />
          <CarModel />
        </>
      ) : (
        <>
          <CameraRig />
          <Desk />
          {order.map((id) => (
            <PartView key={id} id={id} />
          ))}
          {uno && <UsbCable part={uno} />}
          {esp32 && <Esp32UsbCable part={esp32} />}
          <Wires />
          <PendingWire />
          <PinTags />
        </>
      )}
    </Canvas>
  );
}

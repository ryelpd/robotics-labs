// Mode Dunia: panggung 3D bersama (cahaya, tanah, kamera orbit + preset) untuk dunia aktif.
import { useEffect, useLayoutEffect, useRef } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import { useLab } from '../lab/store';
import { world } from '../sim/sim';
import { WORLD_CAMS } from '../sim/world';
import { WORLD_VIEWS } from './worlds';

function WorldCamera({ id }: { id: string }) {
  const controls = useRef<any>(null);
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;
  const camId = useLab((s) => s.worldMode.cam);
  const anim = useRef<{ t: number; p0: THREE.Vector3; p1: THREE.Vector3; t0: THREE.Vector3; t1: THREE.Vector3 } | null>(null);
  const first = useRef(true);
  const cams = WORLD_VIEWS[id]?.cams ?? [];
  const preset = cams.find((c) => c.id === camId) ?? cams[0];

  useLayoutEffect(() => {
    if (!preset) return;
    const p1 = new THREE.Vector3(...preset.pos);
    const t1 = new THREE.Vector3(...preset.target);
    const c = controls.current;
    if (first.current || !c) {
      first.current = false;
      camera.position.copy(p1);
      camera.lookAt(t1);
      if (c) {
        c.target.copy(t1);
        c.update();
      }
      return;
    }
    anim.current = { t: 0, p0: camera.position.clone(), p1, t0: c.target.clone(), t1 };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [preset?.id, id]);

  useEffect(() => {
    // dunia lebih luas dari meja: perpanjang jarak pandang & kabut
    const prevFar = camera.far;
    camera.far = 20000;
    camera.updateProjectionMatrix();
    const c = controls.current;
    if (c && preset) {
      c.target.set(...preset.target);
      camera.position.set(...preset.pos);
      c.update();
    }
    return () => {
      camera.far = prevFar;
      camera.updateProjectionMatrix();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useFrame((_, dt) => {
    const a = anim.current;
    const c = controls.current;
    if (!a || !c) return;
    a.t = Math.min(1, a.t + dt / 0.8);
    const k = a.t < 0.5 ? 4 * a.t ** 3 : 1 - (-2 * a.t + 2) ** 3 / 2;
    camera.position.lerpVectors(a.p0, a.p1, k);
    c.target.lerpVectors(a.t0, a.t1, k);
    c.update();
    if (a.t >= 1) anim.current = null;
  });

  return (
    <OrbitControls
      ref={controls}
      makeDefault
      enableDamping
      dampingFactor={0.1}
      minDistance={120}
      maxDistance={9000}
      maxPolarAngle={1.45}
      rotateSpeed={0.7}
      onStart={() => { anim.current = null; }}
    />
  );
}

/** terang langit dunia aktif (null = ikut penggeser "Lampu ruang"); dibaca lampu panggung di Scene.tsx */
export const worldSky: { day: number | null } = { day: null };

const MOON = new THREE.Color('#9fb4e8');
const SUN = new THREE.Color('#fff4e0');
const DUSK = new THREE.Color('#ffb070');

function Sky({ day }: { day?: () => number }) {
  const scene = useThree((s) => s.scene);
  const sun = useRef<THREE.DirectionalLight>(null!);
  const amb = useRef<THREE.AmbientLight>(null!);
  useEffect(() => () => { worldSky.day = null; }, []);
  useFrame(() => {
    if (!day) return;
    const d = Math.max(0, Math.min(1, day()));
    worldSky.day = d;
    // malam: cahaya bulan kebiruan; senja: jingga; siang: putih hangat
    sun.current.intensity = 0.1 + 1.4 * d;
    const c = sun.current.color;
    if (d < 0.15) c.copy(MOON);
    else c.copy(DUSK).lerp(SUN, Math.min(1, (d - 0.15) / 0.5));
    amb.current.intensity = 0.06 + 0.29 * d;
  });
  useEffect(() => {
    const fog = scene.fog as THREE.Fog | null;
    const prev = fog ? { near: fog.near, far: fog.far } : null;
    if (fog) {
      fog.near = 5000;
      fog.far = 16000;
    }
    return () => {
      if (fog && prev) {
        fog.near = prev.near;
        fog.far = prev.far;
      }
    };
  }, [scene]);
  return (
    <>
      <directionalLight
        ref={sun}
        position={[1800, 3200, 1400]}
        intensity={1.5}
        color="#fff4e0"
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-camera-left={-2600}
        shadow-camera-right={2600}
        shadow-camera-top={2600}
        shadow-camera-bottom={-2600}
        shadow-camera-near={100}
        shadow-camera-far={8000}
        shadow-bias={-0.0005}
      />
      <ambientLight ref={amb} intensity={0.35} />
      {/* tanah di luar diorama */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -6, 0]} receiveShadow>
        <planeGeometry args={[30000, 30000]} />
        <meshStandardMaterial color="#5d7350" roughness={1} />
      </mesh>
    </>
  );
}

export function WorldScene({ id }: { id: string }) {
  const mod = WORLD_VIEWS[id];
  useEffect(() => {
    if (mod) WORLD_CAMS.set(id, mod.cams.map((c) => ({ id: c.id, label: c.label })));
  }, [id, mod]);
  const logic = world.logic;
  if (!mod || !logic) return null;
  const View = mod.View;
  return (
    <>
      <WorldCamera id={id} />
      <Sky day={mod.daylight ? () => mod.daylight!(logic) : undefined} />
      <View logic={logic} />
    </>
  );
}

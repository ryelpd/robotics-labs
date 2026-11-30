// Tampilan 3D dunia "Garasi parkir" (skala diorama: logika cm → adegan mm ×10).
// Dinding belakang garasi di x = 0 menghadap +x; mobil mundur dari jalan masuk (+x) ke arah dinding.
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import type { WorldLogic } from '../../sim/world';
import { GARAGE, GarasiWorld } from '../../sim/worlds/garasi';
import { Box, Cyl, MAT, std } from '../kit';
import type { WorldViewModule } from './types';

const S = 10;
const DEPTH = GARAGE.depth * S;
const HALF_W = GARAGE.halfW * S;
const H = GARAGE.height * S;
const WALL = 20;
const CAR_L = GARAGE.carLen * S;
const CAR_W = GARAGE.carW * S;
const WHEEL_R = GARAGE.wheelR * S;
/** tinggi sensor = tinggi bemper belakang */
const SONAR_Y = 52;
const DRIVE_LEN = 2000;

function useMaterials() {
  const m = useMemo(() => ({
    yard: std('#8f8b84', 0.95),
    floor: std('#b9b5ad', 0.9),
    drive: std('#a49f96', 0.92),
    wall: std('#ddd4c2', 0.85),
    wallDark: std('#bfb49d', 0.85),
    trim: std('#3a3f47', 0.6),
    roof: std('#6d4a3a', 0.8),
    paint: std('#f4f1e8', 0.7),
    yellow: std('#f2c200', 0.6),
    black: std('#1a1a1a', 0.7),
    zone: new THREE.MeshStandardMaterial({ color: '#2fbf71', roughness: 0.8, transparent: true, opacity: 0.35, depthWrite: false }),
    pcb: std('#134fa6', 0.5),
    ctrl: std('#0f6e78', 0.55),
    wire: std('#d3212b', 0.55),
    beam: new THREE.MeshBasicMaterial({ color: '#58d2ff', transparent: true, opacity: 0.14, depthWrite: false, toneMapped: false }),
    ring: new THREE.MeshBasicMaterial({ color: '#ffc93c', transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide }),
    buzzLamp: new THREE.MeshStandardMaterial({ color: '#3a0d0d', emissive: '#ff3020', emissiveIntensity: 0, roughness: 0.3 }),
    body: std('#d6452f', 0.35, 0.25),
    glass: std('#1b2a3a', 0.12, 0.35),
    bumper: std('#26282c', 0.7),
    tire: std('#161616', 0.9),
    rim: std('#c9ccd1', 0.3, 0.9),
    plate: std('#f4f4f0', 0.5),
    headlight: new THREE.MeshStandardMaterial({ color: '#fff7d6', emissive: '#fff2b0', emissiveIntensity: 0.35, roughness: 0.3 }),
    tail: new THREE.MeshStandardMaterial({ color: '#5a1010', emissive: '#ff2020', emissiveIntensity: 0.15, roughness: 0.4 }),
    reverse: new THREE.MeshStandardMaterial({ color: '#e8e8e8', emissive: '#ffffff', emissiveIntensity: 0, roughness: 0.3 }),
  }), []);
  useEffect(() => () => {
    for (const v of Object.values(m)) (v as THREE.Material).dispose();
  }, [m]);
  return m;
}
type Mats = ReturnType<typeof useMaterials>;

const BEAM_SAFE = new THREE.Color('#58d2ff');
const BEAM_BEEP = new THREE.Color('#ffc93c');
const BEAM_STOP = new THREE.Color('#ff4d3a');

function Garage({ m }: { m: Mats }) {
  return (
    <group>
      {/* halaman & jalan masuk */}
      <Box s={[DEPTH + DRIVE_LEN + 400, 6, 1400]} p={[(DEPTH + DRIVE_LEN) / 2 - 100, -3, 0]} m={m.yard} />
      <Box s={[DRIVE_LEN, 2, HALF_W * 2 + 60]} p={[DEPTH + DRIVE_LEN / 2, 1, 0]} m={m.drive} />
      {/* lantai garasi */}
      <Box s={[DEPTH + WALL, 4, HALF_W * 2 + WALL * 2]} p={[(DEPTH - WALL) / 2, 2, 0]} m={m.floor} />
      {/* zona parkir rapi (2–15 cm dari dinding) + garis pandu roda */}
      <Box s={[(GARAGE.okMax - GARAGE.okMin) * S, 0.6, CAR_W + 40]} p={[((GARAGE.okMin + GARAGE.okMax) / 2) * S, 4.4, 0]} m={m.zone} cast={false} />
      {[-1, 1].map((d) => (
        <Box key={d} s={[DEPTH - 40, 0.6, 6]} p={[DEPTH / 2 + 10, 4.4, d * (CAR_W / 2 + 26)]} m={m.paint} cast={false} />
      ))}
      {/* garis berhenti kuning-hitam di depan dinding */}
      {Array.from({ length: 8 }, (_, i) => (
        <Box key={i} s={[12, 0.6, (HALF_W * 2) / 8 - 2]} p={[6, 4.5, -HALF_W + (i + 0.5) * ((HALF_W * 2) / 8)]} m={i % 2 ? m.black : m.yellow} cast={false} />
      ))}
      {/* dinding belakang (+ pelindung bemper bergaris) */}
      <Box s={[WALL, H, HALF_W * 2 + WALL * 2]} p={[-WALL / 2, H / 2, 0]} m={m.wall} />
      {Array.from({ length: 10 }, (_, i) => (
        <Box key={i} s={[3, 22, (HALF_W * 2) / 10]} p={[1.5, 22, -HALF_W + (i + 0.5) * ((HALF_W * 2) / 10)]} m={i % 2 ? m.black : m.yellow} cast={false} />
      ))}
      {/* dinding samping jauh (penuh) & dinding dekat (rendah, potongan diorama) */}
      <Box s={[DEPTH + WALL, H, WALL]} p={[(DEPTH - WALL) / 2, H / 2, -HALF_W - WALL / 2]} m={m.wall} />
      <Box s={[DEPTH + WALL, 36, WALL]} p={[(DEPTH - WALL) / 2, 18, HALF_W + WALL / 2]} m={m.wallDark} />
      {/* tiang pintu & ambang atas */}
      {[-1, 1].map((d) => (
        <Box key={d} s={[24, H, WALL + 4]} p={[DEPTH + 12, H / 2, d * (HALF_W + WALL / 2)]} m={m.trim} />
      ))}
      <Box s={[24, 34, HALF_W * 2 + WALL * 2 + 4]} p={[DEPTH + 12, H - 17, 0]} m={m.trim} />
      {/* garis atap: balok tepi (atap terbuka agar isi garasi terlihat) */}
      <Box s={[DEPTH + WALL + 40, 14, 26]} p={[(DEPTH - WALL) / 2 + 10, H + 7, -HALF_W - WALL / 2]} m={m.roof} />
      <Box s={[DEPTH + WALL + 40, 14, 26]} p={[(DEPTH - WALL) / 2 + 10, H + 7, HALF_W + WALL / 2]} m={m.roof} />
      <Box s={[26, 14, HALF_W * 2 + WALL * 2 + 26]} p={[-WALL / 2, H + 7, 0]} m={m.roof} />
    </group>
  );
}

/** HC-SR04 di dinding (+ berkas ultrasonik), papan pengendali, dan buzzer yang berdenyut */
function Sensor({ m, logic }: { m: Mats; logic: GarasiWorld }) {
  const beam = useRef<THREE.Mesh>(null!);
  const ring = useRef<THREE.Mesh>(null!);
  useFrame((st) => {
    const d = Math.max(20, Math.min(logic.sonar, 160) * S);
    beam.current.scale.set(1, d, 1);
    beam.current.position.x = 14 + d / 2;
    m.beam.color.copy(logic.buzz === 'TERUS' ? BEAM_STOP : logic.buzz === 'BIP' ? BEAM_BEEP : BEAM_SAFE);
    const on = logic.buzzOn;
    m.buzzLamp.emissiveIntensity = on ? 3 : 0;
    const k = (st.clock.elapsedTime * 6) % 1;
    ring.current.visible = on;
    ring.current.scale.setScalar(1 + k * 1.6);
    m.ring.opacity = on ? 0.7 * (1 - k) : 0;
  });
  return (
    <group>
      {/* sensor ultrasonik setinggi bemper */}
      <group position={[0, SONAR_Y, 0]}>
        <Box s={[3, 20, 45]} p={[1.5, 0, 0]} m={m.pcb} />
        {[-13, 13].map((z) => (
          <Cyl key={z} r={8} h={12} axis="x" p={[9, 0, z]} m={MAT.silver} seg={20} />
        ))}
        <mesh ref={beam} material={m.beam} position={[60, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
          <coneGeometry args={[40, 1, 20, 1, true]} />
        </mesh>
      </group>
      {/* papan pengendali + kabel */}
      <Box s={[8, 54, 70]} p={[4, 170, -HALF_W + 70]} m={m.ctrl} />
      <Box s={[2, 110, 3]} p={[1, 112, -HALF_W + 50]} m={m.wire} cast={false} />
      <Box s={[2, 3, HALF_W - 50]} p={[1, SONAR_Y + 4, -(HALF_W - 50) / 2 - 2]} m={m.wire} cast={false} />
      {/* buzzer di dinding */}
      <group position={[0, 170, 40]}>
        <Cyl r={14} h={10} axis="x" p={[5, 0, 0]} m={m.black} seg={20} />
        <Cyl r={4} h={2} axis="x" p={[10.5, 0, 0]} m={m.buzzLamp} seg={14} cast={false} />
        <mesh ref={ring} material={m.ring} position={[12, 0, 0]} rotation={[0, Math.PI / 2, 0]} visible={false}>
          <ringGeometry args={[15, 19, 28]} />
        </mesh>
      </group>
    </group>
  );
}

/** hatchback rendah-poli; depan menghadap +x, buritan (bemper belakang) ke dinding */
function Car({ m, logic }: { m: Mats; logic: GarasiWorld }) {
  const g = useRef<THREE.Group>(null!);
  const wheels = useRef<(THREE.Group | null)[]>([]);
  useFrame(() => {
    g.current.position.x = logic.gap * S + CAR_L / 2;
    // badan sedikit menukik ke arah gerak saat mengerem
    g.current.rotation.z = logic.braking && Math.abs(logic.v) > 0.3 ? (logic.v > 0 ? 0.012 : -0.012) : 0;
    const ws = wheels.current;
    for (let i = 0; i < ws.length; i++) {
      const w = ws[i];
      if (w) w.rotation.z = logic.wheel;
    }
    m.reverse.emissiveIntensity = logic.reversing() ? 2.4 : 0;
    m.tail.emissiveIntensity = logic.braking ? 3 : 0.15;
  });
  const hx = CAR_L / 2;
  const hz = CAR_W / 2;
  return (
    <group ref={g} position={[GARAGE.startGap * S + hx, 4, 0]}>
      {/* badan bawah + kabin kaca + atap */}
      <Box s={[CAR_L - 20, 56, CAR_W]} p={[0, 58, 0]} m={m.body} />
      <Box s={[CAR_L * 0.56, 50, CAR_W - 14]} p={[-CAR_L * 0.08, 110, 0]} m={m.glass} />
      <Box s={[CAR_L * 0.56 + 6, 8, CAR_W - 8]} p={[-CAR_L * 0.08, 138, 0]} m={m.body} />
      {/* pilar */}
      {[-1, 1].map((sz) =>
        [-0.36, 0.2].map((kx) => (
          <Box key={`${sz}${kx}`} s={[10, 50, 6]} p={[CAR_L * kx, 110, sz * (hz - 9)]} m={m.body} />
        )),
      )}
      {/* kap mesin miring */}
      <Box s={[CAR_L * 0.26, 10, CAR_W - 4]} p={[CAR_L * 0.33, 88, 0]} r={[0, 0, -0.12]} m={m.body} />
      {/* bemper depan & belakang */}
      <Box s={[14, 24, CAR_W + 6]} p={[hx - 7, 40, 0]} m={m.bumper} />
      <Box s={[14, 24, CAR_W + 6]} p={[-hx + 7, 40, 0]} m={m.bumper} />
      <Box s={[2, 14, 50]} p={[-hx - 0.5, 42, 0]} m={m.plate} cast={false} />
      {/* lampu depan */}
      {[-1, 1].map((sz) => (
        <Box key={sz} s={[3, 14, 34]} p={[hx - 9.5, 70, sz * (hz - 24)]} m={m.headlight} cast={false} />
      ))}
      {/* lampu belakang (rem) + lampu mundur */}
      {[-1, 1].map((sz) => (
        <group key={sz}>
          <Box s={[3, 18, 30]} p={[-hx + 9.5, 74, sz * (hz - 20)]} m={m.tail} cast={false} />
          <Box s={[3, 10, 14]} p={[-hx + 9.5, 74, sz * (hz - 44)]} m={m.reverse} cast={false} />
        </group>
      ))}
      {/* roda: ban + pelek berjari (terlihat berputar) */}
      {[-1, 1].map((sx) =>
        [-1, 1].map((sz) => (
          <group key={`${sx}${sz}`} position={[sx * (hx - 80), WHEEL_R, sz * (hz - 6)]}>
            <group ref={(el) => { wheels.current[(sx + 1) + (sz + 1) / 2] = el; }}>
              <Cyl r={WHEEL_R} h={24} axis="z" m={m.tire} seg={18} />
              <Cyl r={WHEEL_R * 0.6} h={25} axis="z" m={m.rim} seg={14} cast={false} />
              <Box s={[WHEEL_R * 1.15, 5, 26]} m={m.bumper} cast={false} />
              <Box s={[5, WHEEL_R * 1.15, 26]} m={m.bumper} cast={false} />
            </group>
          </group>
        )),
      )}
    </group>
  );
}

function View({ logic }: { logic: WorldLogic }) {
  const m = useMaterials();
  const w = logic as GarasiWorld;
  return (
    <group>
      <Garage m={m} />
      <Sensor m={m} logic={w} />
      <Car m={m} logic={w} />
    </group>
  );
}

export const GARASI_VIEW: WorldViewModule = {
  cams: [
    { id: 'umum', label: 'Umum', pos: [2500, 1350, 1650], target: [420, 40, -80] },
    { id: 'atas', label: 'Dari atas', pos: [260, 2600, 900], target: [160, 0, 0] },
    { id: 'dinding', label: 'Sensor', pos: [620, 420, 640], target: [60, 70, 0] },
  ],
  View,
};

// Tampilan 3D dunia "Koridor kos" (logika cm → adegan mm ×10, lalu diorama diperkecil K).
// Koridor terpotong (tanpa plafon & dinding depan) agar isinya terlihat: pintu kamar di dinding belakang,
// jendela di ujung kanan, dua lampu gantung + PIR di balok plafon, penghuni berjalan dan berhenti di pintu.
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import type { WorldLogic } from '../../sim/world';
import { DOORS, HALL, KoridorWorld } from '../../sim/worlds/koridor';
import { sunLight } from '../../sim/worlds/rumah';
import { Box, Cyl, makePoolMaterial, std, type V3 } from '../kit';
import { newRig, Person, poseWalk, usePeopleMats, type Rig } from './orang';
import type { WorldViewModule } from './types';

const S = 10;
const K = 0.4;
const cam = (id: string, label: string, pos: V3, target: V3) => ({
  id,
  label,
  pos: pos.map((v) => v * K) as V3,
  target: target.map((v) => v * K) as V3,
});

const LEN = HALL.len * S;
const X0 = -LEN / 2;
const X1 = LEN / 2;
const HW = (HALL.width * S) / 2; // setengah lebar
const H = 2800; // tinggi dinding
const FLOOR = 150;
const BEAM_Y = FLOOR + H - 80;
const LAMPS = [X0 + LEN * 0.27, X0 + LEN * 0.73];
const PIR_X = X0 + ((HALL.pirFrom + HALL.pirTo) / 2) * S;
const POOL = KoridorWorld.MAX_WALKERS;
const cx = (x: number) => X0 + x * S;

const SKY_DAY = new THREE.Color('#9fd0ff');
const SKY_DUSK = new THREE.Color('#f0a060');
const SKY_NIGHT = new THREE.Color('#0d1530');

function useMaterials() {
  const m = useMemo(
    () => ({
      ground: std('#6f8a5c', 1),
      base: std('#9c9286', 0.9),
      tile: std('#d9d2c4', 0.55),
      tileDark: std('#c7bfae', 0.55),
      wall: std('#efe6d2', 0.85),
      wallLow: std('#d8ccb2', 0.85),
      skirting: std('#8b6a4a', 0.7),
      door: std('#8a5a34', 0.65),
      doorBath: std('#4f7f8a', 0.6),
      frame: std('#5a3b24', 0.7),
      knob: std('#d9c27a', 0.3, 0.8),
      plate: std('#f6f1e4', 0.5),
      beam: std('#e6dfd0', 0.8),
      shade: std('#2e3a46', 0.5, 0.3),
      cable: std('#222', 0.8),
      sill: std('#d8d2c6', 0.7),
      pir: std('#f4f4f0', 0.35),
      pcb: std('#134fa6', 0.5),
      mat: std('#7a2f2a', 0.95),
      plant: std('#3f7d3a', 0.8),
      pot: std('#b5652f', 0.8),
      bulb: new THREE.MeshStandardMaterial({ color: '#6b6b60', emissive: '#ffe7b0', emissiveIntensity: 0, roughness: 0.3 }),
      sky: new THREE.MeshBasicMaterial({ color: '#9fd0ff', toneMapped: false }),
      glass: new THREE.MeshStandardMaterial({ color: '#cfe6f5', roughness: 0.05, transparent: true, opacity: 0.18, depthWrite: false }),
      cone: new THREE.MeshBasicMaterial({ color: '#ff6a5a', transparent: true, opacity: 0.03, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }),
      pirLed: new THREE.MeshStandardMaterial({ color: '#3a0d0d', emissive: '#ff3020', emissiveIntensity: 0 }),
      ldr: new THREE.MeshStandardMaterial({ color: '#c8a050', emissive: '#ffcc66', emissiveIntensity: 0, roughness: 0.4 }),
      pool: makePoolMaterial('#ffe2a8'),
      phone: new THREE.MeshStandardMaterial({ color: '#111', emissive: '#e8f4ff', emissiveIntensity: 1.6 }),
      beamLight: new THREE.MeshBasicMaterial({ color: '#e8f4ff', transparent: true, opacity: 0.16, depthWrite: false, toneMapped: false }),
      roomGlow: new THREE.MeshStandardMaterial({ color: '#2a2418', emissive: '#ffcf80', emissiveIntensity: 0, roughness: 0.6 }),
    }),
    [],
  );
  useEffect(
    () => () => {
      for (const v of Object.values(m)) (v as THREE.Material).dispose();
    },
    [m],
  );
  return m;
}
type M = ReturnType<typeof useMaterials>;

function Hall({ m }: { m: M }) {
  return (
    <group>
      <Box s={[LEN + 9000, 10, 12000]} p={[0, -5, 0]} m={m.ground} cast={false} />
      {/* pondasi + lantai ubin kotak-kotak */}
      <Box s={[LEN + 400, FLOOR, HW * 2 + 400]} p={[0, FLOOR / 2, 0]} m={m.base} />
      {Array.from({ length: 14 }, (_, i) => (
        <Box key={i} s={[LEN / 14, 6, HW * 2]} p={[X0 + (i + 0.5) * (LEN / 14), FLOOR + 3, 0]} m={i % 2 ? m.tile : m.tileDark} cast={false} />
      ))}
      {/* teras di luar pintu masuk */}
      <Box s={[2200, FLOOR - 40, HW * 2 + 1200]} p={[X0 - 1300, (FLOOR - 40) / 2, 0]} m={m.base} />
      <Box s={[900, 8, 700]} p={[X0 - 600, FLOOR - 36, 0]} m={m.mat} cast={false} />
      {/* dinding belakang */}
      <Box s={[LEN + 200, H, 160]} p={[0, FLOOR + H / 2, -HW - 80]} m={m.wall} />
      <Box s={[LEN, 120, 20]} p={[0, FLOOR + 60, -HW + 10]} m={m.skirting} cast={false} />
      {/* dinding depan rendah (potongan diorama) */}
      <Box s={[LEN + 200, 500, 160]} p={[0, FLOOR + 250, HW + 80]} m={m.wallLow} />
      {/* ujung kiri: kusen pintu masuk */}
      {[-1, 1].map((sz) => (
        <Box key={sz} s={[160, H, (HW * 2 - 1100) / 2]} p={[X0 - 80, FLOOR + H / 2, sz * (HW - (HW * 2 - 1100) / 4)]} m={m.wall} />
      ))}
      <Box s={[160, H - 2200, 1100]} p={[X0 - 80, FLOOR + 2200 + (H - 2200) / 2, 0]} m={m.wall} />
      <Box s={[180, 60, 1120]} p={[X0 - 80, FLOOR + 2200, 0]} m={m.frame} />
      {/* ujung kanan: dinding berjendela */}
      <Box s={[160, H, HW * 2 + 160]} p={[X1 + 80, FLOOR + H / 2, 0]} m={m.wall} />
      {/* balok plafon di tengah koridor */}
      <Box s={[LEN, 120, 160]} p={[0, BEAM_Y + 60, 0]} m={m.beam} />
      {[-1, 1].map((sx) => (
        <Box key={sx} s={[120, 120, HW * 2]} p={[sx * (LEN / 2 - 60), BEAM_Y + 60, 0]} m={m.beam} />
      ))}
      {/* pot tanaman di dekat jendela */}
      <Cyl r={180} r2={140} h={360} p={[X1 - 400, FLOOR + 180, HW - 350]} m={m.pot} seg={18} />
      <mesh position={[X1 - 400, FLOOR + 600, HW - 350]} material={m.plant} castShadow>
        <sphereGeometry args={[300, 14, 10]} />
      </mesh>
    </group>
  );
}

function Doors({ m }: { m: M; w: KoridorWorld }) {
  return (
    <group>
      {DOORS.map((d, i) => {
        const x = cx(d.x);
        const bath = i === DOORS.length - 1;
        return (
          <group key={d.x} position={[x, FLOOR, -HW]}>
            <Box s={[1060, 2220, 40]} p={[0, 1110, 10]} m={m.frame} cast={false} />
            <Box s={[900, 2120, 50]} p={[0, 1060, 30]} m={bath ? m.doorBath : m.door} />
            <Box s={[60, 60, 60]} p={[340, 1050, 70]} m={m.knob} cast={false} />
            {/* papan nomor kamar */}
            <Box s={[260, 140, 16]} p={[0, 1750, 62]} m={m.plate} cast={false} />
            {/* jendela kecil di atas pintu: menyala bila kamar dihuni malam hari */}
            <Box s={[700, 260, 20]} p={[0, 2420, 0]} m={m.roomGlow} cast={false} />
          </group>
        );
      })}
    </group>
  );
}

function Window({ m, w }: { m: M; w: KoridorWorld }) {
  const c = useMemo(() => new THREE.Color(), []);
  useFrame(() => {
    const d = sunLight(w.clock);
    if (d > 0.5) c.copy(SKY_DUSK).lerp(SKY_DAY, (d - 0.5) * 2);
    else c.copy(SKY_NIGHT).lerp(SKY_DUSK, d * 2);
    m.sky.color.copy(c);
    m.ldr.emissiveIntensity = w.ldrLight * 1.2;
    m.roomGlow.emissiveIntensity = w.isDark() ? 0.9 : 0;
  });
  const wy = FLOOR + 1500;
  return (
    <group position={[X1, 0, 0]}>
      <Box s={[20, 1300, 1500]} p={[-4, wy, 0]} m={m.sky} cast={false} />
      <Box s={[10, 1300, 1500]} p={[-20, wy, 0]} m={m.glass} cast={false} />
      <Box s={[60, 60, 1560]} p={[-30, wy + 680, 0]} m={m.frame} />
      <Box s={[260, 50, 1640]} p={[-100, wy - 680, 0]} m={m.sill} />
      <Box s={[60, 1300, 60]} p={[-30, wy, 0]} m={m.frame} />
      {/* modul LDR di ambang jendela (atau pindah ke dekat lampu) */}
      <Ldr m={m} w={w} />
    </group>
  );
}

function Ldr({ m, w }: { m: M; w: KoridorWorld }) {
  const g = useRef<THREE.Group>(null!);
  const near: V3 = [LAMPS[1] - X1 + 260, BEAM_Y - 20, 0];
  const sill: V3 = [-160, FLOOR + 1500 - 640, 500];
  useFrame(() => {
    g.current.position.set(...(w.ldrNear ? near : sill));
  });
  return (
    <group ref={g}>
      <Box s={[180, 16, 120]} m={m.pcb} />
      <Cyl r={28} h={30} p={[0, 22, 20]} m={m.ldr} seg={14} cast={false} />
    </group>
  );
}

function Lamps({ m, w }: { m: M; w: KoridorWorld }) {
  const lights = useRef<(THREE.PointLight | null)[]>([]);
  const level = useRef(0);
  useFrame((_, dt) => {
    // lampu LED menyala cepat tapi tidak seketika
    level.current += ((w.lampOn ? 1 : 0) - level.current) * Math.min(1, dt * 18);
    const k = level.current;
    m.bulb.emissiveIntensity = 2.6 * k;
    m.pool.opacity = 0.55 * k;
    for (const l of lights.current) if (l) l.intensity = 2.4 * k;
  });
  return (
    <group>
      {LAMPS.map((x, i) => (
        <group key={x} position={[x, BEAM_Y, 0]}>
          <Box s={[16, 260, 16]} p={[0, -130, 0]} m={m.cable} cast={false} />
          <Cyl r={90} r2={300} h={200} p={[0, -340, 0]} m={m.shade} seg={24} open />
          <mesh position={[0, -400, 0]} material={m.bulb}>
            <sphereGeometry args={[85, 16, 12]} />
          </mesh>
          <pointLight ref={(el) => { lights.current[i] = el; }} position={[0, -470, 0]} color="#ffe2b0" intensity={0} distance={6500} decay={0} />
          {/* genangan cahaya di lantai */}
          <mesh position={[0, FLOOR - BEAM_Y + 10, 0]} rotation={[-Math.PI / 2, 0, 0]} material={m.pool}>
            <planeGeometry args={[3600, 2600]} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

function Pir({ m, w }: { m: M; w: KoridorWorld }) {
  const blink = useRef(0);
  useFrame((_, dt) => {
    blink.current += dt;
    m.pirLed.emissiveIntensity = w.motion ? 2.5 : 0;
    m.cone.opacity = w.motion ? 0.07 + 0.02 * Math.sin(blink.current * 8) : 0.025;
  });
  const span = (HALL.pirTo - HALL.pirFrom) * S;
  const coneH = BEAM_Y - FLOOR;
  return (
    <group position={[PIR_X, BEAM_Y, 0]}>
      <Box s={[260, 40, 220]} p={[0, -20, 0]} m={m.pcb} />
      <mesh position={[0, -60, 0]} material={m.pir}>
        <sphereGeometry args={[110, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2]} />
      </mesh>
      <mesh position={[0, -60, 0]} rotation={[Math.PI, 0, 0]} material={m.pir}>
        <sphereGeometry args={[110, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2]} />
      </mesh>
      <Box s={[30, 30, 30]} p={[120, -40, 90]} m={m.pirLed} cast={false} />
      {/* kipas pandang PIR (zona deteksi) */}
      <group position={[0, -coneH / 2 - 30, 0]} scale={[1, 1, (HW * 0.95) / (span / 2)]}>
        <mesh rotation={[0, Math.PI / 4, 0]} material={m.cone} renderOrder={3}>
          <coneGeometry args={[(span / 2) * Math.SQRT2, coneH - 60, 4, 1, true]} />
        </mesh>
      </group>
    </group>
  );
}

function Walkers({ m, w }: { m: M; w: KoridorWorld }) {
  const pm = usePeopleMats();
  const rigs = useMemo(() => Array.from({ length: POOL }, () => newRig()), []);
  const phase = useRef(new Float32Array(POOL));
  const slot = useRef(new Map<number, number>());
  const phones = useRef<(THREE.Group | null)[]>([]);
  useFrame((_, dt) => {
    // tiap orang memegang slot pool yang sama selama ia di koridor
    const map = slot.current;
    const alive = new Set(w.walkers.map((x) => x.id));
    for (const [id] of map) if (!alive.has(id)) map.delete(id);
    const used = new Set(map.values());
    for (const p of w.walkers) {
      if (map.has(p.id)) continue;
      for (let i = 0; i < POOL; i++) if (!used.has(i)) { map.set(p.id, i); used.add(i); break; }
    }
    const show = new Array(POOL).fill(false);
    for (const p of w.walkers) {
      const i = map.get(p.id);
      if (i === undefined) continue;
      const r = rigs[i];
      if (!r.g) continue;
      show[i] = true;
      const atDoor = p.still && p.doing !== 'menunggu kamar mandi';
      const z = atDoor ? -HW + 520 : p.z * S;
      r.g.position.set(cx(p.x), FLOOR, z);
      r.g.rotation.y = p.still ? Math.PI / 2 : p.dir > 0 ? 0 : Math.PI;
      if (!p.still) phase.current[i] += dt * 7.5;
      poseWalk(r, phase.current[i], !p.still);
      // mengangkat tangan ke pintu (mencari kunci / mengunci) atau senter HP dalam gelap
      if (r.armR) r.armR.rotation.z = p.still && atDoor ? 1.2 : p.inDark ? 1.0 : r.armR.rotation.z;
      const ph = phones.current[i];
      if (ph) ph.visible = p.inDark;
    }
    for (let i = 0; i < POOL; i++) if (rigs[i].g) rigs[i].g!.visible = show[i];
  });
  return (
    <group>
      {rigs.map((r, i) => (
        <Person key={i} rig={r} m={pm} look={i * 7 + 1}>
          <group ref={(el) => { phones.current[i] = el; }} visible={false}>
            <Box s={[40, 140, 80]} m={m.phone} cast={false} />
            <mesh position={[0, -620, 0]} material={m.beamLight} renderOrder={3}>
              <coneGeometry args={[320, 1100, 16, 1, true]} />
            </mesh>
          </group>
        </Person>
      ))}
    </group>
  );
}

function View({ logic }: { logic: WorldLogic }) {
  const m = useMaterials();
  const w = logic as KoridorWorld;
  return (
    <group scale={K}>
      <Hall m={m} />
      <Doors m={m} w={w} />
      <Window m={m} w={w} />
      <Lamps m={m} w={w} />
      <Pir m={m} w={w} />
      <Walkers m={m} w={w} />
    </group>
  );
}

export const KORIDOR_VIEW: WorldViewModule = {
  cams: [
    cam('umum', 'Koridor', [-2400, 10000, 19600], [-2600, 300, -300]),
    cam('pintu', 'Pintu kamar', [cx(780) + 2600, 3200, 5200], [cx(780) - 300, 1300, -HW]),
    cam('lampu', 'Lampu & PIR', [PIR_X - 2400, 1500, 4800], [PIR_X - 800, BEAM_Y - 500, 0]),
    cam('jendela', 'Jendela & LDR', [X1 - 3800, 2600, 3200], [X1, 1500, 0]),
  ],
  View,
  daylight: (l) => sunLight((l as KoridorWorld).clock),
};

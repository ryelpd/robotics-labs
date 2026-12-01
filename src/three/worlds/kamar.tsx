// Tampilan 3D dua dunia kamar (mm, diorama diperkecil K):
//  - "Kamar Dina" (tirai): jendela besar menghadap jalan, tirai gulung digerakkan stepper, LDR di ambang jendela.
//  - "Kamar kos panas" (kipas): atap seng, kipas berdiri di samping meja belajar, DHT11 di dinding, LCD di meja.
// Ruang terpotong (tanpa dinding depan & plafon). Di luar jendela: jalan, tiang lampu, rumah tetangga.
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import type { WorldLogic } from '../../sim/world';
import { KipasWorld } from '../../sim/worlds/kipas';
import { sunLight } from '../../sim/worlds/rumah';
import { TiraiWorld } from '../../sim/worlds/tirai';
import { Box, Cyl, makePoolMaterial, std, type V3 } from '../kit';
import { newRig, Person, poseWalk, usePeopleMats, type Rig } from './orang';
import type { WorldViewModule } from './types';

const K = 0.55;
const cam = (id: string, label: string, pos: V3, target: V3) => ({
  id,
  label,
  pos: pos.map((v) => v * K) as V3,
  target: target.map((v) => v * K) as V3,
});

const FLOOR = 150;
const W = 4400;
const D = 3600;
const H = 2700;
const BACK = -D / 2;
const WIN = { x0: -1000, x1: 1000, y0: FLOOR + 850, y1: FLOOR + 2250 };
const WIN_W = WIN.x1 - WIN.x0;
const WIN_H = WIN.y1 - WIN.y0;
const BED: V3 = [-1350, FLOOR, -400];
const DESK: V3 = [1500, FLOOR, -900];
const LAMP: V3 = [0, FLOOR + H - 350, 200];

const SKY_DAY = new THREE.Color('#9fd0ff');
const SKY_DUSK = new THREE.Color('#f0a060');
const SKY_NIGHT = new THREE.Color('#0d1530');

type Kind = 'tirai' | 'kipas';

function useMaterials() {
  const m = useMemo(
    () => ({
      ground: std('#6f8a5c', 1),
      road: std('#4a4d52', 0.95),
      base: std('#9c9286', 0.9),
      floor: std('#b48a5e', 0.7),
      wall: std('#efe3cf', 0.85),
      wallAlt: std('#dfe8ef', 0.85),
      frame: std('#f4f4f0', 0.5),
      wood: std('#8a5a34', 0.65),
      sheet: std('#f2f2ec', 0.85),
      blanket: std('#6c8fd0', 0.9),
      pillow: std('#fafafa', 0.9),
      curtain: std('#c8574a', 0.9, 0, { side: THREE.DoubleSide }),
      roller: std('#ececec', 0.4),
      motor: std('#d7d7d0', 0.5, 0.3),
      shaft: std('#f2c200', 0.4),
      pcb: std('#134fa6', 0.5),
      neighbor: std('#e7d2a8', 0.85),
      neighborRoof: std('#a2502c', 0.75),
      zinc: std('#a7adb4', 0.35, 0.7),
      pole: std('#5b5f66', 0.5, 0.5),
      dark: std('#1c1d20', 0.6),
      fanBody: std('#f0f0ea', 0.5),
      blade: new THREE.MeshStandardMaterial({ color: '#7fb4e0', roughness: 0.4, transparent: true, opacity: 0.85 }),
      sky: new THREE.MeshBasicMaterial({ color: '#9fd0ff', toneMapped: false }),
      glass: new THREE.MeshStandardMaterial({ color: '#cfe6f5', roughness: 0.05, transparent: true, opacity: 0.16, depthWrite: false }),
      bulb: new THREE.MeshStandardMaterial({ color: '#6b6b60', emissive: '#ffe7b0', emissiveIntensity: 0, roughness: 0.3 }),
      streetBulb: new THREE.MeshStandardMaterial({ color: '#6b6b60', emissive: '#ffcf80', emissiveIntensity: 0 }),
      neighborWin: new THREE.MeshStandardMaterial({ color: '#2a2418', emissive: '#ffcf80', emissiveIntensity: 0 }),
      ldr: new THREE.MeshStandardMaterial({ color: '#c8a050', emissive: '#ffcc66', emissiveIntensity: 0, roughness: 0.4 }),
      pool: makePoolMaterial('#ffe2a8'),
      sunbeam: new THREE.MeshBasicMaterial({ color: '#fff0c0', transparent: true, opacity: 0, depthWrite: false, toneMapped: false }),
      drop: new THREE.MeshBasicMaterial({ color: '#6fc3ff', transparent: true, opacity: 0.9, toneMapped: false }),
      zzz: new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.8, toneMapped: false }),
      eye: new THREE.MeshBasicMaterial({ color: '#ff4a3a', transparent: true, opacity: 0, toneMapped: false }),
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

/** jalan, tiang lampu, rumah tetangga di balik jendela + warna langit */
function Outside({ m, clock }: { m: M; clock: () => number }) {
  const c = useMemo(() => new THREE.Color(), []);
  useFrame(() => {
    const d = sunLight(clock());
    if (d > 0.5) c.copy(SKY_DUSK).lerp(SKY_DAY, (d - 0.5) * 2);
    else c.copy(SKY_NIGHT).lerp(SKY_DUSK, d * 2);
    m.sky.color.copy(c);
    const night = d < 0.15;
    m.streetBulb.emissiveIntensity = night ? 3 : 0;
    m.neighborWin.emissiveIntensity = night ? 1 : 0;
  });
  return (
    <group>
      <Box s={[16000, 10, 14000]} p={[0, -5, -2000]} m={m.ground} cast={false} />
      <Box s={[16000, 12, 2600]} p={[0, 6, BACK - 2600]} m={m.road} cast={false} />
      {/* langit sebagai latar jauh */}
      <Box s={[16000, 9000, 20]} p={[0, 4500, BACK - 9000]} m={m.sky} cast={false} />
      {/* rumah tetangga di seberang jalan */}
      <group position={[600, 0, BACK - 5600]}>
        <Box s={[5200, 3000, 2600]} p={[0, 1500, 0]} m={m.neighbor} />
        <Box s={[5600, 300, 3000]} p={[0, 3150, 0]} m={m.neighborRoof} />
        {[-1500, 1500].map((x) => (
          <Box key={x} s={[1100, 900, 20]} p={[x, 1700, 1310]} m={m.neighborWin} cast={false} />
        ))}
      </group>
      {/* tiang lampu jalan */}
      <group position={[-2600, 0, BACK - 1500]}>
        <Cyl r={60} h={4200} p={[0, 2100, 0]} m={m.pole} seg={10} />
        <Box s={[900, 60, 60]} p={[400, 4200, 0]} m={m.pole} />
        <Box s={[260, 80, 180]} p={[820, 4150, 0]} m={m.streetBulb} />
      </group>
    </group>
  );
}

function Room({ m, kind }: { m: M; kind: Kind }) {
  const wall = kind === 'kipas' ? m.wallAlt : m.wall;
  return (
    <group>
      <Box s={[W + 300, FLOOR, D + 300]} p={[0, FLOOR / 2, 0]} m={m.base} />
      <Box s={[W, 10, D]} p={[0, FLOOR + 5, 0]} m={m.floor} cast={false} />
      {/* dinding belakang berjendela */}
      <Box s={[WIN.x0 + W / 2, H, 140]} p={[(-W / 2 + WIN.x0) / 2, FLOOR + H / 2, BACK - 70]} m={wall} />
      <Box s={[W / 2 - WIN.x1, H, 140]} p={[(WIN.x1 + W / 2) / 2, FLOOR + H / 2, BACK - 70]} m={wall} />
      <Box s={[WIN_W, WIN.y0 - FLOOR, 140]} p={[0, (FLOOR + WIN.y0) / 2, BACK - 70]} m={wall} />
      <Box s={[WIN_W, FLOOR + H - WIN.y1, 140]} p={[0, (WIN.y1 + FLOOR + H) / 2, BACK - 70]} m={wall} />
      {/* kusen & kaca jendela */}
      <Box s={[WIN_W + 120, 60, 200]} p={[0, WIN.y0 - 30, BACK - 40]} m={m.frame} />
      <Box s={[WIN_W + 120, 60, 160]} p={[0, WIN.y1 + 30, BACK - 70]} m={m.frame} />
      {[WIN.x0 - 30, 0, WIN.x1 + 30].map((x) => (
        <Box key={x} s={[60, WIN_H, 160]} p={[x, (WIN.y0 + WIN.y1) / 2, BACK - 70]} m={m.frame} />
      ))}
      <Box s={[WIN_W, WIN_H, 10]} p={[0, (WIN.y0 + WIN.y1) / 2, BACK - 90]} m={m.glass} cast={false} />
      {/* dinding kiri (pintu) & kanan */}
      <Box s={[140, H, D]} p={[-W / 2 - 70, FLOOR + H / 2, 0]} m={wall} />
      <Box s={[140, H, D]} p={[W / 2 + 70, FLOOR + H / 2, 0]} m={wall} />
      <Box s={[20, 2100, 900]} p={[-W / 2 + 10, FLOOR + 1050, 900]} m={m.wood} />
      {/* kasur */}
      <group position={BED}>
        <Box s={[2100, 300, 1300]} p={[0, 150, 0]} m={m.wood} />
        <Box s={[2000, 200, 1200]} p={[0, 400, 0]} m={m.sheet} />
        <Box s={[1200, 60, 1220]} p={[300, 530, 0]} m={m.blanket} />
        <Box s={[400, 120, 700]} p={[-760, 560, 0]} m={m.pillow} />
        <Box s={[120, 900, 1300]} p={[-1060, 450, 0]} m={m.wood} />
      </group>
      {/* meja belajar + kursi + laptop */}
      <group position={DESK}>
        <Box s={[1300, 50, 700]} p={[0, 750, 0]} m={m.wood} />
        {[-1, 1].map((sx) => [-1, 1].map((sz) => <Box key={`${sx}${sz}`} s={[50, 750, 50]} p={[sx * 600, 375, sz * 300]} m={m.wood} />))}
        <Box s={[360, 16, 260]} p={[-150, 783, 0]} m={m.dark} />
        <Box s={[360, 240, 14]} p={[-150, 900, -130]} r={[-0.2, 0, 0]} m={m.dark} />
        <Box s={[460, 450, 460]} p={[-850, 225, 450]} m={m.wood} />
      </group>
      {/* lampu kamar (gantung dari balok plafon) */}
      <Box s={[14, 230, 14]} p={[LAMP[0], LAMP[1] + 185, LAMP[2]]} m={m.dark} cast={false} />
      <Box s={[200, 30, 200]} p={[LAMP[0], LAMP[1] + 300, LAMP[2]]} m={m.frame} cast={false} />
      <Cyl r={80} r2={260} h={170} p={[LAMP[0], LAMP[1] + 40, LAMP[2]]} m={m.roller} seg={22} open />
      <mesh position={LAMP} material={m.bulb}>
        <sphereGeometry args={[80, 14, 10]} />
      </mesh>
      {kind === 'kipas' &&
        // atap seng bergelombang di atas separuh belakang kamar
        Array.from({ length: 14 }, (_, i) => (
          <Box key={i} s={[W + 400, 30, 180]} p={[0, FLOOR + H + 260 + (i % 2) * 30 - i * 40, BACK - 200 + i * 170]} m={m.zinc} />
        ))}
    </group>
  );
}

function RoomLamp({ m, on }: { m: M; on: () => boolean }) {
  const light = useRef<THREE.PointLight>(null!);
  const k = useRef(0);
  useFrame((_, dt) => {
    k.current += ((on() ? 1 : 0) - k.current) * Math.min(1, dt * 12);
    m.bulb.emissiveIntensity = 2.6 * k.current;
    m.pool.opacity = 0.45 * k.current;
    light.current.intensity = 2.2 * k.current;
  });
  return (
    <group>
      <pointLight ref={light} position={[LAMP[0], LAMP[1] - 120, LAMP[2]]} color="#ffe2b0" intensity={0} distance={6000} decay={0} />
      <mesh position={[LAMP[0], FLOOR + 14, LAMP[2]]} rotation={[-Math.PI / 2, 0, 0]} material={m.pool}>
        <planeGeometry args={[3600, 3000]} />
      </mesh>
    </group>
  );
}

/** pose penghuni menurut kegiatan */
function placePerson(r: Rig, act: string, t: number) {
  if (!r.g) return;
  r.g.visible = act !== 'pergi';
  r.g.rotation.set(0, 0, 0);
  poseWalk(r, t * 7, act === 'jalan');
  if (act === 'tidur') {
    // berbaring telentang: kaki di (x), kepala ke arah bantal (−x)
    r.g.position.set(BED[0] - 760 + 1750, BED[1] + 640, BED[2]);
    r.g.rotation.z = Math.PI / 2;
  } else if (act === 'belajar') {
    r.g.position.set(DESK[0] - 50, FLOOR, DESK[2] + 600);
    r.g.rotation.y = Math.PI / 2;
    if (r.armL) r.armL.rotation.z = 1.2;
    if (r.armR) r.armR.rotation.z = 1.2;
  } else if (act === 'jendela') {
    r.g.position.set(300, FLOOR, BACK + 650);
    r.g.rotation.y = Math.PI / 2;
  } else {
    r.g.position.set(-200, FLOOR, 600);
    r.g.rotation.y = Math.PI / 2;
  }
}

/** butir keringat di atas kepala bila gerah; "z" melayang bila tidur */
function Bubbles({ m, sweat, sleep, at }: { m: M; sweat: () => number; sleep: () => boolean; at: () => V3 }) {
  const g = useRef<THREE.Group>(null!);
  const z = useRef<THREE.Group>(null!);
  const t = useRef(0);
  useFrame((_, dt) => {
    t.current += dt;
    const p = at();
    const s = sweat();
    g.current.visible = s > 0;
    g.current.position.set(p[0], p[1] + 1950, p[2]);
    g.current.children.forEach((c, i) => {
      const ph = (t.current * 0.9 + i / 3) % 1;
      c.position.set((i - 1) * 140, -ph * 300, 0);
      c.visible = i < Math.ceil(3 * s);
    });
    z.current.visible = sleep();
    z.current.position.set(BED[0] - 600, BED[1] + 900 + ((t.current * 200) % 500), BED[2]);
  });
  return (
    <group>
      <group ref={g}>
        {[0, 1, 2].map((i) => (
          <mesh key={i} material={m.drop}>
            <sphereGeometry args={[40, 8, 6]} />
          </mesh>
        ))}
      </group>
      <group ref={z}>
        <Box s={[160, 30, 20]} p={[0, 80, 0]} m={m.zzz} cast={false} />
        <Box s={[160, 30, 20]} p={[0, -80, 0]} m={m.zzz} cast={false} />
        <Box s={[30, 200, 20]} r={[0, 0, -0.75]} m={m.zzz} cast={false} />
      </group>
    </group>
  );
}

// ───────────── Kamar Dina (tirai) ─────────────

function Curtain({ m, w }: { m: M; w: TiraiWorld }) {
  const cloth = useRef<THREE.Mesh>(null!);
  const shaft = useRef<THREE.Mesh>(null!);
  const beam = useRef<THREE.Mesh>(null!);
  useFrame(() => {
    // kain turun dari gulungan; 0 = menutup penuh
    const h = Math.max(30, WIN_H * (1 - w.open) + 60);
    cloth.current.scale.y = h;
    cloth.current.position.y = WIN.y1 + 60 - h / 2;
    shaft.current.rotation.x = (w.steps / 2048) * Math.PI * 2;
    m.ldr.emissiveIntensity = w.outside * 1.4;
    // sinar matahari menembus jendela ke lantai
    m.sunbeam.opacity = 0.22 * w.open * Math.max(0, w.outside - 0.3);
    beam.current.visible = m.sunbeam.opacity > 0.005;
  });
  return (
    <group>
      <Cyl r={70} h={WIN_W + 300} axis="x" p={[0, WIN.y1 + 110, BACK + 120]} m={m.roller} seg={18} />
      <mesh ref={cloth} position={[0, WIN.y1, BACK + 60]} material={m.curtain} castShadow>
        <boxGeometry args={[WIN_W + 200, 1, 16]} />
      </mesh>
      {/* stepper 28BYJ-48 di ujung gulungan */}
      <group position={[WIN.x1 + 300, WIN.y1 + 110, BACK + 120]}>
        <Cyl r={140} h={160} axis="x" m={m.motor} seg={20} />
        <mesh ref={shaft} position={[-110, 0, 0]} material={m.shaft} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[25, 25, 80, 6]} />
        </mesh>
        <Box s={[30, 300, 200]} p={[90, -260, 0]} m={m.pcb} />
      </group>
      {/* LDR di ambang jendela menghadap keluar */}
      <group position={[WIN.x0 + 220, WIN.y0 + 20, BACK - 90]}>
        <Box s={[180, 16, 120]} m={m.pcb} />
        <Cyl r={28} h={30} p={[0, 20, -20]} m={m.ldr} seg={14} cast={false} />
      </group>
      <mesh ref={beam} position={[0, FLOOR + 12, BACK + 1300]} rotation={[-Math.PI / 2, 0, 0]} material={m.sunbeam}>
        <planeGeometry args={[WIN_W * 1.1, 1800]} />
      </mesh>
    </group>
  );
}

function Watcher({ m, w }: { m: M; w: TiraiWorld }) {
  // pejalan kaki yang menoleh bila kamar terang & tirai terbuka di malam hari
  const pm = usePeopleMats();
  const rig = useMemo(() => newRig(), []);
  const t = useRef(0);
  useFrame((_, dt) => {
    if (!rig.g) return;
    const night = sunLight(w.clock) < 0.1;
    rig.g.visible = night;
    if (!night) return;
    t.current += dt;
    const peek = w.lampOn && w.open > 0.3;
    const x = peek ? 200 : ((t.current * 900) % 12000) - 6000;
    rig.g.position.set(x, 10, BACK - 2000);
    rig.g.rotation.y = peek ? -Math.PI / 2 : 0;
    poseWalk(rig, t.current * 7, !peek);
    m.eye.opacity = peek ? 0.6 + 0.4 * Math.sin(t.current * 6) : 0;
  });
  return (
    <group>
      <Person rig={rig} m={pm} look={4} />
      <mesh position={[200, 2200, BACK - 2000]} material={m.eye}>
        <sphereGeometry args={[110, 14, 10]} />
      </mesh>
    </group>
  );
}

function TiraiView({ logic }: { logic: WorldLogic }) {
  const m = useMaterials();
  const w = logic as TiraiWorld;
  const pm = usePeopleMats();
  const rig = useMemo(() => newRig(), []);
  const t = useRef(0);
  useFrame((_, dt) => {
    t.current += dt;
    const id = w.plan().id;
    const act = !w.plan().home ? 'pergi' : id === 'tidur' || id === 'tidur-siang' ? 'tidur' : id === 'belajar' ? 'belajar' : id === 'bersiap' ? 'jendela' : 'santai';
    placePerson(rig, act, t.current);
  });
  return (
    <group scale={K}>
      <Outside m={m} clock={() => w.clock} />
      <Room m={m} kind="tirai" />
      <RoomLamp m={m} on={() => w.lampOn} />
      <Curtain m={m} w={w} />
      <Person rig={rig} m={pm} look={2} />
      <Bubbles m={m} sweat={() => 0} sleep={() => w.plan().home && !w.plan().awake} at={() => [0, 0, 0]} />
      <Watcher m={m} w={w} />
    </group>
  );
}

// ───────────── Kamar kos panas (kipas) ─────────────

const FAN_AT: V3 = [500, FLOOR, -500];

function StandFan({ m, w }: { m: M; w: KipasWorld }) {
  const blades = useRef<THREE.Group>(null!);
  const head = useRef<THREE.Group>(null!);
  const t = useRef(0);
  useFrame((_, dt) => {
    const d = Math.min(dt, 0.05);
    t.current += d;
    blades.current.rotation.z += d * w.fan * 40;
    // kepala kipas menoleh pelan saat berputar
    head.current.rotation.y = Math.PI * 0.75 + (w.fan > 0.05 ? Math.sin(t.current * 0.6) * 0.5 : 0);
  });
  return (
    <group position={FAN_AT}>
      <Cyl r={260} h={40} p={[0, 20, 0]} m={m.fanBody} seg={22} />
      <Cyl r={30} h={1100} p={[0, 570, 0]} m={m.fanBody} seg={10} />
      <group ref={head} position={[0, 1150, 0]}>
        <Box s={[180, 160, 220]} p={[0, 0, -120]} m={m.fanBody} />
        <group ref={blades} position={[0, 0, 60]}>
          {[0, 1, 2].map((i) => (
            <Box key={i} s={[130, 300, 10]} p={[Math.cos((i * 2 * Math.PI) / 3) * 0, 0, 0]} r={[0, 0, (i * 2 * Math.PI) / 3]} m={m.blade} cast={false} />
          ))}
        </group>
        <Cyl r={330} h={130} axis="z" p={[0, 0, 60]} m={m.glass} seg={24} cast={false} open />
      </group>
    </group>
  );
}

/** layar LCD 16×2 di meja: menampilkan teks yang ditulis sketsa */
function DeskLcd({ w }: { w: KipasWorld }) {
  const { tex, ctx2, mat } = useMemo(() => {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 64;
    const tex = new THREE.CanvasTexture(c);
    const mat = new THREE.MeshBasicMaterial({ map: tex, toneMapped: false });
    return { tex, ctx2: c.getContext('2d')!, mat };
  }, []);
  useEffect(() => () => { tex.dispose(); mat.dispose(); }, [tex, mat]);
  const last = useRef('');
  useFrame(() => {
    const key = `${w.lcd[0]}|${w.lcd[1]}`;
    if (key === last.current) return;
    last.current = key;
    ctx2.fillStyle = w.lcd[0] || w.lcd[1] ? '#3f78ff' : '#1a2a55';
    ctx2.fillRect(0, 0, 256, 64);
    ctx2.fillStyle = '#e8f0ff';
    ctx2.font = 'bold 24px monospace';
    ctx2.fillText(w.lcd[0].slice(0, 16), 8, 26);
    ctx2.fillText(w.lcd[1].slice(0, 16), 8, 56);
    tex.needsUpdate = true;
  });
  return (
    <group position={[DESK[0] + 350, FLOOR + 775, DESK[2] - 100]} rotation={[-0.35, -0.4, 0]}>
      <mesh position={[0, 90, 0]}>
        <boxGeometry args={[420, 140, 30]} />
        <meshStandardMaterial color="#0f6e78" />
      </mesh>
      <mesh position={[0, 90, 17]} material={mat}>
        <planeGeometry args={[380, 95]} />
      </mesh>
    </group>
  );
}

function HeatHaze({ m, w }: { m: M; w: KipasWorld }) {
  // jendela berengsel & termometer warna di dinding (DHT11)
  const sash = useRef<THREE.Group>(null!);
  const bar = useRef<THREE.Mesh>(null!);
  const hot = useMemo(() => new THREE.Color('#ff5a3a'), []);
  const cool = useMemo(() => new THREE.Color('#3aa0ff'), []);
  const barMat = useMemo(() => new THREE.MeshBasicMaterial({ color: '#ff5a3a', toneMapped: false }), []);
  useEffect(() => () => barMat.dispose(), [barMat]);
  useFrame((_, dt) => {
    const goal = w.windowOpen ? -1.2 : 0;
    sash.current.rotation.y += (goal - sash.current.rotation.y) * Math.min(1, dt * 3);
    const k = Math.max(0, Math.min(1, (w.temp - 24) / 14));
    bar.current.scale.y = 0.05 + k;
    bar.current.position.y = -200 + (400 * (0.05 + k)) / 2;
    barMat.color.copy(cool).lerp(hot, k);
  });
  return (
    <group>
      <group ref={sash} position={[WIN.x0, (WIN.y0 + WIN.y1) / 2, BACK - 20]}>
        <Box s={[WIN_W / 2, WIN_H - 40, 20]} p={[WIN_W / 4, 0, 0]} m={m.glass} cast={false} />
        <Box s={[40, WIN_H - 40, 40]} p={[WIN_W / 2 - 20, 0, 0]} m={m.frame} />
      </group>
      {/* DHT11 + skala suhu di dinding kanan */}
      <group position={[W / 2 - 10, FLOOR + 1500, -300]} rotation={[0, -Math.PI / 2, 0]}>
        <Box s={[120, 180, 30]} p={[0, 0, 15]} m={m.pcb} />
        <Box s={[90, 120, 40]} p={[0, 20, 40]} m={m.blade} />
        <Box s={[60, 420, 20]} p={[160, 0, 10]} m={m.frame} />
        <mesh ref={bar} position={[160, 0, 24]} material={barMat}>
          <boxGeometry args={[36, 400, 6]} />
        </mesh>
      </group>
    </group>
  );
}

function KipasView({ logic }: { logic: WorldLogic }) {
  const m = useMaterials();
  const w = logic as KipasWorld;
  const pm = usePeopleMats();
  const rig = useMemo(() => newRig(), []);
  const t = useRef(0);
  const pos = useRef<V3>([0, 0, 0]);
  useFrame((_, dt) => {
    t.current += dt;
    const r = w.routine();
    const act = !r.home ? 'pergi' : !r.awake ? 'tidur' : r.label === 'belajar' ? 'belajar' : 'santai';
    placePerson(rig, act, t.current);
    if (rig.g) pos.current = act === 'tidur' ? [BED[0] - 700, BED[1] - 1100, BED[2]] : [rig.g.position.x, FLOOR, rig.g.position.z];
  });
  return (
    <group scale={K}>
      <Outside m={m} clock={() => w.clock} />
      <Room m={m} kind="kipas" />
      <RoomLamp m={m} on={() => w.routine().home && w.routine().awake && sunLight(w.clock) < 0.35} />
      <StandFan m={m} w={w} />
      <DeskLcd w={w} />
      <HeatHaze m={m} w={w} />
      <Person rig={rig} m={pm} look={0} />
      <Bubbles
        m={m}
        sweat={() => {
          const r = w.routine();
          if (!r.home) return 0;
          const f = w.felt();
          return f > 34 ? 1 : f > 31 ? 0.6 : f > 30 ? 0.3 : 0;
        }}
        sleep={() => w.routine().home && !w.routine().awake}
        at={() => pos.current}
      />
    </group>
  );
}

const roomCams = [
  cam('umum', 'Kamar', [800, 6400, 9600], [0, 1000, -600]),
  cam('jendela', 'Jendela', [-600, 2200, 3600], [0, 1500, BACK]),
];

export const TIRAI_VIEW: WorldViewModule = {
  cams: [
    ...roomCams,
    cam('motor', 'Stepper & LDR', [WIN.x1 + 1900, WIN.y1 + 400, BACK + 2600], [WIN.x1 - 200, WIN.y1 - 300, BACK]),
    cam('jalan', 'Dari jalan', [600, 2200, BACK - 6200], [0, 1400, BACK]),
  ],
  View: TiraiView,
  daylight: (l) => sunLight((l as TiraiWorld).clock),
};

export const KIPAS_VIEW: WorldViewModule = {
  cams: [...roomCams, cam('meja', 'Meja & kipas', [1700, 2600, 3800], [900, 1000, -700])],
  View: KipasView,
  daylight: (l) => sunLight((l as KipasWorld).clock),
};

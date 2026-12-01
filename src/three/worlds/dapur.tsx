// Tampilan 3D dunia "Dapur rumah" (mm, diorama diperkecil K).
// Ruang tengah (sofa + TV) di kiri, dapur di kanan: meja kompor, tabung LPG 3 kg + selang, MQ-2 rendah di dinding,
// sirene + LED merah, kipas exhaust & jendela di dinding kanan. Gas LPG tampak sebagai lapisan kabut di lantai
// yang menebal sesuai kadar, gumpalan di sumber bocor, dan aliran ke kipas saat exhaust berputar.
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import type { WorldLogic } from '../../sim/world';
import { DapurWorld, KITCHEN } from '../../sim/worlds/dapur';
import { rng } from '../../sim/worlds/rumah';
import { Box, Cyl, makePoolMaterial, std, type V3 } from '../kit';
import { newRig, Person, poseWalk, usePeopleMats } from './orang';
import type { WorldViewModule } from './types';

const K = 0.55;
const cam = (id: string, label: string, pos: V3, target: V3) => ({
  id,
  label,
  pos: pos.map((v) => v * K) as V3,
  target: target.map((v) => v * K) as V3,
});

const FLOOR = 120;
const H = 2700;
const BACK = -1600;
const LEFT = -4400;
const RIGHT = 3600;
const PART_X = -600; // sekat ruang tengah | dapur
const STOVE: V3 = [1300, FLOOR + 860, BACK + 330];
const TANK: V3 = [1300, FLOOR, BACK + 380];
const MQ: V3 = [2150, FLOOR + 320, BACK + 20];
const SIREN: V3 = [2600, FLOOR + 2050, BACK + 30];
const FAN: V3 = [RIGHT - 20, FLOOR + 2150, -700];
const WIN: V3 = [RIGHT - 20, FLOOR + 1350, 500];
const SOFA: V3 = [-3100, FLOOR, 200];
const MOM_A: V3 = [-2250, FLOOR, 350];
const MOM_B: V3 = [STOVE[0], FLOOR, BACK + 1050];

function useMaterials() {
  const m = useMemo(
    () => ({
      ground: std('#6f8a5c', 1),
      base: std('#9c9286', 0.9),
      floorA: std('#d8cbb3', 0.6),
      floorB: std('#c7b89c', 0.6),
      wood: std('#a7764a', 0.7),
      wall: std('#f2ead8', 0.85),
      wallKitchen: std('#e3eee6', 0.8),
      tile: std('#f6f6f2', 0.35),
      counter: std('#5b6168', 0.4, 0.1),
      cabinet: std('#c99a62', 0.7),
      steel: std('#b7bcc2', 0.3, 0.8),
      dark: std('#1c1d20', 0.6),
      tankGreen: std('#3e9a46', 0.45, 0.2),
      tankRing: std('#2c6b31', 0.5),
      regulator: std('#c9a93d', 0.35, 0.6),
      hose: std('#e0582a', 0.6),
      sofa: std('#4d6c8f', 0.9),
      sofaCushion: std('#5f80a6', 0.9),
      rug: std('#b4563c', 1),
      frame: std('#5a3b24', 0.7),
      pcb: std('#134fa6', 0.5),
      mesh: std('#c0c4c8', 0.4, 0.8),
      sirenBox: std('#d8d8d0', 0.5),
      fanRing: std('#e9e9e4', 0.5),
      blade: std('#9aa3ad', 0.4, 0.3),
      glass: new THREE.MeshStandardMaterial({ color: '#cfe6f5', roughness: 0.05, transparent: true, opacity: 0.3, depthWrite: false }),
      sky: new THREE.MeshBasicMaterial({ color: '#a9d6ff', toneMapped: false }),
      tv: new THREE.MeshStandardMaterial({ color: '#0d0f14', emissive: '#7fb0ff', emissiveIntensity: 0.6, roughness: 0.2 }),
      led: new THREE.MeshStandardMaterial({ color: '#3a0d0d', emissive: '#ff2a1a', emissiveIntensity: 0 }),
      sirenLamp: new THREE.MeshStandardMaterial({ color: '#5a1010', emissive: '#ff4020', emissiveIntensity: 0, transparent: true, opacity: 0.9 }),
      gasFloor: new THREE.MeshBasicMaterial({ color: '#d4e86a', transparent: true, opacity: 0, depthWrite: false, toneMapped: false }),
      gasPuff: new THREE.MeshBasicMaterial({ color: '#e0f08a', transparent: true, opacity: 0, depthWrite: false, toneMapped: false }),
      gasDots: new THREE.PointsMaterial({ color: '#e4f59a', size: 60, transparent: true, opacity: 0.5, depthWrite: false }),
      flame: new THREE.MeshBasicMaterial({ color: '#4aa8ff', transparent: true, opacity: 0.85, toneMapped: false }),
      fire: new THREE.MeshBasicMaterial({ color: '#ff8a1c', transparent: true, opacity: 0, depthWrite: false, toneMapped: false }),
      ring: new THREE.MeshBasicMaterial({ color: '#ff4a2a', transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }),
      pool: makePoolMaterial('#ff6a2a'),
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

function Rooms({ m }: { m: M }) {
  const W = RIGHT - LEFT;
  const D = 3400;
  const cxm = (LEFT + RIGHT) / 2;
  return (
    <group>
      <Box s={[W + 6000, 10, 10000]} p={[cxm, -5, 0]} m={m.ground} cast={false} />
      <Box s={[W + 300, FLOOR, D + 300]} p={[cxm, FLOOR / 2, BACK + D / 2]} m={m.base} />
      {/* lantai: kayu di ruang tengah, ubin kotak di dapur */}
      <Box s={[PART_X - LEFT, 8, D]} p={[(LEFT + PART_X) / 2, FLOOR + 4, BACK + D / 2]} m={m.wood} cast={false} />
      {Array.from({ length: 7 }, (_, i) =>
        Array.from({ length: 6 }, (_, j) => (
          <Box
            key={`${i}-${j}`}
            s={[(RIGHT - PART_X) / 7, 8, D / 6]}
            p={[PART_X + (i + 0.5) * ((RIGHT - PART_X) / 7), FLOOR + 4, BACK + (j + 0.5) * (D / 6)]}
            m={(i + j) % 2 ? m.floorA : m.floorB}
            cast={false}
          />
        )),
      )}
      {/* dinding belakang (ruang tengah & dapur berlapis keramik) */}
      <Box s={[W, H, 140]} p={[cxm, FLOOR + H / 2, BACK - 70]} m={m.wall} />
      <Box s={[RIGHT - PART_X, 900, 10]} p={[(PART_X + RIGHT) / 2, FLOOR + 1300, BACK + 5]} m={m.tile} cast={false} />
      {/* dinding kiri & kanan; sekat dengan ambang pintu */}
      <Box s={[140, H, D]} p={[LEFT - 70, FLOOR + H / 2, BACK + D / 2]} m={m.wall} />
      <Box s={[140, H, D]} p={[RIGHT + 70, FLOOR + H / 2, BACK + D / 2]} m={m.wallKitchen} />
      <Box s={[120, H, 1300]} p={[PART_X, FLOOR + H / 2, BACK + 650]} m={m.wall} />
      <Box s={[120, H - 2150, 1100]} p={[PART_X, FLOOR + 2150 + (H - 2150) / 2, BACK + 1850]} m={m.wall} />
      <Box s={[120, H, 1000]} p={[PART_X, FLOOR + H / 2, BACK + 2900]} m={m.wall} />
      {/* ruang tengah: sofa, karpet, meja TV */}
      <Box s={[2200, 10, 1800]} p={[-2700, FLOOR + 10, 0]} m={m.rug} cast={false} />
      <group position={SOFA}>
        <Box s={[700, 420, 1800]} p={[0, 210, 0]} m={m.sofa} />
        <Box s={[260, 520, 1800]} p={[-300, 600, 0]} m={m.sofa} />
        <Box s={[560, 100, 800]} p={[60, 470, -440]} m={m.sofaCushion} />
        <Box s={[560, 100, 800]} p={[60, 470, 440]} m={m.sofaCushion} />
      </group>
      <Box s={[500, 520, 1500]} p={[-1250, FLOOR + 260, 0]} m={m.wood} />
      <Box s={[60, 600, 1100]} p={[-1250, FLOOR + 840, 0]} m={m.dark} />
      <Box s={[10, 540, 1020]} p={[-1285, FLOOR + 840, 0]} m={m.tv} cast={false} />
      {/* dapur: meja kompor sepanjang dinding belakang */}
      <Box s={[3600, 820, 640]} p={[1600, FLOOR + 410, BACK + 320]} m={m.cabinet} />
      <Box s={[3700, 50, 700]} p={[1600, FLOOR + 845, BACK + 350]} m={m.counter} />
      {/* rongga di bawah kompor untuk tabung */}
      <Box s={[900, 760, 20]} p={[1300, FLOOR + 400, BACK + 642]} m={m.dark} cast={false} />
      {/* bak cuci */}
      <Box s={[700, 20, 460]} p={[2800, FLOOR + 875, BACK + 330]} m={m.steel} cast={false} />
    </group>
  );
}

function StoveAndTank({ m, w }: { m: M; w: DapurWorld }) {
  const flames = useRef<THREE.Group>(null!);
  const fire = useRef<THREE.Group>(null!);
  const light = useRef<THREE.PointLight>(null!);
  const t = useRef(0);
  useFrame((_, dt) => {
    t.current += dt;
    flames.current.visible = w.flame > 0;
    flames.current.scale.y = 0.85 + 0.15 * Math.sin(t.current * 22);
    const f = Math.max(0, Math.min(1, w.fire / 1.5));
    fire.current.visible = f > 0.01;
    fire.current.scale.setScalar(0.4 + 1.2 * f);
    m.fire.opacity = 0.85 * f;
    m.pool.opacity = 0.7 * f;
    light.current.intensity = 5 * f;
  });
  return (
    <group>
      {/* kompor 2 tungku */}
      <group position={STOVE}>
        <Box s={[760, 90, 460]} p={[0, 45, 0]} m={m.dark} />
        <Box s={[740, 8, 440]} p={[0, 94, 0]} m={m.steel} cast={false} />
        {[-190, 190].map((x) => (
          <Cyl key={x} r={110} h={30} p={[x, 112, 0]} m={m.dark} seg={20} />
        ))}
        {[-200, 200].map((x) => (
          <Box key={x} s={[50, 50, 30]} p={[x, 50, 240]} m={m.steel} cast={false} />
        ))}
        <group ref={flames} visible={false}>
          {[-190, 190].map((x) =>
            Array.from({ length: 8 }, (_, i) => {
              const a = (i / 8) * Math.PI * 2;
              return (
                <mesh key={`${x}-${i}`} position={[x + Math.cos(a) * 80, 160, Math.sin(a) * 80]} material={m.flame}>
                  <coneGeometry args={[22, 90, 6]} />
                </mesh>
              );
            }),
          )}
        </group>
        <group ref={fire} position={[0, 200, 200]} visible={false}>
          {[0, 1, 2, 3, 4].map((i) => (
            <mesh key={i} position={[(i - 2) * 220, 150 + (i % 2) * 120, (i % 3) * 120]} material={m.fire}>
              <coneGeometry args={[220, 900, 8]} />
            </mesh>
          ))}
        </group>
        <pointLight ref={light} position={[0, 600, 400]} color="#ff7a2a" intensity={0} distance={5000} decay={0} />
        <mesh position={[0, FLOOR - STOVE[1] + 14, 900]} rotation={[-Math.PI / 2, 0, 0]} material={m.pool}>
          <planeGeometry args={[4000, 3000]} />
        </mesh>
      </group>
      {/* tabung LPG 3 kg "melon" + regulator + selang ke kompor */}
      <group position={TANK}>
        <mesh position={[0, 300, 0]} scale={[1, 1.15, 1]} material={m.tankGreen} castShadow>
          <sphereGeometry args={[240, 24, 16]} />
        </mesh>
        <Cyl r={160} h={80} p={[0, 40, 0]} m={m.tankRing} seg={20} />
        <Cyl r={90} h={140} p={[0, 600, 0]} m={m.tankRing} seg={16} open />
        <Box s={[120, 90, 120]} p={[0, 640, 0]} m={m.regulator} />
        <Cyl r={22} h={420} p={[0, 860, 0]} m={m.hose} seg={8} />
      </group>
    </group>
  );
}

function Devices({ m, w }: { m: M; w: DapurWorld }) {
  const blade = useRef<THREE.Group>(null!);
  const ring = useRef<THREE.Mesh>(null!);
  const sash = useRef<THREE.Group>(null!);
  const t = useRef(0);
  useFrame((_, dt) => {
    t.current += dt;
    blade.current.rotation.x += Math.min(dt, 0.05) * w.fan * 26;
    m.led.emissiveIntensity = w.ledOn ? 3 : 0;
    m.sirenLamp.emissiveIntensity = w.alarm ? 1.5 + 1.5 * Math.sin(t.current * 14) : 0;
    const ph = (t.current * 1.6) % 1;
    m.ring.opacity = w.alarm ? 0.5 * (1 - ph) : 0;
    ring.current.scale.setScalar(1 + ph * 4);
    // jendela berengsel membuka ke luar
    const goal = w.windowOpen ? -1.1 : 0;
    sash.current.rotation.y += (goal - sash.current.rotation.y) * Math.min(1, dt * 3);
    m.tv.emissiveIntensity = 0.45 + 0.2 * Math.sin(t.current * 5) * Math.sin(t.current * 1.7);
  });
  return (
    <group>
      {/* modul MQ-2 rendah di dinding, dekat tabung */}
      <group position={MQ}>
        <Box s={[220, 160, 24]} p={[0, 0, 12]} m={m.pcb} />
        <Cyl r={60} h={70} axis="z" p={[0, 0, 60]} m={m.mesh} seg={18} />
      </group>
      {/* kotak sirene + LED merah */}
      <group position={SIREN}>
        <Box s={[280, 200, 90]} p={[0, 0, 45]} m={m.sirenBox} />
        <mesh position={[0, 0, 110]} material={m.sirenLamp}>
          <sphereGeometry args={[70, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2]} />
        </mesh>
        <mesh position={[0, 0, 100]} material={m.sirenLamp} rotation={[Math.PI / 2, 0, 0]}>
          <sphereGeometry args={[70, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2]} />
        </mesh>
        <Box s={[40, 40, 40]} p={[180, -60, 40]} m={m.led} cast={false} />
        <mesh ref={ring} position={[0, 0, 120]} material={m.ring}>
          <ringGeometry args={[110, 140, 32]} />
        </mesh>
      </group>
      {/* kipas exhaust di dinding kanan */}
      <group position={FAN}>
        <Box s={[60, 520, 520]} m={m.fanRing} />
        <Cyl r={220} h={70} axis="x" p={[-20, 0, 0]} m={m.dark} seg={28} />
        <group ref={blade} position={[-50, 0, 0]}>
          {[0, 1, 2, 3].map((i) => (
            <Box key={i} s={[16, 190, 70]} p={[0, Math.cos((i * Math.PI) / 2) * 95, Math.sin((i * Math.PI) / 2) * 95]} r={[(i * Math.PI) / 2, 0, 0.3]} m={m.blade} />
          ))}
          <Cyl r={40} h={40} axis="x" m={m.fanRing} seg={14} />
        </group>
      </group>
      {/* jendela: langit di balik kaca, daun jendela berengsel */}
      <group position={WIN}>
        <Box s={[10, 1000, 900]} p={[50, 0, 0]} m={m.sky} cast={false} />
        <Box s={[70, 1060, 60]} p={[0, 0, -480]} m={m.frame} />
        <Box s={[70, 1060, 60]} p={[0, 0, 480]} m={m.frame} />
        <Box s={[70, 60, 1020]} p={[0, 530, 0]} m={m.frame} />
        <Box s={[180, 60, 1020]} p={[-60, -530, 0]} m={m.frame} />
        <group ref={sash} position={[-10, 0, -450]}>
          <Box s={[20, 980, 880]} p={[0, 0, 450]} m={m.glass} cast={false} />
          <Box s={[30, 980, 40]} p={[0, 0, 890]} m={m.frame} />
        </group>
      </group>
    </group>
  );
}

/** kabut LPG: lapisan di lantai dapur + gumpalan di sumber bocor + aliran ke kipas exhaust */
function Gas({ m, w }: { m: M; w: DapurWorld }) {
  const layer = useRef<THREE.Mesh>(null!);
  const puffs = useRef<THREE.Group>(null!);
  const N = 160;
  const { geo, pts, seed } = useMemo(() => {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 3), 3));
    const pts = new THREE.Points(geo, m.gasDots);
    pts.frustumCulled = false;
    const r = rng(42);
    const seed = new Float32Array(N * 3);
    for (let i = 0; i < seed.length; i++) seed[i] = r();
    return { geo, pts, seed };
  }, [m]);
  useEffect(() => () => geo.dispose(), [geo]);
  const t = useRef(0);
  useFrame((_, dt) => {
    t.current += Math.min(dt, 0.05);
    const ex = Math.max(0, w.gas - KITCHEN.base);
    const k = Math.min(1, ex / 1800);
    // LPG lebih berat dari udara: menggenang, makin pekat makin tebal
    const h = 30 + 900 * k;
    layer.current.scale.y = h;
    layer.current.position.y = FLOOR + 8 + h / 2;
    layer.current.visible = k > 0.01;
    m.gasFloor.opacity = 0.05 + 0.32 * k;
    puffs.current.visible = w.leak > 0;
    puffs.current.children.forEach((c, i) => {
      const s = 0.6 + 0.5 * ((t.current * 0.8 + i * 0.33) % 1);
      c.scale.setScalar(s);
    });
    m.gasPuff.opacity = w.leak > 0 ? 0.35 : 0;
    // butir gas: berkeliaran di dapur, tersedot ke kipas saat berputar
    const n = Math.round(N * Math.min(1, ex / 900));
    geo.setDrawRange(0, n);
    if (!n) return;
    const pos = geo.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < n; i++) {
      const a = seed[i * 3];
      const b = seed[i * 3 + 1];
      const c = seed[i * 3 + 2];
      let x = PART_X + 200 + a * (RIGHT - PART_X - 400) + Math.sin(t.current * 0.7 + i) * 120;
      let y = FLOOR + 40 + c * h * 1.1;
      let z = BACK + 200 + b * 3000 + Math.cos(t.current * 0.6 + i) * 120;
      if (w.fan > 0.1 && i % 2 === 0) {
        const ph = (t.current * (0.25 + 0.5 * w.fan) + a) % 1;
        x += (FAN[0] - x) * ph;
        y += (FAN[1] - y) * ph;
        z += (FAN[2] - z) * ph;
      }
      pos.setXYZ(i, x, y, z);
    }
    pos.needsUpdate = true;
  });
  return (
    <group>
      <mesh ref={layer} position={[(PART_X + RIGHT) / 2, FLOOR, BACK + 1700]} material={m.gasFloor} renderOrder={3} visible={false}>
        <boxGeometry args={[RIGHT - PART_X - 40, 1, 3360]} />
      </mesh>
      <group ref={puffs} position={[TANK[0], FLOOR + 640, TANK[2] + 120]} visible={false}>
        {[0, 1, 2].map((i) => (
          <mesh key={i} position={[(i - 1) * 140, i * 40, i * 90]} material={m.gasPuff} renderOrder={3}>
            <sphereGeometry args={[160, 12, 8]} />
          </mesh>
        ))}
      </group>
      <primitive object={pts} />
    </group>
  );
}

function Mom({ w }: { w: DapurWorld }) {
  const pm = usePeopleMats();
  const rig = useMemo(() => newRig(), []);
  const phase = useRef(0);
  const last = useRef(w.momPos);
  useFrame((_, dt) => {
    if (!rig.g) return;
    rig.g.visible = true;
    const k = w.momPos;
    const moving = Math.abs(k - last.current) > 1e-5;
    const dir = k - last.current;
    last.current = k;
    rig.g.position.set(MOM_A[0] + (MOM_B[0] - MOM_A[0]) * k, FLOOR, MOM_A[2] + (MOM_B[2] - MOM_A[2]) * k);
    const yaw = Math.atan2(-(MOM_B[2] - MOM_A[2]), MOM_B[0] - MOM_A[0]);
    // diam di sofa menghadap TV; di dapur menghadap kompor
    rig.g.rotation.y = moving ? (dir > 0 ? yaw : yaw + Math.PI) : k > 0.5 ? Math.PI / 2 : 0;
    if (moving) phase.current += dt * (w.momDoing === 'berlari ke dapur' ? 11 : 7);
    poseWalk(rig, phase.current, moving);
    if (rig.armR && !moving && k > 0.5) rig.armR.rotation.z = 1.1;
  });
  return <Person rig={rig} m={pm} look={1} />;
}

function View({ logic }: { logic: WorldLogic }) {
  const m = useMaterials();
  const w = logic as DapurWorld;
  return (
    <group scale={K}>
      <Rooms m={m} />
      <StoveAndTank m={m} w={w} />
      <Devices m={m} w={w} />
      <Gas m={m} w={w} />
      <Mom w={w} />
    </group>
  );
}

export const DAPUR_VIEW: WorldViewModule = {
  cams: [
    cam('umum', 'Rumah', [-200, 7600, 11800], [-200, 600, -300]),
    cam('dapur', 'Dapur', [1400, 3600, 5200], [1500, 900, -700]),
    cam('sensor', 'MQ-2 & tabung', [MQ[0] + 600, 1500, MQ[2] + 2600], [MQ[0] - 500, 500, MQ[2]]),
    cam('kipas', 'Kipas & jendela', [RIGHT - 3400, 2600, 2600], [RIGHT, 1700, -200]),
  ],
  View,
};

// Tampilan 3D dunia "Persimpangan jalan" (skala diorama: logika cm → adegan mm ×10).
// Jalan sepanjang sumbu x, zebra cross di x = 0; lajur kiri (mobil ke +x di z < 0).
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import type { WorldLogic } from '../../sim/world';
import { PersimpanganWorld, STREET } from '../../sim/worlds/persimpangan';
import { Box, Cyl, MAT, std } from '../kit';
import type { WorldViewModule } from './types';

const S = 10;
const ROAD_HALF = STREET.roadHalf * S;
const WALK_OUT = STREET.walkOuter * S;
const ZEBRA = STREET.zebraHalf * S;
const STOP = -STREET.stopS * S;
const LEN = 3000;
const CAR_POOL = 30;
const PED_POOL = STREET.maxPeds;
const CAR_COLORS = ['#ef4444', '#2b9be0', '#2fbf71', '#ffc93c', '#7457f0', '#ff7a1a', '#eef2f7'];
const SHIRTS = ['#e85d3a', '#3a7be8', '#2fbf71', '#f2c200', '#a855f7', '#ec4899', '#14b8a6'];

/** marka tengah putus-putus (dilewati di sekitar penyeberangan) */
const DASHES = Array.from({ length: 30 }, (_, i) => -LEN / 2 + 50 + i * 100).filter((x) => Math.abs(x) > STOP + 60);
/** garis zebra melintang jalan (memanjang searah lalu lintas) */
const ZEBRA_STRIPES = Array.from({ length: 7 }, (_, i) => -ROAD_HALF + 10 + i * 16.7);
const HOUSES = [
  { x: -980, z: -330, w: 240, d: 150, h: 120, c: 0 },
  { x: -620, z: -320, w: 190, d: 130, h: 150, c: 1 },
  { x: 420, z: -330, w: 280, d: 160, h: 110, c: 2 },
  { x: 900, z: -320, w: 210, d: 140, h: 140, c: 3 },
  { x: -820, z: 330, w: 230, d: 140, h: 115, c: 2 },
  { x: -380, z: 340, w: 170, d: 150, h: 160, c: 3 },
  { x: 560, z: 330, w: 250, d: 140, h: 130, c: 0 },
  { x: 1060, z: 340, w: 190, d: 150, h: 110, c: 1 },
];
/** pohon peneduh di trotoar, menjauhi penyeberangan agar tidak menghalangi pandangan */
const TREES = [-1180, -760, -380, 260, 640, 1100].flatMap((x, i) => [
  { x, z: -(WALK_OUT - 18), s: 0.85 + (i % 3) * 0.1 },
  { x: x + (x < 0 ? -150 : 150), z: WALK_OUT - 18, s: 0.95 - (i % 2) * 0.1 },
]);

function useMaterials() {
  const m = useMemo(() => {
    const lamp = (base: string, glow: string) =>
      new THREE.MeshStandardMaterial({ color: base, emissive: glow, emissiveIntensity: 0, roughness: 0.3 });
    return {
      board: std('#7fa36b', 0.95),
      road: std('#3b3f46', 0.95),
      paint: std('#f4f1e8', 0.7),
      walk: std('#cfc8bb', 0.85),
      curb: std('#9d9890', 0.8),
      tactile: std('#f2c200', 0.7),
      post: std('#2a2d33', 0.55, 0.3),
      head: std('#1a1c20', 0.6),
      visor: std('#0d0e10', 0.8),
      red: lamp('#3a0c0c', '#ff2a1a'),
      yellow: lamp('#3a2a08', '#ffb020'),
      green: lamp('#0b2e16', '#22ff6a'),
      pedRed: lamp('#3a0c0c', '#ff2a1a'),
      pedGreen: lamp('#0b2e16', '#22ff6a'),
      btnBox: std('#f2c200', 0.5),
      btnLamp: lamp('#2a2a2a', '#ffd24a'),
      speaker: std('#111214', 0.7),
      ring: new THREE.MeshBasicMaterial({ color: '#ffd24a', transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide }),
      cars: CAR_COLORS.map((c) => std(c, 0.4, 0.15)),
      glass: std('#1b2a3a', 0.15, 0.3),
      wheel: std('#18191b', 0.85),
      headlight: new THREE.MeshStandardMaterial({ color: '#fff7d6', emissive: '#fff2b0', emissiveIntensity: 0.4, roughness: 0.3 }),
      tail: new THREE.MeshStandardMaterial({ color: '#5a1010', emissive: '#ff2020', emissiveIntensity: 0.15, roughness: 0.4 }),
      brake: new THREE.MeshStandardMaterial({ color: '#ff3030', emissive: '#ff2020', emissiveIntensity: 2.2, roughness: 0.4 }),
      skin: std('#c98d62', 0.7),
      pants: std('#2b3445', 0.8),
      shirts: SHIRTS.map((c) => std(c, 0.75)),
      blindShirt: std('#f5f1e6', 0.75),
      cane: std('#f8f8f8', 0.4),
      caneTip: std('#d11f1f', 0.5),
      shades: std('#050505', 0.2, 0.4),
      houses: ['#e8d9bf', '#cfe0ea', '#f0c9a8', '#dcd3ee'].map((c) => std(c, 0.85)),
      roof: std('#9c4a32', 0.8),
      window: std('#2e4153', 0.3, 0.2),
      trunk: std('#6b4a2e', 0.9),
      leaves: std('#3f8f4a', 0.85),
    };
  }, []);
  useEffect(() => () => {
    for (const v of Object.values(m)) {
      if (Array.isArray(v)) v.forEach((x) => x.dispose());
      else (v as THREE.Material).dispose();
    }
  }, [m]);
  return m;
}
type Mats = ReturnType<typeof useMaterials>;

function Street({ m, ped }: { m: Mats; ped: boolean }) {
  const walkW = WALK_OUT - ROAD_HALF;
  return (
    <group>
      <Box s={[LEN, 4, ROAD_HALF * 2]} p={[0, 2, 0]} m={m.road} />
      {/* marka tengah: putus-putus jauh dari penyeberangan, utuh (dilarang menyalip) di dekatnya */}
      {DASHES.map((x) => (
        <Box key={x} s={[50, 0.6, 3]} p={[x, 4.4, 0]} m={m.paint} cast={false} />
      ))}
      {[-1, 1].map((d) => (
        <Box key={d} s={[60, 0.6, 3]} p={[d * (STOP + 30), 4.4, 0]} m={m.paint} cast={false} />
      ))}
      {/* garis tepi */}
      {[-1, 1].map((d) => (
        <Box key={d} s={[LEN, 0.6, 2.5]} p={[0, 4.4, d * (ROAD_HALF - 5)]} m={m.paint} cast={false} />
      ))}
      {/* zebra cross */}
      {ZEBRA_STRIPES.map((z) => (
        <Box key={z} s={[ZEBRA * 2, 0.6, 9]} p={[0, 4.4, z]} m={m.paint} cast={false} />
      ))}
      {/* garis berhenti tiap arah: mobil ke +x berhenti di −x (lajur z < 0) */}
      <Box s={[5, 0.6, ROAD_HALF]} p={[-STOP - 2.5, 4.4, -ROAD_HALF / 2]} m={m.paint} cast={false} />
      <Box s={[5, 0.6, ROAD_HALF]} p={[STOP + 2.5, 4.4, ROAD_HALF / 2]} m={m.paint} cast={false} />
      {/* trotoar + kanstin */}
      {[-1, 1].map((d) => (
        <group key={d}>
          <Box s={[LEN, 10, walkW]} p={[0, 5, d * (ROAD_HALF + walkW / 2)]} m={m.walk} />
          <Box s={[LEN, 11, 3]} p={[0, 5.5, d * (ROAD_HALF + 1.5)]} m={m.curb} />
          {ped && <Box s={[ZEBRA * 2 - 10, 0.8, 16]} p={[0, 10.4, d * (ROAD_HALF + 11)]} m={m.tactile} cast={false} />}
        </group>
      ))}
    </group>
  );
}

function Scenery({ m }: { m: Mats }) {
  return (
    <group>
      {HOUSES.map((h, i) => (
        <group key={i} position={[h.x, 0, h.z]}>
          <Box s={[h.w, h.h, h.d]} p={[0, h.h / 2, 0]} m={m.houses[h.c]} />
          <Box s={[h.w + 16, 10, h.d + 16]} p={[0, h.h + 5, 0]} m={m.roof} />
          {[-0.28, 0.28].map((k) => (
            <Box key={k} s={[h.w * 0.22, h.h * 0.24, 2]} p={[h.w * k, h.h * 0.58, -Math.sign(h.z) * (h.d / 2 + 0.6)]} m={m.window} cast={false} />
          ))}
        </group>
      ))}
      {TREES.map((t, i) => (
        <group key={i} position={[t.x, 10, t.z]} scale={t.s}>
          <Cyl r={4} h={50} p={[0, 25, 0]} m={m.trunk} seg={8} />
          <mesh position={[0, 66, 0]} material={m.leaves} castShadow>
            <icosahedronGeometry args={[26, 0]} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

/** kepala lampu lalu lintas 3 lampu, menghadap −x lokal */
function CarHead({ m, p }: { m: Mats; p: [number, number, number] }) {
  return (
    <group position={p}>
      <Box s={[10, 40, 14]} m={m.head} />
      {[
        { y: 12.5, mat: m.red },
        { y: 0, mat: m.yellow },
        { y: -12.5, mat: m.green },
      ].map((l) => (
        <group key={l.y}>
          <Cyl r={4.4} h={2} axis="x" p={[-5.4, l.y, 0]} m={l.mat} seg={18} cast={false} />
          <Box s={[6, 1, 11]} p={[-7.5, l.y + 5, 0]} m={m.visor} cast={false} />
        </group>
      ))}
    </group>
  );
}

/** tiang lampu: side −1 di (−x, −z) melayani mobil ke +x; side +1 di (+x, +z) melayani mobil ke −x */
function Pole({ side, m, logic }: { side: 1 | -1; m: Mats; logic: PersimpanganWorld }) {
  const ring = useRef<THREE.Mesh>(null);
  const ped = logic.hasPed;
  useFrame((st) => {
    // gelombang suara dari pengeras: membesar selama buzzer berbunyi
    const r = ring.current;
    if (!r) return;
    const on = logic.buzzVol > 0;
    r.visible = on;
    if (on) r.scale.setScalar(1 + ((st.clock.elapsedTime * 9) % 1) * 0.9);
  });
  const px = side * STREET.poleX * S;
  const pz = side * STREET.poleZ * S;
  // grup diputar: −x lokal menghadap mobil yang datang, +z lokal ke arah jalan, +x lokal ke arah zebra
  return (
    <group position={[px, 10, pz]} rotation={[0, side > 0 ? Math.PI : 0, 0]}>
      <Cyl r={2.6} h={110} p={[0, 55, 0]} m={m.post} seg={10} />
      <Cyl r={5} h={4} p={[0, 2, 0]} m={m.post} seg={14} />
      {/* lengan di atas jalan + kepala lampu menggantung di atas lajur */}
      <Box s={[4, 4, 46]} p={[0, 106, 23]} m={m.post} />
      <Box s={[2, 14, 2]} p={[0, 98, 42]} m={m.post} />
      <CarHead m={m} p={[-2, 72, 42]} />
      {/* kepala pengulang di tiang (setinggi mata pengemudi) */}
      <CarHead m={m} p={[-7, 52, 0]} />
      {ped && (
        <>
          {/* lampu pejalan kaki: menghadap pejalan di seberang jalan */}
          <group position={[0, 80, 5]}>
            <Box s={[12, 22, 8]} m={m.head} />
            <Box s={[8, 7, 1]} p={[0, 5, 4.2]} m={m.pedRed} cast={false} />
            <Box s={[8, 7, 1]} p={[0, -5, 4.2]} m={m.pedGreen} cast={false} />
          </group>
          {/* kotak tombol penyeberangan menghadap zebra (pejalan yang menunggu di sisi ini) */}
          <group position={[3.6, 30, 0]}>
            <Box s={[4, 13, 9]} m={m.btnBox} />
            <Cyl r={2} h={1.6} axis="x" p={[2.4, -2, 0]} m={MAT.plastic} seg={12} cast={false} />
            <Box s={[1, 2, 5]} p={[2.3, 4, 0]} m={m.btnLamp} cast={false} />
          </group>
          {/* pengeras suara tik untuk tunanetra */}
          <group position={[3.4, 44, 0]}>
            <Cyl r={3.4} h={3} axis="x" m={m.speaker} seg={14} />
            <mesh ref={ring} material={m.ring} position={[2.2, 0, 0]} rotation={[0, Math.PI / 2, 0]} visible={false}>
              <ringGeometry args={[4, 5.5, 20]} />
            </mesh>
          </group>
        </>
      )}
    </group>
  );
}

function Cars({ m, logic }: { m: Mats; logic: PersimpanganWorld }) {
  const refs = useRef<(THREE.Group | null)[]>([]);
  const bodies = useRef<(THREE.Mesh | null)[]>([]);
  const roofs = useRef<(THREE.Mesh | null)[]>([]);
  const tails = useRef<(THREE.Mesh | null)[]>([]);
  useFrame(() => {
    const cars = logic.cars;
    for (let i = 0; i < CAR_POOL; i++) {
      const g = refs.current[i];
      if (!g) continue;
      const c = cars[i];
      g.visible = !!c;
      if (!c) continue;
      g.position.set(c.s * c.dir * S, 4, -c.dir * STREET.laneZ * S);
      g.rotation.y = c.dir > 0 ? 0 : Math.PI;
      const body = m.cars[c.color % m.cars.length];
      const b = bodies.current[i];
      if (b && b.material !== body) b.material = body;
      const r = roofs.current[i];
      if (r && r.material !== body) r.material = body;
      const t = tails.current[i];
      const tm = c.brake ? m.brake : m.tail;
      if (t && t.material !== tm) t.material = tm;
    }
  });
  const L = STREET.carLen * S;
  const W = STREET.carW * S;
  return (
    <>
      {Array.from({ length: CAR_POOL }, (_, i) => (
        <group key={i} ref={(el) => { refs.current[i] = el; }} visible={false}>
          <mesh ref={(el) => { bodies.current[i] = el; }} position={[0, 13, 0]} material={m.cars[0]} castShadow>
            <boxGeometry args={[L, 13, W]} />
          </mesh>
          <Box s={[L * 0.5, 11, W - 4]} p={[-4, 25, 0]} m={m.glass} />
          <mesh ref={(el) => { roofs.current[i] = el; }} position={[-4, 31, 0]} material={m.cars[0]} castShadow>
            <boxGeometry args={[L * 0.5 + 2, 2, W - 2]} />
          </mesh>
          {[-1, 1].map((sz) => (
            <Box key={sz} s={[1.5, 3, 7]} p={[L / 2 + 0.4, 15, sz * (W / 2 - 6)]} m={m.headlight} cast={false} />
          ))}
          <mesh ref={(el) => { tails.current[i] = el; }} position={[-L / 2 - 0.4, 15, 0]} material={m.tail}>
            <boxGeometry args={[1.5, 3, W - 6]} />
          </mesh>
          {[-1, 1].map((sx) =>
            [-1, 1].map((sz) => (
              <Cyl key={`${sx}${sz}`} r={6.5} h={4} axis="z" p={[sx * (L / 2 - 14), 6.5, sz * (W / 2 - 1)]} m={m.wheel} seg={12} />
            )),
          )}
        </group>
      ))}
    </>
  );
}

function Pedestrians({ m, logic }: { m: Mats; logic: PersimpanganWorld }) {
  const refs = useRef<(THREE.Group | null)[]>([]);
  const legs = useRef<(THREE.Group | null)[]>([]);
  const torsos = useRef<(THREE.Mesh | null)[]>([]);
  const canes = useRef<(THREE.Group | null)[]>([]);
  const blinds = useRef<(THREE.Group | null)[]>([]);
  const arms = useRef<(THREE.Group | null)[]>([]);
  useFrame(() => {
    const peds = logic.peds;
    for (let i = 0; i < PED_POOL; i++) {
      const g = refs.current[i];
      if (!g) continue;
      const p = peds[i];
      g.visible = !!p;
      if (!p) continue;
      // trotoar lebih tinggi dari jalan; muncul/hilang perlahan di ujung trotoar
      const onRoad = Math.abs(p.z) < STREET.roadHalf;
      g.position.set(p.x * S, onRoad ? 4 : 10, p.z * S);
      g.rotation.y = p.yaw;
      g.scale.setScalar(0.9 * Math.max(0.01, Math.min(1, (STREET.pedFarX + 1 - Math.abs(p.x)) / 2.5)));
      const swing = p.moving ? Math.sin(p.walk * (p.blind ? 2.2 : 2.6)) * 0.5 : 0;
      const lg = legs.current[i * 2];
      const rg = legs.current[i * 2 + 1];
      if (lg) lg.rotation.x = swing;
      if (rg) rg.rotation.x = -swing;
      const shirt = p.blind ? m.blindShirt : m.shirts[p.id % m.shirts.length];
      const tr = torsos.current[i];
      if (tr && tr.material !== shirt) tr.material = shirt;
      const bl = blinds.current[i];
      if (bl) bl.visible = p.blind;
      const cn = canes.current[i];
      if (cn) cn.rotation.y = p.moving ? Math.sin(p.walk * 1.3) * 0.35 : 0;
      const arm = arms.current[i];
      if (arm) arm.rotation.x = p.pressing > 0 ? -1.3 : swing * 0.6;
    }
  });
  return (
    <>
      {Array.from({ length: PED_POOL }, (_, i) => (
        <group key={i} ref={(el) => { refs.current[i] = el; }} visible={false}>
          {[-1, 1].map((sx, k) => (
            <group key={sx} ref={(el) => { legs.current[i * 2 + k] = el; }} position={[sx * 2.2, 16, 0]}>
              <Box s={[3, 16, 3.2]} p={[0, -8, 0]} m={m.pants} />
            </group>
          ))}
          <mesh ref={(el) => { torsos.current[i] = el; }} position={[0, 23, 0]} material={m.shirts[0]} castShadow>
            <capsuleGeometry args={[4.4, 8, 4, 10]} />
          </mesh>
          {/* lengan kanan (menekan tombol / berayun) */}
          <group ref={(el) => { arms.current[i] = el; }} position={[-5.4, 28, 0]}>
            <Box s={[2.2, 11, 2.2]} p={[0, -5, 0]} m={m.skin} />
          </group>
          <Box s={[2.2, 11, 2.2]} p={[5.4, 23, 0]} m={m.skin} />
          <mesh position={[0, 35, 0]} material={m.skin} castShadow>
            <sphereGeometry args={[3.8, 12, 10]} />
          </mesh>
          {/* tunanetra: kacamata gelap + tongkat putih berujung merah yang menyapu kiri-kanan */}
          <group ref={(el) => { blinds.current[i] = el; }} visible={false}>
            <Box s={[7.5, 1.6, 1]} p={[0, 35.6, 3.6]} m={m.shades} cast={false} />
            <group ref={(el) => { canes.current[i] = el; }} position={[4.5, 20, 2]}>
              <group rotation={[-0.55, 0, 0]}>
                <Cyl r={0.5} h={26} p={[0, -9, 0]} m={m.cane} seg={6} />
                <Cyl r={0.6} h={4} p={[0, -23, 0]} m={m.caneTip} seg={6} />
              </group>
            </group>
          </group>
        </group>
      ))}
    </>
  );
}

/** lampu & bunyi: kecerahan mengikuti LED rangkaian (bahan dipakai bersama semua kepala lampu) */
function Signals({ m, logic }: { m: Mats; logic: PersimpanganWorld }) {
  useFrame(() => {
    const L = logic.lamp;
    m.red.emissiveIntensity = L.r * 1.8;
    m.yellow.emissiveIntensity = L.y * 1.6;
    m.green.emissiveIntensity = L.g * 1.8;
    m.pedRed.emissiveIntensity = L.pr * 1.8;
    m.pedGreen.emissiveIntensity = L.pg * 1.8;
    m.btnLamp.emissiveIntensity = logic.btnT > 0 ? 2.5 : 0;
    // tik cepat (nada tinggi) berwarna hijau, tik penanda lambat kuning
    m.ring.opacity = logic.buzzVol > 0 ? 0.85 : 0;
    m.ring.color.setHex(logic.buzzHz >= STREET.fastTickHz ? 0x4dff88 : 0xffd24a);
  });
  return null;
}

function View({ logic }: { logic: WorldLogic }) {
  const m = useMaterials();
  const w = logic as PersimpanganWorld;
  return (
    <group>
      <Box s={[3200, 6, 3200]} p={[0, -3, 0]} m={m.board} />
      <Street m={m} ped={w.hasPed} />
      <Scenery m={m} />
      <Pole side={-1} m={m} logic={w} />
      <Pole side={1} m={m} logic={w} />
      <Signals m={m} logic={w} />
      <Cars m={m} logic={w} />
      {w.hasPed && <Pedestrians m={m} logic={w} />}
    </group>
  );
}

export const PERSIMPANGAN_VIEW: WorldViewModule = {
  cams: [
    { id: 'umum', label: 'Umum', pos: [620, 520, 780], target: [0, 0, 0] },
    { id: 'penyeberangan', label: 'Penyeberangan', pos: [150, 210, 360], target: [0, 25, 0] },
    { id: 'pengemudi', label: 'Pengemudi', pos: [-620, 180, -40], target: [0, 30, -20] },
  ],
  View,
};

// Tampilan 3D dunia "Tandon air rumah" (logika cm → adegan mm ×10).
// Rumah dengan kamar mandi terbuka di depan, menara tandon transparan (permukaan air mengikuti jarak sonar),
// sumur + pompa dengan pipa berisi aliran air beranimasi, pancuran & keran halaman yang mengucur sesuai pemakaian.
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import type { WorldLogic } from '../../sim/world';
import { TandonWorld, TANK } from '../../sim/worlds/tandon';
import { Box, Cyl, MAT, std, type V3 } from '../kit';
import type { WorldViewModule } from './types';

const S = 10;
/**
 * skala diorama seluruh dunia: rumah ukuran asli terlalu besar untuk kamera orbit (FOV 30°, jarak ≤ 9 m),
 * jadi adegan diperkecil seragam. Di dalamnya tetap 1 cm logika = 10 mm.
 */
const K = 0.55;
const cam = (id: string, label: string, pos: V3, target: V3) => ({
  id,
  label,
  pos: pos.map((v) => v * K) as V3,
  target: target.map((v) => v * K) as V3,
});

// ── tata letak (mm) ──
const HOUSE = { x: -900, w: 3600, d: 3000, h: 2600 };
const HOUSE_R = HOUSE.x + HOUSE.w / 2; // dinding kanan rumah (x)
const BATH_X0 = HOUSE_R - 1500; // sekat kamar mandi
const TOWER = { x: 2000, z: -600, h: 3000, half: 420 };
const TANK_R = 460;
const TANK_BOTTOM = TOWER.h + 30;
const WELL = { x: 3250, z: 1200 };
const PUMP = { x: 2450, z: 1200 };
const SHOWER: V3 = [HOUSE_R - 450, 2050, 150];
const TAP: V3 = [HOUSE_R + 60, 700, 900];

function useMaterials() {
  const m = useMemo(() => {
    const stripe = flowTexture();
    const flow = (color: string) =>
      new THREE.MeshBasicMaterial({ map: stripe, color, transparent: true, opacity: 0, depthWrite: false, toneMapped: false });
    return {
      stripe,
      grass: std('#6f9a52', 1),
      path: std('#b9b2a5', 0.95),
      wall: std('#f1e6cf', 0.85),
      wallIn: std('#e9dcc0', 0.9),
      base: std('#9c9286', 0.9),
      roof: std('#b4532a', 0.75),
      floor: std('#cfc6b6', 0.8),
      tile: std('#cfe6ee', 0.35),
      door: std('#7a4a2a', 0.7),
      frame: std('#5a3b24', 0.7),
      window: new THREE.MeshStandardMaterial({ color: '#25303d', emissive: '#ffd27a', emissiveIntensity: 0, roughness: 0.2, metalness: 0.2 }),
      steel: std('#5d636b', 0.5, 0.6),
      pipe: std('#e8e6df', 0.5),
      pipeDark: std('#3d6fb3', 0.5),
      tank: new THREE.MeshStandardMaterial({ color: '#cfe4f5', roughness: 0.15, transparent: true, opacity: 0.32, depthWrite: false, side: THREE.DoubleSide }),
      tankRim: std('#2d6fc0', 0.45),
      water: new THREE.MeshStandardMaterial({ color: '#2f8fe0', roughness: 0.1, transparent: true, opacity: 0.72 }),
      waterTop: new THREE.MeshStandardMaterial({ color: '#66b9f5', roughness: 0.05, transparent: true, opacity: 0.85 }),
      wellRing: std('#a8a29a', 0.9),
      wellWater: std('#1d4a6b', 0.15),
      pumpBody: std('#1f5fb8', 0.45, 0.2),
      pumpLed: new THREE.MeshStandardMaterial({ color: '#0b2a10', emissive: '#40ff70', emissiveIntensity: 0 }),
      sonar: std('#134fa6', 0.5),
      tub: std('#7fc4dc', 0.4),
      bucket: std('#e05a2a', 0.6),
      flowPump: flow('#7fd0ff'),
      flowSupply: flow('#7fd0ff'),
      flowTap: flow('#7fd0ff'),
      drop: new THREE.PointsMaterial({ color: '#8fd2ff', size: 26, transparent: true, opacity: 0.9, depthWrite: false }),
      sun: new THREE.MeshBasicMaterial({ color: '#fff1b8', fog: false, toneMapped: false }),
      moon: new THREE.MeshBasicMaterial({ color: '#dfe6f2', fog: false, toneMapped: false }),
    };
  }, []);
  useEffect(() => () => {
    m.stripe.dispose();
    for (const v of Object.values(m)) if (v instanceof THREE.Material) v.dispose();
  }, [m]);
  return m;
}
type M = ReturnType<typeof useMaterials>;

/** tekstur garis-garis untuk aliran di dalam pipa */
function flowTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 8;
  c.height = 64;
  const g = c.getContext('2d')!;
  g.clearRect(0, 0, 8, 64);
  const grd = g.createLinearGradient(0, 0, 0, 64);
  grd.addColorStop(0, 'rgba(255,255,255,0)');
  grd.addColorStop(0.45, 'rgba(255,255,255,0.95)');
  grd.addColorStop(0.6, 'rgba(255,255,255,0.95)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 8, 64);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

const UP = new THREE.Vector3(0, 1, 0);

/** pipa lurus dari a ke b + selubung aliran (uv.y diskalakan panjang agar garis seragam di semua ruas) */
function Pipe({ a, b, r, m, flow, dark }: { a: V3; b: V3; r: number; m: M; flow?: THREE.Material; dark?: boolean }) {
  const { pos, quat, len, geo } = useMemo(() => {
    const va = new THREE.Vector3(...a);
    const vb = new THREE.Vector3(...b);
    const dir = vb.clone().sub(va);
    const len = dir.length();
    const quat = new THREE.Quaternion().setFromUnitVectors(UP, dir.normalize());
    const geo = new THREE.CylinderGeometry(r * 1.25, r * 1.25, len, 12, 1, true);
    const uv = geo.getAttribute('uv') as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) uv.setY(i, uv.getY(i) * (len / 160));
    return { pos: va.add(vb).multiplyScalar(0.5), quat, len, geo };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [a[0], a[1], a[2], b[0], b[1], b[2], r]);
  useEffect(() => () => geo.dispose(), [geo]);
  return (
    <group position={pos} quaternion={quat}>
      <mesh material={dark ? m.pipeDark : m.pipe} castShadow>
        <cylinderGeometry args={[r, r, len + r * 0.6, 14]} />
      </mesh>
      {flow && <mesh geometry={geo} material={flow} renderOrder={2} />}
    </group>
  );
}

/** air menetes/mengucur: titik-titik jatuh, dialokasikan sekali */
function Drops({ origin, fall, spread, m, rate }: { origin: V3; fall: number; spread: number; m: M; rate: () => number }) {
  const N = 90;
  const { geo, pts, seed } = useMemo(() => {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 3), 3));
    geo.setDrawRange(0, 0);
    const pts = new THREE.Points(geo, m.drop);
    pts.frustumCulled = false;
    // fase & sebaran tiap tetes (acak semu tetap)
    const seed = new Float32Array(N * 3);
    let s = 12345;
    for (let i = 0; i < seed.length; i++) {
      s = (s * 1103515245 + 12345) & 0x7fffffff;
      seed[i] = s / 0x7fffffff;
    }
    return { geo, pts, seed };
  }, [m]);
  useEffect(() => () => geo.dispose(), [geo]);
  const t = useRef(0);
  useFrame((_, dt) => {
    const k = Math.max(0, Math.min(1, rate()));
    const n = Math.round(N * k);
    geo.setDrawRange(0, n);
    if (!n) return;
    t.current += Math.min(dt, 0.05);
    const pos = geo.getAttribute('position') as THREE.BufferAttribute;
    const dur = Math.sqrt((2 * fall) / 9800) * 1.1; // jatuh bebas (mm/s²)
    for (let i = 0; i < n; i++) {
      const ph = (t.current / dur + seed[i * 3]) % 1;
      const y = -0.5 * 9800 * (ph * dur) ** 2;
      const sp = spread * (0.3 + ph);
      pos.setXYZ(i, origin[0] + (seed[i * 3 + 1] - 0.5) * sp, origin[1] + Math.max(-fall, y), origin[2] + (seed[i * 3 + 2] - 0.5) * sp);
    }
    pos.needsUpdate = true;
  });
  return <primitive object={pts} />;
}

function House({ m, w }: { m: M; w: TandonWorld }) {
  useFrame(() => {
    m.window.emissiveIntensity = w.isNight() ? 1.3 : 0;
  });
  const { x, w: W, d: D, h: H } = HOUSE;
  const T = 120;
  const top = 200 + H;
  const roofAng = 0.5;
  const tan = Math.tan(roofAng);
  const roofRun = D / 2 + 320; // dengan teritis
  const roofLen = roofRun / Math.cos(roofAng) + 60;
  const ridge = top + 40 + tan * (D / 2);
  const gable = useMemo(() => {
    const sh = new THREE.Shape();
    sh.moveTo(-D / 2, 0);
    sh.lineTo(D / 2, 0);
    sh.lineTo(0, tan * (D / 2));
    sh.closePath();
    return new THREE.ExtrudeGeometry(sh, { depth: W, bevelEnabled: false });
  }, [D, W, tan]);
  useEffect(() => () => gable.dispose(), [gable]);
  return (
    <group>
      {/* pondasi & lantai */}
      <Box s={[W + 100, 200, D + 100]} p={[x, 100, 0]} m={m.base} />
      <Box s={[W - 2 * T, 20, D - 2 * T]} p={[x, 210, 0]} m={m.floor} cast={false} />
      {/* dinding belakang, kiri, kanan */}
      <Box s={[W, H, T]} p={[x, 200 + H / 2, -D / 2 + T / 2]} m={m.wall} />
      <Box s={[T, H, D]} p={[x - W / 2 + T / 2, 200 + H / 2, 0]} m={m.wall} />
      <Box s={[T, H, D]} p={[HOUSE_R - T / 2, 200 + H / 2, 0]} m={m.wall} />
      {/* dinding depan: bagian ruang tamu (kamar mandi dibiarkan terbuka/potongan) */}
      <Box s={[BATH_X0 - (x - W / 2), H, T]} p={[(x - W / 2 + BATH_X0) / 2, 200 + H / 2, D / 2 - T / 2]} m={m.wall} />
      <Box s={[BATH_X0 - (x - W / 2) + 4, 80, T + 6]} p={[(x - W / 2 + BATH_X0) / 2, 200 + H - 40, D / 2 - T / 2]} m={m.frame} cast={false} />
      {/* pintu & jendela depan */}
      <Box s={[900, 2050, 20]} p={[x - W / 2 + 700, 200 + 1025, D / 2 + 2]} m={m.door} cast={false} />
      {[BATH_X0 - 650].map((wx) => (
        <group key={wx}>
          <Box s={[700, 900, 20]} p={[wx, 200 + 1500, D / 2 + 2]} m={m.window} cast={false} />
          <Box s={[780, 60, 40]} p={[wx, 200 + 1020, D / 2 + 10]} m={m.frame} cast={false} />
        </group>
      ))}
      {/* jendela samping kiri */}
      <Box s={[20, 900, 900]} p={[x - W / 2 - 2, 200 + 1500, -400]} m={m.window} cast={false} />
      {/* sekat & ubin kamar mandi */}
      <Box s={[T, H, D - T]} p={[BATH_X0, 200 + H / 2, T / 2]} m={m.wallIn} />
      <Box s={[HOUSE_R - BATH_X0 - T * 1.5, 1800, 10]} p={[(BATH_X0 + HOUSE_R) / 2, 200 + 900, -D / 2 + T + 5]} m={m.tile} cast={false} />
      <Box s={[10, 1800, D - 2 * T]} p={[HOUSE_R - T - 5, 200 + 900, 0]} m={m.tile} cast={false} />
      {/* bak mandi */}
      <Box s={[700, 750, 700]} p={[BATH_X0 + 480, 200 + 375, -D / 2 + 520]} m={m.tub} />
      <Box s={[600, 10, 600]} p={[BATH_X0 + 480, 200 + 680, -D / 2 + 520]} m={m.water} cast={false} />
      {/* loteng (segitiga gevel) & atap pelana */}
      <mesh geometry={gable} material={m.wall} position={[x - W / 2, top, 0]} rotation={[0, Math.PI / 2, 0]} castShadow receiveShadow />
      {[-1, 1].map((sd) => (
        <Box
          key={sd}
          s={[W + 500, 80, roofLen]}
          p={[x, ridge - tan * (roofRun / 2) + 40, sd * (roofRun / 2)]}
          r={[sd * roofAng, 0, 0]}
          m={m.roof}
        />
      ))}
    </group>
  );
}

function TowerAndTank({ m, w }: { m: M; w: TandonWorld }) {
  const water = useRef<THREE.Mesh>(null!);
  const top = useRef<THREE.Mesh>(null!);
  const tankH = w.tankH * S;
  const sensorY = TANK_BOTTOM + tankH;
  useFrame(() => {
    const surf = Math.max(0, Math.min(tankH, (w.tankH - w.distance) * S));
    const h = Math.max(1, surf);
    water.current.scale.y = h;
    water.current.position.y = TANK_BOTTOM + h / 2;
    water.current.visible = surf > 2;
    top.current.position.y = TANK_BOTTOM + h + 1;
    top.current.visible = surf > 2;
  });
  const { x, z, h, half } = TOWER;
  return (
    <group>
      {/* menara baja */}
      {[-1, 1].map((sx) =>
        [-1, 1].map((sz) => <Box key={`${sx}${sz}`} s={[70, h, 70]} p={[x + sx * half, h / 2, z + sz * half]} m={m.steel} />),
      )}
      {[800, 1700, 2600].map((y) => (
        <group key={y}>
          <Box s={[half * 2 + 70, 40, 40]} p={[x, y, z - half]} m={m.steel} />
          <Box s={[half * 2 + 70, 40, 40]} p={[x, y, z + half]} m={m.steel} />
          <Box s={[40, 40, half * 2 + 70]} p={[x - half, y, z]} m={m.steel} />
          <Box s={[40, 40, half * 2 + 70]} p={[x + half, y, z]} m={m.steel} />
        </group>
      ))}
      <Box s={[half * 2 + 260, 40, half * 2 + 260]} p={[x, h + 10, z]} m={m.steel} />
      {/* air (silinder satuan, diskalakan tingginya) */}
      <mesh ref={water} material={m.water} position={[x, TANK_BOTTOM, z]}>
        <cylinderGeometry args={[TANK_R - 18, TANK_R - 18, 1, 40]} />
      </mesh>
      <mesh ref={top} material={m.waterTop} position={[x, TANK_BOTTOM, z]} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[TANK_R - 18, 40]} />
      </mesh>
      {/* tandon transparan */}
      <Cyl r={TANK_R} h={tankH + 100} p={[x, TANK_BOTTOM + (tankH + 100) / 2, z]} m={m.tank} seg={40} cast={false} open />
      <Cyl r={TANK_R + 6} h={30} p={[x, TANK_BOTTOM + 15, z]} m={m.tankRim} seg={40} />
      {[0.33, 0.66].map((k) => (
        <Cyl key={k} r={TANK_R + 4} h={16} p={[x, TANK_BOTTOM + tankH * k, z]} m={m.tankRim} seg={40} cast={false} />
      ))}
      <Cyl r={TANK_R + 10} r2={TANK_R * 0.35} h={160} p={[x, TANK_BOTTOM + tankH + 100 + 80, z]} m={m.tankRim} seg={40} />
      {/* HC-SR04 di tutup, menghadap ke bawah */}
      <group position={[x + 180, sensorY, z]}>
        <Box s={[220, 16, 100]} m={m.sonar} />
        {[-65, 65].map((dx) => (
          <Cyl key={dx} r={38} h={40} p={[dx, -24, 0]} m={MAT.silver} seg={20} />
        ))}
      </group>
      {/* pipa luap */}
      <Pipe a={[x + TANK_R - 20, TANK_BOTTOM + TANK.height * S - TANK.brim * S, z + 200]} b={[x + TANK_R + 160, TANK_BOTTOM + TANK.height * S - TANK.brim * S, z + 200]} r={30} m={m} />
      <Drops origin={[x + TANK_R + 170, TANK_BOTTOM + TANK.height * S - TANK.brim * S - 20, z + 200]} fall={TANK_BOTTOM + tankH - 50} spread={120} m={m} rate={() => (w.isOverflowing() ? 1 : 0)} />
    </group>
  );
}

function WellAndPump({ m, w }: { m: M; w: TandonWorld }) {
  const fan = useRef<THREE.Mesh>(null!);
  useFrame((_, dt) => {
    if (w.pumpOn) fan.current.rotation.x += Math.min(dt, 0.05) * 40;
    m.pumpLed.emissiveIntensity = w.pumpOn ? 3 : 0;
  });
  return (
    <group>
      {/* sumur */}
      <group position={[WELL.x, 0, WELL.z]}>
        <Cyl r={520} h={600} p={[0, 300, 0]} m={m.wellRing} seg={36} />
        <Cyl r={430} h={20} p={[0, 560, 0]} m={m.wellWater} seg={36} cast={false} />
        <Box s={[60, 1300, 60]} p={[-480, 650, 0]} m={m.frame} />
        <Box s={[60, 1300, 60]} p={[480, 650, 0]} m={m.frame} />
        <Box s={[1100, 60, 60]} p={[0, 1300, 0]} m={m.frame} />
      </group>
      {/* pompa air di atas alas beton */}
      <group position={[PUMP.x, 0, PUMP.z]}>
        <Box s={[700, 120, 520]} p={[0, 60, 0]} m={m.base} />
        <Cyl r={170} h={420} axis="x" p={[-40, 330, 0]} m={m.pumpBody} seg={28} />
        <Box s={[260, 300, 260]} p={[180, 270, 0]} m={m.pumpBody} />
        <mesh ref={fan} position={[-270, 330, 0]} material={MAT.plasticMatte} castShadow>
          <boxGeometry args={[20, 260, 60]} />
        </mesh>
        <Cyl r={175} h={30} axis="x" p={[-255, 330, 0]} m={MAT.plastic} seg={28} cast={false} />
        <Box s={[30, 30, 30]} p={[180, 430, 140]} m={m.pumpLed} cast={false} />
      </group>
      {/* pipa isap sumur → pompa, pompa → menara → tandon */}
      <Pipe a={[WELL.x, 200, WELL.z]} b={[WELL.x, 760, WELL.z]} r={34} m={m} flow={m.flowPump} dark />
      <Pipe a={[WELL.x, 760, WELL.z]} b={[PUMP.x + 260, 760, PUMP.z]} r={34} m={m} flow={m.flowPump} dark />
      <Pipe a={[PUMP.x + 260, 760, PUMP.z]} b={[PUMP.x + 180, 420, PUMP.z]} r={34} m={m} flow={m.flowPump} dark />
      <Pipe a={[PUMP.x + 180, 420, PUMP.z - 120]} b={[TOWER.x + TOWER.half + 90, 420, PUMP.z - 120]} r={34} m={m} flow={m.flowPump} />
      <Pipe a={[TOWER.x + TOWER.half + 90, 420, PUMP.z - 120]} b={[TOWER.x + TOWER.half + 90, 420, TOWER.z]} r={34} m={m} flow={m.flowPump} />
      <Pipe a={[TOWER.x + TOWER.half + 90, 420, TOWER.z]} b={[TOWER.x + TOWER.half + 90, TANK_BOTTOM + TANK.height * S + 260, TOWER.z]} r={34} m={m} flow={m.flowPump} />
      <Pipe a={[TOWER.x + TOWER.half + 90, TANK_BOTTOM + TANK.height * S + 260, TOWER.z]} b={[TOWER.x + 120, TANK_BOTTOM + TANK.height * S + 260, TOWER.z]} r={34} m={m} flow={m.flowPump} />
      <Pipe a={[TOWER.x + 120, TANK_BOTTOM + TANK.height * S + 260, TOWER.z]} b={[TOWER.x + 120, TANK_BOTTOM + TANK.height * S + 60, TOWER.z]} r={34} m={m} flow={m.flowPump} />
    </group>
  );
}

/** pipa turun tandon → kamar mandi (pancuran) & keran halaman */
function Supply({ m, w }: { m: M; w: TandonWorld }) {
  const px = TOWER.x - 200;
  const pz = TOWER.z;
  const yH = HOUSE.h + 200 - 250;
  const sx = SHOWER[0];
  return (
    <group>
      <Pipe a={[px, TANK_BOTTOM + 20, pz]} b={[px, yH, pz]} r={30} m={m} flow={m.flowSupply} />
      <Pipe a={[px, yH, pz]} b={[HOUSE_R + 80, yH, pz]} r={30} m={m} flow={m.flowSupply} />
      <Pipe a={[HOUSE_R + 80, yH, pz]} b={[HOUSE_R + 80, yH, SHOWER[2]]} r={30} m={m} flow={m.flowSupply} />
      <Pipe a={[HOUSE_R + 80, yH, SHOWER[2]]} b={[sx, yH, SHOWER[2]]} r={24} m={m} flow={m.flowSupply} />
      <Pipe a={[sx, yH, SHOWER[2]]} b={[sx, SHOWER[1] + 40, SHOWER[2]]} r={24} m={m} flow={m.flowSupply} />
      {/* kepala pancuran */}
      <Cyl r={90} r2={40} h={60} p={[sx, SHOWER[1] + 10, SHOWER[2]]} m={MAT.silver} seg={24} />
      <Drops origin={[sx, SHOWER[1] - 30, SHOWER[2]]} fall={SHOWER[1] - 230} spread={180} m={m} rate={() => (w.isDry() ? 0 : Math.min(1, w.baseUse() / 0.6))} />
      {/* keran halaman + ember */}
      <Pipe a={[HOUSE_R + 80, yH, pz]} b={[HOUSE_R + 80, TAP[1] + 60, pz]} r={24} m={m} />
      <Pipe a={[HOUSE_R + 80, TAP[1] + 60, pz]} b={[HOUSE_R + 80, TAP[1] + 60, TAP[2]]} r={24} m={m} flow={m.flowTap} />
      <Box s={[160, 40, 40]} p={[TAP[0] + 100, TAP[1] + 60, TAP[2]]} m={MAT.silver} />
      <Box s={[30, 60, 30]} p={[TAP[0] + 170, TAP[1] + 30, TAP[2]]} m={MAT.silver} />
      <Cyl r={160} r2={130} h={340} p={[TAP[0] + 170, 170, TAP[2]]} m={m.bucket} seg={24} open />
      <Drops origin={[TAP[0] + 170, TAP[1] - 10, TAP[2]]} fall={TAP[1] - 300} spread={40} m={m} rate={() => (w.tap && !w.isDry() ? 1 : 0)} />
    </group>
  );
}

/** matahari/bulan mengikuti jam dunia; animasi aliran pipa */
function Sky({ m, w }: { m: M; w: TandonWorld }) {
  const sun = useRef<THREE.Mesh>(null!);
  const moon = useRef<THREE.Mesh>(null!);
  useFrame((_, dt) => {
    const a = ((w.clock - 360) / 720) * Math.PI; // 06.00 terbit, 18.00 terbenam
    const R = 11000;
    sun.current.position.set(Math.cos(a) * R, Math.sin(a) * R * 0.7, -6000);
    sun.current.visible = Math.sin(a) > -0.05;
    moon.current.position.set(-Math.cos(a) * R, -Math.sin(a) * R * 0.7, -6000);
    moon.current.visible = Math.sin(a) < 0.05;

    // aliran: geser garis-garis tekstur; selubung tampak hanya saat ada aliran
    m.stripe.offset.y -= Math.min(dt, 0.05) * 3.2;
    m.flowPump.opacity = w.pumpOn ? 0.75 : 0;
    m.flowSupply.opacity = !w.isDry() && w.use > 0.02 ? 0.35 + 0.4 * Math.min(1, w.use / 1.5) : 0;
    m.flowTap.opacity = w.tap && !w.isDry() ? 0.75 : 0;
  });
  return (
    <group>
      <mesh ref={sun} material={m.sun}>
        <sphereGeometry args={[420, 24, 16]} />
      </mesh>
      <mesh ref={moon} material={m.moon}>
        <sphereGeometry args={[300, 24, 16]} />
      </mesh>
    </group>
  );
}

function View({ logic }: { logic: WorldLogic }) {
  const m = useMaterials();
  const w = logic as TandonWorld;
  return (
    <group scale={K}>
      <Box s={[11000, 6, 8000]} p={[0, -3, 0]} m={m.grass} cast={false} />
      <Box s={[1200, 8, 2400]} p={[HOUSE.x - HOUSE.w / 2 + 700, 1, HOUSE.d / 2 + 1250]} m={m.path} cast={false} />
      <House m={m} w={w} />
      <TowerAndTank m={m} w={w} />
      <WellAndPump m={m} w={w} />
      <Supply m={m} w={w} />
      <Sky m={m} w={w} />
    </group>
  );
}

export const TANDON_VIEW: WorldViewModule = {
  cams: [
    cam('umum', 'Rumah', [6400, 9200, 13100], [800, 2000, 0]),
    cam('tandon', 'Tandon', [TOWER.x + 3200, TANK_BOTTOM + 2600, TOWER.z + 6200], [TOWER.x - 300, TANK_BOTTOM + 300, TOWER.z]),
    cam('kamar-mandi', 'Kamar mandi', [HOUSE_R - 300, 2400, 7000], [HOUSE_R - 1100, 1200, 0]),
    cam('pompa', 'Pompa', [PUMP.x + 3600, 2600, PUMP.z + 5600], [PUMP.x - 200, 600, PUMP.z - 500]),
  ],
  View,
};

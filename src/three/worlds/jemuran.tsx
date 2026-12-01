// Tampilan 3D dunia "Halaman jemuran" (mm, diorama diperkecil K).
// Dinding belakang rumah, tali jemuran dengan 6 cucian (warna menggelap saat basah, menetes),
// atap polikarbonat berengsel di dinding yang diputar servo, tiang sensor hujan + LDR di luar atap,
// awan & hujan beranimasi (tetes berhenti di atap bila tertutup), matahari mengikuti jam.
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import type { WorldLogic } from '../../sim/world';
import { CLOTHES, JemuranWorld } from '../../sim/worlds/jemuran';
import { rng, sunAngle, sunLight } from '../../sim/worlds/rumah';
import { Box, Cyl, std, type V3 } from '../kit';
import type { WorldViewModule } from './types';

const K = 0.55;
const cam = (id: string, label: string, pos: V3, target: V3) => ({
  id,
  label,
  pos: pos.map((v) => v * K) as V3,
  target: target.map((v) => v * K) as V3,
});

const WALL_Z = -1800;
const HINGE_Y = 2900;
const ROOF_L = 3000;
const ROOF_W = 5600;
const LINE_Y = 1850;
const LINE_X = 2400;
const POLE: V3 = [3500, 0, 900];
/** sudut panel atap (rad, sumbu x): −1,45 = tegak (terbuka), 0,14 = menutup miring ke luar */
const roofAng = (cover: number) => -1.45 + (0.14 + 1.45) * cover;
/** bentuk & lebar cucian (mm) */
const SHAPES: { w: number; h: number }[] = [
  { w: 560, h: 640 },
  { w: 620, h: 720 },
  { w: 700, h: 900 },
  { w: 520, h: 960 },
  { w: 600, h: 700 },
  { w: 760, h: 1000 },
];
const SLOT_X = SHAPES.map((_, i) => -LINE_X + 520 + i * ((LINE_X * 2 - 1040) / (SHAPES.length - 1)));

function useMaterials() {
  const m = useMemo(
    () => ({
      grass: std('#6f9a52', 1),
      paving: std('#b9b2a5', 0.95),
      wall: std('#f1e6cf', 0.85),
      base: std('#9c9286', 0.9),
      roofTile: std('#b4532a', 0.75),
      door: std('#7a4a2a', 0.7),
      frame: std('#5a3b24', 0.7),
      window: std('#25303d', 0.2, 0.2),
      post: std('#8a8f96', 0.45, 0.6),
      line: std('#e8e4da', 0.6),
      poly: new THREE.MeshStandardMaterial({ color: '#bfe3f2', roughness: 0.1, transparent: true, opacity: 0.45, depthWrite: false, side: THREE.DoubleSide }),
      polyRib: std('#e9f1f4', 0.4),
      servo: std('#1f5fb8', 0.45),
      servoHorn: std('#f4f4f0', 0.5),
      pcb: std('#134fa6', 0.5),
      plate: std('#2a6b3a', 0.35, 0.2),
      trace: std('#d9b23a', 0.3, 0.8),
      ldr: new THREE.MeshStandardMaterial({ color: '#c8a050', emissive: '#ffcc66', emissiveIntensity: 0, roughness: 0.4 }),
      basket: std('#c58b3e', 0.8),
      peg: std('#e0533d', 0.6),
      cloud: new THREE.MeshStandardMaterial({ color: '#f3f5f8', roughness: 1, transparent: true, opacity: 0.85, depthWrite: false }),
      sun: new THREE.MeshBasicMaterial({ color: '#fff1b8', fog: false, toneMapped: false, transparent: true }),
      drop: new THREE.LineBasicMaterial({ color: '#a9d8ff', transparent: true, opacity: 0.55 }),
      drip: new THREE.PointsMaterial({ color: '#8fd2ff', size: 30, transparent: true, opacity: 0.85, depthWrite: false }),
      cloth: CLOTHES.map((c) => std(c.color, 0.85, 0, { side: THREE.DoubleSide })),
    }),
    [],
  );
  useEffect(
    () => () => {
      for (const v of Object.values(m)) for (const x of Array.isArray(v) ? v : [v]) x.dispose();
    },
    [m],
  );
  return m;
}
type M = ReturnType<typeof useMaterials>;

function Yard({ m, w }: { m: M; w: JemuranWorld }) {
  const wetGround = useMemo(() => new THREE.Color('#4f6e3c'), []);
  const dry = useMemo(() => new THREE.Color('#6f9a52'), []);
  const wet = useRef(0);
  useFrame((_, dt) => {
    // halaman menggelap & mengilap saat hujan, lalu kering perlahan
    const goal = w.isRaining() ? 1 : 0;
    wet.current += (goal - wet.current) * Math.min(1, dt * (goal ? 0.8 : 0.08));
    m.grass.color.copy(dry).lerp(wetGround, wet.current);
    m.paving.roughness = 0.95 - 0.6 * wet.current;
  });
  return (
    <group>
      <Box s={[12000, 10, 9000]} p={[0, -5, 0]} m={m.grass} cast={false} />
      <Box s={[ROOF_W + 400, 12, 3200]} p={[0, 6, WALL_Z + 1500]} m={m.paving} cast={false} />
      {/* dinding belakang rumah + pintu dapur + jendela */}
      <Box s={[9000, 200, 600]} p={[0, 100, WALL_Z - 300]} m={m.base} />
      <Box s={[9000, 3300, 200]} p={[0, 200 + 1650, WALL_Z - 100]} m={m.wall} />
      <Box s={[900, 2100, 30]} p={[-3300, 200 + 1050, WALL_Z + 15]} m={m.door} />
      <Box s={[1000, 2160, 20]} p={[-3300, 200 + 1080, WALL_Z + 2]} m={m.frame} cast={false} />
      <Box s={[1200, 900, 30]} p={[3200, 1700, WALL_Z + 15]} m={m.window} />
      <Box s={[1300, 60, 60]} p={[3200, 1220, WALL_Z + 30]} m={m.frame} />
      {/* teritis genteng rumah */}
      <Box s={[9400, 90, 1100]} p={[0, 3650, WALL_Z - 250]} r={[0.35, 0, 0]} m={m.roofTile} />
      {/* tiang & tali jemuran */}
      {[-1, 1].map((sx) => (
        <group key={sx}>
          <Cyl r={40} h={LINE_Y + 100} p={[sx * LINE_X, (LINE_Y + 100) / 2, 0]} m={m.post} seg={12} />
          <Box s={[60, 60, 420]} p={[sx * LINE_X, LINE_Y, 0]} m={m.post} />
        </group>
      ))}
      {[-120, 120].map((z) => (
        <Cyl key={z} r={7} h={LINE_X * 2} axis="x" p={[0, LINE_Y, z]} m={m.line} seg={6} cast={false} />
      ))}
    </group>
  );
}

function Roof({ m, w }: { m: M; w: JemuranWorld }) {
  const panel = useRef<THREE.Group>(null!);
  const horn = useRef<THREE.Group>(null!);
  useFrame(() => {
    panel.current.rotation.x = roofAng(w.cover);
    // tanduk servo mengikuti sudut servo sungguhan
    horn.current.rotation.x = ((w.servoAngle - 90) * Math.PI) / 180;
  });
  return (
    <group position={[0, HINGE_Y, WALL_Z]}>
      {/* balok engsel di dinding */}
      <Box s={[ROOF_W + 200, 120, 160]} p={[0, 0, 80]} m={m.frame} />
      <group ref={panel}>
        <Box s={[ROOF_W, 24, ROOF_L]} p={[0, 0, ROOF_L / 2]} m={m.poly} cast={false} />
        {Array.from({ length: 8 }, (_, i) => (
          <Box key={i} s={[50, 50, ROOF_L]} p={[-ROOF_W / 2 + 25 + (i * (ROOF_W - 50)) / 7, 20, ROOF_L / 2]} m={m.polyRib} />
        ))}
        <Box s={[ROOF_W, 70, 70]} p={[0, 20, ROOF_L]} m={m.polyRib} />
      </group>
      {/* servo penggerak di ujung engsel */}
      <group position={[-ROOF_W / 2 - 260, 0, 120]}>
        <Box s={[220, 300, 160]} m={m.servo} />
        <group ref={horn} position={[130, 60, 0]}>
          <Box s={[30, 50, 260]} p={[0, 0, 100]} m={m.servoHorn} />
        </group>
      </group>
    </group>
  );
}

function SensorPole({ m, w }: { m: M; w: JemuranWorld }) {
  useFrame(() => {
    m.ldr.emissiveIntensity = w.light * 1.4;
    // pelat menggelap saat basah
    m.plate.roughness = 0.35 - 0.3 * Math.min(1, w.plate / 60);
  });
  return (
    <group position={POLE}>
      <Cyl r={35} h={1500} p={[0, 750, 0]} m={m.post} seg={12} />
      {/* pelat sensor hujan miring menghadap langit */}
      <group position={[0, 1520, 0]} rotation={[-0.35, 0, 0]}>
        <Box s={[400, 16, 300]} m={m.plate} />
        {Array.from({ length: 6 }, (_, i) => (
          <Box key={i} s={[340, 4, 14]} p={[0, 10, -110 + i * 44]} m={m.trace} cast={false} />
        ))}
      </group>
      {/* modul komparator + LDR di sisi tiang */}
      <Box s={[160, 220, 30]} p={[0, 1150, 60]} m={m.pcb} />
      <Cyl r={30} h={30} p={[0, 1300, 90]} axis="z" m={m.ldr} seg={14} cast={false} />
    </group>
  );
}

function Laundry({ m, w }: { m: M; w: JemuranWorld }) {
  const items = useRef<(THREE.Group | null)[]>([]);
  const basket = useRef<THREE.Group>(null!);
  const base = useMemo(() => CLOTHES.map((c) => new THREE.Color(c.color)), []);
  const t = useRef(0);
  // tetesan di bawah cucian basah
  const N = 8;
  const { geo, pts } = useMemo(() => {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(CLOTHES.length * N * 3), 3));
    const pts = new THREE.Points(geo, m.drip);
    pts.frustumCulled = false;
    return { geo, pts };
  }, [m]);
  useEffect(() => () => geo.dispose(), [geo]);
  useFrame((_, dt) => {
    t.current += Math.min(dt, 0.05);
    const wind = 0.08 + (w.isRaining() ? 0.12 : 0);
    const pos = geo.getAttribute('position') as THREE.BufferAttribute;
    let n = 0;
    w.clothes.forEach((c, i) => {
      const g = items.current[i];
      if (!g) return;
      g.visible = w.hung;
      g.rotation.x = Math.sin(t.current * 1.7 + i * 1.3) * wind;
      const mat = m.cloth[i];
      mat.color.copy(base[i]).multiplyScalar(1 - 0.45 * (c.wet / 100));
      if (w.hung && c.wet > 55) {
        const k = Math.round(N * ((c.wet - 55) / 45));
        for (let j = 0; j < k; j++) {
          const ph = (t.current * 0.9 + j / k + i * 0.37) % 1;
          pos.setXYZ(n++, SLOT_X[i] + (j / N - 0.5) * SHAPES[i].w * 0.8, LINE_Y - SHAPES[i].h - ph * (LINE_Y - SHAPES[i].h), 0);
        }
      }
    });
    geo.setDrawRange(0, n);
    pos.needsUpdate = true;
    basket.current.visible = !w.hung;
  });
  return (
    <group>
      {CLOTHES.map((c, i) => (
        <group key={c.name} ref={(el) => { items.current[i] = el; }} position={[SLOT_X[i], LINE_Y, 0]}>
          <Box s={[SHAPES[i].w, SHAPES[i].h, 24]} p={[0, -SHAPES[i].h / 2, 0]} m={m.cloth[i]} />
          {[-1, 1].map((sx) => (
            <Box key={sx} s={[24, 90, 50]} p={[sx * (SHAPES[i].w / 2 - 40), 10, 0]} m={m.peg} cast={false} />
          ))}
        </group>
      ))}
      <primitive object={pts} />
      {/* keranjang cucian kering (setelah diangkat) */}
      <group ref={basket} position={[-3300, 0, WALL_Z + 900]} visible={false}>
        <Cyl r={380} r2={320} h={420} p={[0, 210, 0]} m={m.basket} seg={20} open />
        {CLOTHES.slice(0, 4).map((c, i) => (
          <Box key={c.name} s={[420, 80, 420]} p={[(i % 2) * 60 - 30, 340 + i * 30, 0]} r={[0, i * 0.7, 0]} m={m.cloth[i]} />
        ))}
      </group>
    </group>
  );
}

/** hujan: garis-garis jatuh; berhenti di panel atap bila tertutup */
function Rain({ m, w }: { m: M; w: JemuranWorld }) {
  const N = 700;
  const TOP = 6500;
  const { geo, lines, seed } = useMemo(() => {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 6), 3));
    const lines = new THREE.LineSegments(geo, m.drop);
    lines.frustumCulled = false;
    const r = rng(43);
    const seed = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) {
      seed[i * 3] = (r() - 0.5) * 9000;
      seed[i * 3 + 1] = (r() - 0.5) * 7000 + 400;
      seed[i * 3 + 2] = r();
    }
    return { geo, lines, seed };
  }, [m]);
  useEffect(() => () => geo.dispose(), [geo]);
  const t = useRef(0);
  useFrame((_, dt) => {
    t.current += Math.min(dt, 0.05);
    const n = Math.round(N * Math.min(1, w.rain / 90));
    geo.setDrawRange(0, n * 2);
    if (!n) return;
    const pos = geo.getAttribute('position') as THREE.BufferAttribute;
    // ujung atap (z) & tinggi panel pada posisi z, bila atap menutup
    const a = roofAng(w.cover);
    const reach = ROOF_L * Math.cos(a);
    for (let i = 0; i < n; i++) {
      const x = seed[i * 3];
      const z = seed[i * 3 + 1];
      let floor = 0;
      if (Math.abs(x) < ROOF_W / 2 && z > WALL_Z && z < WALL_Z + reach) floor = HINGE_Y - (z - WALL_Z) * Math.tan(a) + 20;
      const span = TOP - floor;
      const y = TOP - ((t.current * 7000 + seed[i * 3 + 2] * TOP) % TOP);
      const yy = Math.max(floor, y);
      pos.setXYZ(i * 2, x, yy, z);
      pos.setXYZ(i * 2 + 1, x - 20, Math.max(floor, yy - Math.min(260, span)), z);
    }
    pos.needsUpdate = true;
  });
  return <primitive object={lines} />;
}

function Sky({ m, w }: { m: M; w: JemuranWorld }) {
  const sun = useRef<THREE.Mesh>(null!);
  const clouds = useRef<THREE.Group>(null!);
  const grey = useMemo(() => new THREE.Color('#5d6470'), []);
  const white = useMemo(() => new THREE.Color('#f3f5f8'), []);
  useFrame((_, dt) => {
    const a = sunAngle(w.clock);
    const R = 11000;
    sun.current.position.set(Math.cos(a) * R, Math.sin(a) * R * 0.7, -7000);
    sun.current.visible = Math.sin(a) > -0.05;
    (sun.current.material as THREE.MeshBasicMaterial).opacity = 0.25 + 0.75 * Math.max(0, (w.cloud - 0.4) / 0.6);
    // awan menebal & menggelap mengikuti cuaca, melayang pelan
    const k = 1 - w.cloud;
    m.cloud.color.copy(white).lerp(grey, Math.min(1, k * 1.6));
    m.cloud.opacity = 0.35 + 0.6 * Math.min(1, k * 2);
    clouds.current.position.x = ((clouds.current.position.x + dt * 120 + 9000) % 18000) - 9000;
    clouds.current.scale.setScalar(0.8 + 0.5 * k);
  });
  const puffs = useMemo(() => {
    const r = rng(7);
    return Array.from({ length: 9 }, () => ({ x: (r() - 0.5) * 12000, z: (r() - 0.5) * 6000 - 1500, s: 900 + r() * 900 }));
  }, []);
  return (
    <group>
      <mesh ref={sun} material={m.sun}>
        <sphereGeometry args={[420, 24, 16]} />
      </mesh>
      <group ref={clouds} position={[0, 6800, 0]}>
        {puffs.map((p, i) => (
          <group key={i} position={[p.x, 0, p.z]}>
            {[-1, 0, 1].map((k) => (
              <mesh key={k} position={[k * p.s * 0.8, k === 0 ? 200 : 0, 0]} scale={[p.s, p.s * 0.55, p.s * 0.8]} material={m.cloud}>
                <sphereGeometry args={[1, 12, 8]} />
              </mesh>
            ))}
          </group>
        ))}
      </group>
    </group>
  );
}

function View({ logic }: { logic: WorldLogic }) {
  const m = useMaterials();
  const w = logic as JemuranWorld;
  return (
    <group scale={K}>
      <Yard m={m} w={w} />
      <Roof m={m} w={w} />
      <SensorPole m={m} w={w} />
      <Laundry m={m} w={w} />
      <Rain m={m} w={w} />
      <Sky m={m} w={w} />
    </group>
  );
}

export const JEMURAN_VIEW: WorldViewModule = {
  cams: [
    cam('umum', 'Halaman', [2600, 6200, 13000], [200, 1500, -300]),
    cam('atap', 'Atap & servo', [-ROOF_W / 2 - 3200, 4200, WALL_Z + 4200], [-ROOF_W / 2, HINGE_Y - 300, WALL_Z + 400]),
    cam('sensor', 'Sensor hujan', [POLE[0] + 1800, 2400, POLE[2] + 2600], [POLE[0], 1300, POLE[2]]),
    cam('jemuran', 'Cucian', [0, 2200, 5200], [0, 1400, 0]),
  ],
  View,
  daylight: (l) => {
    const w = l as JemuranWorld;
    return sunLight(w.clock) * (0.45 + 0.55 * w.cloud);
  },
};


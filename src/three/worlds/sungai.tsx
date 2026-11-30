// Tampilan 3D dunia "Sungai & jembatan" (logika cm → adegan mm ×10, dasar sungai di y = 0).
// Sungai mengalir sepanjang sumbu z di antara dua tanggul; jembatan melintang di z = 0 membawa HC-SR04
// yang menghadap ke air dan tiang berisi tiruan cincin NeoPixel + lampu sirene. Hujan = garis-garis jatuh.
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { live } from '../../sim/sim';
import type { WorldLogic } from '../../sim/world';
import { RIVER, SungaiWorld } from '../../sim/worlds/sungai';
import { Box, Cyl, MAT, std, type V3 } from '../kit';
import type { WorldViewModule } from './types';

const S = 10;
/**
 * skala diorama seluruh dunia: sungai & jembatan ukuran asli terlalu besar untuk kamera orbit
 * (FOV 30°, jarak ≤ 9 m), jadi adegan diperkecil seragam. Di dalamnya tetap 1 cm logika = 10 mm.
 */
const K = 0.42;
const cam = (id: string, label: string, pos: V3, target: V3) => ({
  id,
  label,
  pos: pos.map((v) => v * K) as V3,
  target: target.map((v) => v * K) as V3,
});
const LEN = 16000; // panjang sungai yang digambar (z)
const BED = (RIVER.bedW * S) / 2; // setengah lebar dasar
const TOP = (RIVER.topW * S) / 2; // setengah lebar puncak tanggul
const BANK = RIVER.bankH * S;
const LAND = 7000; // tepi luar daratan (x)
const SENSOR_Y = RIVER.sensorH * S;
const DECK_Y = SENSOR_Y + 120; // bawah lantai jembatan
const POLE: V3 = [TOP + 350, DECK_Y + 160, -950];
const RAIN_N = 1500;

const HOUSES: { x: number; z: number; w: number; d: number; rot: number; color: string; roof: string }[] = [
  { x: 3300, z: -2700, w: 1900, d: 1800, rot: 0.1, color: '#efe2c4', roof: '#b4532a' },
  { x: 3700, z: -5300, w: 2000, d: 1800, rot: -0.15, color: '#d8e7ef', roof: '#6d4c8f' },
  { x: 5600, z: -300, w: 1800, d: 1900, rot: 0.05, color: '#f2d6c4', roof: '#a33a2a' },
  { x: -3300, z: -2600, w: 1900, d: 1800, rot: -0.1, color: '#e6efd2', roof: '#2f6f8f' },
  { x: -3700, z: 3000, w: 1800, d: 1800, rot: 0.2, color: '#f3e7d0', roof: '#b4532a' },
];

function useMaterials() {
  const m = useMemo(() => {
    const ripples = rippleTexture();
    const pix = Array.from({ length: 12 }, () =>
      new THREE.MeshStandardMaterial({ color: '#2a2f38', emissive: '#000000', emissiveIntensity: 0, roughness: 0.3, toneMapped: false }),
    );
    return {
      ripples,
      pix,
      grass: std('#6c8f4e', 1),
      bank: std('#8b8478', 0.95),
      bed: std('#6d6152', 1),
      water: new THREE.MeshStandardMaterial({ color: '#4d7f8c', map: ripples, roughness: 0.15, metalness: 0.1, transparent: true, opacity: 0.86 }),
      concrete: std('#b7b2a8', 0.85),
      asphalt: std('#40444b', 0.95),
      rail: std('#d9d6cf', 0.6),
      railBlue: std('#2b6fb3', 0.5),
      pole: std('#5a6068', 0.5, 0.5),
      panel: std('#22262c', 0.6),
      sonar: std('#134fa6', 0.5),
      beam: new THREE.MeshBasicMaterial({ color: '#58d2ff', transparent: true, opacity: 0.1, depthWrite: false, toneMapped: false }),
      siren: new THREE.MeshStandardMaterial({ color: '#5a1010', emissive: '#ff2020', emissiveIntensity: 0, transparent: true, opacity: 0.92, toneMapped: false }),
      sirenBeam: new THREE.MeshBasicMaterial({ color: '#ff3030', transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false }),
      gauge: ['#2fbf71', '#ffc93c', '#ff7a1a', '#e11d2a'].map((c) => std(c, 0.6)),
      tick: std('#16181c', 0.8),
      walls: HOUSES.map((h) => std(h.color, 0.85)),
      roofs: HOUSES.map((h) => std(h.roof, 0.75)),
      window: std('#2a3644', 0.3, 0.2),
      door: std('#6a4428', 0.7),
      rain: new THREE.LineBasicMaterial({ color: '#c8dcf0', transparent: true, opacity: 0.55, depthWrite: false }),
      cloud: new THREE.MeshBasicMaterial({ color: '#4d535c', transparent: true, opacity: 0, depthWrite: false, fog: false }),
      tree: std('#3f7a3a', 0.9),
      trunk: std('#6b4a2e', 0.9),
    };
  }, []);
  useEffect(() => () => {
    m.ripples.dispose();
    for (const v of Object.values(m)) {
      if (Array.isArray(v)) v.forEach((x) => x.dispose());
      else if (v instanceof THREE.Material) v.dispose();
    }
  }, [m]);
  return m;
}
type M = ReturnType<typeof useMaterials>;

/** riak arus (garis memanjang lembut) */
function rippleTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 256;
  const g = c.getContext('2d')!;
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, 128, 256);
  let s = 7;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 70; i++) {
    g.strokeStyle = `rgba(150,170,180,${0.15 + rnd() * 0.25})`;
    g.lineWidth = 1 + rnd() * 2;
    const x = rnd() * 128;
    const y = rnd() * 256;
    g.beginPath();
    g.moveTo(x, y);
    g.bezierCurveTo(x + 6, y + 15, x - 6, y + 30, x + 2, y + 40 + rnd() * 30);
    g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(3, 18);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** dua tanggul (penampang trapesium diekstrusi sepanjang sungai) + dasar sungai */
function Channel({ m }: { m: M }) {
  const geo = useMemo(() => {
    const sh = new THREE.Shape();
    sh.moveTo(BED, 0);
    sh.lineTo(LAND, 0);
    sh.lineTo(LAND, BANK);
    sh.lineTo(TOP, BANK);
    sh.closePath();
    const g = new THREE.ExtrudeGeometry(sh, { depth: LEN, bevelEnabled: false });
    g.translate(0, 0, -LEN / 2);
    return g;
  }, []);
  useEffect(() => () => geo.dispose(), [geo]);
  return (
    <group>
      <mesh geometry={geo} material={m.bank} receiveShadow castShadow />
      <mesh geometry={geo} material={m.bank} scale={[-1, 1, 1]} receiveShadow castShadow />
      {[-1, 1].map((sd) => (
        <Box key={sd} s={[LAND - TOP, 20, LEN]} p={[sd * (TOP + LAND) / 2, BANK + 10, 0]} m={m.grass} cast={false} />
      ))}
      <Box s={[BED * 2 + 20, 20, LEN]} p={[0, -10, 0]} m={m.bed} cast={false} />
    </group>
  );
}

/** air sungai: bidang bergelombang yang melebar mengikuti tanggul; di atas tanggul menggenangi daratan */
function Water({ m, w }: { m: M; w: SungaiWorld }) {
  const mesh = useRef<THREE.Mesh>(null!);
  const geo = useMemo(() => {
    const g = new THREE.PlaneGeometry(1, LEN, 6, 80);
    g.rotateX(-Math.PI / 2);
    return g;
  }, []);
  useEffect(() => () => geo.dispose(), [geo]);
  const base = useMemo(() => Float32Array.from((geo.getAttribute('position') as THREE.BufferAttribute).array as Float32Array), [geo]);
  const clean = useMemo(() => new THREE.Color('#4d7f8c'), []);
  const muddy = useMemo(() => new THREE.Color('#8a7352'), []);
  const t = useRef(0);
  useFrame((_, dt) => {
    const step = Math.min(dt, 0.05);
    const h = w.height * S;
    const width = h <= BANK ? 2 * (BED + (TOP - BED) * (h / BANK)) : 2 * LAND;
    const g = mesh.current;
    g.position.y = h;
    g.scale.x = width;
    // gelombang kecil: makin deras hujan makin besar
    t.current += step;
    const amp = 18 + 40 * w.rain;
    const pos = geo.getAttribute('position') as THREE.BufferAttribute;
    const arr = pos.array as Float32Array;
    for (let i = 0; i < pos.count; i++) {
      const x = base[i * 3] * width;
      const z = base[i * 3 + 2];
      arr[i * 3 + 1] = amp * (Math.sin(z * 0.0021 + t.current * 2.1) * 0.6 + Math.sin(x * 0.003 + z * 0.0012 - t.current * 1.4) * 0.4);
    }
    pos.needsUpdate = true;
    // arus mengalir ke −z; makin tinggi air makin cepat & keruh
    m.ripples.offset.y += step * (0.15 + w.height / 300);
    m.water.color.copy(clean).lerp(muddy, Math.min(1, Math.max(0, (w.height - 120) / 140)));
  });
  return <mesh ref={mesh} geometry={geo} material={m.water} receiveShadow />;
}

/** papan duga (peilschaal) berwarna di hilir jembatan: hijau / kuning / oranye / merah */
function Gauge({ m }: { m: M }) {
  const L = RIVER.levels.map((v) => v * S);
  const bands: [number, number][] = [[0, L[0]], [L[0], L[1]], [L[1], L[2]], [L[2], SENSOR_Y]];
  return (
    <group position={[-BED + 420, 0, 2200]}>
      <Box s={[140, SENSOR_Y + 200, 140]} p={[0, (SENSOR_Y + 200) / 2, -80]} m={m.pole} />
      {bands.map(([a, b], i) => (
        <Box key={i} s={[260, b - a, 24]} p={[0, (a + b) / 2, 0]} m={m.gauge[i]} cast={false} />
      ))}
      {Array.from({ length: 6 }, (_, k) => (k + 1) * 500).map((y) => (
        <Box key={y} s={[300, 16, 30]} p={[0, y, 4]} m={m.tick} cast={false} />
      ))}
    </group>
  );
}

function Bridge({ m, w }: { m: M; w: SungaiWorld }) {
  const beam = useRef<THREE.Mesh>(null!);
  useFrame(() => {
    const d = Math.max(50, SENSOR_Y - w.height * S - 20);
    beam.current.scale.set(1, d, 1);
    beam.current.position.y = SENSOR_Y - 30 - d / 2;
  });
  const span = 2 * TOP + 1600;
  return (
    <group>
      {/* lantai, aspal, pagar */}
      <Box s={[span, 220, 1600]} p={[0, DECK_Y + 110, 0]} m={m.concrete} />
      <Box s={[span + 2400, 30, 1100]} p={[0, DECK_Y + 235, 0]} m={m.asphalt} cast={false} />
      {[-1, 1].map((sz) => (
        <group key={sz}>
          <Box s={[span, 60, 60]} p={[0, DECK_Y + 900, sz * 760]} m={m.railBlue} />
          {Array.from({ length: 15 }, (_, i) => -span / 2 + 200 + (i * (span - 400)) / 14).map((x) => (
            <Box key={x} s={[50, 660, 50]} p={[x, DECK_Y + 550, sz * 760]} m={m.rail} />
          ))}
        </group>
      ))}
      {/* pilar tengah */}
      <Box s={[420, DECK_Y, 900]} p={[-500, DECK_Y / 2, 0]} m={m.concrete} />
      {/* landasan (abutmen) & jalan naik dari daratan */}
      {[-1, 1].map((sx) => (
        <group key={sx}>
          <Box s={[1400, DECK_Y - BANK + 220, 1800]} p={[sx * (TOP + 500), BANK + (DECK_Y - BANK + 220) / 2, 0]} m={m.concrete} />
          <Box s={[2600, 30, 1100]} p={[sx * (TOP + 2300), BANK + 140, 0]} r={[0, 0, sx * -0.17]} m={m.asphalt} cast={false} />
        </group>
      ))}
      {/* HC-SR04 tergantung di bawah lantai, menghadap air */}
      <group position={[300, 0, 820]}>
        <Box s={[60, 240, 60]} p={[0, DECK_Y - 100, 0]} m={m.pole} />
        <Box s={[460, 40, 220]} p={[0, SENSOR_Y + 20, 0]} m={m.panel} />
        <Box s={[400, 16, 180]} p={[0, SENSOR_Y - 8, 0]} m={m.sonar} />
        {[-110, 110].map((dx) => (
          <Cyl key={dx} r={60} h={50} p={[dx, SENSOR_Y - 40, 0]} m={MAT.silver} seg={20} />
        ))}
        <mesh ref={beam} material={m.beam}>
          <coneGeometry args={[260, 1, 20, 1, true]} />
        </mesh>
      </group>
    </group>
  );
}

/** tiang peringatan: tiruan cincin NeoPixel 12 LED + lampu sirene berputar */
function WarningPole({ m, w }: { m: M; w: SungaiWorld }) {
  const beams = useRef<THREE.Group>(null!);
  const col = useMemo(() => new THREE.Color(), []);
  useFrame((st, dt) => {
    const o = w.neoId ? live.parts[w.neoId] : undefined;
    const px = o?.on ? (o.pixels as number[] | null) : null;
    const k = o?.on ? Math.max(0.25, Number(o.bright ?? 255) / 255) : 0;
    for (let i = 0; i < 12; i++) {
      const mat = m.pix[i];
      const hex = px ? px[i] ?? 0 : 0;
      if (hex) {
        col.setHex(hex);
        mat.color.copy(col);
        mat.emissive.copy(col);
        mat.emissiveIntensity = 2.6 * k;
      } else {
        mat.color.set(0x2a2f38);
        mat.emissiveIntensity = 0;
      }
    }
    const on = w.siren;
    m.siren.emissiveIntensity = on ? 2.5 + Math.sin(st.clock.elapsedTime * 20) * 0.8 : 0;
    m.sirenBeam.opacity = on ? 0.35 : 0;
    if (on) beams.current.rotation.y += Math.min(dt, 0.05) * 7;
  });
  const ringY = 1150;
  return (
    <group position={POLE}>
      <Cyl r={70} h={1750} p={[0, 875, 0]} m={m.pole} seg={16} />
      {/* panel cincin menghadap sungai/kamera (+z) */}
      <Box s={[900, 900, 80]} p={[0, ringY, 90]} m={m.panel} />
      <Cyl r={380} h={30} axis="z" p={[0, ringY, 140]} m={MAT.plastic} seg={40} cast={false} />
      {m.pix.map((mat, i) => {
        // piksel 0 di atas, berputar searah jarum jam seperti cincin di meja
        const a = Math.PI / 2 - (i / 12) * Math.PI * 2;
        return (
          <mesh key={i} material={mat} position={[Math.cos(a) * 300, ringY + Math.sin(a) * 300, 170]}>
            <sphereGeometry args={[52, 16, 12]} />
          </mesh>
        );
      })}
      {/* lampu sirene di puncak */}
      <Cyl r={160} h={60} p={[0, 1780, 0]} m={m.pole} seg={24} />
      <mesh position={[0, 1810, 0]} material={m.siren} castShadow>
        <sphereGeometry args={[150, 24, 16, 0, Math.PI * 2, 0, Math.PI / 2]} />
      </mesh>
      <group ref={beams} position={[0, 1880, 0]}>
        {[0, Math.PI].map((r) => (
          <mesh key={r} material={m.sirenBeam} rotation={[0, r, 0]} position={[Math.cos(r) * 900, 0, -Math.sin(r) * 900]}>
            <planeGeometry args={[1600, 120]} />
          </mesh>
        ))}
      </group>
      {/* klakson sirene */}
      <Box s={[160, 160, 260]} p={[0, 1650, -200]} m={m.panel} />
    </group>
  );
}

function Houses({ m }: { m: M }) {
  return (
    <group>
      {HOUSES.map((h, i) => (
        <group key={i} position={[h.x, BANK + 20, h.z]} rotation={[0, h.rot, 0]}>
          <Box s={[h.w, 2200, h.d]} p={[0, 1100, 0]} m={m.walls[i]} />
          <Box s={[h.w + 300, 700, (h.d + 300) * 0.72]} p={[0, 2380, 0]} r={[Math.PI / 4, 0, 0]} m={m.roofs[i]} />
          <Box s={[700, 1600, 20]} p={[-h.w * 0.22, 800, h.d / 2 + 6]} m={m.door} cast={false} />
          <Box s={[700, 600, 20]} p={[h.w * 0.22, 1300, h.d / 2 + 6]} m={m.window} cast={false} />
          <Box s={[20, 600, 700]} p={[(h.x > 0 ? -1 : 1) * (h.w / 2 + 6), 1300, 0]} m={m.window} cast={false} />
        </group>
      ))}
      {/* beberapa pohon */}
      {[[5200, -2600], [3000, -4300], [-2900, 900], [-5600, -1000], [6200, -3600], [-5800, 1800]].map(([x, z]) => (
        <group key={`${x}${z}`} position={[x, BANK + 20, z]}>
          <Cyl r={90} h={1400} p={[0, 700, 0]} m={m.trunk} seg={10} />
          <mesh position={[0, 1900, 0]} material={m.tree} castShadow>
            <sphereGeometry args={[800, 16, 12]} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

/** hujan: segmen garis jatuh (buffer tetap), jumlah tampak sebanding intensitas */
function Rain({ m, w }: { m: M; w: SungaiWorld }) {
  const { geo, lines, seed } = useMemo(() => {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(RAIN_N * 6), 3));
    geo.setDrawRange(0, 0);
    const lines = new THREE.LineSegments(geo, m.rain);
    lines.frustumCulled = false;
    const seed = new Float32Array(RAIN_N * 3);
    let s = 99991;
    for (let i = 0; i < seed.length; i++) {
      s = (s * 1103515245 + 12345) & 0x7fffffff;
      seed[i] = s / 0x7fffffff;
    }
    return { geo, lines, seed };
  }, [m]);
  useEffect(() => () => geo.dispose(), [geo]);
  const t = useRef(0);
  useFrame((_, dt) => {
    const k = w.rain;
    const n = Math.round(RAIN_N * Math.min(1, k * 1.05));
    geo.setDrawRange(0, n * 2);
    m.cloud.opacity = Math.min(0.55, k * 0.6);
    if (!n) return;
    t.current += Math.min(dt, 0.05);
    const pos = geo.getAttribute('position') as THREE.BufferAttribute;
    const a = pos.array as Float32Array;
    const H = 9000;
    const v = 7000;
    const len = 260 + 200 * k;
    for (let i = 0; i < n; i++) {
      const x = (seed[i * 3] - 0.5) * 16000;
      const z = (seed[i * 3 + 1] - 0.5) * 14000;
      const y = H - ((t.current * v + seed[i * 3 + 2] * H) % H);
      const o = i * 6;
      a[o] = x;
      a[o + 1] = y;
      a[o + 2] = z;
      a[o + 3] = x - 60;
      a[o + 4] = y + len;
      a[o + 5] = z;
    }
    pos.needsUpdate = true;
  });
  return (
    <group>
      <primitive object={lines} />
      <mesh material={m.cloud} position={[0, 11000, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <planeGeometry args={[40000, 40000]} />
      </mesh>
    </group>
  );
}

function View({ logic }: { logic: WorldLogic }) {
  const m = useMaterials();
  const w = logic as SungaiWorld;
  return (
    <group scale={K}>
      <Channel m={m} />
      <Water m={m} w={w} />
      <Gauge m={m} />
      <Bridge m={m} w={w} />
      <WarningPole m={m} w={w} />
      <Houses m={m} />
      <Rain m={m} w={w} />
    </group>
  );
}

export const SUNGAI_VIEW: WorldViewModule = {
  cams: [
    cam('umum', 'Jembatan', [9500, 15000, 13600], [700, 2000, -300]),
    cam('alat', 'Alat EWS', [POLE[0] - 300, DECK_Y + 3000, POLE[2] + 9000], [POLE[0] - 1300, DECK_Y + 600, POLE[2] + 600]),
    cam('permukiman', 'Permukiman', [13000, 8500, -11000], [3500, BANK + 500, -1500]),
  ],
  View,
};

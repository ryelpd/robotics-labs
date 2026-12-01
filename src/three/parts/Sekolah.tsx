// Model 3D prosedural paket sekolah: Pulse Sensor, sensor pH + gelas kimia, sensor TDS, panel surya, RTC DS3231, sensor suara.
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { CATALOG, MOD, type PartType } from '../../lab/catalog';
import { useLab, type PartInst } from '../../lab/store';
import { live } from '../../sim/sim';
import { Box, Cyl, MAT, MaleHeader, std } from '../kit';
import { drawHole, drawSilkBox, pcbTexture, type SilkDraw, type SilkLabel } from '../textures';

const TOP = MOD.top;
const PCB_Y = MOD.pcbY + MOD.thick / 2;

/** papan PCB (sisi gelap + atas bersablon) */
function usePcb(key: string, w: number, d: number, base: string, side: string, labels: SilkLabel[], draw?: SilkDraw) {
  const mats = useMemo(() => {
    const tex = pcbTexture(key, w, d, base, labels, draw);
    const s = std(side, 0.55);
    const t = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.5, metalness: 0.05 });
    return [s, s, t, s, s, s];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, w, d, base, side]);
  useEffect(() => () => {
    mats[0].dispose();
    mats[2].dispose();
  }, [mats]);
  return mats;
}

function useMats<T extends Record<string, THREE.Material>>(make: () => T): T {
  const mats = useMemo(make, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => {
    for (const m of Object.values(mats)) m.dispose();
  }, [mats]);
  return mats;
}

/** label pin di papan yang pusatnya bergeser `cx` dari titik asal komponen */
const pinLabels = (type: PartType, cx: number, dx = 2.1, s = 0.95): SilkLabel[] =>
  CATALOG[type].pins.map((p) => ({ t: p.label, x: p.x - cx + dx, z: p.z, s }));

const headerBox = (type: PartType, cx: number): SilkDraw => (g, S, X, Z) => {
  const pins = CATALOG[type].pins;
  const zs = pins.map((p) => p.z);
  drawSilkBox(g, S, X(pins[0].x - cx), Z(0), 3.1, Math.max(...zs) - Math.min(...zs) + 3.1);
};

/** gelas kimia kaca berisi cairan; tinggi cairan & warna diatur lewat ref bahan */
function Beaker({ x, r, h, liquid, level = 0.62 }: { x: number; r: number; h: number; liquid: THREE.Material; level?: number }) {
  const m = useMats(() => ({
    glass: new THREE.MeshPhysicalMaterial({ color: '#dff3ff', transparent: true, opacity: 0.22, roughness: 0.05, metalness: 0, depthWrite: false, side: THREE.DoubleSide }),
    rim: std('#e8f4ff', 0.2),
    tick: new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.7 }),
  }));
  const lh = h * level;
  return (
    <group position={[x, 0, 0]}>
      <Cyl r={r} h={h} p={[0, h / 2, 0]} m={m.glass} seg={36} open cast={false} />
      <Cyl r={r} h={0.6} p={[0, 0.3, 0]} m={m.glass} seg={36} cast={false} />
      <mesh position={[0, h, 0]} rotation={[Math.PI / 2, 0, 0]} material={m.rim}>
        <torusGeometry args={[r, 0.35, 6, 36]} />
      </mesh>
      <Cyl r={r - 0.4} h={lh} p={[0, lh / 2 + 0.6, 0]} m={liquid} seg={36} cast={false} />
      {[0.25, 0.45, 0.65, 0.85].map((f) => (
        <Box key={f} s={[0.15, 0.25, 3]} p={[-r - 0.02, h * f, 0]} m={m.tick} cast={false} />
      ))}
    </group>
  );
}

// ───────── Pulse Sensor ─────────
export function PulseModule({ part }: { part: PartInst }) {
  const def = CATALOG.pulse;
  const pcb = usePcb('pulse-hdr', 7, 11, '#1f2937', '#111827', [], headerBox('pulse', -15));
  const m = useMats(() => ({
    face: std('#6b21a8', 0.45),
    heart: new THREE.MeshStandardMaterial({ color: '#ffffff', emissive: '#ff3b5c', emissiveIntensity: 0, roughness: 0.4 }),
    led: new THREE.MeshStandardMaterial({ color: '#0f3b1f', emissive: '#22e06a', emissiveIntensity: 0, roughness: 0.25 }),
    purple: std('#7c3aed', 0.55),
    red: MAT.wireRed,
    black: MAT.wireBlack,
    skin: std('#e8b48f', 0.62),
    nail: std('#f5d7c8', 0.35),
  }));
  const heart = useRef<THREE.Group>(null!);
  const finger = useRef<THREE.Group>(null!);
  useFrame((_, dt) => {
    const o = live.parts[part.id];
    const beat = (o?.on ?? 0) > 0 && o?.beat ? 1 : 0;
    m.led.emissiveIntensity = (o?.on ?? 0) > 0 ? 1.2 + 1.8 * beat : 0;
    m.heart.emissiveIntensity += ((beat ? 2.4 : 0.2) - m.heart.emissiveIntensity) * Math.min(1, dt * 14);
    if (heart.current) heart.current.scale.setScalar(1 + 0.12 * beat);
    const on = String(useLab.getState().parts[part.id]?.props.mode ?? 'istirahat') !== 'lepas';
    if (finger.current) {
      const ty = on ? TOP + 2.6 : TOP + 14;
      finger.current.position.y += (ty - finger.current.position.y) * Math.min(1, dt * 10);
      finger.current.visible = finger.current.position.y < TOP + 13;
    }
  });
  return (
    <group>
      <Box s={[7, MOD.thick, 11]} p={[-15, PCB_Y, 0]} m={pcb} />
      <MaleHeader pins={def.pins} />
      {/* kabel pita ungu-merah-hitam */}
      {[m.purple, m.red, m.black].map((mat, i) => (
        <Box key={i} s={[13, 0.9, 1.1]} p={[-5.5, TOP - 0.6, (i - 1) * 1.3]} m={mat} cast={false} />
      ))}
      {/* papan bulat Pulse Sensor + LED hijau di tengah */}
      <Cyl r={8} h={1.6} p={[7, PCB_Y + 0.4, 0]} m={m.face} seg={40} />
      <Cyl r={1.6} h={0.9} p={[7, TOP + 0.85, 0]} m={m.led} seg={18} cast={false} />
      <Cyl r={2.3} h={0.5} p={[7, TOP + 0.65, 0]} m={MAT.acrylic} seg={18} cast={false} />
      <group ref={heart} position={[7, TOP + 0.7, -4.6]}>
        <Cyl r={0.9} h={0.3} p={[-0.6, 0, 0]} m={m.heart} seg={12} cast={false} />
        <Cyl r={0.9} h={0.3} p={[0.6, 0, 0]} m={m.heart} seg={12} cast={false} />
        <Box s={[1.3, 0.3, 1.3]} p={[0, 0, 0.75]} r={[0, Math.PI / 4, 0]} m={m.heart} cast={false} />
      </group>
      {/* ujung jari di atas sensor */}
      <group ref={finger} position={[7, TOP + 14, 0]}>
        <Cyl r={4.6} h={16} axis="x" p={[4, 4.6, 0]} m={m.skin} seg={20} />
        <mesh position={[-4, 4.6, 0]} material={m.skin} castShadow>
          <sphereGeometry args={[4.6, 18, 12]} />
        </mesh>
        <Box s={[5, 0.6, 5.2]} p={[-3.4, 9, 0]} m={m.nail} cast={false} />
      </group>
    </group>
  );
}

/** warna cairan contoh; larutan titrasi diberi indikator fenolftalein (bening → merah muda di atas pH 8,2) */
const SAMPLE_COLOR: Record<string, string> = {
  'jeruk-nipis': '#d9f2a0', jeruk: '#ffb347', teh: '#8a4b1c', gambut: '#7a4a1e', sabun: '#e8eef5', kapur: '#f1f1ea',
  hidroponik: '#d8efe6', buffer4: '#ff8a8a', buffer686: '#fff3a0', buffer918: '#8fb8ff', cuka: '#f4f9ff',
};
const PINK = new THREE.Color('#e5177a');
const AMBER = new THREE.Color('#d9c27a');
function liquidColor(sample: string, ph: number, out: THREE.Color) {
  out.set(SAMPLE_COLOR[sample] ?? '#cfe8ff');
  if (sample.startsWith('titrasi')) out.lerp(PINK, Math.max(0, Math.min(1, (ph - 8.2) / 1.6)));
}

// ───────── Sensor pH PH-4502C + probe di gelas kimia ─────────
export function PhModule({ part }: { part: PartInst }) {
  const def = CATALOG.ph;
  const pcb = usePcb('ph4502c', 30, 22, '#1d4ed8', '#163a9c', [
    ...pinLabels('ph', -8),
    { t: 'PH-4502C', x: 2, z: -8.6, s: 0.9, align: 'center', a: 0.85 },
    { t: 'OFFSET', x: 5, z: 8.6, s: 0.6, align: 'center', a: 0.7 },
  ], (g, S, X, Z) => {
    headerBox('ph', -8)(g, S, X, Z);
    drawHole(g, S, X(12.5), Z(-8.5));
    drawHole(g, S, X(12.5), Z(8.5));
  });
  const m = useMats(() => ({
    liquid: new THREE.MeshStandardMaterial({ color: '#cfe8ff', transparent: true, opacity: 0.72, roughness: 0.1 }),
    probe: std('#1c1c1f', 0.4),
    bulb: new THREE.MeshPhysicalMaterial({ color: '#cfe7ff', transparent: true, opacity: 0.55, roughness: 0.05 }),
    trim: std('#1e5fd0', 0.4),
    led: new THREE.MeshStandardMaterial({ color: '#3b0d0d', emissive: '#ff3030', emissiveIntensity: 0, roughness: 0.3 }),
    cable: MAT.wireBlack,
  }));
  const col = useMemo(() => new THREE.Color(), []);
  useFrame(() => {
    const o = live.parts[part.id];
    const sample = String(useLab.getState().parts[part.id]?.props.sample ?? 'ledeng');
    liquidColor(sample, Number(o?.ph ?? 7), col);
    m.liquid.color.copy(col);
    m.led.emissiveIntensity = (o?.on ?? 0) > 0 ? 2.2 : 0;
  });
  return (
    <group>
      <Box s={[30, MOD.thick, 22]} p={[-8, PCB_Y, 0]} m={pcb} />
      <MaleHeader pins={def.pins} />
      <Box s={[5, 3, 5]} p={[-1, TOP + 1.5, 6]} m={m.trim} />
      <Cyl r={1.5} h={0.4} p={[-1, TOP + 3.1, 6]} m={MAT.silver} seg={14} cast={false} />
      <Box s={[1.6, 0.8, 1.2]} p={[-12, TOP + 0.4, 7]} m={m.led} cast={false} />
      {/* soket BNC */}
      <Cyl r={3.2} h={7} axis="x" p={[6.5, TOP + 3.5, -2]} m={MAT.silver} seg={20} />
      <Cyl r={2} h={4} axis="x" p={[11, TOP + 3.5, -2]} m={MAT.steel} seg={16} />
      {/* kabel ke probe */}
      <Cyl r={1} h={14} axis="x" p={[19, TOP + 3.5, -2]} m={m.cable} seg={10} />
      <Cyl r={1} h={34} p={[26, 22, -2]} m={m.cable} seg={10} />
      {/* probe kaca tercelup */}
      <Cyl r={2.4} h={26} p={[30, 27, 0]} m={m.probe} seg={18} />
      <Cyl r={1.6} h={4} p={[30, 12, 0]} m={m.bulb} seg={16} cast={false} />
      <Beaker x={32} r={11} h={30} liquid={m.liquid} />
    </group>
  );
}

// ───────── Sensor TDS + probe dua elektrode ─────────
export function TdsModule({ part }: { part: PartInst }) {
  const def = CATALOG.tds;
  const pcb = usePcb('tds-sen0244', 26, 18, '#1d4ed8', '#163a9c', [
    ...pinLabels('tds', -8.5),
    { t: 'TDS', x: 4, z: -6.5, s: 1.1, align: 'center', a: 0.9 },
  ], headerBox('tds', -8.5));
  const m = useMats(() => ({
    liquid: new THREE.MeshStandardMaterial({ color: '#cfe8ff', transparent: true, opacity: 0.6, roughness: 0.1 }),
    probe: std('#f4f4f2', 0.45),
    pin: MAT.steel,
    led: new THREE.MeshStandardMaterial({ color: '#0d2a3b', emissive: '#3aa0ff', emissiveIntensity: 0, roughness: 0.3 }),
    cable: MAT.wireBlack,
    conn: std('#f2f2f0', 0.5),
  }));
  const col = useMemo(() => new THREE.Color(), []);
  useFrame(() => {
    const o = live.parts[part.id];
    const sample = String(useLab.getState().parts[part.id]?.props.sample ?? 'ledeng');
    liquidColor(sample, 7, col);
    // makin banyak zat terlarut, air makin keruh kekuningan
    const k = Math.min(1, Number(o?.tds ?? 0) / 1600);
    col.lerp(AMBER, k * 0.6);
    m.liquid.color.copy(col);
    m.led.emissiveIntensity = (o?.on ?? 0) > 0 ? 2.2 : 0;
  });
  return (
    <group>
      <Box s={[26, MOD.thick, 18]} p={[-8.5, PCB_Y, 0]} m={pcb} />
      <MaleHeader pins={def.pins} />
      <Box s={[1.6, 0.8, 1.2]} p={[-4, TOP + 0.4, 6]} m={m.led} cast={false} />
      <Box s={[6, 4, 7]} p={[2.5, TOP + 2, 0]} m={m.conn} />
      <Cyl r={0.9} h={16} axis="x" p={[13, TOP + 2, 0]} m={m.cable} seg={10} />
      <Cyl r={0.9} h={30} p={[21, 20, 0]} m={m.cable} seg={10} />
      <Cyl r={3} h={14} p={[26, 26, 0]} m={m.probe} seg={18} />
      <Cyl r={0.5} h={10} p={[24.8, 14, 0]} m={m.pin} seg={8} cast={false} />
      <Cyl r={0.5} h={10} p={[27.2, 14, 0]} m={m.pin} seg={8} cast={false} />
      <Beaker x={27} r={11} h={28} liquid={m.liquid} />
    </group>
  );
}

// ───────── Panel surya mini 6 V + papan beban & sensor tegangan ─────────
export function SolarModule({ part }: { part: PartInst }) {
  const def = CATALOG.solar;
  const pcb = usePcb('solar-term', 12, 22, '#14532d', '#0f3d22', [
    ...pinLabels('solar', -28, 1.7, 0.75),
  ], headerBox('solar', -28));
  const cellTex = useMemo(() => {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 384;
    const g = c.getContext('2d')!;
    g.fillStyle = '#e8edf3';
    g.fillRect(0, 0, c.width, c.height);
    const cols = 4;
    const rows = 3;
    const cw = (c.width - 20) / cols;
    const ch = (c.height - 20) / rows;
    for (let i = 0; i < cols; i++) {
      for (let j = 0; j < rows; j++) {
        const x = 10 + i * cw + 3;
        const y = 10 + j * ch + 3;
        const grd = g.createLinearGradient(x, y, x + cw, y + ch);
        grd.addColorStop(0, '#1e3a8a');
        grd.addColorStop(0.5, '#274aa6');
        grd.addColorStop(1, '#172d6e');
        g.fillStyle = grd;
        g.fillRect(x, y, cw - 6, ch - 6);
        // butiran kristal polikristal
        for (let k = 0; k < 60; k++) {
          g.fillStyle = `rgba(${120 + Math.random() * 80},${150 + Math.random() * 60},255,0.07)`;
          g.fillRect(x + Math.random() * (cw - 10), y + Math.random() * (ch - 10), 6 + Math.random() * 14, 4 + Math.random() * 10);
        }
        g.strokeStyle = 'rgba(220,225,235,0.75)';
        g.lineWidth = 2;
        for (const f of [0.33, 0.66]) {
          g.beginPath();
          g.moveTo(x + (cw - 6) * f, y);
          g.lineTo(x + (cw - 6) * f, y + ch - 6);
          g.stroke();
        }
      }
    }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    return t;
  }, []);
  useEffect(() => () => cellTex.dispose(), [cellTex]);
  const m = useMats(() => ({
    cells: new THREE.MeshStandardMaterial({ map: cellTex, roughness: 0.25, metalness: 0.35, emissive: '#3b82f6', emissiveIntensity: 0 }),
    frame: std('#b8bec7', 0.35, 0.8),
    back: std('#f2f2f0', 0.6),
    stand: std('#2a2d33', 0.6),
    res: std('#c9a26e', 0.6),
  }));
  const tiltG = useRef<THREE.Group>(null!);
  useFrame((_, dt) => {
    const props = useLab.getState().parts[part.id]?.props;
    const tilt = Math.max(0, Math.min(90, Number(props?.tilt) || 0));
    if (tiltG.current) {
      const target = (-tilt * Math.PI) / 180;
      tiltG.current.rotation.x += (target - tiltG.current.rotation.x) * Math.min(1, dt * 8);
    }
    const o = live.parts[part.id];
    m.cells.emissiveIntensity = Math.min(0.35, Number(o?.irr ?? 0) / 3000);
  });
  return (
    <group>
      <Box s={[12, MOD.thick, 22]} p={[-28, PCB_Y, 0]} m={pcb} />
      <MaleHeader pins={def.pins} />
      {/* resistor beban + pembagi tegangan */}
      <Cyl r={0.9} h={6} axis="z" p={[-25, TOP + 1, -6]} m={m.res} seg={12} cast={false} />
      <Cyl r={0.8} h={5} axis="z" p={[-25, TOP + 1, 4]} m={MAT.ceramicTan} seg={12} cast={false} />
      {/* kaki penyangga + engsel (panel miring ke depan/belakang) */}
      <Box s={[4, 25, 4]} p={[-13, 12.5, 0]} m={m.stand} />
      <Box s={[4, 25, 4]} p={[47, 12.5, 0]} m={m.stand} />
      <Cyl r={1.2} h={62} axis="x" p={[17, 25, 0]} m={MAT.steel} seg={12} />
      <group ref={tiltG} position={[17, 26, 0]}>
        <Box s={[64, 1.6, 46]} p={[0, 0.8, 0]} m={[m.frame, m.frame, m.cells, m.back, m.frame, m.frame]} />
      </group>
    </group>
  );
}

// ───────── RTC DS3231 (ZS-042) ─────────
export function RtcModule({ part }: { part: PartInst }) {
  const def = CATALOG.rtc;
  const pcb = usePcb('rtc-zs042', 40, 24, '#1d4ed8', '#163a9c', [
    ...pinLabels('rtc', 0, 2.1, 0.8),
    { t: 'DS3231', x: 4, z: -9.6, s: 0.9, align: 'center', a: 0.85 },
    { t: 'ZS-042', x: 13, z: 10, s: 0.7, align: 'center', a: 0.7 },
  ], (g, S, X, Z) => {
    headerBox('rtc', 0)(g, S, X, Z);
    drawHole(g, S, X(17), Z(-9));
    drawHole(g, S, X(17), Z(9));
  });
  const m = useMats(() => ({
    cell: std('#cfd3d8', 0.25, 0.95),
    holder: std('#111214', 0.6),
    led: new THREE.MeshStandardMaterial({ color: '#3b0d0d', emissive: '#ff3030', emissiveIntensity: 0, roughness: 0.3 }),
  }));
  const cell = useRef<THREE.Group>(null!);
  useFrame(() => {
    const o = live.parts[part.id];
    m.led.emissiveIntensity = (o?.on ?? 0) > 0 ? 2.2 : 0;
    if (cell.current) cell.current.visible = useLab.getState().parts[part.id]?.props.battery !== false;
  });
  return (
    <group>
      <Box s={[40, MOD.thick, 24]} p={[0, PCB_Y, 0]} m={pcb} />
      <MaleHeader pins={def.pins} />
      {/* IC DS3231 SOIC-16 + EEPROM AT24C32 */}
      <Box s={[10.3, 2.4, 7.5]} p={[3, TOP + 1.2, -3]} m={MAT.chip} />
      <Box s={[5, 1.6, 4]} p={[-6, TOP + 0.8, 4]} m={MAT.chip} />
      <Box s={[1.6, 0.8, 1.2]} p={[-10, TOP + 0.4, -6]} m={m.led} cast={false} />
      {/* dudukan + baterai CR2032 */}
      <Cyl r={10.5} h={1.6} p={[9, TOP + 0.8, 4]} m={m.holder} seg={36} />
      <group ref={cell}>
        <Cyl r={10} h={3.2} p={[9, TOP + 3.2, 4]} m={m.cell} seg={40} />
      </group>
    </group>
  );
}

// ───────── Sensor suara KY-038 ─────────
export function MicModule({ part }: { part: PartInst }) {
  const def = CATALOG.mic;
  const pcb = usePcb('ky038', 34, 16, '#b91c1c', '#7f1414', [
    ...pinLabels('mic', -2, 2.1, 0.8),
    { t: 'KY-038', x: 4, z: -6.2, s: 0.8, align: 'center', a: 0.85 },
  ], headerBox('mic', -2));
  const m = useMats(() => ({
    capsule: std('#c8ccd2', 0.3, 0.9),
    felt: std('#1a1a1a', 0.95),
    trim: std('#1e5fd0', 0.4),
    pwr: new THREE.MeshStandardMaterial({ color: '#3b0d0d', emissive: '#ff3030', emissiveIntensity: 0, roughness: 0.3 }),
    alarm: new THREE.MeshStandardMaterial({ color: '#0d3b1a', emissive: '#22e06a', emissiveIntensity: 0, roughness: 0.3 }),
    wave: new THREE.MeshBasicMaterial({ color: '#7dd3fc', transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide }),
  }));
  const rings = useRef<(THREE.Mesh | null)[]>([]);
  useFrame((st) => {
    const o = live.parts[part.id];
    const on = (o?.on ?? 0) > 0;
    m.pwr.emissiveIntensity = on ? 2.2 : 0;
    m.alarm.emissiveIntensity = on && o?.alarm ? 2.8 : 0;
    const k = on ? Math.max(0, Math.min(1, (Number(o?.db ?? 40) - 40) / 50)) : 0;
    const t = st.clock.elapsedTime;
    rings.current.forEach((r, i) => {
      if (!r) return;
      const f = (t * 1.6 + i / 3) % 1;
      r.scale.setScalar(3 + f * 10);
      r.visible = k > 0.05;
    });
    m.wave.opacity = 0.35 * k;
  });
  return (
    <group>
      <Box s={[34, MOD.thick, 16]} p={[-2, PCB_Y, 0]} m={pcb} />
      <MaleHeader pins={def.pins} />
      <Box s={[7, 4, 4]} p={[2, TOP + 2, 3.5]} m={m.trim} />
      <Cyl r={1.2} h={0.4} p={[-0.6, TOP + 2, 3.5]} m={MAT.silver} axis="x" seg={12} cast={false} />
      <Box s={[5, 1.6, 4]} p={[2, TOP + 0.8, -3.5]} m={MAT.chip} />
      <Box s={[1.6, 0.8, 1.2]} p={[-9, TOP + 0.4, 5]} m={m.pwr} cast={false} />
      <Box s={[1.6, 0.8, 1.2]} p={[-9, TOP + 0.4, -5]} m={m.alarm} cast={false} />
      {/* kapsul mikrofon elektret */}
      <Cyl r={4.9} h={6.5} axis="x" p={[18.5, TOP + 5, 0]} m={m.capsule} seg={28} />
      <Cyl r={4.2} h={0.3} axis="x" p={[21.8, TOP + 5, 0]} m={m.felt} seg={28} cast={false} />
      {[0, 1, 2].map((i) => (
        <mesh key={i} ref={(el) => { rings.current[i] = el; }} position={[24, TOP + 5, 0]} rotation={[0, Math.PI / 2, 0]} material={m.wave} visible={false}>
          <ringGeometry args={[0.92, 1, 32]} />
        </mesh>
      ))}
    </group>
  );
}

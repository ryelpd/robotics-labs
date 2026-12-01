// Model 3D komponen dasar Lab Listrik: komponen di atas balok dudukan putih dengan dua kaki tegak (gaya kit praktikum).
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { CATALOG, LED_COLORS, MOD } from '../../lab/catalog';
import { useLab, type PartInst } from '../../lab/store';
import { live } from '../../sim/sim';
import { BAND_COLORS, resistorBands } from '../../sim/analog';
import { Box, Cyl, MAT, MaleHeader, std, useGrab } from '../kit';

const TOP = MOD.top;
const PCB_Y = MOD.pcbY + MOD.thick / 2;

function useMats<T extends Record<string, THREE.Material>>(make: () => T, deps: unknown[] = []): T {
  const mats = useMemo(make, deps); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => {
    for (const m of Object.values(mats)) m.dispose();
  }, [mats]);
  return mats;
}

const BASE = std('#f3efe4', 0.7);
const BASE_EDGE = std('#d9d2c0', 0.7);
const LEAD = std('#c7cbd0', 0.3, 1);

/** balok dudukan + dua kaki + kawat kaki dari komponen ke pin */
function Mount({ type, children, leadY = TOP + 3, leadIn = 4 }: { type: keyof typeof CATALOG; children?: React.ReactNode; leadY?: number; leadIn?: number }) {
  const def = CATALOG[type];
  const [w, d] = def.size;
  const pins = def.pins;
  return (
    <group>
      <Box s={[w, MOD.thick, d]} p={[0, PCB_Y, 0]} m={BASE} />
      <Box s={[w + 0.4, 0.3, d + 0.4]} p={[0, MOD.pcbY - 0.05, 0]} m={BASE_EDGE} cast={false} />
      <MaleHeader pins={pins} />
      {pins.length === 2 &&
        pins.map((p) => {
          const inner = Math.sign(p.x) * leadIn;
          const len = Math.max(0.01, Math.abs(p.x - inner));
          return (
            <group key={p.id}>
              <Cyl r={0.3} h={len} p={[(p.x + inner) / 2, leadY, 0]} axis="x" m={LEAD} seg={8} cast={false} />
              <Cyl r={0.3} h={leadY - TOP} p={[p.x, (leadY + TOP) / 2, 0]} m={LEAD} seg={8} cast={false} />
            </group>
          );
        })}
      {children}
    </group>
  );
}

// ───────── resistor ─────────
export function ResistorPart({ part }: { part: PartInst }) {
  const ohm = Number(part.props.ohm) || 220;
  const bands = resistorBands(ohm);
  const m = useMats(() => ({
    body: std('#e0c898', 0.55),
    b0: std(BAND_COLORS[bands[0]], 0.5),
    b1: std(BAND_COLORS[bands[1]], 0.5),
    b2: std(BAND_COLORS[Math.min(9, bands[2])], 0.5),
    gold: std('#c9a23a', 0.35, 0.8),
    hot: new THREE.MeshBasicMaterial({ color: '#ff5a1a', transparent: true, opacity: 0, depthWrite: false }),
  }), [ohm]);
  useFrame(() => {
    const o = live.parts[part.id];
    m.hot.opacity = o?.hot ? 0.35 : 0;
  });
  const y = TOP + 3;
  return (
    <Mount type="resistor" leadY={y} leadIn={4.5}>
      <Cyl r={1.35} h={7} p={[0, y, 0]} axis="x" m={m.body} seg={18} />
      {[-2.2, -1.1, 0, 2.2].map((x, i) => (
        <Cyl key={i} r={1.42} h={0.6} p={[x, y, 0]} axis="x" m={i === 0 ? m.b0 : i === 1 ? m.b1 : i === 2 ? m.b2 : m.gold} seg={18} cast={false} />
      ))}
      <Cyl r={2.4} h={7.5} p={[0, y, 0]} axis="x" m={m.hot} seg={14} cast={false} />
    </Mount>
  );
}

// ───────── LED tanpa modul ─────────
export function LedBarePart({ part }: { part: PartInst }) {
  const hex = LED_COLORS[String(part.props.color ?? 'red')]?.hex ?? '#ff2a1a';
  const m = useMats(() => ({
    lens: new THREE.MeshStandardMaterial({ color: hex, emissive: hex, emissiveIntensity: 0, transparent: true, opacity: 0.82, roughness: 0.18 }),
    rim: new THREE.MeshStandardMaterial({ color: hex, transparent: true, opacity: 0.85, roughness: 0.25 }),
    burnt: std('#2a1a12', 0.8),
    glow: new THREE.SpriteMaterial({ color: hex, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }),
  }), [hex]);
  const spot = useRef<THREE.Mesh>(null!);
  useFrame(() => {
    const o = live.parts[part.id];
    const b = Number(o?.b ?? 0);
    m.lens.emissiveIntensity = b * 3.2;
    m.glow.opacity = Math.min(0.9, b * 0.9);
    if (spot.current) spot.current.visible = !!o?.burnt;
  });
  const y = TOP + 1.2;
  return (
    <Mount type="ledbare" leadY={y} leadIn={1.3}>
      <Cyl r={2.9} h={1} p={[0, y + 0.5, 0]} m={m.rim} seg={24} />
      <Cyl r={2.5} h={5} p={[0, y + 3.5, 0]} m={m.lens} seg={24} />
      <mesh position={[0, y + 6, 0]} material={m.lens} castShadow>
        <sphereGeometry args={[2.5, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2]} />
      </mesh>
      <mesh ref={spot} position={[0, y + 7.2, 0]} material={m.burnt} visible={false}>
        <sphereGeometry args={[1.1, 12, 8]} />
      </mesh>
      <sprite position={[0, y + 5, 0]} scale={[16, 16, 1]} material={m.glow} />
    </Mount>
  );
}

// ───────── lampu pijar ─────────
export function LampPart({ part }: { part: PartInst }) {
  const m = useMats(() => ({
    glass: new THREE.MeshStandardMaterial({ color: '#fffbe8', transparent: true, opacity: 0.35, roughness: 0.05, emissive: '#ffcf6b', emissiveIntensity: 0 }),
    fil: new THREE.MeshStandardMaterial({ color: '#7a5a2a', emissive: '#ffb347', emissiveIntensity: 0 }),
    socket: std('#2b2b2e', 0.5),
    brass: std('#c7a44a', 0.35, 0.9),
    glow: new THREE.SpriteMaterial({ color: '#ffd27a', transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }),
  }));
  useFrame(() => {
    const b = Math.min(1.2, Number(live.parts[part.id]?.b ?? 0));
    m.fil.emissiveIntensity = b * 6;
    m.glass.emissiveIntensity = b * 1.2;
    m.glow.opacity = Math.min(1, b * 0.85);
  });
  return (
    <Mount type="lamp" leadY={TOP + 1.5} leadIn={6}>
      <Cyl r={6} h={4} p={[0, TOP + 2, 0]} m={m.socket} seg={24} />
      <Cyl r={4.2} h={5} p={[0, TOP + 6.5, 0]} m={m.brass} seg={24} />
      <mesh position={[0, TOP + 14, 0]} material={m.glass}>
        <sphereGeometry args={[6.5, 28, 20]} />
      </mesh>
      <Box s={[3.2, 0.5, 0.5]} p={[0, TOP + 14, 0]} m={m.fil} cast={false} />
      <sprite position={[0, TOP + 14, 0]} scale={[40, 40, 1]} material={m.glow} />
    </Mount>
  );
}

// ───────── saklar geser ─────────
export function SwitchPart({ part }: { part: PartInst }) {
  const knob = useRef<THREE.Group>(null!);
  const id = part.id;
  const grab = useGrab({
    cursor: 'pointer',
    start: () => {
      const s = useLab.getState();
      const p = s.parts[id];
      if (p) s.setProp(id, 'closed', !p.props.closed);
    },
  });
  useFrame((_, dt) => {
    const target = part.props.closed ? 2.4 : -2.4;
    knob.current.position.x += (target - knob.current.position.x) * Math.min(1, dt * 18);
  });
  const m = useMats(() => ({ on: std('#2fbf62', 0.4), off: std('#d84a3a', 0.4) }));
  return (
    <Mount type="switch" leadY={TOP + 1.5} leadIn={5}>
      <group {...grab}>
        <Box s={[11, 4.5, 6]} p={[0, TOP + 2.25, 0]} m={MAT.plastic} />
        <group ref={knob} position={[-2.4, 0, 0]}>
          <Box s={[3.2, 3, 3]} p={[0, TOP + 6, 0]} m={MAT.white} />
        </group>
      </group>
      <Box s={[2, 0.2, 1.6]} p={[3.8, TOP + 0.1, 4.2]} m={m.on} cast={false} />
      <Box s={[2, 0.2, 1.6]} p={[-3.8, TOP + 0.1, 4.2]} m={m.off} cast={false} />
    </Mount>
  );
}

// ───────── tombol taktil ─────────
export function PushBtnPart({ part }: { part: PartInst }) {
  const cap = useRef<THREE.Group>(null!);
  const id = part.id;
  const grab = useGrab({
    cursor: 'pointer',
    start: () => useLab.getState().setProp(id, 'pressed', true),
    end: () => useLab.getState().setProp(id, 'pressed', false),
  });
  useFrame((_, dt) => {
    const target = part.props.pressed ? -0.9 : 0;
    cap.current.position.y += (target - cap.current.position.y) * Math.min(1, dt * 40);
  });
  return (
    <Mount type="pushbtn" leadY={TOP + 1} leadIn={3.2}>
      <Box s={[6.2, 3.4, 6.2]} p={[0, TOP + 1.7, 0]} m={MAT.plastic} />
      <group ref={cap} {...grab}>
        <Cyl r={1.9} h={2.4} p={[0, TOP + 4.4, 0]} m={MAT.rubber} seg={20} />
      </group>
    </Mount>
  );
}

// ───────── baterai praktikum ─────────
export function CellPackPart({ part }: { part: PartInst }) {
  const v = Number(part.props.v) || 3;
  const m = useMats(() => ({
    holder: std('#1c1d20', 0.6),
    cell: std('#2a7d3c', 0.45, 0.2),
    capTop: std('#c8ccd1', 0.3, 1),
    nine: std('#1f3f86', 0.45),
    red: std('#d3212b', 0.5),
  }));
  if (v >= 9) {
    return (
      <Mount type="cellpack" leadY={TOP + 2} leadIn={6}>
        <Box s={[26, 17, 18]} p={[0, TOP + 8.5, 0]} m={m.nine} />
        <Cyl r={2.4} h={2.5} p={[-4, TOP + 18, 0]} m={m.capTop} seg={16} />
        <Cyl r={2.6} h={2.5} p={[4, TOP + 18, 0]} m={m.capTop} seg={6} />
      </Mount>
    );
  }
  const n = Math.max(1, Math.min(4, Math.round(v / 1.5)));
  const gap = 7.5;
  return (
    <Mount type="cellpack" leadY={TOP + 1.5} leadIn={6}>
      <Box s={[28, 3, n * gap + 3]} p={[0, TOP + 1.5, 0]} m={m.holder} />
      {Array.from({ length: n }, (_, i) => (
        <group key={i} position={[0, TOP + 6.5, (i - (n - 1) / 2) * gap]}>
          <Cyl r={3.4} h={24} axis="x" m={m.cell} seg={20} />
          <Cyl r={1.4} h={1.2} p={[(i % 2 ? -1 : 1) * 12.4, 0, 0]} axis="x" m={m.capTop} seg={12} cast={false} />
        </group>
      ))}
      <Box s={[2.5, 0.4, 2.5]} p={[-12, TOP + 3.2, -(n * gap) / 2 + 1]} m={m.red} cast={false} />
    </Mount>
  );
}

// ───────── kapasitor elektrolit ─────────
export function CapacitorPart({ part }: { part: PartInst }) {
  const m = useMats(() => ({
    can: std('#1b3d8f', 0.4, 0.2),
    stripe: std('#e8eef7', 0.5),
    top: std('#b7bcc3', 0.3, 0.9),
    charge: new THREE.MeshBasicMaterial({ color: '#59c6ff', transparent: true, opacity: 0, depthWrite: false }),
  }));
  useFrame(() => {
    const v = Math.abs(Number(live.parts[part.id]?.v ?? 0));
    m.charge.opacity = Math.min(0.55, v / 10);
  });
  return (
    <Mount type="capacitor" leadY={TOP + 1.2} leadIn={1.3}>
      <Cyl r={3.2} h={10} p={[0, TOP + 6.2, 0]} m={m.can} seg={24} />
      <Box s={[1.4, 9.6, 1.2]} p={[2.6, TOP + 6.2, -1.8]} m={m.stripe} cast={false} />
      <Cyl r={3.0} h={0.3} p={[0, TOP + 11.3, 0]} m={m.top} seg={24} cast={false} />
      <Cyl r={3.35} h={1.2} p={[0, TOP + 11.6, 0]} m={m.charge} seg={24} cast={false} />
    </Mount>
  );
}

// ───────── dioda ─────────
export function DiodePart() {
  const m = useMats(() => ({ body: std('#161616', 0.4), band: std('#c9ccd1', 0.3, 0.9) }));
  const y = TOP + 2.6;
  return (
    <Mount type="diode" leadY={y} leadIn={3.6}>
      <Cyl r={1.4} h={6} p={[0, y, 0]} axis="x" m={m.body} seg={18} />
      <Cyl r={1.45} h={0.9} p={[2.3, y, 0]} axis="x" m={m.band} seg={18} cast={false} />
    </Mount>
  );
}

// ───────── LDR ─────────
export function LdrBarePart() {
  const m = useMats(() => ({ disc: std('#d1b58a', 0.5), track: std('#c4521f', 0.5), clear: new THREE.MeshStandardMaterial({ color: '#ffffff', transparent: true, opacity: 0.3, roughness: 0.05 }) }));
  const y = TOP + 1.2;
  return (
    <Mount type="ldrbare" leadY={y} leadIn={1.3}>
      <Cyl r={2.6} h={1.6} p={[0, y + 1.6, 0]} m={m.disc} seg={24} />
      {[-1.2, -0.4, 0.4, 1.2].map((z) => (
        <Box key={z} s={[3.4, 0.12, 0.25]} p={[0, y + 2.45, z]} m={m.track} cast={false} />
      ))}
      <Cyl r={2.7} h={0.4} p={[0, y + 2.6, 0]} m={m.clear} seg={24} cast={false} />
    </Mount>
  );
}

// ───────── multimeter ─────────
const MODE_DEG: Record<string, number> = { V: -50, A: 50, R: -110, beep: 110 };
export function MultimeterPart({ part }: { part: PartInst }) {
  const def = CATALOG.multimeter;
  const canvas = useMemo(() => {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 96;
    return c;
  }, []);
  const tex = useMemo(() => {
    const t = new THREE.CanvasTexture(canvas);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }, [canvas]);
  useEffect(() => () => tex.dispose(), [tex]);
  const m = useMats(() => ({
    body: std('#f2c21c', 0.55),
    bezel: std('#24262a', 0.6),
    lcd: new THREE.MeshBasicMaterial({ map: tex }),
    red: std('#d3212b', 0.5),
    black: std('#151517', 0.5),
  }), [tex]);
  const dial = useRef<THREE.Group>(null!);
  const last = useRef('');
  useFrame((_, dt) => {
    const o = live.parts[part.id];
    const text = String(o?.text ?? '0.00');
    const unit = String(o?.unit ?? (part.props.mode === 'A' ? 'mA' : part.props.mode === 'V' ? 'V' : 'Ω'));
    const key = `${text}|${unit}|${o?.beep ? 1 : 0}|${o?.fuse ? 1 : 0}`;
    if (key !== last.current) {
      last.current = key;
      const g = canvas.getContext('2d')!;
      g.fillStyle = '#b9c7a8';
      g.fillRect(0, 0, 256, 96);
      g.fillStyle = '#1c2418';
      g.font = 'bold 58px "Courier New", monospace';
      g.textAlign = 'right';
      g.textBaseline = 'middle';
      g.fillText(text, 196, 52);
      g.font = 'bold 26px sans-serif';
      g.textAlign = 'left';
      g.fillText(unit, 202, 60);
      if (o?.beep) { g.font = 'bold 22px sans-serif'; g.fillText('♪', 12, 24); }
      if (o?.fuse) { g.font = 'bold 18px sans-serif'; g.fillText('FUSE', 10, 82); }
      tex.needsUpdate = true;
    }
    const target = ((MODE_DEG[String(part.props.mode ?? 'V')] ?? 0) * Math.PI) / 180;
    dial.current.rotation.y += (-target - dial.current.rotation.y) * Math.min(1, dt * 12);
  });
  const [w, d] = def.size;
  return (
    <group>
      <Box s={[w, 14, d]} p={[0, 7, 0]} m={m.body} />
      <Box s={[w - 8, 0.6, 26]} p={[0, 14.2, -22]} m={m.bezel} cast={false} />
      <mesh position={[0, 14.6, -22]} rotation={[-Math.PI / 2, 0, 0]} material={m.lcd}>
        <planeGeometry args={[w - 12, 20]} />
      </mesh>
      <group ref={dial} position={[0, 15, 8]}>
        <Cyl r={11} h={2.4} m={m.bezel} seg={32} />
        <Box s={[2, 1, 10]} p={[0, 1.4, -5]} m={MAT.white} cast={false} />
      </group>
      {def.pins.map((p) => (
        <Cyl key={p.id} r={2.6} h={1.6} p={[p.x, 14.4, p.z]} m={p.id === 'COM' ? m.black : m.red} seg={16} cast={false} />
      ))}
    </group>
  );
}

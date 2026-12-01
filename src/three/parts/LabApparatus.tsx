// Alat praktikum fisika: gerbang cahaya, tabung jatuh bebas, bandul sederhana, bangku optik.
// Model diperkecil agar muat di meja (tabung 1 m digambar 150 mm). Gerak dibaca dari live.parts
// (dihitung src/sim/apparatus.ts dengan jam simulasi).
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { CATALOG, MOD } from '../../lab/catalog';
import { useLab, type PartInst } from '../../lab/store';
import { live } from '../../sim/sim';
import { Box, Cyl, MAT, MaleHeader, makeGlowMaterial, std, useGrab } from '../kit';
import { drawSilkBox, pcbTexture, type SilkLabel } from '../textures';

const PCB_Y = MOD.pcbY + MOD.thick / 2;

function useMats<T extends Record<string, THREE.Material>>(make: () => T): T {
  const mats = useMemo(make, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => {
    for (const m of Object.values(mats)) m.dispose();
  }, [mats]);
  return mats;
}

/** PCB pengendali kecil dengan header pin & label sablon; (cx, cz) pusat papan */
function CtrlBoard({ type, cx, cz, w, d, title }: { type: keyof typeof CATALOG; cx: number; cz: number; w: number; d: number; title: string }) {
  const def = CATALOG[type];
  const mats = useMemo(() => {
    const labels: SilkLabel[] = def.pins.map((p) => ({ t: p.label, x: p.x - cx + 2.2, z: p.z - cz, s: 0.95 }));
    labels.push({ t: title, x: 0, z: -d / 2 + 1.6, s: 0.8, align: 'center', a: 0.85 });
    const tex = pcbTexture(`lab-${type}`, w, d, '#14532d', labels, (g, S, X, Z) => {
      const zs = def.pins.map((p) => p.z - cz);
      drawSilkBox(g, S, X(def.pins[0].x - cx), Z((Math.max(...zs) + Math.min(...zs)) / 2), 3.1, Math.max(...zs) - Math.min(...zs) + 3.1);
    });
    const side = std('#0f3d22', 0.55);
    const top = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.5, metalness: 0.05 });
    return [side, side, top, side, side, side];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [type]);
  useEffect(() => () => {
    mats[0].dispose();
    mats[2].dispose();
  }, [mats]);
  return (
    <>
      <Box s={[w, MOD.thick, d]} p={[cx, PCB_Y, cz]} m={mats} />
      <MaleHeader pins={def.pins} />
    </>
  );
}

const ease = (cur: number, target: number, k: number) => cur + (target - cur) * Math.min(1, k);

/** garpu gerbang cahaya kecil (dua lengan, LED indikator); celah sejajar sumbu z */
function Fork({ m, led, gap = 10, len = 16, h = 12 }: { m: Record<string, THREE.Material>; led: THREE.Material; gap?: number; len?: number; h?: number }) {
  const t = 3.4;
  return (
    <group>
      <Box s={[len, 3, gap + 2 * t]} p={[0, 1.5, 0]} m={m.fork} />
      <Box s={[len, h, t]} p={[0, 3 + h / 2, -(gap + t) / 2]} m={m.fork} />
      <Box s={[len, h, t]} p={[0, 3 + h / 2, (gap + t) / 2]} m={m.fork} />
      <Cyl r={1.1} h={0.8} axis="z" p={[0, 3 + h * 0.7, -gap / 2 + 0.3]} m={m.irLed} seg={12} cast={false} />
      <Cyl r={1.1} h={0.8} axis="z" p={[0, 3 + h * 0.7, gap / 2 - 0.3]} m={m.irRx} seg={12} cast={false} />
      <Box s={[2, 1, 1.6]} p={[-len / 2 + 2, 3 + h + 0.5, (gap + t) / 2]} m={led} cast={false} />
    </group>
  );
}

function useForkMats() {
  return useMats(() => ({
    fork: std('#1b1c1f', 0.55),
    irLed: std('#3a3a55', 0.3),
    irRx: std('#101012', 0.2),
  }));
}
const ledMat = () => new THREE.MeshStandardMaterial({ color: '#3b0d0d', emissive: '#ff3030', emissiveIntensity: 0, roughness: 0.3 });
const beamMat = () => new THREE.MeshBasicMaterial({ color: '#ff4040', transparent: true, opacity: 0, depthWrite: false });

// ───────── gerbang cahaya mandiri ─────────
export function PhotogateModule({ part }: { part: PartInst }) {
  const fm = useForkMats();
  const m = useMats(() => ({
    led: ledMat(),
    beam: beamMat(),
    card: std('#f4f1e8', 0.7),
    stripe: std('#1d2350', 0.6),
  }));
  const card = useRef<THREE.Group>(null!);
  const anim = useRef({ pass: Number(part.props.pass ?? 0), t: 1 });
  const id = part.id;
  const grab = useGrab({
    cursor: 'pointer',
    end: (_e, moved) => {
      if (moved) return;
      const p = useLab.getState().parts[id];
      if (p) useLab.getState().setProp(id, 'pass', Number(p.props.pass ?? 0) + 1);
    },
  });
  useFrame((_, dt) => {
    const o = live.parts[id];
    const p = useLab.getState().parts[id]?.props;
    const blocked = (o?.blocked ?? 0) > 0;
    const on = (o?.on ?? 0) > 0;
    m.led.emissiveIntensity = on && blocked ? 2.2 : 0;
    m.beam.opacity = on && !blocked ? 0.55 : 0;
    const a = anim.current;
    const pass = Number(p?.pass ?? 0);
    if (pass !== a.pass) {
      a.pass = pass;
      a.t = 0;
    }
    const g = card.current;
    if (!g) return;
    if (p?.blocked) {
      g.visible = true;
      g.position.x = ease(g.position.x, 6, dt * 12);
    } else if (a.t < 1) {
      a.t = Math.min(1, a.t + dt / 0.9);
      g.visible = true;
      g.position.x = -24 + a.t * 60;
    } else g.visible = false;
  });
  const w = Math.max(2, Math.min(12, Number(part.props.cardW ?? 5))) * 1.4;
  return (
    <group>
      <CtrlBoard type="photogate" cx={-15.5} cz={0} w={15} d={22} title="GATE" />
      <group position={[6, 0, 0]} {...grab}>
        <Fork m={fm} led={m.led} gap={11} len={22} h={16} />
        <Cyl r={0.45} h={11} axis="z" p={[0, 3 + 16 * 0.7, 0]} m={m.beam} seg={8} cast={false} />
      </group>
      <group ref={card} position={[-24, 0, 0]} visible={false}>
        <Box s={[w, 16, 0.8]} p={[0, 14, 0]} m={m.card} cast={false} />
        <Box s={[w, 2, 0.9]} p={[0, 20, 0]} m={m.stripe} cast={false} />
      </group>
    </group>
  );
}

// ───────── tabung jatuh bebas ─────────
const FF_TOP = 160;
const FF_MM = 150; // mm gambar per 1 m
export function FreefallModule({ part }: { part: PartInst }) {
  const fm = useForkMats();
  const m = useMats(() => ({
    base: std('#2b2f36', 0.7),
    tube: new THREE.MeshStandardMaterial({ color: '#cfe8ff', transparent: true, opacity: 0.22, roughness: 0.1, depthWrite: false }),
    rim: std('#9aa5b1', 0.35, 0.6),
    magnet: std('#22252a', 0.4, 0.3),
    coil: std('#b5652b', 0.4, 0.8),
    magGlow: new THREE.MeshStandardMaterial({ color: '#2a1505', emissive: '#ff8a1a', emissiveIntensity: 0, roughness: 0.5 }),
    pad: std('#d1452f', 0.9),
    tick: std('#f4f1e8', 0.6),
    l1: ledMat(),
    l2: ledMat(),
  }));
  const ball = useRef<THREE.Mesh>(null!);
  const id = part.id;
  const grab = useGrab({
    cursor: 'pointer',
    end: (_e, moved) => {
      if (moved) return;
      const p = useLab.getState().parts[id];
      if (p) useLab.getState().setProp(id, 'drop', Number(p.props.drop ?? 0) + 1);
    },
  });
  useFrame(() => {
    const o = live.parts[id];
    const y = Number(o?.y ?? 0);
    if (ball.current) ball.current.position.y = FF_TOP - y * FF_MM;
    m.l1.emissiveIntensity = o?.g1 ? 2.4 : 0;
    m.l2.emissiveIntensity = o?.g2 ? 2.4 : 0;
    m.magGlow.emissiveIntensity = o?.mag ? 0.9 : 0;
  });
  const h1 = Math.max(5, Math.min(95, Number(part.props.h1 ?? 20))) / 100;
  const h2 = Math.max(5, Math.min(95, Number(part.props.h2 ?? 80))) / 100;
  const tubeBot = FF_TOP - FF_MM;
  return (
    <group>
      <Box s={[72, 2.2, 60]} p={[0, 1.1, 0]} m={m.base} />
      <CtrlBoard type="freefall" cx={-27} cz={12} w={16} d={22} title="JATUH BEBAS" />
      {/* tiang statif */}
      <Cyl r={2.4} h={176} p={[22, 88, -18]} m={MAT.steel} seg={16} />
      <Box s={[26, 4, 5]} p={[11, 170, -9]} r={[0, Math.PI / 4.2, 0]} m={MAT.steel} />
      {/* elektromagnet */}
      <Cyl r={5.2} h={9} p={[0, 168, 0]} m={m.magnet} seg={24} />
      <Cyl r={5.5} h={4} p={[0, 167, 0]} m={m.coil} seg={24} />
      <Cyl r={2.2} h={1} p={[0, 163.3, 0]} m={m.magGlow} seg={16} cast={false} />
      {/* tabung akrilik + skala tiap 10 cm */}
      <group {...grab}>
        <Cyl r={6.5} h={FF_MM + 4} p={[0, tubeBot + FF_MM / 2 + 2, 0]} m={m.tube} seg={28} open cast={false} />
      </group>
      <Cyl r={7.2} h={2} p={[0, tubeBot, 0]} m={m.rim} seg={28} />
      <Cyl r={5.8} h={3} p={[0, tubeBot + 1.5, 0]} m={m.pad} seg={24} />
      {Array.from({ length: 11 }, (_, i) => (
        <Box key={i} s={[i % 5 === 0 ? 4 : 2.4, 0.5, 0.5]} p={[-8.4 - (i % 5 === 0 ? 0.8 : 0), FF_TOP - i * 15, 6]} m={m.tick} cast={false} />
      ))}
      <Box s={[0.6, FF_MM, 0.6]} p={[-7.5, FF_TOP - FF_MM / 2, 6]} m={m.tick} cast={false} />
      {/* dua gerbang cahaya, tingginya mengikuti h1 & h2 */}
      {[h1, h2].map((h, i) => (
        <group key={i} position={[0, FF_TOP - h * FF_MM - 10.5, 0]} rotation={[0, Math.PI / 2, 0]}>
          <Fork m={fm} led={i ? m.l2 : m.l1} gap={14} len={10} h={14} />
          <Box s={[4, 3, 20]} p={[0, 1.5, 17]} m={MAT.steel} />
        </group>
      ))}
      <mesh ref={ball} position={[0, FF_TOP, 0]} material={MAT.steel} castShadow>
        <sphereGeometry args={[3.2, 20, 14]} />
      </mesh>
    </group>
  );
}

// ───────── bandul sederhana ─────────
const PD_PIVOT = 170;
const PD_MM = 1; // mm gambar per cm tali
export function PendulumModule({ part }: { part: PartInst }) {
  const fm = useForkMats();
  const m = useMats(() => ({
    base: std('#2b2f36', 0.7),
    bob: std('#b8862e', 0.3, 0.9),
    string: std('#efe9dc', 0.8),
    led: ledMat(),
    beam: beamMat(),
  }));
  const arm = useRef<THREE.Group>(null!);
  const id = part.id;
  const grab = useGrab({
    cursor: 'pointer',
    end: (_e, moved) => {
      if (moved) return;
      const p = useLab.getState().parts[id];
      if (p) useLab.getState().setProp(id, 'swing', Number(p.props.swing ?? 0) + 1);
    },
  });
  const L = Math.max(10, Math.min(150, Number(part.props.L ?? 50))) * PD_MM;
  const amp = (Math.max(2, Math.min(60, Number(part.props.amp ?? 8))) * Math.PI) / 180;
  useFrame(() => {
    const o = live.parts[id];
    const th = o?.on || o?.theta ? Number(o?.theta ?? amp) : amp;
    if (arm.current) arm.current.rotation.z = th;
    m.led.emissiveIntensity = o?.blocked ? 2.4 : 0;
    m.beam.opacity = o?.on && !o?.blocked ? 0.5 : 0;
  });
  const gateY = PD_PIVOT - L - 9;
  return (
    <group>
      <Box s={[80, 2.6, 56]} p={[0, 1.3, 0]} m={m.base} />
      <CtrlBoard type="pendulum" cx={-31} cz={14} w={15} d={22} title="BANDUL" />
      <Cyl r={2.6} h={176} p={[30, 88, -20]} m={MAT.steel} seg={16} />
      <Box s={[34, 4, 4]} p={[14, PD_PIVOT + 2, -20]} m={MAT.steel} />
      <Box s={[4, 4, 16]} p={[0, PD_PIVOT + 2, -13]} m={MAT.steel} />
      {/* tali & beban (berayun pada sumbu z) */}
      <group ref={arm} position={[0, PD_PIVOT, -6]}>
        <Cyl r={0.35} h={L} p={[0, -L / 2, 0]} m={m.string} seg={6} cast={false} />
        <group {...grab}>
          <mesh position={[0, -L, 0]} material={m.bob} castShadow>
            <sphereGeometry args={[4.2, 22, 16]} />
          </mesh>
        </group>
      </group>
      {/* gerbang cahaya di titik terendah, pada tiang geser */}
      <group position={[0, gateY, -6]} rotation={[0, Math.PI / 2, 0]}>
        <Fork m={fm} led={m.led} gap={13} len={9} h={14} />
        <Cyl r={0.4} h={13} axis="z" p={[0, 3 + 14 * 0.7, 0]} m={m.beam} seg={8} cast={false} />
      </group>
      <Cyl r={1.4} h={Math.max(2, gateY)} p={[0, Math.max(2, gateY) / 2, -17]} m={MAT.steel} seg={10} />
      <Box s={[3, 3, 12]} p={[0, gateY + 1.5, -12]} m={MAT.steel} />
    </group>
  );
}

// ───────── bangku optik ─────────
const OB_LAMP = -82;
const OB_MM = 1.9; // mm gambar per cm rel
export function OptbenchModule({ part }: { part: PartInst }) {
  const m = useMats(() => ({
    rail: std('#b9c0c8', 0.35, 0.8),
    foot: std('#2b2f36', 0.7),
    scale: std('#f4f1e8', 0.6),
    tick: std('#1d2350', 0.6),
    lamp: std('#2b2f36', 0.5, 0.3),
    bulb: new THREE.MeshStandardMaterial({ color: '#3a3320', emissive: '#ffd36b', emissiveIntensity: 0, roughness: 0.3 }),
    sensor: std('#1b1c1f', 0.5),
    window: new THREE.MeshStandardMaterial({ color: '#dfe9f2', emissive: '#ffe9a8', emissiveIntensity: 0, roughness: 0.2 }),
    hood: new THREE.MeshStandardMaterial({ color: '#0b0c0e', transparent: true, opacity: 0.35, roughness: 0.9, depthWrite: false }),
    glow: makeGlowMaterial('#ffd36b'),
  }));
  const carriage = useRef<THREE.Group>(null!);
  const id = part.id;
  const dist = Math.max(5, Math.min(100, Number(part.props.dist ?? 20)));
  const dark = part.props.gelap !== false;
  useFrame((_, dt) => {
    const o = live.parts[id];
    const lamp = Number(o?.lamp ?? 0);
    m.bulb.emissiveIntensity = lamp * 2.4;
    m.glow.opacity = lamp * 0.85;
    m.window.emissiveIntensity = Math.min(1.2, Number(o?.lux ?? 0) / 1500);
    const g = carriage.current;
    if (g) g.position.x = ease(g.position.x, OB_LAMP + dist * OB_MM, dt * 10);
  });
  return (
    <group>
      <CtrlBoard type="optbench" cx={-101} cz={0} w={16} d={20} title="OPTIK" />
      {/* rel + kaki + pita skala tiap 10 cm */}
      <Box s={[206, 4, 10]} p={[12, 7, 0]} m={m.rail} />
      <Box s={[8, 5, 30]} p={[-86, 2.5, 0]} m={m.foot} />
      <Box s={[8, 5, 30]} p={[110, 2.5, 0]} m={m.foot} />
      <Box s={[192, 0.4, 5]} p={[OB_LAMP + 95, 9.2, 2.2]} m={m.scale} cast={false} />
      {Array.from({ length: 11 }, (_, i) => (
        <Box key={i} s={[0.5, 0.5, i % 5 === 0 ? 4 : 2.4]} p={[OB_LAMP + i * 10 * OB_MM, 9.5, 2.2 + (i % 5 === 0 ? 0 : 0.8)]} m={m.tick} cast={false} />
      ))}
      {/* lampu */}
      <Box s={[12, 22, 16]} p={[OB_LAMP - 4, 20, 0]} m={m.lamp} />
      <Cyl r={5} h={3} axis="x" p={[OB_LAMP + 2.5, 24, 0]} m={m.bulb} seg={20} cast={false} />
      <sprite material={m.glow} position={[OB_LAMP + 5, 24, 0]} scale={[26, 26, 1]} renderOrder={5} />
      {/* kereta sensor */}
      <group ref={carriage} position={[OB_LAMP + dist * OB_MM, 0, 0]}>
        <Box s={[10, 5, 14]} p={[0, 11.5, 0]} m={m.foot} />
        <Box s={[3, 12, 3]} p={[0, 20, 0]} m={MAT.steel} />
        <Box s={[7, 9, 9]} p={[0, 29, 0]} m={m.sensor} />
        <Box s={[0.6, 4, 4]} p={[-3.6, 29, 0]} m={m.window} cast={false} />
        <Box s={[0.5, 3, 0.5]} p={[0, 9.6, 3.4]} m={m.tick} cast={false} />
      </group>
      {/* kotak gelap (tutup) */}
      {dark && <Box s={[206, 30, 1.2]} p={[12, 22, -12]} m={m.hood} cast={false} />}
    </group>
  );
}

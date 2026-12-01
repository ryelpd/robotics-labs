// Modul tambahan: sensor gas MQ-2, sensor hujan, RFID RC522, timbangan HX711, stepper 28BYJ-48.
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { CATALOG, MOD } from '../../lab/catalog';
import { setTouch, useLab, type PartInst } from '../../lab/store';
import { live } from '../../sim/sim';
import { Box, Cyl, MAT, MaleHeader, std, useGrab } from '../kit';
import { drawHole, drawSilkBox, pcbTexture, type SilkDraw, type SilkLabel } from '../textures';

const TOP = MOD.top;
const PCB_Y = MOD.pcbY + MOD.thick / 2;

/** papan PCB dengan sablon (sisi gelap + atas bertekstur); dibuang saat unmount */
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

/** label sablon di samping tiap pin; `ox` = geseran papan kecil terhadap titik asal komponen */
const pinLabels = (type: keyof typeof CATALOG, dx = 2.1, s = 1.05, ox = 0): SilkLabel[] =>
  CATALOG[type].pins.map((p) => ({ t: p.label, x: p.x + ox + dx, z: p.z, s }));

/** kotak sablon di sekeliling deretan header (koordinat lokal papan) */
const headerOutline = (type: keyof typeof CATALOG, ox = 0): SilkDraw => (g, S, cx, cz) => {
  const pins = CATALOG[type].pins;
  const zs = pins.map((p) => p.z);
  drawSilkBox(g, S, cx(pins[0].x + ox), cz(0), 3.1, Math.max(...zs) - Math.min(...zs) + 3.1);
};

// ───────── MQ-2 ─────────
export function Mq2Module({ part }: { part: PartInst }) {
  const def = CATALOG.mq2;
  const pcb = usePcb('mq2', 36, 22, '#1d3f8f', '#142c63', [
    ...pinLabels('mq2'),
    { t: 'MQ-2', x: 13, z: 9.2, s: 1.0, align: 'center', a: 0.85 },
  ], (g, S, cx, cz) => {
    headerOutline('mq2')(g, S, cx, cz);
    drawHole(g, S, cx(15.5), cz(-8.5));
    drawHole(g, S, cx(15.5), cz(8.5));
  });
  const m = useMats(() => ({
    mesh: std('#c9ced6', 0.35, 0.9),
    base: std('#8a5a2b', 0.7),
    trim: std('#1e5fd0', 0.4),
    pwr: new THREE.MeshStandardMaterial({ color: '#3b0d0d', emissive: '#ff3030', emissiveIntensity: 0, roughness: 0.3 }),
    alarm: new THREE.MeshStandardMaterial({ color: '#0d3b1a', emissive: '#22e06a', emissiveIntensity: 0, roughness: 0.3 }),
    heat: new THREE.MeshBasicMaterial({ color: '#ff7a1a', transparent: true, opacity: 0 }),
  }));
  const smoke = useMats(() =>
    Object.fromEntries(
      [0, 1, 2, 3, 4].map((i) => [
        `s${i}`,
        new THREE.MeshStandardMaterial({ color: '#cfd4da', transparent: true, opacity: 0, roughness: 1, depthWrite: false }),
      ]),
    ) as Record<string, THREE.MeshStandardMaterial>,
  );
  const puffs = useRef<(THREE.Mesh | null)[]>([]);

  useFrame((state) => {
    const o = live.parts[part.id];
    const on = (o?.on ?? 0) > 0;
    const ppm = Number(o?.ppm ?? part.props.ppm ?? 150);
    m.pwr.emissiveIntensity = on ? 2.4 : 0;
    m.alarm.emissiveIntensity = on && o?.alarm ? 2.8 : 0;
    m.heat.opacity = on ? 0.35 + 0.1 * Math.sin(state.clock.elapsedTime * 3) : 0;
    const k = Math.min(1, Math.max(0, (ppm - 300) / 3000));
    const t = state.clock.elapsedTime;
    puffs.current.forEach((p, i) => {
      if (!p) return;
      p.visible = k > 0.02;
      const f = (t * 0.35 + i / 5) % 1;
      p.position.set(4 + Math.sin(i * 2.3 + t) * (2 + f * 6), 20 + f * 22, Math.cos(i * 1.7) * (2 + f * 5));
      const sc = (1.5 + f * 4) * (0.5 + k);
      p.scale.setScalar(sc);
      smoke[`s${i}`].opacity = 0.35 * (1 - f) * (0.4 + k);
    });
  });

  return (
    <group>
      <Box s={[36, MOD.thick, 22]} p={[0, PCB_Y, 0]} m={pcb} />
      <MaleHeader pins={def.pins} />
      {/* trimpot ambang + LED daya/alarm */}
      <Box s={[5, 3, 5]} p={[-8.5, TOP + 1.5, -6]} m={m.trim} />
      <Cyl r={1.5} h={0.4} p={[-8.5, TOP + 3.1, -6]} m={MAT.silver} seg={14} cast={false} />
      <Box s={[1.6, 0.8, 1.2]} p={[-8.5, TOP + 0.4, 4]} m={m.pwr} cast={false} />
      <Box s={[1.6, 0.8, 1.2]} p={[-8.5, TOP + 0.4, 7]} m={m.alarm} cast={false} />
      {/* elemen sensor: dudukan bakelit + kasa baja tahan karat */}
      <Cyl r={10} h={3} p={[5, TOP + 1.5, 0]} m={m.base} seg={32} />
      <Cyl r={9.4} h={11} p={[5, TOP + 8.5, 0]} m={m.mesh} seg={32} />
      <Cyl r={6.5} h={0.3} p={[5, TOP + 14.1, 0]} m={m.heat} seg={24} cast={false} />
      {[0, 1, 2, 3, 4].map((i) => (
        <mesh key={i} ref={(el) => { puffs.current[i] = el; }} material={smoke[`s${i}`]} visible={false}>
          <sphereGeometry args={[1, 10, 8]} />
        </mesh>
      ))}
    </group>
  );
}

// ───────── Sensor hujan: papan LM393 + pelat sisir ─────────
export function RainModule({ part }: { part: PartInst }) {
  const def = CATALOG.rain;
  const board = usePcb('rain-lm393', 12, 22, '#1d3f8f', '#142c63', [
    ...pinLabels('rain', 1.8, 0.85, 23),
  ], headerOutline('rain', 23));
  const plateTex = useMemo(() => {
    const labels: SilkLabel[] = [{ t: 'RAIN', x: 0, z: 13, s: 1.2, align: 'center', a: 0.7 }];
    return pcbTexture('rain-plate', 44, 30, '#18325f', labels, (g, S, cx, cz) => {
      // jalur sisir berlapis nikel
      g.strokeStyle = '#d8dde4';
      g.lineWidth = 0.9 * S;
      g.beginPath();
      g.moveTo(cx(-19), cz(-12));
      g.lineTo(cx(-19), cz(11));
      g.moveTo(cx(19), cz(-12));
      g.lineTo(cx(19), cz(11));
      for (let i = 0; i < 9; i++) {
        const z = -10.5 + i * 2.5;
        if (i % 2 === 0) {
          g.moveTo(cx(-19), cz(z));
          g.lineTo(cx(16), cz(z));
        } else {
          g.moveTo(cx(-16), cz(z));
          g.lineTo(cx(19), cz(z));
        }
      }
      g.stroke();
    });
  }, []);
  const m = useMats(() => ({
    plateSide: std('#0f2344', 0.6),
    plateTop: new THREE.MeshStandardMaterial({ map: plateTex, roughness: 0.35, metalness: 0.15 }),
    chip: std('#18191b', 0.4),
    drop: new THREE.MeshStandardMaterial({ color: '#9bd9ff', transparent: true, opacity: 0.75, roughness: 0.05, metalness: 0.1 }),
    pwr: new THREE.MeshStandardMaterial({ color: '#3b0d0d', emissive: '#ff3030', emissiveIntensity: 0, roughness: 0.3 }),
    alarm: new THREE.MeshStandardMaterial({ color: '#0d3b1a', emissive: '#22e06a', emissiveIntensity: 0, roughness: 0.3 }),
  }));
  const plate = useMemo(() => [m.plateSide, m.plateSide, m.plateTop, m.plateSide, m.plateSide, m.plateSide], [m]);
  const drops = useRef<(THREE.Mesh | null)[]>([]);
  const DROPS = useMemo(
    () => Array.from({ length: 16 }, (_, i) => ({ x: -2 + ((i * 37) % 40), z: -12 + ((i * 53) % 24), r: 0.8 + ((i * 7) % 5) * 0.25 })),
    [],
  );

  useFrame(() => {
    const o = live.parts[part.id];
    const on = (o?.on ?? 0) > 0;
    const wet = Number(o?.wet ?? part.props.wet ?? 0);
    m.pwr.emissiveIntensity = on ? 2.4 : 0;
    m.alarm.emissiveIntensity = on && o?.alarm ? 2.8 : 0;
    const n = Math.round((wet / 100) * DROPS.length);
    drops.current.forEach((d, i) => {
      if (d) d.visible = i < n;
    });
  });

  return (
    <group>
      <Box s={[12, MOD.thick, 22]} p={[-23, PCB_Y, 0]} m={board} />
      <MaleHeader pins={def.pins} />
      <Box s={[4, 1.4, 5]} p={[-20, TOP + 0.7, 0]} m={m.chip} />
      <Box s={[1.2, 0.7, 1.2]} p={[-20, TOP + 0.35, -7]} m={m.pwr} cast={false} />
      <Box s={[1.2, 0.7, 1.2]} p={[-20, TOP + 0.35, 7]} m={m.alarm} cast={false} />
      {/* konektor & kabel dua jalur ke pelat */}
      <Box s={[2.4, 2.2, 4.8]} p={[-18.2, TOP + 1.1, 0]} m={MAT.plastic} />
      <Box s={[10.4, 1.0, 1.0]} p={[-12.5, TOP + 0.5, -1.2]} m={MAT.wireBrown} />
      <Box s={[10.4, 1.0, 1.0]} p={[-12.5, TOP + 0.5, 1.2]} m={MAT.wireBlack} />
      <Box s={[2.4, 2.2, 4.8]} p={[-6.8, TOP + 1.1, 0]} m={MAT.plastic} />
      {/* pelat sensor hujan */}
      <Box s={[44, MOD.thick, 30]} p={[14, PCB_Y, 0]} m={plate} />
      {DROPS.map((d, i) => (
        <mesh key={i} ref={(el) => { drops.current[i] = el; }} position={[d.x - 6, TOP + 0.2, d.z]} scale={[1, 0.45, 1]} material={m.drop} visible={false}>
          <sphereGeometry args={[d.r, 12, 8]} />
        </mesh>
      ))}
    </group>
  );
}

// ───────── RFID RC522 ─────────
export function RfidModule({ part }: { part: PartInst }) {
  const def = CATALOG.rfid;
  const pcb = usePcb('rfid', 60, 40, '#1d4fa8', '#143a7c', [
    ...pinLabels('rfid', 2.1, 0.9),
    { t: 'RFID-RC522', x: 12, z: 16.5, s: 1.15, align: 'center', a: 0.85 },
  ], (g, S, cx, cz) => {
    headerOutline('rfid')(g, S, cx, cz);
    // antena lilitan PCB
    g.strokeStyle = 'rgba(205,165,80,0.85)';
    g.lineWidth = 0.55 * S;
    for (let i = 0; i < 4; i++) {
      const k = i * 1.6;
      g.strokeRect(cx(-4 + k), cz(-15 + k), (32 - 2 * k) * S, (28 - 2 * k) * S);
    }
    drawHole(g, S, cx(-24), cz(-16));
    drawHole(g, S, cx(-24), cz(16));
    drawHole(g, S, cx(26), cz(-16));
    drawHole(g, S, cx(26), cz(16));
  });
  const m = useMats(() => ({
    chip: std('#18191b', 0.4),
    xtal: std('#c9ced6', 0.3, 0.9),
    card: std('#f8fafc', 0.4),
    stripe: std('#2b9be0', 0.45),
    pwr: new THREE.MeshStandardMaterial({ color: '#3b0d0d', emissive: '#ff3030', emissiveIntensity: 0, roughness: 0.3 }),
    field: new THREE.MeshBasicMaterial({ color: '#7dd3fc', transparent: true, opacity: 0, depthWrite: false }),
  }));
  const cardRef = useRef<THREE.Group>(null!);

  useFrame((state) => {
    const o = live.parts[part.id];
    const on = (o?.on ?? 0) > 0;
    const card = String(o?.card ?? part.props.card ?? '');
    m.pwr.emissiveIntensity = on ? 2.4 : 0;
    const t = state.clock.elapsedTime;
    m.field.opacity = on && card ? 0.18 + 0.1 * Math.sin(t * 8) : 0;
    if (cardRef.current) {
      cardRef.current.visible = !!card;
      cardRef.current.position.y = TOP + 7 + Math.sin(t * 2.2) * 0.6;
    }
  });

  return (
    <group>
      <Box s={[60, MOD.thick, 40]} p={[0, PCB_Y, 0]} m={pcb} />
      <MaleHeader pins={def.pins} />
      <Box s={[5, 1, 5]} p={[-16, TOP + 0.5, -10]} m={m.chip} />
      <Box s={[4, 1.8, 2]} p={[-16, TOP + 0.9, 6]} m={m.xtal} />
      <Box s={[1.4, 0.7, 1.2]} p={[-20, TOP + 0.35, 14]} m={m.pwr} cast={false} />
      <Box s={[32, 0.2, 28]} p={[12, TOP + 0.15, 0]} m={m.field} cast={false} />
      {/* kartu yang sedang ditempelkan */}
      <group ref={cardRef} position={[12, TOP + 7, 0]} rotation={[0, 0.12, 0]} visible={false}>
        <Box s={[30, 0.8, 19]} m={m.card} />
        <Box s={[30, 0.82, 3]} p={[0, 0, -5]} m={m.stripe} cast={false} />
      </group>
    </group>
  );
}

// ───────── Timbangan: HX711 + load cell + wadah ─────────
export function Hx711Module({ part }: { part: PartInst }) {
  const def = CATALOG.hx711;
  const pcb = usePcb('hx711', 14, 24, '#0f6b3a', '#0b4a29', [
    ...pinLabels('hx711', 1.9, 0.85, 31),
    { t: 'HX711', x: 2.5, z: 10, s: 0.95, align: 'center', a: 0.85 },
  ], headerOutline('hx711', 31));
  const m = useMats(() => ({
    chip: std('#18191b', 0.4),
    alu: std('#c3c8cf', 0.35, 0.85),
    base: std('#2a2e35', 0.7),
    bowl: std('#f1f5f9', 0.3),
    feed: std('#b7793a', 0.85),
  }));
  const feedRef = useRef<THREE.Mesh>(null!);

  useFrame(() => {
    const g = Math.max(0, Number(live.parts[part.id]?.grams ?? part.props.grams ?? 0));
    if (feedRef.current) {
      const k = Math.min(1, g / 1000);
      feedRef.current.visible = g > 2;
      feedRef.current.scale.set(0.35 + 0.65 * Math.sqrt(k), 0.15 + 0.85 * k, 0.35 + 0.65 * Math.sqrt(k));
    }
  });

  return (
    <group>
      <Box s={[14, MOD.thick, 24]} p={[-31, PCB_Y, 0]} m={pcb} />
      <MaleHeader pins={def.pins} />
      <Box s={[4, 1.2, 6]} p={[-27.5, TOP + 0.6, 0]} m={m.chip} />
      {/* konektor & kabel 4 warna penuh dari PCB HX711 ke batang load cell */}
      <Box s={[2.2, 2.0, 6.8]} p={[-24.2, TOP + 0.8, 0]} m={MAT.plastic} />
      {[MAT.wireRed, MAT.wireBlack, MAT.white, MAT.wireOrange].map((mm, i) => (
        <Box key={i} s={[25.5, 0.95, 0.95]} p={[-11.5, 2.2, -2.4 + i * 1.6]} m={mm} />
      ))}
      {/* alas + batang load cell aluminium + baut pengikat */}
      <Box s={[54, 3, 30]} p={[22, 1.5, 0]} m={m.base} />
      <Box s={[40, 9, 9]} p={[20, 7.5, 0]} m={m.alu} />
      <Box s={[4.2, 2.6, 6.6]} p={[0.4, 3.8, 0]} m={m.base} />
      {[3, 8].map((bx) => (
        <Cyl key={bx} r={1.5} h={0.8} p={[bx, 12.2, 0]} m={MAT.silver} seg={16} />
      ))}
      {/* wadah timbangan */}
      <Cyl r={19} h={2} p={[24, 13, 0]} m={m.bowl} seg={40} />
      <Cyl r={19} r2={17} h={5} p={[24, 16.5, 0]} m={m.bowl} seg={40} open />
      <mesh ref={feedRef} position={[24, 14, 0]} material={m.feed} visible={false} castShadow>
        <sphereGeometry args={[15, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2]} />
      </mesh>
    </group>
  );
}

// ───────── Stepper 28BYJ-48 + driver ULN2003 ─────────
export function StepperModule({ part }: { part: PartInst }) {
  const def = CATALOG.stepper;
  const pcb = usePcb('uln2003-v2', 32, 34, '#0f6b3a', '#0b4a29', [
    ...pinLabels('stepper', 2.1, 0.95, 14),
    { t: 'ULN2003', x: 1, z: 14.2, s: 1.05, align: 'center', a: 0.9 },
    { t: 'A  B  C  D', x: 9.5, z: -13.6, s: 0.95, align: 'center', a: 0.9 },
    { t: '5-12V', x: 10.5, z: 14.2, s: 0.8, align: 'center', a: 0.8 },
  ], (g, S, cx, cz) => {
    headerOutline('stepper', 14)(g, S, cx, cz);
    // lubang baut sudut PCB
    g.fillStyle = '#072a18';
    g.strokeStyle = '#d4af37';
    g.lineWidth = 0.6 * S;
    for (const [hx, hz] of [[-13.5, -14.5], [13.5, -14.5], [-13.5, 14.5], [13.5, 14.5]]) {
      g.beginPath();
      g.arc(cx(hx), cz(hz), 1.15 * S, 0, Math.PI * 2);
      g.fill();
      g.stroke();
    }
    // outline soket IC ULN2003
    g.strokeStyle = 'rgba(255,255,255,0.55)';
    g.lineWidth = 0.55 * S;
    g.strokeRect(cx(-3.5), cz(-7.5), 7 * S, 15 * S);
  });
  const m = useMats(() => ({
    chip: std('#18191b', 0.38),
    conn: std('#f3f1ea', 0.45),
    connSlot: std('#d8d5cc', 0.6),
    motor: std('#cfd4dc', 0.28, 0.88),
    motorRim: std('#aeb6c2', 0.35, 0.82),
    hole: std('#1a202c', 0.7),
    cap: std('#2563eb', 0.38),
    boss: std('#d4af37', 0.28, 0.88),
    shaft: std('#e2e8f0', 0.22, 0.95),
    pointer: std('#ff7a1a', 0.4),
    pointerHub: std('#e05a00', 0.35),
    ...Object.fromEntries(
      [0, 1, 2, 3].map((i) => [
        `led${i}`,
        new THREE.MeshStandardMaterial({ color: '#3b0d0d', emissive: '#ff3030', emissiveIntensity: 0, roughness: 0.3 }),
      ]),
    ),
  }) as Record<string, THREE.MeshStandardMaterial>);
  const rotor = useRef<THREE.Group>(null!);

  useFrame(() => {
    const o = live.parts[part.id];
    const coils = Number(o?.coils ?? 0);
    for (let i = 0; i < 4; i++) m[`led${i}`].emissiveIntensity = coils & (1 << i) ? 2.6 : 0;
    if (rotor.current) rotor.current.rotation.y = -((Number(o?.angle ?? 0) * Math.PI) / 180);
  });

  return (
    <group>
      {/* papan driver ULN2003 */}
      <Box s={[32, MOD.thick, 34]} p={[-14, PCB_Y, 0]} m={pcb} />
      <MaleHeader pins={def.pins} />
      {/* IC ULN2003 DIP-16 + kaki IC */}
      <Box s={[6.2, 2.2, 14.4]} p={[-14, TOP + 1.1, 0]} m={m.chip} />
      {Array.from({ length: 8 }, (_, i) => {
        const z = -6.0 + i * 1.71;
        return (
          <group key={i}>
            <Box s={[1.1, 0.7, 0.55]} p={[-17.4, TOP + 0.35, z]} m={MAT.silver} cast={false} />
            <Box s={[1.1, 0.7, 0.55]} p={[-10.6, TOP + 0.35, z]} m={MAT.silver} cast={false} />
          </group>
        );
      })}
      {/* 4 LED indikator kumparan A B C D */}
      {[0, 1, 2, 3].map((i) => (
        <group key={i} position={[-9 + i * 3, TOP, -10.5]}>
          <Box s={[1.5, 0.85, 1.5]} p={[0, 0.42, 0]} m={m[`led${i}`]} cast={false} />
          <Box s={[1.6, 0.5, 0.9]} p={[0, 0.25, 2.2]} m={m.chip} cast={false} />
        </group>
      ))}
      {/* konektor XH-5P putih + 5 pin di dalam */}
      <group position={[-0.6, TOP, 0]}>
        <Box s={[4.6, 4.8, 11.4]} p={[0, 2.4, 0]} m={m.conn} />
        <Box s={[1.6, 3.6, 9.6]} p={[1.6, 2.5, 0]} m={m.connSlot} cast={false} />
        {[-3.2, -1.6, 0, 1.6, 3.2].map((pz, i) => (
          <Box key={i} s={[1.4, 0.5, 0.5]} p={[1.6, 2.5, pz]} m={MAT.silver} cast={false} />
        ))}
      </group>
      {/* kabel pelangi 5 jalur lurus rapi dari konektor JST ke tutup biru motor */}
      {[MAT.wireRed, MAT.wireOrange, MAT.yellow, MAT.blueTerm, MAT.wireBrown].map((mm, i) => (
        <Box key={i} s={[11.6, 1.0, 1.0]} p={[6.6, TOP + 2.3, -3.2 + i * 1.6]} m={mm} />
      ))}
      {/* motor 28BYJ-48 */}
      <group position={[26, 0, 0]}>
        {/* bodi silinder aluminium + cincin bibir atas */}
        <Cyl r={14} h={18.8} p={[0, 9.4, 0]} m={m.motor} seg={40} />
        <Cyl r={13.2} h={0.5} p={[0, 18.95, 0]} m={m.motorRim} seg={36} cast={false} />
        {/* kuping dudukan baut kiri-kanan berlubang */}
        <Box s={[35, 1.0, 7]} p={[0, 18.4, 0]} m={m.motor} />
        {[-17.5, 17.5].map((ex) => (
          <group key={ex} position={[ex, 18.4, 0]}>
            <Cyl r={3.5} h={1.0} p={[0, 0, 0]} m={m.motor} seg={20} />
            <Cyl r={1.6} h={1.15} p={[0, 0, 0]} m={m.hole} seg={16} cast={false} />
          </group>
        ))}
        {/* tutup plastik biru pelindung kabel */}
        <Box s={[7.4, 9.6, 12.6]} p={[-14.2, 5.2, 0]} m={m.cap} />
        <Box s={[5.0, 2.0, 10.8]} p={[-13.0, 10.6, 0]} m={m.cap} />
        {/* dudukan poros offset (khas 28BYJ-48) */}
        <Cyl r={4.5} h={1.4} p={[0, 19.6, 4]} m={m.boss} seg={24} />
        {/* poros & jarum penunjuk putaran */}
        <group ref={rotor} position={[0, 20.2, 4]}>
          <Cyl r={2.3} h={3.2} p={[0, 1.4, 0]} m={m.shaft} seg={20} />
          <Cyl r={3.1} h={1.2} p={[0, 3.0, 0]} m={m.pointerHub} seg={20} />
          <Box s={[2.1, 1.1, 11.5]} p={[0, 3.2, -4.8]} m={m.pointer} />
        </group>
      </group>
    </group>
  );
}

// ───────── Pelat sentuh (pin sentuh kapasitif ESP32) ─────────
export function TouchpadModule({ part }: { part: PartInst }) {
  const def = CATALOG.touchpad;
  const pcb = usePcb('touchpad', 30, 24, '#14532d', '#0f3d22', [
    ...pinLabels('touchpad'),
    { t: 'TOUCH', x: 3, z: 10, s: 0.95, align: 'center', a: 0.85 },
  ], headerOutline('touchpad'));
  const m = useMats(() => ({
    pad: new THREE.MeshStandardMaterial({ color: '#d9a441', metalness: 0.85, roughness: 0.28 }),
    glow: new THREE.MeshBasicMaterial({ color: '#7dd3fc', transparent: true, opacity: 0, depthWrite: false }),
    skin: std('#e8b48f', 0.6),
  }));
  const finger = useRef<THREE.Group>(null!);
  const id = part.id;
  const grab = useGrab({
    cursor: 'pointer',
    start: () => setTouch(id, true),
    end: () => setTouch(id, false),
  });
  useFrame((_, dt) => {
    const on = !!useLab.getState().parts[id]?.props.touched;
    m.glow.opacity += ((on ? 0.45 : 0) - m.glow.opacity) * Math.min(1, dt * 12);
    const g = finger.current;
    if (g) {
      const ty = on ? TOP + 3.2 : TOP + 16;
      g.position.y += (ty - g.position.y) * Math.min(1, dt * 14);
      g.visible = g.position.y < TOP + 15;
    }
  });
  return (
    <group>
      <Box s={[30, MOD.thick, 24]} p={[0, PCB_Y, 0]} m={pcb} />
      <MaleHeader pins={def.pins} />
      {/* pelat tembaga berlapis emas + jejak ke pin */}
      <group {...grab}>
        <Cyl r={8.2} h={0.35} p={[3, TOP + 0.18, -1]} m={m.pad} seg={40} />
        <Cyl r={9.2} h={0.2} p={[3, TOP + 0.4, -1]} m={m.glow} seg={40} cast={false} />
      </group>
      <Box s={[6.5, 0.12, 0.9]} p={[-7.6, TOP + 0.06, 0]} m={m.pad} cast={false} />
      {/* ujung jari saat disentuh */}
      <group ref={finger} position={[3, TOP + 16, -1]} visible={false}>
        <Cyl r={4.2} h={9} p={[0, 4.5, 0]} m={m.skin} seg={20} cast={false} />
      </group>
    </group>
  );
}

// ───────── 74HC595 + 8 LED ─────────
export function Sr595Module({ part }: { part: PartInst }) {
  const def = CATALOG.sr595;
  const pcb = usePcb('sr595', 44, 24, '#1d4ed8', '#163a9c', [
    ...pinLabels('sr595', 2.3, 0.8),
    { t: '74HC595', x: 4, z: -9.6, s: 0.9, align: 'center', a: 0.85 },
    ...[0, 1, 2, 3, 4, 5, 6, 7].map((i) => ({ t: `Q${i}`, x: -9 + i * 3.6, z: 10.2, s: 0.62, align: 'center' as const, a: 0.8 })),
  ], headerOutline('sr595'));
  const leds = useMats(() =>
    Object.fromEntries(
      [0, 1, 2, 3, 4, 5, 6, 7].map((i) => [
        `l${i}`,
        new THREE.MeshStandardMaterial({ color: '#4a0b0b', emissive: '#ff2a1a', emissiveIntensity: 0, roughness: 0.3, transparent: true, opacity: 0.92 }),
      ]),
    ) as Record<string, THREE.MeshStandardMaterial>,
  );
  useFrame(() => {
    const o = live.parts[part.id];
    const q = Number(o?.q ?? 0);
    const br = Number(o?.b ?? 0);
    for (let i = 0; i < 8; i++) leds[`l${i}`].emissiveIntensity = (q >> i) & 1 ? 0.4 + 2.6 * br : 0;
  });
  return (
    <group>
      <Box s={[44, MOD.thick, 24]} p={[0, PCB_Y, 0]} m={pcb} />
      <MaleHeader pins={def.pins} />
      {/* IC DIP-16 */}
      <Box s={[19.5, 3.4, 6.6]} p={[4, TOP + 1.7, -3]} m={MAT.chip} />
      <Cyl r={0.7} h={0.2} p={[-4.6, TOP + 3.45, -5.2]} m={MAT.plastic} seg={12} cast={false} />
      {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => (
        <group key={i}>
          <Box s={[0.6, 1.4, 1.2]} p={[-4.9 + i * 2.54, TOP + 0.7, -7]} m={MAT.silver} cast={false} />
          <Box s={[0.6, 1.4, 1.2]} p={[-4.9 + i * 2.54, TOP + 0.7, 1]} m={MAT.silver} cast={false} />
          <Box s={[2.2, 1.2, 1.4]} p={[-9 + i * 3.6, TOP + 0.6, 7.2]} m={leds[`l${i}`]} cast={false} />
        </group>
      ))}
    </group>
  );
}

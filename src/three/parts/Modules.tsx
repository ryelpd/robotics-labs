// Modul kecil: LED, LED RGB, buzzer, tombol, potensiometer, LDR, DHT11.
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import { CATALOG, LED_COLORS, MOD } from '../../lab/catalog';
import { useLab, type PartInst } from '../../lab/store';
import { live } from '../../sim/sim';
import { Box, Cyl, MAT, MaleHeader, ModuleBoard, makeGlowMaterial, makePoolMaterial, setCursor, std, useGrab } from '../kit';
import { dhtTexture, drawHole, drawSilkBox, drawSilkRing, keypadKeyTexture, labelTexture, ldrTexture, neopixelRingTexture, pcbTexture, type SilkDraw, type SilkLabel } from '../textures';

const TOP = MOD.top;
const BLACK_PCB = '#16181c';
const BLUE_PCB = '#12408f';

// lensa LED 5 mm: flens + badan + kubah (profil putar)
let lensGeo: THREE.LatheGeometry | null = null;
function lensGeometry() {
  if (lensGeo) return lensGeo;
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(0, 0), new THREE.Vector2(2.9, 0), new THREE.Vector2(2.9, 1),
    new THREE.Vector2(2.5, 1), new THREE.Vector2(2.5, 5.2),
  ];
  for (let a = 15; a <= 90; a += 15) {
    const t = (a * Math.PI) / 180;
    pts.push(new THREE.Vector2(2.5 * Math.cos(t), 5.2 + 2.5 * Math.sin(t)));
  }
  lensGeo = new THREE.LatheGeometry(pts, 28);
  return lensGeo;
}

const gamma = (b: number) => (b <= 0 ? 0 : Math.pow(b, 0.55));

interface LampRefs {
  lens: THREE.MeshStandardMaterial;
  glow: THREE.SpriteMaterial;
  core: THREE.SpriteMaterial;
  pool: THREE.MeshBasicMaterial;
}

/** LED 5 mm berdiri + pijar + kolam cahaya di meja */
function Lamp({ x, refs, fx }: { x: number; refs: LampRefs; fx: React.RefObject<THREE.Group | null> }) {
  return (
    <group position={[x, TOP, 0]}>
      <Box s={[0.5, 2.3, 0.5]} p={[-1.27, 1.15, 0]} m={MAT.tin} cast={false} />
      <Box s={[0.5, 2.3, 0.5]} p={[1.27, 1.15, 0]} m={MAT.tin} cast={false} />
      <mesh geometry={lensGeometry()} material={refs.lens} position={[0, 2.2, 0]} castShadow />
      {/* efek cahaya: anak pertama = pijar (diskalakan menurut kecerahan) */}
      <group ref={fx} visible={false}>
        <sprite material={refs.glow} position={[0, 7.6, 0]} scale={[10, 10, 1]} renderOrder={5} />
        <sprite material={refs.core} position={[0, 7.4, 0]} scale={[5, 5, 1]} renderOrder={6} />
        <mesh material={refs.pool} position={[0, -TOP + 0.25, 0]} rotation={[-Math.PI / 2, 0, 0]} renderOrder={2}>
          <planeGeometry args={[90, 90]} />
        </mesh>
      </group>
    </group>
  );
}

function useLamp(lensColor: string, glowColor: string, opacity: number): LampRefs {
  const refs = useMemo(
    () => ({
      lens: new THREE.MeshStandardMaterial({
        color: lensColor, emissive: glowColor, emissiveIntensity: 0, roughness: 0.14, metalness: 0,
        transparent: true, opacity,
      }),
      glow: makeGlowMaterial(glowColor),
      core: makeGlowMaterial('#ffffff'),
      pool: makePoolMaterial(glowColor),
    }),
    [lensColor, glowColor, opacity],
  );
  useEffect(() => () => {
    refs.lens.dispose();
    refs.glow.dispose();
    refs.core.dispose();
    refs.pool.dispose();
  }, [refs]);
  return refs;
}

function applyLamp(r: LampRefs, fx: THREE.Group | null, e: number, core = 0.85) {
  r.lens.emissiveIntensity = e * 3.4;
  if (!fx) return;
  fx.visible = e > 0.004;
  r.glow.opacity = e * 0.9;
  r.core.opacity = e * core;
  r.pool.opacity = e * 0.36;
  const s = 9 + e * 30;
  fx.children[0].scale.set(s, s, 1);
}

const ledSilk: SilkDraw = (g, S, cx, cz) => {
  drawSilkRing(g, S, cx(5), cz(0), 3.6);
  drawSilkBox(g, S, cx(-2.4), cz(0), 2.6, 1.6);
};

export function LedModule({ part }: { part: PartInst }) {
  const hex = LED_COLORS[part.props.color]?.hex ?? LED_COLORS.red.hex;
  const lensColor = useMemo(() => {
    const c = new THREE.Color(hex);
    return `#${c.lerp(new THREE.Color('#ffffff'), 0.12).multiplyScalar(0.82).getHexString()}`;
  }, [hex]);
  const refs = useLamp(lensColor, hex, 0.86);
  const fx = useRef<THREE.Group>(null);
  useFrame(() => applyLamp(refs, fx.current, gamma(live.parts[part.id]?.b ?? 0)));
  return (
    <ModuleBoard type="led" base={BLACK_PCB} title="LED" draw={ledSilk}>
      <Lamp x={5} refs={refs} fx={fx} />
      <Box s={[2, 0.55, 1.2]} p={[-2.4, TOP + 0.28, 0]} m={MAT.chip} cast={false} />
    </ModuleBoard>
  );
}

const rgbSilk: SilkDraw = (g, S, cx, cz) => {
  drawSilkRing(g, S, cx(5), cz(0), 3.6);
};

export function RgbModule({ part }: { part: PartInst }) {
  const refs = useLamp('#e4e9ee', '#ffffff', 0.92);
  const fx = useRef<THREE.Group>(null);
  const col = useMemo(() => new THREE.Color(), []);
  useFrame(() => {
    const o = live.parts[part.id];
    const r = gamma(o?.r ?? 0);
    const g = gamma(o?.g ?? 0);
    const b = gamma(o?.bl ?? 0);
    const e = Math.max(r, g, b);
    if (e > 0) {
      col.setRGB(r / e, g / e, b / e);
      refs.lens.emissive.copy(col);
      refs.glow.color.copy(col);
      refs.pool.color.copy(col);
    }
    applyLamp(refs, fx.current, e, 0.35);
  });
  return (
    <ModuleBoard type="rgb" base={BLACK_PCB} title="RGB" draw={rgbSilk}>
      <Lamp x={5} refs={refs} fx={fx} />
      {[-3, 0, 3].map((z) => (
        <Box key={z} s={[1.8, 0.5, 1]} p={[-2.6, TOP + 0.25, z]} m={MAT.chip} cast={false} />
      ))}
    </ModuleBoard>
  );
}

const ringMat = () =>
  new THREE.MeshBasicMaterial({
    color: '#ffb020', transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide, toneMapped: false,
  });

export function BuzzerModule({ part }: { part: PartInst }) {
  const rings = useMemo(() => [ringMat(), ringMat(), ringMat()], []);
  useEffect(() => () => rings.forEach((m) => m.dispose()), [rings]);
  const refs = useRef<(THREE.Mesh | null)[]>([]);
  const body = useRef<THREE.Group>(null!);
  useFrame((state) => {
    const o = live.parts[part.id];
    const on = (o?.vol ?? 0) > 0;
    const t = state.clock.elapsedTime * 2.4;
    for (let i = 0; i < 3; i++) {
      const m = refs.current[i];
      if (!m) continue;
      m.visible = on;
      if (!on) continue;
      const k = (t + i / 3) % 1;
      m.scale.setScalar(1 + k * 2.6);
      m.position.y = TOP + 11 + k * 9;
      rings[i].opacity = (1 - k) * 0.6;
    }
    // getar halus badan piezo
    body.current.position.y = on ? Math.sin(state.clock.elapsedTime * 190) * 0.06 : 0;
  });
  return (
    <ModuleBoard type="buzzer" base={BLACK_PCB} title="BUZZER" draw={(g, S, cx, cz) => drawSilkRing(g, S, cx(4), cz(0), 6.6)}>
      <group ref={body}>
        <Cyl r={6} h={9.5} p={[4, TOP + 4.75, 0]} m={MAT.plastic} seg={36} />
        <Cyl r={5.2} h={0.2} p={[4, TOP + 9.52, 0]} m={MAT.plasticMatte} seg={36} cast={false} />
        <Cyl r={1.1} h={0.25} p={[4, TOP + 9.6, 0]} m={MAT.dark} cast={false} />
        <Box s={[2.2, 0.06, 0.5]} p={[7.2, TOP + 9.64, 0]} m={MAT.white} cast={false} />
        <Box s={[0.5, 0.06, 2.2]} p={[7.2, TOP + 9.64, 0]} m={MAT.white} cast={false} />
      </group>
      {rings.map((m, i) => (
        <mesh
          key={i}
          ref={(el) => { refs.current[i] = el; }}
          material={m}
          position={[4, TOP + 11, 0]}
          rotation={[-Math.PI / 2, 0, 0]}
          visible={false}
        >
          <ringGeometry args={[4.6, 5.3, 40]} />
        </mesh>
      ))}
    </ModuleBoard>
  );
}

export function ButtonModule({ part }: { part: PartInst }) {
  const cap = useRef<THREE.Group>(null!);
  const mats = useMemo(() => ({ cap: std('#d6281d', 0.38), capTop: std('#e3392d', 0.3) }), []);
  useEffect(() => () => {
    mats.cap.dispose();
    mats.capTop.dispose();
  }, [mats]);
  const id = part.id;
  const grab = useGrab({
    cursor: 'pointer',
    start: () => {
      const s = useLab.getState();
      const p = s.parts[id];
      if (!p) return;
      s.setProp(id, 'pressed', p.props.latch ? !p.props.pressed : true);
    },
    end: () => {
      const s = useLab.getState();
      const p = s.parts[id];
      if (p && !p.props.latch) s.setProp(id, 'pressed', false);
    },
  });
  useFrame((_, dt) => {
    const target = part.props.pressed ? -1.15 : 0;
    cap.current.position.y += (target - cap.current.position.y) * Math.min(1, dt * 40);
  });
  return (
    <ModuleBoard type="button" base={BLACK_PCB} title="BUTTON" draw={(g, S, cx, cz) => drawSilkBox(g, S, cx(4), cz(0), 12.8, 12.8)}>
      <Box s={[12, 3.4, 12]} p={[4, TOP + 1.7, 0]} m={MAT.plastic} />
      {[[-5, -5.6], [5, -5.6], [-5, 5.6], [5, 5.6]].map(([x, z], i) => (
        <Box key={i} s={[1, 1.4, 1.6]} p={[4 + x, TOP + 0.7, z + Math.sign(z) * 1]} m={MAT.tin} cast={false} />
      ))}
      <group ref={cap} {...grab}>
        <Cyl r={5.3} h={3.4} p={[4, TOP + 5.1, 0]} m={mats.cap} seg={36} />
        <Cyl r={4.6} h={0.5} p={[4, TOP + 7.0, 0]} m={mats.capTop} seg={36} cast={false} />
      </group>
    </ModuleBoard>
  );
}

export function PotModule({ part }: { part: PartInst }) {
  const knob = useRef<THREE.Group>(null!);
  const id = part.id;
  const start = useRef(0.5);
  const mats = useMemo(() => ({ knob: std('#1a1b1e', 0.55, 0, { flatShading: true }), cap: std('#2b2d31', 0.35, 0.4) }), []);
  useEffect(() => () => {
    mats.knob.dispose();
    mats.cap.dispose();
  }, [mats]);
  const grab = useGrab({
    cursor: 'ew-resize',
    start: () => {
      start.current = useLab.getState().parts[id]?.props.value ?? 0.5;
    },
    move: (_e, dx, dy) => {
      const v = Math.max(0, Math.min(1, start.current + (dx - dy) / 150));
      useLab.getState().setProp(id, 'value', Math.round(v * 500) / 500);
    },
  });
  useFrame((_, dt) => {
    const target = -((part.props.value ?? 0.5) - 0.5) * ((270 * Math.PI) / 180);
    knob.current.rotation.y += (target - knob.current.rotation.y) * Math.min(1, dt * 24);
  });
  return (
    <ModuleBoard type="pot" base={BLUE_PCB} title="POT 10K" draw={(g, S, cx, cz) => drawSilkBox(g, S, cx(4), cz(0), 11, 11.4)}>
      <Box s={[10, 6.6, 10.4]} p={[4, TOP + 3.3, 0]} m={MAT.steel} />
      <Cyl r={3.5} h={2.6} p={[4, TOP + 7.9, 0]} m={MAT.silver} />
      <group ref={knob} position={[4, TOP + 9.2, 0]} {...grab}>
        <Cyl r={7.4} r2={7.8} h={10.5} p={[0, 5.25, 0]} m={mats.knob} seg={22} />
        <Cyl r={6.3} h={0.5} p={[0, 10.7, 0]} m={mats.cap} seg={32} cast={false} />
        <Box s={[0.9, 0.3, 5.4]} p={[0, 11.0, -3.6]} m={MAT.white} cast={false} />
        <Box s={[0.9, 6, 0.3]} p={[0, 7.4, -7.5]} m={MAT.white} cast={false} />
      </group>
    </ModuleBoard>
  );
}

const pwrLed = (color: string) =>
  new THREE.MeshStandardMaterial({ color: '#e7e2cf', roughness: 0.35, emissive: color, emissiveIntensity: 0 });

export function LdrModule({ part }: { part: PartInst }) {
  const mats = useMemo(
    () => ({
      face: new THREE.MeshStandardMaterial({ map: ldrTexture(), roughness: 0.5 }),
      trim: std('#1e5fd1', 0.4),
      led: pwrLed('#ff3a2a'),
      body: std('#cfc2a0', 0.6),
    }),
    [],
  );
  useEffect(() => () => {
    mats.face.dispose();
    mats.trim.dispose();
    mats.led.dispose();
    mats.body.dispose();
  }, [mats]);
  useFrame(() => {
    mats.led.emissiveIntensity = (live.parts[part.id]?.on ?? 0) * 2.6;
  });
  return (
    <ModuleBoard type="ldr" base={BLUE_PCB} title="LDR" draw={(g, S, cx, cz) => { drawSilkRing(g, S, cx(11), cz(0), 3.4); drawSilkBox(g, S, cx(1.6), cz(0), 7.2, 7.2); }}>
      {/* fotoresistor */}
      <Box s={[0.5, 5, 0.5]} p={[9.8, TOP + 2.5, 0]} m={MAT.tin} cast={false} />
      <Box s={[0.5, 5, 0.5]} p={[12.2, TOP + 2.5, 0]} m={MAT.tin} cast={false} />
      <Cyl r={2.6} h={1.8} p={[11, TOP + 5.6, 0]} m={[mats.body, mats.face, mats.body]} />
      {/* trimmer + komparator */}
      <Box s={[6.6, 4.8, 6.6]} p={[1.6, TOP + 2.4, 0]} m={mats.trim} />
      <Cyl r={1.6} h={0.5} p={[1.6, TOP + 5.0, 0]} m={MAT.gold} cast={false} />
      <Box s={[0.4, 0.3, 2.6]} p={[1.6, TOP + 5.3, 0]} m={MAT.dark} cast={false} />
      <Box s={[4, 1.5, 5]} p={[-5.2, TOP + 0.75, 0]} m={MAT.chip} />
      <Box s={[1.6, 0.6, 0.9]} p={[6.4, TOP + 0.3, -4.6]} m={mats.led} cast={false} />
    </ModuleBoard>
  );
}

export function DhtModule({ part }: { part: PartInst }) {
  const mats = useMemo(() => {
    const side = std('#3a8fd4', 0.5);
    return {
      box: [side, side, new THREE.MeshStandardMaterial({ map: dhtTexture(), roughness: 0.5 }), side, side, side],
      led: pwrLed('#ff3a2a'),
    };
  }, []);
  useEffect(() => () => {
    mats.box[0].dispose();
    mats.box[2].dispose();
    mats.led.dispose();
  }, [mats]);
  useFrame(() => {
    mats.led.emissiveIntensity = (live.parts[part.id]?.on ?? 0) * 2.6;
  });
  return (
    <ModuleBoard type="dht" base={BLACK_PCB} title="DHT11" draw={(g, S, cx, cz) => drawSilkBox(g, S, cx(4.6), cz(0), 16.4, 12.8)}>
      <Box s={[15.5, 5.5, 12]} p={[4.6, TOP + 2.75, 0]} m={mats.box} />
      <Box s={[1.8, 0.5, 1]} p={[-5.6, TOP + 0.25, 3.4]} m={MAT.chip} cast={false} />
      <Box s={[1.6, 0.6, 0.9]} p={[-5.6, TOP + 0.3, -4.2]} m={mats.led} cast={false} />
    </ModuleBoard>
  );
}

// ── NeoPixel WS2812B 12-LED Ring ──

const NEO_ANGLES = Array.from({ length: 12 }, (_, i) => (i / 12) * Math.PI * 2);

export function NeopixelModule({ part }: { part: PartInst }) {
  const def = CATALOG.neopixel;
  const ringGeo = useMemo(() => {
    const s = new THREE.Shape();
    s.absarc(0, 0, 18.5, 0, Math.PI * 2, false);
    const hole = new THREE.Path();
    hole.absarc(0, 0, 10.5, 0, Math.PI * 2, true);
    s.holes.push(hole);
    return new THREE.ExtrudeGeometry(s, { depth: MOD.thick, bevelEnabled: false, curveSegments: 36 });
  }, []);

  const { pcbMat, ringTopMat, tabMat, ledMats, glowMats } = useMemo(() => {
    const leds = Array.from({ length: 12 }, () =>
      new THREE.MeshStandardMaterial({
        color: '#363c46',
        emissive: new THREE.Color('#000000'),
        emissiveIntensity: 0,
        roughness: 0.22,
      }),
    );
    const glows = Array.from({ length: 12 }, () => makeGlowMaterial('#ffffff'));
    const tabLabels: SilkLabel[] = [
      { t: 'VCC', x: 1.5, z: -2.54, s: 1.05 },
      { t: 'DIN', x: 1.5, z: 0, s: 1.05 },
      { t: 'GND', x: 1.5, z: 2.54, s: 1.05 },
      { t: 'WS2812B', x: 0, z: -4.2, s: 0.82, align: 'center', a: 0.8 },
    ];
    const tabTex = pcbTexture('neopixel-tab', 8, 10, BLACK_PCB, tabLabels);
    const tabSide = std(BLACK_PCB, 0.55);
    const tabTop = new THREE.MeshStandardMaterial({ map: tabTex, roughness: 0.5 });
    return {
      pcbMat: std(BLACK_PCB, 0.55),
      ringTopMat: new THREE.MeshStandardMaterial({ map: neopixelRingTexture(), roughness: 0.5 }),
      tabMat: [tabSide, tabSide, tabTop, tabSide, tabSide, tabSide],
      ledMats: leds,
      glowMats: glows,
    };
  }, []);

  useEffect(() => () => {
    ringGeo.dispose();
    pcbMat.dispose();
    ringTopMat.dispose();
    tabMat[0].dispose();
    tabMat[2].dispose();
    ledMats.forEach((m) => m.dispose());
    glowMats.forEach((m) => m.dispose());
  }, [ringGeo, pcbMat, ringTopMat, tabMat, ledMats, glowMats]);

  const tmpCol = useMemo(() => new THREE.Color(), []);
  const offCol = useMemo(() => new THREE.Color('#363c46'), []);
  const glowRefs = useRef<(THREE.Sprite | null)[]>([]);

  useFrame(() => {
    const o = live.parts[part.id];
    const on = !!o?.on;
    const pixels = o?.pixels as number[] | undefined;
    for (let i = 0; i < 12; i++) {
      const m = ledMats[i];
      const gm = glowMats[i];
      const sp = glowRefs.current[i];
      const hex = on && pixels ? (pixels[i] ?? 0) : 0;
      if (hex > 0) {
        tmpCol.setHex(hex);
        m.color.copy(tmpCol);
        m.emissive.copy(tmpCol);
        m.emissiveIntensity = 4.2;
        gm.color.copy(tmpCol);
        gm.opacity = 0.82;
        if (sp) sp.visible = true;
      } else {
        m.color.copy(offCol);
        m.emissiveIntensity = 0;
        gm.opacity = 0;
        if (sp) sp.visible = false;
      }
    }
  });

  return (
    <group>
      {/* cincin PCB hitam + sablon D0..D11 */}
      <mesh geometry={ringGeo} material={pcbMat} position={[0, MOD.pcbY + MOD.thick, 0]} rotation={[Math.PI / 2, 0, 0]} castShadow receiveShadow />
      <mesh position={[0, TOP + 0.02, 0]} rotation={[-Math.PI / 2, 0, 0]} material={ringTopMat}>
        <ringGeometry args={[10.5, 18.5, 48]} />
      </mesh>
      {/* tab kiri untuk header 3-pin */}
      <Box s={[8, MOD.thick, 10]} p={[-16, MOD.pcbY + MOD.thick / 2, 0]} m={tabMat} />
      <MaleHeader pins={def.pins} />
      {/* 12 LED WS2812B 5050 */}
      {NEO_ANGLES.map((a, i) => {
        const x = Math.cos(a) * 14.5;
        const z = Math.sin(a) * 14.5;
        return (
          <group key={i} position={[x, TOP, z]} rotation={[0, -a, 0]}>
            <Box s={[5, 1.4, 5]} p={[0, 0.7, 0]} m={MAT.white} />
            <Cyl r={1.95} h={0.35} p={[0, 1.5, 0]} m={ledMats[i]} cast={false} seg={16} />
            <sprite
              ref={(el) => { glowRefs.current[i] = el; }}
              material={glowMats[i]}
              position={[0, 2.2, 0]}
              scale={[8.5, 8.5, 1]}
              visible={false}
              renderOrder={5}
            />
          </group>
        );
      })}
    </group>
  );
}

// ── Keypad Membran 4×4 ──

const KEYPAD_ROWS = [
  ['1', '2', '3', 'A'],
  ['4', '5', '6', 'B'],
  ['7', '8', '9', 'C'],
  ['*', '0', '#', 'D'],
] as const;

export function KeypadModule({ part }: { part: PartInst }) {
  const def = CATALOG.keypad;
  const gl = useThree((s) => s.gl);
  const activeKey = (part.props.activeKey as string) || '';

  const { bodyMats, keyMats } = useMemo(() => {
    const labels: SilkLabel[] = [
      ...(['R1', 'R2', 'R3', 'R4', 'C1', 'C2', 'C3', 'C4'] as const).map((t, i) => ({
        t, x: (i - 3.5) * 2.54, z: 35.8, s: 1.25, rot: -Math.PI / 2, align: 'left' as CanvasTextAlign,
      })),
      { t: '4×4 KEYPAD', x: 22.5, z: 36.8, s: 1.65, align: 'center', a: 0.85 },
    ];
    const bodyTex = pcbTexture('keypad-face', 72, 82, '#1a1d24', labels, (g, S, cx, cz) => {
      g.strokeStyle = 'rgba(242,245,243,0.85)';
      g.lineWidth = 0.16 * S;
      g.strokeRect(cx(-10.5), cz(36.95), 21.0 * S, 3.1 * S);
      drawSilkBox(g, S, cx(0), cz(-4), 66, 66);
    });
    const bodySide = std('#1a1d24', 0.75);
    const bodyTop = new THREE.MeshStandardMaterial({ map: bodyTex, roughness: 0.65 });
    const side = std('#14171d', 0.6);
    const map: Record<string, THREE.Material[]> = {};
    for (const row of KEYPAD_ROWS) {
      for (const k of row) {
        const accent = 'ABCD'.includes(k) ? 'blue' : '*#'.includes(k) ? 'red' : 'dark';
        const top = new THREE.MeshStandardMaterial({ map: keypadKeyTexture(k, accent), roughness: 0.45 });
        map[k] = [side, side, top, side, side, side];
      }
    }
    return { bodyMats: [bodySide, bodySide, bodyTop, bodySide, bodySide, bodySide], keyMats: map };
  }, []);

  useEffect(() => () => {
    bodyMats[0].dispose();
    bodyMats[2].dispose();
    const first = Object.values(keyMats)[0];
    if (first) first[0].dispose();
    for (const mats of Object.values(keyMats)) mats[2].dispose();
  }, [bodyMats, keyMats]);

  return (
    <group>
      {/* badan membran 72 × 4.5 × 82 mm */}
      <Box s={[72, 4.5, 82]} p={[0, 2.25, 0]} m={bodyMats} />
      {/* header 8-pin di sisi bawah */}
      <MaleHeader pins={def.pins} />
      {/* 16 tombol 4×4 */}
      {KEYPAD_ROWS.map((row, r) =>
        row.map((k, c) => {
          const x = (c - 1.5) * 16;
          const z = (r - 1.5) * 16 - 4;
          const down = activeKey === k ? -0.65 : 0;
          return (
            <Box
              key={k}
              s={[13.6, 2.2, 13.6]}
              p={[x, 5.4 + down, z]}
              m={keyMats[k]}
              onPointerOver={(e) => { e.stopPropagation(); setCursor(gl, 'pointer'); }}
              onPointerOut={() => setCursor(gl, 'auto')}
              onPointerDown={(e) => {
                if (e.button !== 0) return;
                e.stopPropagation();
                useLab.getState().setProp(part.id, 'activeKey', k);
              }}
              onPointerUp={(e) => {
                e.stopPropagation();
                useLab.getState().setProp(part.id, 'activeKey', '');
              }}
              onPointerLeave={() => {
                if (useLab.getState().parts[part.id]?.props.activeKey === k) {
                  useLab.getState().setProp(part.id, 'activeKey', '');
                }
              }}
              onClick={(e) => e.stopPropagation()}
            />
          );
        }),
      )}
    </group>
  );
}

// ── Sensor Gerak PIR HC-SR501 ──

export function PirModule({ part }: { part: PartInst }) {
  const def = CATALOG.pir;
  const gl = useThree((s) => s.gl);
  const mats = useMemo(() => {
    const labels: SilkLabel[] = [
      { t: 'VCC', x: -12.4, z: -2.54, s: 1.08 },
      { t: 'OUT', x: -12.4, z: 0, s: 1.08 },
      { t: 'GND', x: -12.4, z: 2.54, s: 1.08 },
      { t: 'SENS', x: -10.5, z: -10.8, s: 0.98, align: 'center' },
      { t: 'TIME', x: -10.5, z: 10.8, s: 0.98, align: 'center' },
      { t: 'PIR', x: -10.5, z: 0, s: 1.15, align: 'center', a: 0.82 },
      { t: 'HC-SR501', x: 3, z: 12.2, s: 1.1, align: 'center', a: 0.85 },
    ];
    const tex = pcbTexture('pir', 34, 28, '#145a32', labels, (g, S, cx, cz) => {
      g.strokeStyle = 'rgba(242,245,243,0.9)';
      g.lineWidth = 0.16 * S;
      g.strokeRect(cx(-16.05), cz(-4.09), 3.1 * S, 8.18 * S);
      drawSilkRing(g, S, cx(3), cz(0), 12.2);
      drawHole(g, S, cx(-14.5), cz(-11.5));
      drawHole(g, S, cx(-14.5), cz(11.5));
    });
    const pcbSide = std('#0e3f23', 0.55);
    const pcbTop = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.5 });
    return {
      pcb: [pcbSide, pcbSide, pcbTop, pcbSide, pcbSide, pcbSide],
      trim: std('#e86f1c', 0.45),
      dome: new THREE.MeshStandardMaterial({
        color: '#f1f4f8',
        emissive: new THREE.Color('#34d399'),
        emissiveIntensity: 0,
        roughness: 0.28,
        transparent: true,
        opacity: 0.9,
        flatShading: true,
      }),
    };
  }, []);

  useEffect(() => () => {
    mats.pcb[0].dispose();
    mats.pcb[2].dispose();
    mats.trim.dispose();
    mats.dome.dispose();
  }, [mats]);

  useFrame((state) => {
    const active = !!live.parts[part.id]?.motion;
    mats.dome.emissiveIntensity = active ? 0.55 + 0.25 * Math.sin(state.clock.elapsedTime * 6) : 0;
  });

  return (
    <group>
      {/* PCB hijau 34×28 */}
      <Box s={[34, MOD.thick, 28]} p={[0, MOD.pcbY + MOD.thick / 2, 0]} m={mats.pcb} />
      <MaleHeader pins={def.pins} />
      {/* 2 trimpot kalibrasi oranye */}
      {[-6.5, 6.5].map((z, i) => (
        <group key={i} position={[-10.5, TOP, z]}>
          <Box s={[5, 3, 5]} p={[0, 1.5, 0]} m={mats.trim} />
          <Cyl r={1.6} h={0.4} p={[0, 3.1, 0]} m={MAT.silver} cast={false} seg={14} />
        </group>
      ))}
      {/* kerah + kubah Fresnel putih (klik untuk toggle gerakan) */}
      <group
        position={[3, TOP, 0]}
        onPointerOver={(e) => { e.stopPropagation(); setCursor(gl, 'pointer'); }}
        onPointerOut={() => setCursor(gl, 'auto')}
        onPointerDown={(e) => e.stopPropagation()}
        onClick={(e) => {
          e.stopPropagation();
          if (e.delta <= 6) useLab.getState().setProp(part.id, 'motion', !part.props.motion);
        }}
      >
        <Cyl r={12} h={2.6} p={[0, 1.3, 0]} m={MAT.white} seg={32} />
        <mesh position={[0, 2.2, 0]} material={mats.dome} castShadow>
          <icosahedronGeometry args={[11.2, 1]} />
        </mesh>
      </group>
    </group>
  );
}

// ── Modul Relay 1-Channel ──

export function RelayModule({ part }: { part: PartInst }) {
  const def = CATALOG.relay;
  const mats = useMemo(() => {
    const labels: SilkLabel[] = [
      { t: 'VCC', x: -18.4, z: -2.54, s: 1.08 },
      { t: 'IN', x: -18.4, z: 0, s: 1.08 },
      { t: 'GND', x: -18.4, z: 2.54, s: 1.08 },
      { t: 'PWR', x: -12.5, z: -10.6, s: 0.98, align: 'center' },
      { t: 'IN', x: -12.5, z: 10.6, s: 0.98, align: 'center' },
      { t: 'RELAY 5V', x: 1.0, z: 10.8, s: 1.15, align: 'center', a: 0.85 },
      { t: 'NO', x: 13.8, z: -5.08, s: 1.08, align: 'right' },
      { t: 'COM', x: 13.8, z: 0, s: 1.08, align: 'right' },
      { t: 'NC', x: 13.8, z: 5.08, s: 1.08, align: 'right' },
    ];
    const tex = pcbTexture('relay', 46, 28, '#0f4c5c', labels, (g, S, cx, cz) => {
      g.strokeStyle = 'rgba(242,245,243,0.9)';
      g.lineWidth = 0.16 * S;
      g.strokeRect(cx(-22.05), cz(-4.09), 3.1 * S, 8.18 * S);
      for (const [x, z] of [[-20.5, -11.5], [20.5, -11.5], [-20.5, 11.5], [20.5, 11.5]]) {
        drawHole(g, S, cx(x), cz(z));
      }
    });
    const pcbSide = std('#0a3540', 0.55);
    const pcbTop = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.5 });
    const cubeSide = std('#1b65c4', 0.35, 0.05);
    const cubeTop = new THREE.MeshStandardMaterial({
      map: labelTexture('songle-relay', ['SONGLE', 'SRD-05VDC-SL-C', '10A 250VAC'], 19, 15, '#1b65c4', '#eef4ff'),
      roughness: 0.35,
      metalness: 0.05,
    });
    return {
      pcb: [pcbSide, pcbSide, pcbTop, pcbSide, pcbSide, pcbSide],
      cube: [cubeSide, cubeSide, cubeTop, cubeSide, cubeSide, cubeSide],
      term: std('#1b8a4b', 0.48),
      pwrLed: pwrLed('#38ff7a'),
      actLed: pwrLed('#ff3a2a'),
    };
  }, []);

  useEffect(() => () => {
    mats.pcb[0].dispose();
    mats.pcb[2].dispose();
    mats.cube[0].dispose();
    mats.cube[2].dispose();
    mats.term.dispose();
    mats.pwrLed.dispose();
    mats.actLed.dispose();
  }, [mats]);

  useFrame(() => {
    const o = live.parts[part.id];
    mats.pwrLed.emissiveIntensity = (o?.pwr ?? 0) * 2.8;
    mats.actLed.emissiveIntensity = (o?.on ?? 0) * 3.2;
  });

  const hdr = def.pins.filter((p) => p.kind === 'header');

  return (
    <group>
      {/* PCB 46×28 */}
      <Box s={[46, MOD.thick, 28]} p={[0, MOD.pcbY + MOD.thick / 2, 0]} m={mats.pcb} />
      <MaleHeader pins={hdr} />
      {/* kubus relay Songle biru */}
      <Box s={[19, 15, 15]} p={[1, TOP + 7.5, 0]} m={mats.cube} />
      {/* optocoupler IC */}
      <Box s={[6, 2.2, 4.5]} p={[-12.5, TOP + 1.1, 0]} m={MAT.chip} />
      {/* terminal sekrup 3-posisi di kanan */}
      <group position={[18.8, TOP, 0]}>
        <Box s={[7.5, 10, 15.5]} p={[0, 5, 0]} m={mats.term} />
        {[-5.08, 0, 5.08].map((z, i) => (
          <group key={i} position={[0, 0, z]}>
            <Cyl r={1.7} h={0.5} p={[0, 10.05, 0]} m={MAT.steel} cast={false} seg={14} />
            <Box s={[2.6, 0.2, 0.5]} p={[0, 10.32, 0]} m={MAT.dark} cast={false} r={[0, 0.6 + i, 0]} />
            <Box s={[0.2, 3.2, 3]} p={[3.76, 4.4, 0]} m={MAT.dark} cast={false} />
          </group>
        ))}
      </group>
      {/* LED daya (hijau) & LED aktif (merah) */}
      <Box s={[1.6, 0.6, 0.9]} p={[-12.5, TOP + 0.3, -8.5]} m={mats.pwrLed} cast={false} />
      <Box s={[1.6, 0.6, 0.9]} p={[-12.5, TOP + 0.3, 8.5]} m={mats.actLed} cast={false} />
    </group>
  );
}

// ── Sensor Garis IR (TCRT5000) ──

export function IrModule({ part }: { part: PartInst }) {
  const gl = useThree((s) => s.gl);
  const mats = useMemo(() => ({
    trim: std('#1e5fd1', 0.4),
    rx: std('#16386b', 0.25),
    led: pwrLed('#38ff7a'),
  }), []);

  useEffect(() => () => {
    mats.trim.dispose();
    mats.rx.dispose();
    mats.led.dispose();
  }, [mats]);

  useFrame(() => {
    mats.led.emissiveIntensity = live.parts[part.id]?.line ? 3.0 : 0;
  });

  return (
    <ModuleBoard
      type="ir"
      base={BLUE_PCB}
      title="IR LINE"
      draw={(g, S, cx, cz) => {
        drawSilkBox(g, S, cx(9.5), cz(0), 8.2, 11.2);
        drawSilkBox(g, S, cx(0), cz(0), 6.8, 6.8);
      }}
    >
      {/* blok optik TCRT5000 (klik untuk toggle garis) */}
      <group
        position={[9.5, TOP, 0]}
        onPointerOver={(e) => { e.stopPropagation(); setCursor(gl, 'pointer'); }}
        onPointerOut={() => setCursor(gl, 'auto')}
        onPointerDown={(e) => e.stopPropagation()}
        onClick={(e) => {
          e.stopPropagation();
          if (e.delta <= 5) useLab.getState().setProp(part.id, 'onLine', !part.props.onLine);
        }}
      >
        <Box s={[7.5, 5.2, 10.5]} p={[0, 2.6, 0]} m={MAT.plastic} />
        <Cyl r={1.8} h={1.2} axis="x" p={[3.8, 2.8, -2.4]} m={MAT.dark} cast={false} seg={18} />
        <Cyl r={1.8} h={1.2} axis="x" p={[3.8, 2.8, 2.4]} m={mats.rx} cast={false} seg={18} />
      </group>
      {/* trimpot biru + IC komparator + LED status */}
      <Box s={[6.2, 4.6, 6.2]} p={[0, TOP + 2.3, 0]} m={mats.trim} />
      <Cyl r={1.5} h={0.45} p={[0, TOP + 4.75, 0]} m={MAT.gold} cast={false} />
      <Box s={[0.4, 0.3, 2.4]} p={[0, TOP + 5.05, 0]} m={MAT.dark} cast={false} />
      <Box s={[4.0, 1.5, 5.0]} p={[-6.2, TOP + 0.75, 0]} m={MAT.chip} />
      <Box s={[1.6, 0.6, 0.9]} p={[-6.2, TOP + 0.3, -5.2]} m={mats.led} cast={false} />
    </ModuleBoard>
  );
}

// ── Joystick Analog 2-Sumbu (KY-023) ──

export function JoystickModule({ part }: { part: PartInst }) {
  const id = part.id;
  const stick = useRef<THREE.Group>(null!);
  const mats = useMemo(() => ({
    pot: std('#1e7a48', 0.5),
    cap: std('#1c1e24', 0.62),
  }), []);

  useEffect(() => () => {
    mats.pot.dispose();
    mats.cap.dispose();
  }, [mats]);

  const grab = useGrab({
    cursor: 'grab',
    move: (_e, dx, dy) => {
      const vx = Math.max(-1, Math.min(1, dx / 45));
      const vy = Math.max(-1, Math.min(1, -dy / 45));
      const s = useLab.getState();
      s.setProp(id, 'x', Math.round(vx * 100) / 100);
      s.setProp(id, 'y', Math.round(vy * 100) / 100);
    },
    end: (e, moved) => {
      const s = useLab.getState();
      const p = s.parts[id];
      if (!p) return;
      if (!moved) {
        s.setProp(id, 'sw', !p.props.sw);
      } else if (!e?.shiftKey) {
        s.setProp(id, 'x', 0);
        s.setProp(id, 'y', 0);
      }
    },
  });

  useFrame((_, dt) => {
    const o = live.parts[id];
    const x = Number(o?.x ?? part.props.x ?? 0);
    const y = Number(o?.y ?? part.props.y ?? 0);
    const sw = Boolean(o?.sw ?? part.props.sw);
    const k = Math.min(1, dt * 18);
    stick.current.rotation.z += (-x * 0.42 - stick.current.rotation.z) * k;
    stick.current.rotation.x += (y * 0.42 - stick.current.rotation.x) * k;
    const targetY = TOP + 8.5 + (sw ? -1.0 : 0);
    stick.current.position.y += (targetY - stick.current.position.y) * k;
  });

  return (
    <ModuleBoard
      type="joystick"
      base={BLACK_PCB}
      title="KY-023"
      draw={(g, S, cx, cz) => {
        drawSilkBox(g, S, cx(3), cz(0), 17, 17);
      }}
    >
      {/* rumah gimbal logam + 2 potensiometer sisi */}
      <Box s={[16, 10, 16]} p={[3, TOP + 5, 0]} m={MAT.steel} />
      <Box s={[2.5, 7, 10]} p={[12.2, TOP + 3.5, 0]} m={mats.pot} />
      <Box s={[10, 7, 2.5]} p={[3, TOP + 3.5, 9.2]} m={mats.pot} />
      {/* batang & kubah thumbstick yang dapat digerakkan */}
      <group ref={stick} position={[3, TOP + 8.5, 0]} {...grab}>
        <Cyl r={2.2} h={6.5} p={[0, 3.25, 0]} m={MAT.plastic} seg={20} />
        <Cyl r={10.5} r2={8.5} h={4.5} p={[0, 8.2, 0]} m={mats.cap} seg={32} />
        <Cyl r={9.6} h={1.0} p={[0, 10.6, 0]} m={mats.cap} seg={32} cast={false} />
      </group>
    </ModuleBoard>
  );
}

// ── Pot Bunga + Sensor Kelembapan Tanah ──

const DRY_SOIL = new THREE.Color('#8a684a');
const WET_SOIL = new THREE.Color('#2b1a10');
const PETAL_ANGLES = Array.from({ length: 6 }, (_, i) => (i / 6) * Math.PI * 2);
const LEAF_CONFIGS: [number, number, number, number][] = [
  [0.2, 5.0, 0.42, 1.0],
  [2.3, 6.2, 0.38, 0.92],
  [4.4, 7.6, 0.44, 0.95],
  [1.1, 10.2, 0.36, 0.82],
  [3.3, 11.4, 0.40, 0.85],
  [5.3, 12.6, 0.34, 0.75],
];

let potLatheGeo: THREE.LatheGeometry | null = null;
function potGeometry(): THREE.LatheGeometry {
  if (potLatheGeo) return potLatheGeo;
  const pts = [
    new THREE.Vector2(0, 0),
    new THREE.Vector2(12.2, 0),
    new THREE.Vector2(13.0, 1.4),
    new THREE.Vector2(12.3, 2.2),
    new THREE.Vector2(16.8, 20.4),
    new THREE.Vector2(18.8, 21.0),
    new THREE.Vector2(19.0, 25.4),
    new THREE.Vector2(17.1, 25.8),
    new THREE.Vector2(16.5, 21.4),
    new THREE.Vector2(0, 21.4),
  ];
  potLatheGeo = new THREE.LatheGeometry(pts, 36);
  return potLatheGeo;
}

export function SoilPotModule({ part }: { part: PartInst }) {
  const def = CATALOG.soil;
  const plant = useRef<THREE.Group>(null!);
  const probeWireGeo = useMemo(() => {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(7.5, 31.8, -0.5),
      new THREE.Vector3(7.0, 33.5, -8.5),
      new THREE.Vector3(3.2, 16.0, -14.5),
      new THREE.Vector3(0, MOD.top + 0.8, -14.2),
    ]);
    return new THREE.TubeGeometry(curve, 20, 0.55, 8, false);
  }, []);

  const mats = useMemo(() => {
    const labels: SilkLabel[] = [
      { t: 'VCC', x: -2.54, z: -0.2, s: 1.0, rot: -Math.PI / 2, align: 'right' },
      { t: 'AO', x: 0, z: -0.2, s: 1.0, rot: -Math.PI / 2, align: 'right' },
      { t: 'GND', x: 2.54, z: -0.2, s: 1.0, rot: -Math.PI / 2, align: 'right' },
      { t: 'SOIL', x: 0, z: 3.6, s: 1.15, align: 'center', a: 0.85 },
    ];
    const tex = pcbTexture('soil', 14, 10, BLUE_PCB, labels, (g, S, cx, cz) => {
      g.strokeStyle = 'rgba(242,245,243,0.9)';
      g.lineWidth = 0.16 * S;
      g.strokeRect(cx(-4.09), cz(-4.05), 8.18 * S, 3.1 * S);
    });
    const pcbSide = std('#0d2f6b', 0.55);
    const pcbTop = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.5 });
    return {
      pcb: [pcbSide, pcbSide, pcbTop, pcbSide, pcbSide, pcbSide],
      probePcb: std('#12408f', 0.45),
      trim: std('#2462b8', 0.45),
      wire: std('#22262c', 0.6),
      terracotta: std('#c86d48', 0.76),
      soil: new THREE.MeshStandardMaterial({ color: '#8a684a', roughness: 0.96 }),
      clod: new THREE.MeshStandardMaterial({ color: '#6b4d35', roughness: 0.98 }),
      stem: std('#2c7d42', 0.6),
      leaf: std('#3aa155', 0.52),
      leafLight: std('#52bd69', 0.5),
      petal: std('#ff5c82', 0.42),
      center: std('#f5b82e', 0.48),
      pwrLed: new THREE.MeshStandardMaterial({
        color: '#203828', emissive: '#38ff7a', emissiveIntensity: 0, roughness: 0.3,
      }),
    };
  }, []);

  useEffect(() => () => {
    probeWireGeo.dispose();
    mats.pcb[0].dispose();
    mats.pcb[2].dispose();
    mats.probePcb.dispose();
    mats.trim.dispose();
    mats.wire.dispose();
    mats.terracotta.dispose();
    mats.soil.dispose();
    mats.clod.dispose();
    mats.stem.dispose();
    mats.leaf.dispose();
    mats.leafLight.dispose();
    mats.petal.dispose();
    mats.center.dispose();
    mats.pwrLed.dispose();
  }, [probeWireGeo, mats]);

  useFrame((_, dt) => {
    const o = live.parts[part.id];
    const raw = Number(o?.moisture ?? part.props.moisture ?? 25);
    const m = Math.max(0, Math.min(100, raw)) / 100;
    mats.soil.color.copy(DRY_SOIL).lerp(WET_SOIL, m);
    mats.soil.roughness = 0.96 - m * 0.64;
    mats.clod.color.copy(mats.soil.color).multiplyScalar(0.84);
    mats.pwrLed.emissiveIntensity = (o?.on ?? 0) > 0 ? 2.4 : 0;
    const targetDroop = m < 0.35 ? (0.35 - m) * 0.95 : 0;
    plant.current.rotation.x += (targetDroop - plant.current.rotation.x) * Math.min(1, dt * 8);
  });

  return (
    <group>
      {/* PCB komparator YL-69 di sisi depan + header 3-pin */}
      <Box s={[14, MOD.thick, 10]} p={[0, MOD.pcbY + MOD.thick / 2, -18]} m={mats.pcb} />
      <Box s={[3.2, 2.2, 3.2]} p={[4.2, TOP + 1.1, -16.8]} m={mats.trim} cast={false} />
      <Cyl r={1.0} h={0.3} p={[4.2, TOP + 2.3, -16.8]} m={MAT.gold} cast={false} seg={12} />
      <Box s={[2.6, 0.8, 2.6]} p={[-4.2, TOP + 0.4, -16.5]} m={MAT.chip} cast={false} />
      <Box s={[1.1, 0.5, 0.7]} p={[-4.5, TOP + 0.25, -14.5]} m={mats.pwrLed} cast={false} />
      <MaleHeader pins={def.pins} />

      {/* kabel penghubung dari PCB ke probe di pot */}
      <mesh geometry={probeWireGeo} material={mats.wire} castShadow />

      {/* pot terakota berongga (LatheGeometry) */}
      <mesh geometry={potGeometry()} material={mats.terracotta} position={[0, 0, 4]} castShadow receiveShadow />

      {/* tanah dinamis terlihat jelas di dalam bibir pot */}
      <Cyl r={16.7} h={1.8} p={[0, 22.1, 4]} m={mats.soil} seg={32} cast={false} />
      <mesh position={[0, 22.8, 4]} scale={[16.4, 1.8, 16.4]} material={mats.soil} receiveShadow>
        <sphereGeometry args={[1, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2]} />
      </mesh>
      {[[-6, 2], [4, 9], [-8, 10], [8, 7], [1, -3], [-3, 12]].map(([cx, cz], i) => (
        <mesh key={i} position={[cx, 23.4, 4 + cz]} scale={[1.4 + (i % 2) * 0.5, 0.65, 1.2]} material={mats.clod}>
          <dodecahedronGeometry args={[1, 0]} />
        </mesh>
      ))}

      {/* garpu probe sensor kelembapan tanah YL-69 tertancap ke tanah */}
      <group position={[7.5, 24.0, -0.5]} rotation={[0.08, -0.35, -0.06]}>
        <Box s={[8.4, 5.2, 1.2]} p={[0, 5.2, 0]} m={mats.probePcb} />
        <Box s={[2.4, 2.0, 2.0]} p={[0, 7.2, 0]} m={MAT.plastic} />
        <Box s={[1.8, 8.5, 0.9]} p={[-2.2, -0.5, 0]} m={MAT.gold} />
        <Box s={[1.8, 8.5, 0.9]} p={[2.2, -0.5, 0]} m={MAT.gold} />
      </group>

      {/* tanaman & bunga berlapis (layu saat kering, tegak saat lembab) */}
      <group ref={plant} position={[-1.8, 23.2, 4.8]}>
        <Cyl r={1.0} r2={1.3} h={17.5} p={[0, 8.75, 0]} m={mats.stem} seg={14} />
        {LEAF_CONFIGS.map(([ang, y, pitch, sc], i) => (
          <group key={i} position={[0, y, 0]} rotation={[0, ang, 0]}>
            <mesh
              position={[3.6 * sc, 0.9, 0]}
              rotation={[0, 0, pitch]}
              scale={[4.4 * sc, 0.48, 2.2 * sc]}
              material={i % 2 === 0 ? mats.leaf : mats.leafLight}
              castShadow
            >
              <sphereGeometry args={[1, 14, 10]} />
            </mesh>
          </group>
        ))}
        {/* kelopak & mahkota bunga */}
        <group position={[0, 17.6, 0]} rotation={[0.28, 0.2, 0]}>
          <Cyl r={1.8} r2={0.9} h={2.0} p={[0, -0.9, 0]} m={mats.stem} seg={14} />
          <mesh position={[0, 0.65, 0]} scale={[2.3, 1.25, 2.3]} material={mats.center} castShadow>
            <sphereGeometry args={[1, 16, 12]} />
          </mesh>
          {PETAL_ANGLES.map((a, i) => (
            <mesh
              key={i}
              position={[Math.cos(a) * 3.4, 0.35, Math.sin(a) * 3.4]}
              rotation={[Math.sin(a) * 0.25, -a, -Math.cos(a) * 0.25]}
              scale={[2.5, 0.65, 2.0]}
              material={mats.petal}
              castShadow
            >
              <sphereGeometry args={[1, 14, 10]} />
            </mesh>
          ))}
        </group>
      </group>
    </group>
  );
}

// ── Pompa Air Mini 5V (DC Micro Submersible Pump) ──

export function PumpModule({ part }: { part: PartInst }) {
  const def = CATALOG.pump;
  const motor = useRef<THREE.Group>(null!);
  const drops = useRef<(THREE.Mesh | null)[]>([]);
  const streamRef = useRef<THREE.Mesh>(null!);

  const hoseGeo = useMemo(() => {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(6.5, 19.5, 0),
      new THREE.Vector3(6.5, 25.5, -2.5),
      new THREE.Vector3(6.5, 28.5, -9.5),
      new THREE.Vector3(6.5, 25.5, -15.5),
    ]);
    return new THREE.TubeGeometry(curve, 24, 1.85, 12, false);
  }, []);

  const mats = useMemo(() => {
    const labels: SilkLabel[] = [
      { t: '+', x: 1.8, z: -1.27, s: 1.3 },
      { t: '−', x: 1.8, z: 1.27, s: 1.3 },
      { t: 'PUMP 5V', x: 0, z: 5.0, s: 0.95, align: 'center', a: 0.85 },
    ];
    const tex = pcbTexture('pump', 10, 14, '#0f4c5c', labels, (g, S, cx, cz) => {
      g.strokeStyle = 'rgba(242,245,243,0.9)';
      g.lineWidth = 0.16 * S;
      g.strokeRect(cx(-4.05), cz(-2.8), 3.1 * S, 5.6 * S);
    });
    const pcbSide = std('#0a3540', 0.55);
    const pcbTop = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.5 });
    return {
      pcb: [pcbSide, pcbSide, pcbTop, pcbSide, pcbSide, pcbSide],
      body: std('#f0f2f5', 0.38),
      blueCap: std('#1e6bd6', 0.35),
      rubber: std('#24272d', 0.85),
      hose: new THREE.MeshStandardMaterial({
        color: '#bae6fd', transparent: true, opacity: 0.52, roughness: 0.12, depthWrite: false,
      }),
      drop: new THREE.MeshStandardMaterial({
        color: '#38bdf8', emissive: new THREE.Color('#0284c7'), emissiveIntensity: 0.6, transparent: true, opacity: 0.9, roughness: 0.1,
      }),
      led: new THREE.MeshStandardMaterial({
        color: '#1b3544', emissive: '#38bdf8', emissiveIntensity: 0, roughness: 0.25,
      }),
    };
  }, []);

  useEffect(() => () => {
    hoseGeo.dispose();
    mats.pcb[0].dispose();
    mats.pcb[2].dispose();
    mats.body.dispose();
    mats.blueCap.dispose();
    mats.rubber.dispose();
    mats.hose.dispose();
    mats.drop.dispose();
    mats.led.dispose();
  }, [hoseGeo, mats]);

  useFrame((state) => {
    const on = (live.parts[part.id]?.on ?? 0) > 0;
    const t = state.clock.elapsedTime;
    mats.led.emissiveIntensity = on ? 3.2 : 0;
    if (motor.current) {
      motor.current.position.y = on ? 10.5 + Math.sin(t * 95) * 0.1 : 10.5;
    }
    if (streamRef.current) {
      streamRef.current.visible = on;
    }
    for (let i = 0; i < 6; i++) {
      const m = drops.current[i];
      if (!m) continue;
      m.visible = on;
      if (!on) continue;
      const k = (t * 2.4 + i / 6) % 1;
      const z = -15.5 - k * 14;
      const y = 25.5 - k * 4 - k * k * 18;
      const x = 6.5 + Math.sin(i * 2.1) * (0.4 + k * 1.6);
      m.position.set(x, Math.max(1.2, y), z);
      m.scale.set(0.85, 1.25 - k * 0.35, 0.85);
    }
  });

  return (
    <group>
      {/* tab PCB kiri + header 2-pin + LED status pompa */}
      <Box s={[10, MOD.thick, 14]} p={[-14, MOD.pcbY + MOD.thick / 2, 0]} m={mats.pcb} />
      <Box s={[1.4, 0.6, 1.0]} p={[-11.5, TOP + 0.3, -4.6]} m={mats.led} cast={false} />
      <MaleHeader pins={def.pins} />

      {/* dudukan karet pompa */}
      <Box s={[16, 1.8, 12]} p={[4, 0.9, 0]} m={mats.rubber} />

      {/* badan pompa mikro DC horizontal (gaya pompa akuarium/Arduino 5V) */}
      <group ref={motor} position={[4, 10.5, 0]}>
        <Cyl r={8.6} h={19} axis="x" p={[-1.5, 0, 0]} m={mats.body} seg={32} />
        {/* tutup ruang impeler depan + kisi saluran masuk */}
        <Cyl r={8.9} h={4.5} axis="x" p={[8.5, 0, 0]} m={mats.blueCap} seg={32} />
        <Cyl r={4.2} h={0.6} axis="x" p={[10.8, 0, 0]} m={mats.rubber} seg={20} cast={false} />
        {[-2.2, 0, 2.2].map((dz) => (
          <Box key={dz} s={[0.8, 6.2, 0.7]} p={[11.0, 0, dz]} m={mats.blueCap} cast={false} />
        ))}
        {/* nosel keluaran air di atas ruang impeler */}
        <Cyl r={2.6} h={7.5} p={[2.5, 9.5, 0]} m={mats.body} seg={20} />
        <Cyl r={3.1} h={1.2} p={[2.5, 11.8, 0]} m={mats.blueCap} seg={20} cast={false} />
      </group>

      {/* selang silikon bening mengarah ke depan (-Z) */}
      <mesh geometry={hoseGeo} material={mats.hose} />
      {/* aliran air & tetesan animasi saat pompa menyala */}
      <mesh ref={streamRef} position={[6.5, 22.8, -17.2]} rotation={[0.55, 0, 0]} material={mats.drop} visible={false}>
        <cylinderGeometry args={[0.9, 1.25, 5.5, 10]} />
      </mesh>
      {[0, 1, 2, 3, 4, 5].map((i) => (
        <mesh
          key={i}
          ref={(el) => { drops.current[i] = el; }}
          material={mats.drop}
          position={[6.5, 25.5, -15.5]}
          visible={false}
        >
          <sphereGeometry args={[1.15, 10, 10]} />
        </mesh>
      ))}
    </group>
  );
}

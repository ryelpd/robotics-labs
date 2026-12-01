// Satu komponen di meja: posisi/putaran, seret, pilih, pin yang bisa diklik.
import { memo, useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import { Html, Line } from '@react-three/drei';
import { CATALOG, pinKey, type PartDef, type PinDef } from '../lab/catalog';
import { pinWorld } from '../lab/geometry';
import { pinOf, useLab, type PartInst } from '../lab/store';
import { HIT, setCursor, useGrab, useHtmlPortal } from './kit';
import { DhtModule, BuzzerModule, ButtonModule, IrModule, JoystickModule, KeypadModule, LdrModule, LedModule, NeopixelModule, PirModule, PotModule, PumpModule, RelayModule, RgbModule, SoilPotModule } from './parts/Modules';
import { Breadboard } from './parts/Breadboard';
import { LcdModule, OledModule, Seg7Module } from './parts/Displays';
import { Battery, L298N, Motor, Servo, Ultrasonic } from './parts/Robot';
import { Esp32 } from './parts/Esp32';
import { CapacitorPart, CellPackPart, DiodePart, LampPart, LdrBarePart, LedBarePart, MultimeterPart, PushBtnPart, ResistorPart, SwitchPart } from './parts/Dasar';
import { Hx711Module, Mq2Module, RainModule, RfidModule, Sr595Module, StepperModule, TouchpadModule } from './parts/Extras';
import { Uno } from './parts/Uno';
import { FreefallModule, OptbenchModule, PendulumModule, PhotogateModule } from './parts/LabApparatus';
import { MicModule, PhModule, PulseModule, RtcModule, SolarModule, TdsModule } from './parts/Sekolah';

const PLANE = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const TMP = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);

function Model({ part }: { part: PartInst }) {
  switch (part.type) {
    case 'uno': return <Uno />;
    case 'esp32': return <Esp32 />;
    case 'breadboard': return <Breadboard part={part} />;
    case 'led': return <LedModule part={part} />;
    case 'rgb': return <RgbModule part={part} />;
    case 'buzzer': return <BuzzerModule part={part} />;
    case 'lcd': return <LcdModule part={part} />;
    case 'oled': return <OledModule part={part} />;
    case 'seg7': return <Seg7Module part={part} />;
    case 'neopixel': return <NeopixelModule part={part} />;
    case 'keypad': return <KeypadModule part={part} />;
    case 'pir': return <PirModule part={part} />;
    case 'relay': return <RelayModule part={part} />;
    case 'ir': return <IrModule part={part} />;
    case 'joystick': return <JoystickModule part={part} />;
    case 'soil': return <SoilPotModule part={part} />;
    case 'pump': return <PumpModule part={part} />;
    case 'button': return <ButtonModule part={part} />;
    case 'pot': return <PotModule part={part} />;
    case 'ldr': return <LdrModule part={part} />;
    case 'dht': return <DhtModule part={part} />;
    case 'ultrasonic': return <Ultrasonic part={part} />;
    case 'servo': return <Servo part={part} />;
    case 'motor': return <Motor part={part} />;
    case 'l298n': return <L298N part={part} />;
    case 'battery': return <Battery />;
    case 'mq2': return <Mq2Module part={part} />;
    case 'rain': return <RainModule part={part} />;
    case 'rfid': return <RfidModule part={part} />;
    case 'hx711': return <Hx711Module part={part} />;
    case 'stepper': return <StepperModule part={part} />;
    case 'touchpad': return <TouchpadModule part={part} />;
    case 'sr595': return <Sr595Module part={part} />;
    case 'resistor': return <ResistorPart part={part} />;
    case 'ledbare': return <LedBarePart part={part} />;
    case 'lamp': return <LampPart part={part} />;
    case 'switch': return <SwitchPart part={part} />;
    case 'pushbtn': return <PushBtnPart part={part} />;
    case 'cellpack': return <CellPackPart part={part} />;
    case 'capacitor': return <CapacitorPart part={part} />;
    case 'diode': return <DiodePart />;
    case 'ldrbare': return <LdrBarePart />;
    case 'multimeter': return <MultimeterPart part={part} />;
    case 'photogate': return <PhotogateModule part={part} />;
    case 'freefall': return <FreefallModule part={part} />;
    case 'pendulum': return <PendulumModule part={part} />;
    case 'optbench': return <OptbenchModule part={part} />;
    case 'pulse': return <PulseModule part={part} />;
    case 'ph': return <PhModule part={part} />;
    case 'tds': return <TdsModule part={part} />;
    case 'solar': return <SolarModule part={part} />;
    case 'rtc': return <RtcModule part={part} />;
    case 'mic': return <MicModule part={part} />;
  }
}

type PinMode = '' | 'pending' | 'hover' | 'guide' | 'flash';
const MODE_COLOR: Record<Exclude<PinMode, ''>, string> = {
  pending: '#3be07f',
  hover: '#ffffff',
  guide: '#ffb020',
  flash: '#ffb020',
};

function PinMarker({ mode }: { mode: Exclude<PinMode, ''> }) {
  const ring = useRef<THREE.Mesh>(null!);
  const mat = useMemo(
    () => new THREE.MeshBasicMaterial({ color: MODE_COLOR[mode], transparent: true, opacity: 0.95, depthTest: false, toneMapped: false }),
    [mode],
  );
  useEffect(() => () => mat.dispose(), [mat]);
  useFrame((st) => {
    const pulse = mode === 'hover' ? 1 : 1 + 0.22 * (0.5 + 0.5 * Math.sin(st.clock.elapsedTime * 6.5));
    ring.current.scale.setScalar(pulse);
    mat.opacity = mode === 'hover' ? 0.9 : 0.65 + 0.35 * Math.sin(st.clock.elapsedTime * 6.5) ** 2;
  });
  return (
    <mesh ref={ring} material={mat} rotation={[Math.PI / 2, 0, 0]} position={[0, 0.8, 0]} renderOrder={20}>
      <torusGeometry args={[2.45, 0.34, 8, 28]} />
    </mesh>
  );
}

const PinHit = memo(function PinHit({ partId, pin }: { partId: string; pin: PinDef }) {
  const key = pinKey(partId, pin.id);
  const gl = useThree((s) => s.gl);
  const mode = useLab((s): PinMode =>
    s.pending === key ? 'pending' : s.hover === key ? 'hover' : s.guide.includes(key) ? 'guide' : s.flash.includes(key) ? 'flash' : '',
  );
  const quat = useMemo(
    () => new THREE.Quaternion().setFromUnitVectors(UP, new THREE.Vector3(...pin.dir).normalize()),
    [pin],
  );
  const ev = useMemo(
    () => ({
      onPointerOver: (e: ThreeEvent<PointerEvent>) => {
        e.stopPropagation();
        useLab.getState().setHover(key);
        setCursor(gl, 'pointer');
      },
      onPointerOut: () => {
        const s = useLab.getState();
        if (s.hover === key) s.setHover(null);
        setCursor(gl, 'auto');
      },
      onPointerDown: (e: ThreeEvent<PointerEvent>) => e.stopPropagation(),
      onClick: (e: ThreeEvent<MouseEvent>) => {
        e.stopPropagation();
        if (e.delta > 6) return;
        useLab.getState().clickPin(key);
      },
    }),
    [key, gl],
  );
  return (
    <group position={[pin.x, pin.y, pin.z]}>
      <group quaternion={quat}>
        <mesh material={HIT} position={[0, pin.kind === 'screw' ? 1 : 2.6, 0]} {...ev}>
          <boxGeometry args={pin.kind === 'screw' ? [4.6, 8, 4.2] : [2.5, 9, 2.5]} />
        </mesh>
        {mode && <PinMarker mode={mode} />}
      </group>
    </group>
  );
});

// ── label pin: empat slot HTML yang selalu terpasang (tanpa bongkar-pasang root) ──
type Slot = 'g0' | 'g1' | 'pending' | 'hover';
type LabS = ReturnType<typeof useLab.getState>;

function slotKey(s: LabS, slot: Slot): string | null {
  if (slot === 'pending') return s.pending;
  if (slot === 'hover') return s.hover && s.hover !== s.pending ? s.hover : null;
  const i = slot === 'g0' ? 0 : 1;
  const k = s.guide[i] ?? s.flash[i] ?? null;
  return k && k !== s.pending && k !== s.hover ? k : null;
}

function TagSlot({ slot }: { slot: Slot }) {
  const key = useLab((s) => slotKey(s, slot));
  const pin = useLab((s) => (key ? pinOf(s.parts, key)?.pin : undefined));
  const grp = useRef<THREE.Group>(null!);
  const portal = useHtmlPortal();
  const place = () => {
    if (!key) return;
    const r = pinOf(useLab.getState().parts, key);
    if (!r) return;
    const w = pinWorld(r.part, r.pin);
    grp.current.position.set(w.p[0] + w.d[0] * 9, w.p[1] + (w.d[1] > 0.5 ? 17 : 13), w.p[2] + w.d[2] * 9);
  };
  useLayoutEffect(place);
  useFrame(place);
  const mode = slot === 'pending' ? 'pending' : slot === 'hover' ? 'hover' : 'guide';
  return (
    <group ref={grp}>
      <Html portal={portal} center zIndexRange={[30, 10]} style={{ pointerEvents: 'none', display: key && pin ? 'block' : 'none' }}>
        <div className={`tag tag-${mode}`}>
          <b>{pin?.label}</b>
          {mode === 'hover' && <span>{pin?.desc}</span>}
        </div>
      </Html>
    </group>
  );
}

export function PinTags() {
  return (
    <>
      <TagSlot slot="g0" />
      <TagSlot slot="g1" />
      <TagSlot slot="pending" />
      <TagSlot slot="hover" />
    </>
  );
}

function SelectionFrame({ def }: { def: PartDef }) {
  const pts = useMemo(() => {
    const [w, d] = def.size;
    const ox = def.offset?.[0] ?? 0;
    const oz = def.offset?.[1] ?? 0;
    const hw = w / 2 + 4;
    const hd = d / 2 + 4;
    return [
      [ox - hw, 0.5, oz - hd], [ox + hw, 0.5, oz - hd], [ox + hw, 0.5, oz + hd], [ox - hw, 0.5, oz + hd], [ox - hw, 0.5, oz - hd],
    ] as [number, number, number][];
  }, [def]);
  return <Line points={pts} color="#ff7a1a" lineWidth={1.6} dashed dashSize={5} gapSize={3} toneMapped={false} />;
}

export const PartView = memo(function PartView({ id }: { id: string }) {
  const part = useLab((s) => s.parts[id]);
  const selected = useLab((s) => s.sel?.kind === 'part' && s.sel.id === id);
  const off = useRef({ x: 0, z: 0 });
  const grab = useGrab({
    cursor: 'grab',
    start: (e) => {
      const p = useLab.getState().parts[id];
      const hit = e.ray.intersectPlane(PLANE, TMP);
      if (p && hit) off.current = { x: hit.x - p.x, z: hit.z - p.z };
    },
    move: (e) => {
      const hit = e.ray.intersectPlane(PLANE, TMP);
      if (hit) useLab.getState().movePart(id, hit.x - off.current.x, hit.z - off.current.z);
    },
    end: (_e, moved) => {
      if (!moved) useLab.getState().select({ kind: 'part', id });
    },
  });
  if (!part) return null;
  const def = CATALOG[part.type];
  return (
    <group position={[part.x, 0, part.z]} rotation={[0, (part.rot * Math.PI) / 180, 0]}>
      <group {...grab}>
        <Model part={part} />
      </group>
      {def.pins.map((pin) => (
        <PinHit key={pin.id} partId={id} pin={pin} />
      ))}
      {selected && <SelectionFrame def={def} />}
    </group>
  );
});

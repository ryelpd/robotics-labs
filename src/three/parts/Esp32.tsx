// ESP32 DevKit V1 (30-pin) — model prosedural (mm). Koordinat PCB: asal kiri-bawah, Micro-USB di kiri.
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import { RoundedBox } from '@react-three/drei';
import { ESP32 } from '../../lab/catalog';
import { BENCH, rotXZ } from '../../lab/geometry';
import { useLab, type PartInst } from '../../lab/store';
import { live } from '../../sim/sim';
import { Box, Cyl, MAT, makeGlowMaterial, setCursor, std, type V3 } from '../kit';
import { esp32Texture, espShieldTexture } from '../textures';

const T = ESP32.top;
const P = (px: number, py: number, y: number): V3 => [ESP32.x(px), y, ESP32.z(py)];

const ledBody = (color: string) =>
  new THREE.MeshStandardMaterial({ color: '#e7e2cf', roughness: 0.35, emissive: color, emissiveIntensity: 0 });

const PIN_XS = Array.from({ length: 15 }, (_, i) => 4.2 + i * 2.54);

const ANTENNA_SEGMENTS: { px: number; py: number; w: number; d: number }[] = [
  { px: 51.8, py: 7.0, w: 4.4, d: 0.55 },
  { px: 53.8, py: 8.4, w: 0.55, d: 3.35 },
  { px: 52.05, py: 9.8, w: 4.05, d: 0.55 },
  { px: 50.3, py: 11.2, w: 0.55, d: 3.35 },
  { px: 52.05, py: 12.6, w: 4.05, d: 0.55 },
  { px: 53.8, py: 14.0, w: 0.55, d: 3.35 },
  { px: 52.05, py: 15.4, w: 4.05, d: 0.55 },
  { px: 50.3, py: 16.8, w: 0.55, d: 3.35 },
  { px: 52.05, py: 18.2, w: 4.05, d: 0.55 },
  { px: 53.8, py: 19.6, w: 0.55, d: 3.35 },
  { px: 51.8, py: 21.0, w: 4.4, d: 0.55 },
];

export function Esp32() {
  const mats = useMemo(() => {
    const side = std('#101319', 0.65);
    const top = new THREE.MeshStandardMaterial({ map: esp32Texture(), roughness: 0.5, metalness: 0.06 });
    const shieldTop = new THREE.MeshStandardMaterial({ map: espShieldTexture(), roughness: 0.32, metalness: 0.85 });
    const modSide = std('#14171e', 0.6);
    return {
      pcb: [side, side, top, side, side, side],
      shield: [MAT.silver, MAT.silver, shieldTop, MAT.silver, MAT.silver, MAT.silver],
      modSide,
      foot: std('#cfcfc8', 0.4, 0, { transparent: true, opacity: 0.55 }),
      pwrMat: ledBody('#ff3b30'),
      pwrGlow: makeGlowMaterial('#ff3b30'),
      ledMat: ledBody('#2b9bff'),
      ledGlow: makeGlowMaterial('#2b9bff'),
      wifiMat: ledBody('#38bdf8'),
      wifiGlow: makeGlowMaterial('#38bdf8'),
    };
  }, []);

  useEffect(() => () => {
    mats.pcb[0].dispose();
    mats.pcb[2].dispose();
    mats.shield[2].dispose();
    mats.modSide.dispose();
    mats.foot.dispose();
    mats.pwrMat.dispose();
    mats.pwrGlow.dispose();
    mats.ledMat.dispose();
    mats.ledGlow.dispose();
    mats.wifiMat.dispose();
    mats.wifiGlow.dispose();
  }, [mats]);

  const pwrSprite = useRef<THREE.Sprite>(null!);
  const ledSprite = useRef<THREE.Sprite>(null!);
  const wifiSprite = useRef<THREE.Sprite>(null!);
  const antSprite = useRef<THREE.Sprite>(null!);

  useFrame((state) => {
    const e = live.esp32;
    const on = e.on;
    mats.pwrMat.emissiveIntensity = on * 3.2;
    mats.pwrGlow.opacity = on * 0.65;
    pwrSprite.current.visible = on > 0.01;

    const led = e.led;
    mats.ledMat.emissiveIntensity = led * 3.6;
    mats.ledGlow.opacity = led * 0.8;
    ledSprite.current.visible = led > 0.01;

    let wifiVal = 0;
    if (e.wifi >= 1) wifiVal = 0.55;
    else if (e.wifi > 0) wifiVal = 0.2 + 0.35 * (0.5 + 0.5 * Math.sin(state.clock.elapsedTime * 7));
    wifiVal = Math.min(1.4, wifiVal + e.tx * 0.85);

    mats.wifiMat.emissiveIntensity = wifiVal * 3.0;
    mats.wifiGlow.opacity = Math.min(0.85, wifiVal * 0.7);
    wifiSprite.current.visible = wifiVal > 0.01;
    antSprite.current.visible = wifiVal > 0.01;
  });

  const footH = T - ESP32.thick;

  return (
    <group>
      {/* PCB utama */}
      <Box s={[ESP32.w, ESP32.thick, ESP32.d]} p={[0, T - ESP32.thick / 2, 0]} m={mats.pcb} />

      {/* 4 kaki sudut */}
      {[[3.2, 3.2], [3.2, 24.8], [51.8, 3.2], [51.8, 24.8]].map(([px, py], i) => (
        <Cyl key={i} r={1.8} h={footH} p={P(px, py, footH / 2)} m={mats.foot} cast={false} />
      ))}

      {/* dua baris header 15-pin (tinggi dudukan = ESP32.top + ESP32.pinH = 7.3 mm, selaras MaleHeader) */}
      {[26.7, 1.3].map((py) => (
        <group key={py}>
          <Box s={[15 * 2.54, 2.5, 2.5]} p={P(4.2 + 7 * 2.54, py, T + 1.25)} m={MAT.plastic} />
          {PIN_XS.map((px, i) => (
            <Box key={i} s={[0.64, 9.2, 0.64]} p={P(px, py, T + ESP32.pinH + 1.6)} m={MAT.gold} />
          ))}
        </group>
      ))}

      {/* modul ESP-WROOM-32 (px = 36..55, py = 5..23) */}
      <Box s={[19.0, 0.8, 18.0]} p={P(45.5, 14.0, T + 0.4)} m={mats.modSide} />
      {/* kaleng pelindung RF perak sikat */}
      <Box s={[13.0, 2.8, 17.2]} p={P(42.7, 14.0, T + 2.2)} m={mats.shield} />
      {/* jalur antena meander emas pada zona antena kanan */}
      {ANTENNA_SEGMENTS.map((seg, i) => (
        <Box key={i} s={[seg.w, 0.16, seg.d]} p={P(seg.px, seg.py, T + 0.88)} m={MAT.gold} cast={false} />
      ))}

      {/* port Micro-USB di tepi kiri */}
      <RoundedBox args={[5.6, 2.8, 7.8]} radius={0.35} smoothness={2} position={P(2.6, 14.0, T + 1.4)} material={MAT.tin} castShadow receiveShadow />
      <Box s={[0.5, 1.8, 6.2]} p={P(-0.1, 14.0, T + 1.4)} m={MAT.dark} cast={false} />

      {/* tombol taktil EN & BOOT */}
      {[20.5, 7.5].map((py) => (
        <group key={py} position={P(6.5, py, T)}>
          <Box s={[4.2, 1.4, 3.0]} p={[0, 0.7, 0]} m={MAT.steel} />
          <Cyl r={0.95} h={0.8} p={[0, 1.8, 0]} m={MAT.white} cast={false} seg={16} />
        </group>
      ))}

      {/* IC CP2102 USB-UART & regulator AMS1117 3.3V */}
      <Box s={[5.0, 0.9, 5.0]} p={P(14.5, 14.0, T + 0.45)} m={MAT.chip} />
      <Box s={[6.4, 1.4, 3.6]} p={P(14.5, 21.0, T + 0.7)} m={MAT.chip} />
      <Box s={[3.2, 0.5, 1.8]} p={P(14.5, 23.2, T + 0.25)} m={MAT.tin} cast={false} />

      {/* komponen SMD */}
      {[[10.6, 14.0], [18.8, 10.5], [18.8, 17.5], [22.5, 14.0], [28.0, 10.5], [28.0, 17.5]].map(([px, py], i) => (
        <Box key={`s${i}`} s={[1.6, 0.5, 0.8]} p={P(px, py, T + 0.25)} m={MAT.chip} cast={false} />
      ))}
      {[[19.2, 21.0], [23.0, 21.0], [19.2, 7.2], [23.0, 7.2]].map(([px, py], i) => (
        <Box key={`c${i}`} s={[1.8, 0.7, 1.0]} p={P(px, py, T + 0.35)} m={MAT.ceramicTan} cast={false} />
      ))}

      {/* LED daya (merah) */}
      <group position={P(10.6, 18.8, T)}>
        <Box s={[1.8, 0.7, 1.1]} p={[0, 0.35, 0]} m={mats.pwrMat} cast={false} />
        <sprite ref={pwrSprite} material={mats.pwrGlow} position={[0, 1.1, 0]} scale={[6.5, 6.5, 1]} visible={false} />
      </group>

      {/* LED GPIO2 (biru) */}
      <group position={P(24.0, 18.8, T)}>
        <Box s={[1.8, 0.7, 1.1]} p={[0, 0.35, 0]} m={mats.ledMat} cast={false} />
        <sprite ref={ledSprite} material={mats.ledGlow} position={[0, 1.1, 0]} scale={[7.5, 7.5, 1]} visible={false} />
      </group>

      {/* LED status WiFi + pijar halus antena */}
      <group position={P(33.5, 14.0, T)}>
        <Box s={[1.8, 0.7, 1.1]} p={[0, 0.35, 0]} m={mats.wifiMat} cast={false} />
        <sprite ref={wifiSprite} material={mats.wifiGlow} position={[0, 1.1, 0]} scale={[7, 7, 1]} visible={false} />
      </group>
      <sprite ref={antSprite} material={mats.wifiGlow} position={P(51.8, 14.0, T + 1.6)} scale={[14, 14, 1]} visible={false} />

      {/* colokan Micro-USB (klik untuk cabut/pasang) */}
      <Esp32UsbPlug />
    </group>
  );
}

const USB_PULL = -36;

function Esp32UsbPlug() {
  const usb = useLab((s) => s.usb);
  const gl = useThree((s) => s.gl);
  const grp = useRef<THREE.Group>(null!);
  const xOff = useRef(usb ? 0 : USB_PULL);
  useFrame((_, dt) => {
    const target = usb ? 0 : USB_PULL;
    xOff.current += (target - xOff.current) * Math.min(1, dt * 14);
    grp.current.position.x = ESP32.x(-2.5) + xOff.current;
  });
  return (
    <group
      ref={grp}
      position={P(-2.5, 14.0, T + 1.4)}
      onPointerOver={(e: ThreeEvent<PointerEvent>) => { e.stopPropagation(); setCursor(gl, 'pointer'); }}
      onPointerOut={() => setCursor(gl, 'auto')}
      onPointerDown={(e: ThreeEvent<PointerEvent>) => e.stopPropagation()}
      onClick={(e: ThreeEvent<MouseEvent>) => {
        e.stopPropagation();
        if (e.delta <= 6) useLab.getState().toggleUsb();
      }}
    >
      <Box s={[4.2, 2.2, 6.2]} p={[0.4, 0, 0]} m={MAT.tin} />
      <RoundedBox args={[14, 5.4, 9.4]} radius={1.1} smoothness={3} position={[-8.5, 0, 0]} material={MAT.plasticMatte} castShadow receiveShadow />
      <Cyl r={2.2} r2={1.7} h={5.5} axis="x" p={[-18.2, 0, 0]} m={MAT.plasticMatte} />
    </group>
  );
}

/** Kabel Micro-USB lentur dari ESP32 ke belakang meja (ruang dunia). */
export function Esp32UsbCable({ part }: { part: PartInst }) {
  const usb = useLab((s) => s.usb);
  const gl = useThree((s) => s.gl);
  const curve = useMemo(() => {
    const offset = usb ? 0 : USB_PULL;
    const [sx, sz] = rotXZ(ESP32.x(-2.5) - 21 + offset, ESP32.z(14.0), part.rot);
    const [dx, dz] = rotXZ(-1, 0, part.rot);
    const y0 = T + 1.4;
    const S = new THREE.Vector3(part.x + sx, y0, part.z + sz);
    const D = new THREE.Vector3(dx, 0, dz);
    const lay = 1.8;
    const A = new THREE.Vector3(-BENCH.w / 2 - 40, lay, -BENCH.d / 2 - 130);
    const pts = [
      S.clone(),
      S.clone().addScaledVector(D, 10),
      S.clone().addScaledVector(D, 28).setY(y0 * 0.5),
      S.clone().addScaledVector(D, 52).setY(lay),
    ];
    const p3 = pts[3];
    const mid = p3.clone().lerp(A, 0.5);
    const side = new THREE.Vector3(-(A.z - p3.z), 0, A.x - p3.x).normalize();
    mid.addScaledVector(side, -38);
    pts.push(mid, A, new THREE.Vector3(A.x - 190, lay, A.z - 520));
    return new THREE.CatmullRomCurve3(pts, false, 'centripetal');
  }, [part.x, part.z, part.rot, usb]);
  return (
    <mesh
      material={MAT.plasticMatte}
      castShadow
      receiveShadow
      onPointerOver={(e) => { e.stopPropagation(); setCursor(gl, 'pointer'); }}
      onPointerOut={() => setCursor(gl, 'auto')}
      onClick={(e) => {
        e.stopPropagation();
        if (e.delta <= 6) useLab.getState().toggleUsb();
      }}
    >
      <tubeGeometry args={[curve, 80, 1.65, 10, false]} />
    </mesh>
  );
}

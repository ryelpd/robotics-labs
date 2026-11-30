// Arduino Uno R3 — model prosedural (mm). Koordinat PCB: asal kiri-bawah, USB di kiri.
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import { RoundedBox } from '@react-three/drei';
import { UNO } from '../../lab/catalog';
import { BENCH, rotXZ } from '../../lab/geometry';
import { useLab, type PartInst } from '../../lab/store';
import { live } from '../../sim/sim';
import { Box, Cyl, MAT, makeGlowMaterial, setCursor, std, type V3 } from '../kit';
import { chipTexture, socketTexture, unoTexture } from '../textures';

const T = UNO.top;
const P = (px: number, py: number, y: number): V3 => [UNO.x(px), y, UNO.z(py)];

let pcbGeo: THREE.ExtrudeGeometry | null = null;
function pcbGeometry(): THREE.ExtrudeGeometry {
  if (pcbGeo) return pcbGeo;
  const mil = (v: number) => v * 0.0254;
  const pts = [[0, 0], [2600, 0], [2700, 100], [2700, 1490], [2600, 1590], [2600, 2040], [2540, 2100], [0, 2100]];
  const shape = new THREE.Shape();
  pts.forEach(([x, y], i) => (i ? shape.lineTo(mil(x), mil(y)) : shape.moveTo(mil(x), mil(y))));
  shape.closePath();
  for (const [hx, hy] of [[13.97, 2.54], [15.24, 50.8], [66.04, 7.62], [66.04, 35.56]]) {
    const h = new THREE.Path();
    h.absarc(hx, hy, 1.6, 0, Math.PI * 2, true);
    shape.holes.push(h);
  }
  pcbGeo = new THREE.ExtrudeGeometry(shape, { depth: UNO.thick, bevelEnabled: false, curveSegments: 18 });
  return pcbGeo;
}

const socketSide = std('#111214', 0.55);

function Socket({ n, px, py }: { n: number; px: number; py: number }) {
  const mats = useMemo(() => {
    const top = new THREE.MeshStandardMaterial({ map: socketTexture(n), roughness: 0.55 });
    return [socketSide, socketSide, top, socketSide, socketSide, socketSide];
  }, [n]);
  useEffect(() => () => mats[2].dispose(), [mats]);
  return <Box s={[n * 2.54, UNO.headerH, 2.5]} p={P(px, py, T + UNO.headerH / 2)} m={mats} />;
}

const BLACK_SMD: [number, number][] = [
  [26.3, 31.5], [12.6, 26.5], [27.5, 23.5], [24.6, 26.8], [58.5, 33.5], [60.8, 20.5], [33.0, 21.5], [38.5, 21.5],
  [33.6, 41.4], [33.6, 38.6], [33.6, 36.0], [56.4, 41.6],
];
const TAN_SMD: [number, number][] = [
  [26.2, 43.6], [19.8, 33.4], [24.6, 30.0], [20.8, 17.2], [28.6, 27.6], [43.5, 21.8], [55.0, 21.2], [12.6, 34.6],
  [50.2, 22.0], [30.0, 31.2],
];

const ledBody = (color: string) =>
  new THREE.MeshStandardMaterial({ color: '#e7e2cf', roughness: 0.35, emissive: color, emissiveIntensity: 0 });

function BoardLed({ px, py, color, get }: { px: number; py: number; color: string; get: () => number }) {
  const mat = useMemo(() => ledBody(color), [color]);
  const glow = useMemo(() => makeGlowMaterial(color), [color]);
  useEffect(() => () => {
    mat.dispose();
    glow.dispose();
  }, [mat, glow]);
  const sprite = useRef<THREE.Sprite>(null!);
  useFrame(() => {
    const v = get();
    mat.emissiveIntensity = v * 3.4;
    glow.opacity = v * 0.75;
    sprite.current.visible = v > 0.01;
  });
  return (
    <group position={P(px, py, T)}>
      <Box s={[2, 0.8, 1.25]} p={[0, 0.4, 0]} m={mat} cast={false} />
      <sprite ref={sprite} material={glow} position={[0, 1.2, 0]} scale={[7, 7, 1]} visible={false} />
    </group>
  );
}

export function Uno() {
  const mats = useMemo(() => {
    const top = new THREE.MeshStandardMaterial({ map: unoTexture(), roughness: 0.42, metalness: 0.1 });
    const edge = std('#075a65', 0.6);
    const chipTop = new THREE.MeshStandardMaterial({
      map: chipTexture('ATMEGA328P-PU', 'ARDUINO UNO R3  ·  2219', 35.2, 7.2), roughness: 0.4,
    });
    return {
      pcb: [top, edge],
      chip: [MAT.chip, MAT.chip, chipTop, MAT.chip, MAT.chip, MAT.chip],
      socket: std('#0d0e10', 0.8),
      capMark: std('#141414', 0.6),
      reset: std('#c9342a', 0.45),
      fuse: std('#a8862c', 0.45, 0.3),
      stripe: std('#b9bcc0', 0.5),
      foot: std('#cfcfc8', 0.4, 0, { transparent: true, opacity: 0.55 }),
    };
  }, []);
  useEffect(() => () => {
    mats.pcb[0].dispose();
    mats.pcb[1].dispose();
    mats.chip[2].dispose();
    mats.socket.dispose();
    mats.capMark.dispose();
    mats.reset.dispose();
    mats.fuse.dispose();
    mats.stripe.dispose();
    mats.foot.dispose();
  }, [mats]);
  const legs = useMemo(() => {
    const out: V3[] = [];
    for (let i = 0; i < 14; i++) {
      const px = 46.4 - 16.51 + i * 2.54;
      out.push(P(px, 13.4 + 3.85, T + 3.9), P(px, 13.4 - 3.85, T + 3.9));
    }
    return out;
  }, []);

  return (
    <group>
      {/* PCB */}
      <mesh
        geometry={pcbGeometry()}
        material={mats.pcb}
        position={[UNO.x(0), T - UNO.thick, UNO.z(0)]}
        rotation={[-Math.PI / 2, 0, 0]}
        castShadow
        receiveShadow
      />
      {[[4, 4], [4, 49.4], [62, 4], [62, 44]].map(([x, y], i) => (
        <Cyl key={i} r={2.6} h={T - UNO.thick} p={P(x, y, (T - UNO.thick) / 2)} m={mats.foot} cast={false} />
      ))}

      {/* header betina */}
      <Socket n={10} px={30.226} py={50.8} />
      <Socket n={8} px={54.61} py={50.8} />
      <Socket n={8} px={36.83} py={2.54} />
      <Socket n={6} px={57.15} py={2.54} />

      {/* USB-B */}
      <RoundedBox args={[16.2, 10.9, 12]} radius={0.55} smoothness={3} position={P(1.9, 38.1, T + 5.45)} material={MAT.tin} castShadow receiveShadow />
      <Box s={[0.5, 8.2, 8.6]} p={P(-6.1, 38.1, T + 5.7)} m={MAT.dark} cast={false} />
      <Box s={[1.2, 0.5, 13]} p={P(6.5, 38.1, T + 10.95)} m={MAT.steel} cast={false} />

      {/* jack daya */}
      <RoundedBox args={[14.2, 11, 9]} radius={0.5} smoothness={3} position={P(5.3, 7.62, T + 5.5)} material={MAT.plastic} castShadow receiveShadow />
      <Cyl r={3.2} h={0.4} axis="x" p={P(-1.85, 7.62, T + 6.2)} m={MAT.dark} cast={false} />
      <Cyl r={1.05} h={0.6} axis="x" p={P(-1.9, 7.62, T + 6.2)} m={MAT.silver} cast={false} />
      <Box s={[5, 0.6, 9.02]} p={P(9.6, 7.62, T + 11.2)} m={MAT.plasticMatte} cast={false} />

      {/* kapasitor elektrolit */}
      {[16.6, 23.4].map((px) => (
        <group key={px} position={P(px, 8.4, T)}>
          <Box s={[6.6, 0.9, 6.6]} p={[0, 0.45, 0]} m={MAT.plastic} />
          <Cyl r={3.15} h={5.4} p={[0, 3.6, 0]} m={MAT.silver} />
          <mesh position={[0, 6.31, 0]} rotation={[-Math.PI / 2, 0, 0.4]} material={mats.capMark}>
            <circleGeometry args={[3.05, 24, 0, Math.PI]} />
          </mesh>
        </group>
      ))}

      {/* regulator, dioda, sekering */}
      <Box s={[6.5, 1.7, 3.5]} p={P(15.5, 20.5, T + 0.85)} m={MAT.chip} />
      <Box s={[3.2, 0.5, 1.9]} p={P(15.5, 23.2, T + 0.25)} m={MAT.tin} cast={false} />
      <Box s={[3, 1.2, 1.7]} p={P(21.6, 22.0, T + 0.6)} m={MAT.chip} />
      <Box s={[4.3, 2.3, 2.6]} p={P(9.4, 19.2, T + 1.15)} m={MAT.plastic} />
      <Box s={[0.7, 2.32, 2.62]} p={P(7.9, 19.2, T + 1.15)} m={mats.stripe} cast={false} />
      <Box s={[3.2, 0.9, 4.6]} p={P(12.7, 38.6, T + 0.45)} m={mats.fuse} />

      {/* kristal 16 MHz */}
      <group position={P(17.5, 30.7, T)}>
        <Box s={[11.4, 0.4, 5]} p={[0, 0.2, 0]} m={MAT.steel} cast={false} />
        <Box s={[6.4, 3.5, 4.65]} p={[0, 2.15, 0]} m={MAT.silver} />
        <Cyl r={2.325} h={3.5} p={[-3.2, 2.15, 0]} m={MAT.silver} />
        <Cyl r={2.325} h={3.5} p={[3.2, 2.15, 0]} m={MAT.silver} />
      </group>

      {/* ATmega16U2 */}
      <Box s={[5.6, 0.95, 5.6]} p={P(22.5, 38.0, T + 0.475)} m={MAT.chip} />

      {/* ATmega328P di soket DIP-28 */}
      <Box s={[36.2, 3.4, 10.4]} p={P(46.4, 13.4, T + 1.7)} m={mats.socket} />
      <Box s={[35.2, 3.5, 7.2]} p={P(46.4, 13.4, T + 5.15)} m={mats.chip} />
      {legs.map((p, i) => (
        <Box key={i} s={[0.6, 2.4, 0.32]} p={p} m={MAT.tin} cast={false} />
      ))}

      {/* header ICSP */}
      <group position={P(64.6, 27.94, T)}>
        <Box s={[5.08, 2.5, 7.62]} p={[0, 1.25, 0]} m={MAT.plastic} />
        {[-1.27, 1.27].flatMap((x) => [-2.54, 0, 2.54].map((z) => (
          <Box key={`${x}${z}`} s={[0.64, 8.4, 0.64]} p={[x, 4.2, z]} m={MAT.gold} />
        )))}
      </group>
      <group position={P(17.0, 45.2, T)}>
        <Box s={[7.62, 2.5, 5.08]} p={[0, 1.25, 0]} m={MAT.plastic} />
        {[-2.54, 0, 2.54].flatMap((x) => [-1.27, 1.27].map((z) => (
          <Box key={`${x}${z}`} s={[0.64, 8.4, 0.64]} p={[x, 4.2, z]} m={MAT.gold} />
        )))}
      </group>

      {/* tombol reset */}
      <group position={P(6.2, 49.4, T)}>
        <Box s={[6, 3.3, 6]} p={[0, 1.65, 0]} m={MAT.steel} />
        <Cyl r={1.75} h={1.3} p={[0, 3.9, 0]} m={mats.reset} />
      </group>

      {/* komponen SMD kecil */}
      {BLACK_SMD.map(([x, y], i) => (
        <Box key={`b${i}`} s={[1.6, 0.5, 0.8]} p={P(x, y, T + 0.25)} m={MAT.chip} cast={false} />
      ))}
      {TAN_SMD.map(([x, y], i) => (
        <Box key={`t${i}`} s={[0.8, 0.7, 1.6]} p={P(x, y, T + 0.35)} m={MAT.ceramicTan} cast={false} />
      ))}
      <Box s={[3.2, 0.6, 1.6]} p={P(37.0, 39.2, T + 0.3)} m={MAT.chip} cast={false} />
      <Box s={[3.2, 0.6, 1.6]} p={P(37.0, 35.4, T + 0.3)} m={MAT.chip} cast={false} />

      {/* LED papan */}
      <BoardLed px={30.2} py={41.4} color="#ffab1a" get={() => live.uno.l} />
      <BoardLed px={30.2} py={38.6} color="#ffab1a" get={() => live.uno.tx} />
      <BoardLed px={30.2} py={36.0} color="#ffab1a" get={() => live.uno.rx} />
      <BoardLed px={59.6} py={38.2} color="#38ff7a" get={() => live.uno.on} />

      {/* colokan USB (klik untuk cabut/pasang; kabelnya digambar di ruang dunia oleh <UsbCable/>) */}
      <UsbPlug />
    </group>
  );
}

const USB_PULL = -42;

function UsbPlug() {
  const usb = useLab((s) => s.usb);
  const gl = useThree((s) => s.gl);
  const grp = useRef<THREE.Group>(null!);
  const xOff = useRef(usb ? 0 : USB_PULL);
  useFrame((_, dt) => {
    const target = usb ? 0 : USB_PULL;
    xOff.current += (target - xOff.current) * Math.min(1, dt * 14);
    grp.current.position.x = UNO.x(-6.2) + xOff.current;
  });
  return (
    <group
      ref={grp}
      position={P(-6.2, 38.1, T + 5.45)}
      onPointerOver={(e: ThreeEvent<PointerEvent>) => { e.stopPropagation(); setCursor(gl, 'pointer'); }}
      onPointerOut={() => setCursor(gl, 'auto')}
      onPointerDown={(e: ThreeEvent<PointerEvent>) => e.stopPropagation()}
      onClick={(e: ThreeEvent<MouseEvent>) => {
        e.stopPropagation();
        if (e.delta <= 6) useLab.getState().toggleUsb();
      }}
    >
      <Box s={[5, 7.2, 8]} p={[-2.4, 0, 0]} m={MAT.tin} />
      <RoundedBox args={[22, 9.6, 12.6]} radius={1.6} smoothness={3} position={[-15.8, 0, 0]} material={MAT.offWhite} castShadow receiveShadow />
      <Cyl r={2.9} r2={2.3} h={6} axis="x" p={[-29.6, 0, 0]} m={MAT.offWhite} />
    </group>
  );
}

/** Kabel USB lentur dari colokan papan ke belakang meja (ruang dunia). */
export function UsbCable({ part }: { part: PartInst }) {
  const usb = useLab((s) => s.usb);
  const gl = useThree((s) => s.gl);
  const curve = useMemo(() => {
    const offset = usb ? 0 : USB_PULL;
    const [sx, sz] = rotXZ(UNO.x(-6.2) - 32.4 + offset, UNO.z(38.1), part.rot);
    const [dx, dz] = rotXZ(-1, 0, part.rot);
    const y0 = T + 5.45;
    const S = new THREE.Vector3(part.x + sx, y0, part.z + sz);
    const D = new THREE.Vector3(dx, 0, dz);
    const lay = 2.2;
    const A = new THREE.Vector3(-BENCH.w / 2 - 40, lay, -BENCH.d / 2 - 130);
    const pts = [
      S.clone(),
      S.clone().addScaledVector(D, 12),
      S.clone().addScaledVector(D, 34).setY(y0 * 0.55),
      S.clone().addScaledVector(D, 62).setY(lay),
    ];
    const p3 = pts[3];
    // lengkung santai menuju tepi belakang meja
    const mid = p3.clone().lerp(A, 0.5);
    const side = new THREE.Vector3(-(A.z - p3.z), 0, A.x - p3.x).normalize();
    mid.addScaledVector(side, -38);
    pts.push(mid, A, new THREE.Vector3(A.x - 190, lay, A.z - 520));
    return new THREE.CatmullRomCurve3(pts, false, 'centripetal');
  }, [part.x, part.z, part.rot, usb]);
  return (
    <mesh
      material={MAT.offWhite}
      castShadow
      receiveShadow
      onPointerOver={(e) => { e.stopPropagation(); setCursor(gl, 'pointer'); }}
      onPointerOut={() => setCursor(gl, 'auto')}
      onClick={(e) => {
        e.stopPropagation();
        if (e.delta <= 6) useLab.getState().toggleUsb();
      }}
    >
      <tubeGeometry args={[curve, 96, 2.05, 10, false]} />
    </mesh>
  );
}

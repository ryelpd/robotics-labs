// Bahan bersama + komponen bantu kecil untuk model 3D prosedural.
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useThree, type ThreeElements, type ThreeEvent } from '@react-three/fiber';
import { CATALOG, MOD, type PartType, type PinDef } from '../lab/catalog';
import { drawHole, glowTexture, pcbTexture, type SilkDraw, type SilkLabel } from './textures';

export type V3 = [number, number, number];

export const std = (
  color: string,
  roughness = 0.6,
  metalness = 0,
  extra: THREE.MeshStandardMaterialParameters = {},
) => new THREE.MeshStandardMaterial({ color, roughness, metalness, ...extra });

export const MAT = {
  plastic: std('#131416', 0.5),
  plasticMatte: std('#1b1c1f', 0.85),
  chip: std('#18191b', 0.4),
  silver: std('#d0d4d9', 0.25, 1),
  steel: std('#a3a8af', 0.38, 1),
  tin: std('#c2c6cb', 0.46, 0.92),
  gold: std('#d9a73b', 0.3, 1),
  copper: std('#c37b3d', 0.42, 1),
  white: std('#ecebe6', 0.5),
  offWhite: std('#dddbd3', 0.55),
  rubber: std('#161616', 0.92),
  acrylic: std('#22252a', 0.22, 0.15),
  blueTerm: std('#1c5fc0', 0.42),
  yellow: std('#f2c200', 0.5),
  wood: std('#c9a26e', 0.72),
  dark: std('#070708', 0.9),
  ceramicTan: std('#b9966a', 0.6),
  heatsink: std('#0f1011', 0.48, 0.7),
  wireRed: std('#d3212b', 0.55),
  wireBlack: std('#19191b', 0.55),
  wireOrange: std('#ee7b18', 0.55),
  wireBrown: std('#6e4322', 0.55),
};

/** bahan tak terlihat untuk area klik */
export const HIT = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false, colorWrite: false });

type MeshProps = Omit<ThreeElements['mesh'], 'args'>;

export function Box({ s, p, r, m, cast = true, ...rest }: { s: V3; p?: V3; r?: V3; m: THREE.Material | THREE.Material[]; cast?: boolean } & MeshProps) {
  return (
    <mesh position={p} rotation={r} material={m} castShadow={cast} receiveShadow {...rest}>
      <boxGeometry args={s} />
    </mesh>
  );
}

const AXIS_ROT: Record<string, V3> = { x: [0, 0, Math.PI / 2], y: [0, 0, 0], z: [Math.PI / 2, 0, 0] };

export function Cyl({
  r, r2, h, p, m, axis = 'y', seg = 28, cast = true, open = false, ...rest
}: { r: number; r2?: number; h: number; p?: V3; m: THREE.Material | THREE.Material[]; axis?: 'x' | 'y' | 'z'; seg?: number; cast?: boolean; open?: boolean } & MeshProps) {
  return (
    <mesh position={p} rotation={AXIS_ROT[axis]} material={m} castShadow={cast} receiveShadow {...rest}>
      <cylinderGeometry args={[r, r2 ?? r, h, seg, 1, open]} />
    </mesh>
  );
}

/** header pin jantan tegak (plastik hitam + pin emas) */
export function MaleHeader({ pins }: { pins: PinDef[] }) {
  return (
    <>
      {pins.map((p) => (
        <group key={p.id} position={[p.x, p.y, p.z]}>
          <Box s={[2.5, 2.5, 2.5]} p={[0, -1.25, 0]} m={MAT.plastic} />
          <Box s={[0.64, 9.2, 0.64]} p={[0, 1.6, 0]} m={MAT.gold} />
        </group>
      ))}
    </>
  );
}

function shade(hex: string, k: number): string {
  const c = new THREE.Color(hex);
  c.multiplyScalar(k);
  return `#${c.getHexString()}`;
}

/** PCB modul kecil dengan sablon label pin + header jantan */
export function ModuleBoard({
  type, base, title, draw, labels, children,
}: {
  type: PartType;
  base: string;
  title?: string;
  draw?: SilkDraw;
  labels?: SilkLabel[];
  children?: React.ReactNode;
}) {
  const def = CATALOG[type];
  const [w, d] = def.size;
  const mats = useMemo(() => {
    const ls: SilkLabel[] = def.pins.map((p) => ({ t: p.label, x: p.x + 2.1, z: p.z, s: 1.22 }));
    if (title) ls.push({ t: title, x: w / 2 - 4.6, z: d / 2 - 1.7, s: 1.25, align: 'right', a: 0.82 });
    if (labels) ls.push(...labels);
    const tex = pcbTexture(type + base, w, d, base, ls, (g, S, cx, cz) => {
      const zs = def.pins.map((p) => p.z);
      const z0 = Math.min(...zs) - 1.55;
      const z1 = Math.max(...zs) + 1.55;
      g.strokeStyle = 'rgba(242,245,243,0.9)';
      g.lineWidth = 0.16 * S;
      g.strokeRect(cx(def.pins[0].x - 1.55), cz(z0), 3.1 * S, (z1 - z0) * S);
      drawHole(g, S, cx(w / 2 - 2.5), cz(-d / 2 + 2.5));
      drawHole(g, S, cx(w / 2 - 2.5), cz(d / 2 - 2.5));
      draw?.(g, S, cx, cz);
    });
    const side = std(shade(base, 0.7), 0.6);
    const top = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.5, metalness: 0.05 });
    return [side, side, top, side, side, side];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [type, base, title, def, w, d]);
  useEffect(() => () => {
    mats[0].dispose();
    mats[2].dispose();
  }, [mats]);
  return (
    <group>
      <mesh position={[0, MOD.pcbY + MOD.thick / 2, 0]} material={mats} castShadow receiveShadow>
        <boxGeometry args={[w, MOD.thick, d]} />
      </mesh>
      <MaleHeader pins={def.pins} />
      {children}
    </group>
  );
}

/** sprite pijar aditif (dipakai LED) */
export function makeGlowMaterial(color: string): THREE.SpriteMaterial {
  return new THREE.SpriteMaterial({
    map: glowTexture(),
    color,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    depthTest: false,
    transparent: true,
    opacity: 0,
    toneMapped: false,
  });
}

export function makePoolMaterial(color: string): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({
    map: glowTexture(),
    color,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    transparent: true,
    opacity: 0,
    toneMapped: false,
  });
}

/**
 * Wadah DOM tetap untuk <Html> drei. Tanpa ini drei mengganti target saat
 * event tersambung, lalu membongkar root React di tengah render.
 */
export function useHtmlPortal() {
  const gl = useThree((s) => s.gl);
  return useMemo(() => ({ current: gl.domElement.parentNode as HTMLElement }), [gl]);
}

export function setCursor(gl: THREE.WebGLRenderer, c: string) {
  gl.domElement.style.cursor = c;
}

interface GrabHandlers {
  start?: (e: ThreeEvent<PointerEvent>) => void;
  move?: (e: ThreeEvent<PointerEvent>, dx: number, dy: number) => void;
  end?: (e: ThreeEvent<PointerEvent>, moved: boolean) => void;
  cursor?: string;
}

/** tekan-seret pada objek 3D: tangkap pointer, matikan orbit kamera sementara */
export function useGrab(h: GrabHandlers) {
  const controls = useThree((s) => s.controls) as any;
  const gl = useThree((s) => s.gl);
  const st = useRef<{ x: number; y: number; moved: boolean } | null>(null);
  const hr = useRef(h);
  hr.current = h;
  return useMemo(() => {
    const release = () => {
      st.current = null;
      if (controls) controls.enabled = true;
    };
    return {
      onPointerDown: (e: ThreeEvent<PointerEvent>) => {
        if (e.button !== 0) return;
        e.stopPropagation();
        (e.target as any).setPointerCapture?.(e.pointerId);
        if (controls) controls.enabled = false;
        st.current = { x: e.clientX, y: e.clientY, moved: false };
        hr.current.start?.(e);
      },
      onPointerMove: (e: ThreeEvent<PointerEvent>) => {
        const s = st.current;
        if (!s) return;
        e.stopPropagation();
        const dx = e.clientX - s.x;
        const dy = e.clientY - s.y;
        if (!s.moved && Math.hypot(dx, dy) < 4) return;
        s.moved = true;
        hr.current.move?.(e, dx, dy);
      },
      onPointerUp: (e: ThreeEvent<PointerEvent>) => {
        const s = st.current;
        if (!s) return;
        e.stopPropagation();
        (e.target as any).releasePointerCapture?.(e.pointerId);
        release();
        hr.current.end?.(e, s.moved);
      },
      onLostPointerCapture: () => {
        if (!st.current) return;
        release();
        hr.current.end?.(undefined as any, true);
      },
      onClick: (e: ThreeEvent<MouseEvent>) => e.stopPropagation(),
      onPointerOver: (e: ThreeEvent<PointerEvent>) => {
        e.stopPropagation();
        setCursor(gl, hr.current.cursor ?? 'grab');
      },
      onPointerOut: () => setCursor(gl, 'auto'),
    };
  }, [controls, gl]);
}

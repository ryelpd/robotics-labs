// Geometri meja: transformasi pin komponen ke koordinat dunia (mm).
import { CATALOG, type PartType, type PinDef } from './catalog';

/** alas potong (cutting mat) tempat merangkai */
export const BENCH = { w: 660, d: 460 };

export type V3 = [number, number, number];

export interface Placed {
  x: number;
  z: number;
  rot: number;
}

/** putar titik (x, z) sebesar `deg` mengelilingi sumbu Y (konvensi three.js) */
export function rotXZ(x: number, z: number, deg: number): [number, number] {
  if (!deg) return [x, z];
  const t = (deg * Math.PI) / 180;
  const c = Math.cos(t);
  const s = Math.sin(t);
  return [x * c + z * s, -x * s + z * c];
}

export function pinWorld(part: Placed, pin: PinDef): { p: V3; d: V3 } {
  const [x, z] = rotXZ(pin.x, pin.z, part.rot);
  const [dx, dz] = rotXZ(pin.dir[0], pin.dir[2], part.rot);
  return { p: [part.x + x, pin.y, part.z + z], d: [dx, pin.dir[1], dz] };
}

export interface Rect {
  x0: number;
  x1: number;
  z0: number;
  z1: number;
}

/** kotak tapak komponen di meja (sudah memperhitungkan putaran) */
export function footprint(type: PartType, part: Placed, margin = 0): Rect {
  const def = CATALOG[type];
  const [w, d] = def.size;
  const [ox, oz] = rotXZ(def.offset?.[0] ?? 0, def.offset?.[1] ?? 0, part.rot);
  const swap = Math.abs(part.rot % 180) === 90;
  const hw = (swap ? d : w) / 2 + margin;
  const hd = (swap ? w : d) / 2 + margin;
  const cx = part.x + ox;
  const cz = part.z + oz;
  return { x0: cx - hw, x1: cx + hw, z0: cz - hd, z1: cz + hd };
}

export const overlap = (a: Rect, b: Rect) => a.x0 < b.x1 && a.x1 > b.x0 && a.z0 < b.z1 && a.z1 > b.z0;

export function clampToBench(x: number, z: number): [number, number] {
  const mx = BENCH.w / 2 - 24;
  const mz = BENCH.d / 2 - 24;
  return [Math.max(-mx, Math.min(mx, x)), Math.max(-mz, Math.min(mz, z))];
}

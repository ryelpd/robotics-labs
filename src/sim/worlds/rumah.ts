// Pembantu bersama dunia diorama rumah (koridor, jemuran, dapur, kamar): jam dunia, matahari, acak semu.
import type { WorldCtx, WorldPart } from '../world';

const pad2 = (n: number) => (n < 10 ? `0${n}` : String(n));

/** "hh.mm" dari menit sejak tengah malam */
export function clockText(min: number): string {
  const m = ((Math.floor(min) % 1440) + 1440) % 1440;
  return `${pad2(Math.floor(m / 60))}.${pad2(m % 60)}`;
}

const smooth = (a: number, b: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/**
 * terang matahari di luar ruangan 0…1 (tanpa awan) menurut menit sejak tengah malam.
 * Dekat khatulistiwa: fajar 05.15–06.30, senja 17.30–18.40, paling terik sekitar tengah hari.
 */
export function sunLight(min: number): number {
  const m = ((min % 1440) + 1440) % 1440;
  const rise = smooth(315, 390, m);
  const set = 1 - smooth(1050, 1120, m);
  const arc = 0.78 + 0.22 * Math.sin(Math.max(0, Math.min(1, (m - 360) / 720)) * Math.PI);
  return Math.min(rise, set) * arc;
}

/** sudut matahari untuk tampilan: 0 = terbit (06.00), π = terbenam (18.00) */
export const sunAngle = (min: number) => ((min - 360) / 720) * Math.PI;

/** nilai ADC 10-bit yang dibaca sketsa dari modul LDR (rumus circuit.ts) */
export const ldrAdc = (light: number) => Math.round(1023 * Math.max(0, Math.min(1, 0.03 + 0.95 * light)));

/** acak semu deterministik (mulberry32) */
export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** komponen bertipe `type`, utamakan yang id-nya cocok pola */
export function pick(parts: WorldPart[], type: WorldPart['type'], re?: RegExp): WorldPart | undefined {
  const all = parts.filter((p) => p.type === type);
  return (re && all.find((p) => re.test(p.id))) || all[0];
}

/** keluaran aktuator bila papan bertenaga */
export const outOf = (ctx: WorldCtx, id: string | null | undefined) => (id && ctx.powered ? ctx.out[id] : undefined);

/** buzzer sedang berbunyi */
export const buzzing = (ctx: WorldCtx, id: string | null | undefined) => {
  const o = outOf(ctx, id);
  return !!o && Number(o.hz) > 0 && Number(o.vol ?? 1) > 0;
};

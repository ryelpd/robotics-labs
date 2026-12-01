// Mode Dunia: dunia nyata tiruan yang "menyetir" sensor dan "melihat" aktuator rangkaian.
// Logika dunia murni TypeScript (tanpa React/Three) — dipakai aplikasi (sim.ts) dan core headless.
import type { PartType } from '../lab/catalog';

export interface WorldPart {
  id: string;
  type: PartType;
  props: Record<string, any>;
}

/** apa yang bisa dibaca & diubah dunia setiap langkah */
export interface WorldCtx {
  /** komponen di meja (props asli, belum termasuk override dunia) */
  parts: WorldPart[];
  /** keluaran aktuator terbaru: servo.angle, led.b, buzzer.hz/vol, relay.on, pump.on, neopixel.pixels, … */
  out: Readonly<Record<string, Readonly<Record<string, any>>>>;
  /** sketsa sedang berjalan & papan bertenaga */
  powered: boolean;
  /** waktu dunia (detik sejak reset) */
  time: number;
  /** timpa props yang "dilihat" rangkaian untuk komponen ini (mis. distance sonar, pressed tombol) */
  setSensor(partId: string, props: Record<string, any>): void;
  /** hapus semua override milik komponen */
  clearSensor(partId: string): void;
  /**
   * cahaya lingkungan yang dibaca LDR (0…1, sama dengan penggeser "Lampu ruang");
   * null = kembali mengikuti penggeser. Dipakai dunia dengan siang-malam.
   */
  setLight(v: number | null): void;
  /** kembalikan keadaan fisika rangkaian komponen (mis. tinggi air tandon) ke nilai props-nya */
  resetPhysics(partId: string): void;
}

export type Tone = 'ok' | 'warn' | 'bad' | 'info';

export interface WorldStat {
  label: string;
  value: string;
  tone?: Tone;
}

export interface WorldEvent {
  /** detik waktu dunia */
  t: number;
  tone: Tone;
  text: string;
}

export interface WorldAction {
  id: string;
  label: string;
  title?: string;
  /** tombol tahan (aktif selama ditekan) */
  hold?: boolean;
  active?: boolean;
}

export interface WorldLogic {
  /** kembalikan dunia ke keadaan awal */
  reset(ctx: WorldCtx): void;
  /** majukan dunia `dt` detik; dipanggil sebelum sketsa berjalan pada frame itu */
  step(dt: number, ctx: WorldCtx): void;
  stats(): WorldStat[];
  actions(): WorldAction[];
  /** tombol HUD ditekan (on=false saat tombol tahan dilepas) */
  act(id: string, ctx: WorldCtx, on?: boolean): void;
  /** catatan kejadian terbaru (paling baru di akhir) */
  readonly events: WorldEvent[];
}

export interface WorldDef {
  id: string;
  title: string;
  /** satu kalimat: apa yang terjadi di dunia ini */
  desc: string;
  /** misi yang dilayani dunia ini */
  missions: string[];
  /** apakah rangkaian di meja cocok untuk dunia ini (komponen wajib ada) */
  fits(parts: WorldPart[]): boolean;
  create(): WorldLogic;
}

/** pembantu: catat kejadian dengan batas panjang */
export function pushEvent(list: WorldEvent[], t: number, tone: Tone, text: string, max = 40) {
  list.push({ t, tone, text });
  if (list.length > max) list.splice(0, list.length - max);
}

export const partOf = (parts: WorldPart[], type: PartType, id?: string) =>
  parts.find((p) => p.type === type && (!id || p.id === id)) ?? parts.find((p) => p.type === type);

/** pelaksana dunia aktif: menyimpan override sensor & memanggil step */
export class WorldRunner {
  logic: WorldLogic | null = null;
  defId: string | null = null;
  readonly overrides = new Map<string, Record<string, any>>();
  time = 0;
  /** cahaya lingkungan dari dunia (null = ikut penggeser "Lampu ruang") */
  light: number | null = null;
  /** dipasang oleh pemilik rangkaian: hapus keadaan fisika turunan sebuah komponen */
  physReset: ((partId: string) => void) | null = null;

  constructor(private readonly source: () => { parts: WorldPart[]; out: WorldCtx['out']; powered: boolean }) {}

  private ctx(): WorldCtx {
    const s = this.source();
    return {
      parts: s.parts,
      out: s.out,
      powered: s.powered,
      time: this.time,
      setSensor: (id, props) => {
        this.overrides.set(id, { ...(this.overrides.get(id) ?? {}), ...props });
      },
      clearSensor: (id) => {
        this.overrides.delete(id);
      },
      setLight: (v) => {
        this.light = v === null ? null : Math.max(0, Math.min(1, v));
      },
      resetPhysics: (id) => {
        this.physReset?.(id);
      },
    };
  }

  attach(def: WorldDef | null) {
    this.overrides.clear();
    this.merged.clear();
    this.time = 0;
    this.light = null;
    this.defId = def?.id ?? null;
    this.logic = def ? def.create() : null;
    if (this.logic) this.logic.reset(this.ctx());
  }

  reset() {
    if (!this.logic) return;
    this.overrides.clear();
    this.merged.clear();
    this.time = 0;
    this.light = null;
    this.logic.reset(this.ctx());
  }

  step(dt: number) {
    if (!this.logic || dt <= 0) return;
    this.time += dt;
    this.logic.step(dt, this.ctx());
  }

  act(id: string, on = true) {
    this.logic?.act(id, this.ctx(), on);
  }

  private merged = new Map<string, { base: Record<string, any>; o: Record<string, any>; m: Record<string, any> }>();

  /** cahaya lingkungan yang dilihat rangkaian: milik dunia bila ada, selain itu `fallback` */
  envLight(fallback: number): number {
    return this.logic && this.light !== null ? this.light : fallback;
  }

  /** props yang dilihat rangkaian: props asli + override dunia (di-cache; dipanggil sangat sering) */
  props(id: string, base: Record<string, any>): Record<string, any> {
    const o = this.overrides.get(id);
    if (!o) return base;
    const c = this.merged.get(id);
    if (c && c.base === base && c.o === o) return c.m;
    const m = { ...base, ...o };
    this.merged.set(id, { base, o, m });
    return m;
  }
}

/**
 * Preset kamera per dunia (id & label saja). Diisi tampilan 3D saat dipasang, dibaca HUD —
 * agar HUD tidak perlu mengimpor modul 3D (three.js tetap di bundel terpisah).
 */
export const WORLD_CAMS = new Map<string, { id: string; label: string }[]>();

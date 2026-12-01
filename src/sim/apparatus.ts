// Alat praktikum fisika (paket sekolah): gerbang cahaya, tabung jatuh bebas, bandul sederhana, bangku optik.
//
// Waktu tepat (µs): keluaran gerbang cahaya TIDAK dihitung per frame (±16 ms), tetapi sebagai jadwal
// selang "berkas terhalang" [a, b) dalam jam simulasi. Mesin Arduino membacanya lewat:
//   • digitalRead(pin)   → level pada jam pernyataan itu (Circuit.digitalIn(pin, clock))
//   • pulseIn(pin, LOW)  → awal & lebar pulsa tepat; jam sketsa maju ke ujung pulsa (IO.pulseAt)
//   • attachInterrupt()  → setiap tepi dilayani pada jam tepatnya; micros() di ISR = waktu tepi (IO.edges)
// Fisika memakai jam absolut, jadi hasilnya tidak bergantung pada laju frame atau kecepatan simulasi.
import type { PartType } from '../lab/catalog';
import type { Ctx } from './circuit';

/** percepatan gravitasi per lokasi (m/s²) */
export const LOKASI_G: Record<string, { g: number; name: string }> = {
  bumi: { g: 9.8, name: 'Bumi' },
  bulan: { g: 1.62, name: 'Bulan' },
  mars: { g: 3.71, name: 'Mars' },
};
export const gOf = (p: Record<string, any>) => LOKASI_G[String(p.lokasi ?? 'bumi')]?.g ?? 9.8;

/** selang berkas terhalang [awal, akhir) dalam µs */
export type Span = [number, number];
export interface Edge { t: number; level: number }

/** PRNG kecil yang dapat diulang (mulberry32) */
export function rng32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** derau normal baku (Box–Muller) */
function gauss(r: () => number): number {
  const u = Math.max(1e-12, r());
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * r());
}

// ───────────────────────── rumus fisika (murni, dipakai juga oleh test) ─────────────────────────

/**
 * Periode bandul matematis untuk simpangan awal θ0 (rad), tanpa pendekatan sudut kecil:
 * T = 4√(L/g)·K(sin(θ0/2)) = 2π√(L/g) / AGM(1, cos(θ0/2)).
 */
export function pendulumPeriod(L: number, g: number, theta0: number): number {
  let a = 1;
  let b = Math.cos(theta0 / 2);
  for (let i = 0; i < 12 && Math.abs(a - b) > 1e-15; i++) {
    const m = (a + b) / 2;
    b = Math.sqrt(a * b);
    a = m;
  }
  return (2 * Math.PI * Math.sqrt(L / g)) / a;
}

/** kecepatan terminal bola baja Ø16 mm di udara (m/s): hambatan udara hanya ±0,1 % di tabung 1 m */
export const BALL_VT = 60;
/** jarak jatuh (m) setelah τ detik dengan hambatan udara kuadratik: y = (vt²/g)·ln cosh(gτ/vt) */
export const fallY = (tau: number, g: number, vt = BALL_VT) => ((vt * vt) / g) * Math.log(Math.cosh((g * tau) / vt));
/** waktu (s) untuk jatuh sejauh y meter — kebalikan fallY */
export const fallT = (y: number, g: number, vt = BALL_VT) => (vt / g) * Math.acosh(Math.exp((y * g) / (vt * vt)));

export const FREEFALL = {
  /** panjang tabung: dasar bantalan 1,00 m di bawah pusat bola saat ditahan magnet */
  tube: 1.0,
  /** diameter bola baja (m) */
  ball: 0.016,
};
export const PENDULUM = {
  /** diameter beban bandul (m) */
  bob: 0.025,
  /** konstanta waktu peluruhan simpangan akibat gesekan udara (s) */
  decay: 400,
  /** rentang sensor panjang tali PJG: 0–VCC = 0–150 cm */
  pjgMax: 150,
};
export const OPTBENCH = {
  /** intensitas lampu (kandela) saat menyala penuh */
  cd: 18,
  /** iluminansi yang membuat sensor jenuh (lux) — keluaran AO linear 0..VCC */
  luxSat: 2000,
  /** panjang rel (cm) yang dibaca sensor posisi POS: 0–VCC = 0–100 cm */
  rail: 100,
};

// ───────────────────────── keadaan alat ─────────────────────────

interface PhotogateSt { blocked: boolean; pass: number; spans: Span[] }
interface FreefallSt {
  drop: number;
  mag: number;
  /** jatuhan sekarang: jam lepas, jam mendarat, jam dipasang kembali (null = belum) */
  cur: { tRel: number; tLand: number; tLoad: number | null; h1: number; h2: number; g: number } | null;
  g1: Span[];
  g2: Span[];
}
interface PendulumSt {
  key: string;
  t0: number;
  L: number;
  amp: number;
  g: number;
  T0: number;
  /** waktu lintasan titik terendah ke-k terakhir yang sudah dibangkitkan, simpangan saat itu */
  next: number;
  spans: Span[];
}

const keepRecent = (spans: Span[], before: number) => {
  let i = 0;
  while (i < spans.length - 4 && spans[i][1] < before) i++;
  if (i > 0) spans.splice(0, i);
};

/** pin keluaran berwaktu-tepat per jenis alat */
export const LAB_TIMED: Partial<Record<PartType, string[]>> = {
  photogate: ['OUT'],
  freefall: ['G1', 'G2'],
  pendulum: ['OUT'],
};

export class LabApparatus {
  /** jam pernyataan sketsa yang sedang membaca pin (µs) */
  q = 0;
  /** jam sketsa terbaru yang pernah terlihat */
  latest = 0;
  /** jam frame (untuk tampilan 3D) */
  frameUs = 0;
  private rnd = rng32(0x5eed);
  private st = new Map<string, any>();
  /** nomor nyala ke-berapa (pola gangguan berbeda tiap percobaan, tetapi dapat diulang) */
  private runNo = 0;

  constructor(private props: (id: string) => Record<string, any>) {}

  /** daya dimatikan / dinyalakan ulang: semua alat kembali ke awal */
  reset() {
    this.st.clear();
    this.q = 0;
    this.latest = 0;
    this.frameUs = 0;
    this.rnd = rng32(0x5eed);
    this.runNo++;
  }

  prune(ids: Set<string>) {
    for (const id of [...this.st.keys()]) if (!ids.has(id)) this.st.delete(id);
  }

  seen(clock: number) {
    this.q = clock;
    if (clock > this.latest) this.latest = clock;
  }

  frame(dt: number, powered: boolean) {
    if (powered) this.frameUs += dt * 1e6;
  }

  /** jam untuk kejadian dari Inspector (tombol/slider): sejajar dengan jam sketsa */
  stamp(): number {
    return Math.max(this.latest, this.frameUs);
  }

  /** jitter respons sensor gerbang cahaya (µs) */
  private jit(): number {
    return (this.rnd() - 0.5) * 6;
  }

  // ── gerbang cahaya mandiri ──
  private photogate(id: string): PhotogateSt {
    const p = this.props(id);
    let s = this.st.get(id) as PhotogateSt | undefined;
    if (!s) {
      s = { blocked: false, pass: Number(p.pass ?? 0), spans: [] };
      this.st.set(id, s);
    }
    const blocked = !!p.blocked;
    if (blocked !== s.blocked) {
      const t = this.stamp();
      if (blocked) s.spans.push([t, Infinity]);
      else {
        const last = s.spans[s.spans.length - 1];
        if (last && last[1] === Infinity) last[1] = Math.max(t, last[0] + 1);
      }
      s.blocked = blocked;
    }
    const pass = Number(p.pass ?? 0);
    if (pass !== s.pass) {
      s.pass = pass;
      // kartu didorong tangan: lebar w melintas dengan kecepatan v (±2 % antar-dorongan)
      const w = Math.max(0.2, Number(p.cardW ?? 5)) / 100;
      const v = Math.max(0.05, Number(p.speed ?? 0.5)) * (1 + 0.02 * gauss(this.rnd));
      const last = s.spans[s.spans.length - 1];
      const a = Math.max(this.stamp() + 40_000, last ? (last[1] === Infinity ? Infinity : last[1] + 20_000) : 0);
      if (Number.isFinite(a)) s.spans.push([a + this.jit(), a + (w / v) * 1e6 + this.jit()]);
    }
    keepRecent(s.spans, this.latest - 10e6);
    return s;
  }

  // ── tabung jatuh bebas ──
  private freefall(id: string): FreefallSt {
    const p = this.props(id);
    let s = this.st.get(id) as FreefallSt | undefined;
    if (!s) {
      s = { drop: Number(p.drop ?? 0), mag: 0, cur: null, g1: [], g2: [] };
      this.st.set(id, s);
    }
    const drop = Number(p.drop ?? 0);
    if (drop !== s.drop) {
      // tombol Inspector: bola siap → lepas dengan tangan (tanpa jeda magnet); bola di bawah → pasang lagi
      s.drop = drop;
      const t = this.stamp();
      if (this.ffReady(s, t)) this.ffRelease(id, s, t);
      else if (s.cur && s.cur.tLoad === null) s.cur.tLoad = Math.max(t, s.cur.tLand);
    }
    keepRecent(s.g1, this.latest - 10e6);
    keepRecent(s.g2, this.latest - 10e6);
    return s;
  }

  private ffReady(s: FreefallSt, t: number): boolean {
    return !s.cur || (s.cur.tLoad !== null && t >= s.cur.tLoad);
  }

  private ffRelease(id: string, s: FreefallSt, t: number) {
    const p = this.props(id);
    const g = gOf(p);
    const h1 = Math.min(0.95, Math.max(0.05, Number(p.h1 ?? 20) / 100));
    const h2 = Math.min(0.95, Math.max(0.05, Number(p.h2 ?? 80) / 100));
    const r = FREEFALL.ball / 2;
    const at = (y: number) => t + fallT(y, g) * 1e6;
    s.cur = { tRel: t, tLand: at(FREEFALL.tube - r), tLoad: null, h1, h2, g };
    s.g1.push([at(h1 - r) + this.jit(), at(h1 + r) + this.jit()]);
    s.g2.push([at(h2 - r) + this.jit(), at(h2 + r) + this.jit()]);
  }

  /** sketsa menulis pin MAG: HIGH→LOW melepas bola (magnet sisa menahan 3–9 ms), LOW→HIGH memasang bola lagi */
  magnet(id: string, level: number, t: number) {
    const s = this.freefall(id);
    const was = s.mag;
    s.mag = level;
    if (was === level) return;
    if (level === 0 && this.ffReady(s, t)) this.ffRelease(id, s, t + 3000 + this.rnd() * 6000);
    else if (level === 1 && s.cur && s.cur.tLoad === null) s.cur.tLoad = Math.max(t, s.cur.tLand);
  }

  /** posisi bola untuk tampilan: jarak jatuh (m) dan fase */
  ffView(id: string, t: number): { y: number; phase: 'siap' | 'jatuh' | 'mendarat' } {
    const s = this.freefall(id);
    const c = s.cur;
    if (!c || t < c.tRel || (c.tLoad !== null && t >= c.tLoad)) return { y: 0, phase: 'siap' };
    if (t >= c.tLand) return { y: FREEFALL.tube - FREEFALL.ball / 2, phase: 'mendarat' };
    return { y: fallY((t - c.tRel) / 1e6, c.g), phase: 'jatuh' };
  }

  // ── bandul sederhana ──
  private pendulum(id: string): PendulumSt {
    const p = this.props(id);
    const L = Math.min(1.5, Math.max(0.1, Number(p.L ?? 50) / 100));
    const amp = (Math.min(60, Math.max(2, Number(p.amp ?? 8))) * Math.PI) / 180;
    const g = gOf(p);
    const key = `${L}:${amp}:${g}:${p.swing ?? 0}`;
    let s = this.st.get(id) as PendulumSt | undefined;
    if (!s || s.key !== key) {
      // tali diubah / dilepas ulang: bandul mulai berayun dari simpangan awal pada jam sekarang
      const t0 = this.stamp();
      const T0 = pendulumPeriod(L, g, amp) * 1e6;
      s = { key, t0, L, amp, g, T0, next: t0 + T0 / 4, spans: [] };
      this.st.set(id, s);
    }
    return s;
  }

  private ampAt(s: PendulumSt, t: number): number {
    return s.amp * Math.exp(-Math.max(0, t - s.t0) / 1e6 / PENDULUM.decay);
  }

  /** bangkitkan lintasan titik terendah sampai jam `to` (selang tiap setengah periode, periode ikut simpangan) */
  private pendulumSpans(s: PendulumSt, to: number): Span[] {
    let guard = 0;
    while (s.next <= to + 2e6 && guard++ < 20000) {
      const t = s.next;
      const th = this.ampAt(s, t);
      const v = Math.sqrt(2 * s.g * s.L * (1 - Math.cos(th)));
      const half = (PENDULUM.bob / 2 / Math.max(v, 1e-4)) * 1e6;
      s.spans.push([t - half + this.jit(), t + half + this.jit()]);
      s.next = t + (pendulumPeriod(s.L, s.g, th) * 1e6) / 2;
    }
    keepRecent(s.spans, this.latest - 10e6);
    return s.spans;
  }

  /** sudut bandul (rad) untuk tampilan */
  pendulumAngle(id: string, t: number): number {
    const s = this.pendulum(id);
    if (t <= s.t0) return s.amp;
    return this.ampAt(s, t) * Math.cos((2 * Math.PI * (t - s.t0)) / s.T0);
  }

  pendulumLength(id: string): number {
    return this.pendulum(id).L;
  }

  // ── antarmuka umum sinyal berwaktu ──
  /** selang LOW pin keluaran `pin`, atau null bila bukan sinyal berwaktu */
  spans(id: string, type: PartType, pin: string, to: number): Span[] | null {
    if (type === 'photogate' && pin === 'OUT') return this.photogate(id).spans;
    if (type === 'freefall') {
      const s = this.freefall(id);
      return pin === 'G1' ? s.g1 : pin === 'G2' ? s.g2 : null;
    }
    if (type === 'pendulum' && pin === 'OUT') return this.pendulumSpans(this.pendulum(id), to);
    return null;
  }

  /** level keluaran (1 = berkas utuh / HIGH, 0 = terhalang / LOW) pada jam t */
  level(id: string, type: PartType, pin: string, t: number): number {
    const sp = this.spans(id, type, pin, t);
    if (!sp) return 1;
    for (let i = sp.length - 1; i >= 0; i--) if (t >= sp[i][0] && t < sp[i][1]) return 0;
    return 1;
  }

  /** tepi pada (from, to] berurutan waktu */
  edges(id: string, type: PartType, pin: string, from: number, to: number): Edge[] {
    const sp = this.spans(id, type, pin, to) ?? [];
    const out: Edge[] = [];
    for (const [a, b] of sp) {
      if (a > from && a <= to) out.push({ t: a, level: 0 });
      if (b > from && b <= to) out.push({ t: b, level: 1 });
    }
    return out.sort((x, y) => x.t - y.t);
  }

  /**
   * pulseIn(): pulsa `level` pertama yang DIMULAI setelah jam `clock` (pulsa yang sedang berlangsung dilewati,
   * seperti Arduino asli) dan selesai sebelum batas waktu. null = habis waktu.
   */
  pulse(id: string, type: PartType, pin: string, level: number, clock: number, timeout: number): { start: number; width: number } | null {
    const r = this.findPulse(id, type, pin, level, clock, timeout);
    // sketsa menunggu sampai ujung pulsa / batas waktu: kejadian dari Inspector sesudahnya dijadwalkan setelah jam itu
    this.seen(clock);
    this.latest = Math.max(this.latest, r ? r.start + r.width : clock + timeout);
    return r;
  }

  private findPulse(id: string, type: PartType, pin: string, level: number, clock: number, timeout: number): { start: number; width: number } | null {
    const end = clock + timeout;
    const sp = this.spans(id, type, pin, end) ?? [];
    if (level === 0) {
      for (const [a, b] of sp) {
        if (a <= clock) continue;
        if (a > end || b > end) return null;
        return { start: a, width: b - a };
      }
      return null;
    }
    // pulsa HIGH = celah di antara dua selang terhalang
    for (let i = 0; i + 1 < sp.length; i++) {
      const a = sp[i][1];
      const b = sp[i + 1][0];
      if (a <= clock) continue;
      if (a > end || b > end) return null;
      return { start: a, width: b - a };
    }
    return null;
  }

  // ── bangku optik ──
  /** bayangan orang lewat (gangguan): ±8 % slot 0,25 dtk meredupkan cahaya 40–65 % */
  shadow(id: string, tSec: number): number {
    const slot = Math.floor(tSec / 0.25);
    let h = Math.imul(2166136261 ^ slot, 16777619) ^ Math.imul(this.runNo, 0x9e3779b1);
    for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
    const r = rng32(h)();
    return r < 0.08 ? 0.4 + r * 3.1 : 1;
  }

  noise(): number {
    return gauss(this.rnd);
  }
}

// ───────────────────────── perilaku listrik (dipakai Circuit) ─────────────────────────

interface LabBehavior {
  outV?(pin: string, x: Ctx, avg: boolean): number | null;
  update?(x: Ctx, dt: number, o: Record<string, any>): void;
  check?(x: Ctx): string[];
}

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const missing = (x: Ctx, pins: string[]) => pins.filter((p) => !x.wired(p));
/** modul bertenaga: VCC ≥ 3 V & GND tersambung; mengembalikan tegangan VCC */
function vccOf(x: Ctx): number | null {
  const v = x.v('VCC');
  return v !== null && v >= 3 && x.ground('GND') ? v : null;
}

const timedOut = (pins: string[]): LabBehavior['outV'] => (pin, x) => {
  if (!pins.includes(pin)) return null;
  const vcc = vccOf(x);
  if (vcc === null) return x.ground('GND') ? 0 : null;
  const lab = x.c.lab;
  return lab.level(x.id, x.type, pin, lab.q) ? vcc : 0;
};

export const LAB_BEHAVIOR: Partial<Record<PartType, LabBehavior>> = {
  photogate: {
    outV: timedOut(['OUT']),
    update(x, _dt, o) {
      const on = x.c.powered && vccOf(x) !== null;
      o.on = on ? 1 : 0;
      o.blocked = on && x.c.lab.level(x.id, 'photogate', 'OUT', x.c.lab.frameUs) === 0 ? 1 : 0;
    },
    check(x) {
      const miss = missing(x, ['VCC', 'GND', 'OUT']);
      return miss.length ? [`pin ${miss.join(', ')} belum tersambung`] : [];
    },
  },
  freefall: {
    outV: timedOut(['G1', 'G2']),
    update(x, _dt, o) {
      const lab = x.c.lab;
      const on = x.c.powered && vccOf(x) !== null;
      const t = lab.frameUs;
      const v = on ? lab.ffView(x.id, t) : { y: 0, phase: 'siap' as const };
      o.on = on ? 1 : 0;
      o.y = v.y;
      o.phase = v.phase;
      o.g1 = on && lab.level(x.id, 'freefall', 'G1', t) === 0 ? 1 : 0;
      o.g2 = on && lab.level(x.id, 'freefall', 'G2', t) === 0 ? 1 : 0;
      const m = x.wired('MAG') ? x.v('MAG') : null;
      o.mag = on && m !== null && m > x.c.board.logicV * 0.5 ? 1 : 0;
    },
    check(x) {
      const out: string[] = [];
      const miss = missing(x, ['VCC', 'GND']);
      if (miss.length) out.push(`pin ${miss.join(', ')} belum tersambung`);
      if (!x.wired('G1') && !x.wired('G2')) out.push('sambungkan G1 dan G2 (keluaran gerbang cahaya) ke pin digital');
      return out;
    },
  },
  pendulum: {
    outV(pin, x, avg) {
      if (pin === 'OUT') return timedOut(['OUT'])!(pin, x, avg);
      if (pin !== 'PJG') return null;
      const vcc = vccOf(x);
      if (vcc === null) return x.ground('GND') ? 0 : null;
      return vcc * clamp01((x.c.lab.pendulumLength(x.id) * 100) / PENDULUM.pjgMax);
    },
    update(x, _dt, o) {
      const lab = x.c.lab;
      const on = x.c.powered && vccOf(x) !== null;
      o.on = on ? 1 : 0;
      o.theta = x.c.powered ? lab.pendulumAngle(x.id, lab.frameUs) : 0;
      o.blocked = on && lab.level(x.id, 'pendulum', 'OUT', lab.frameUs) === 0 ? 1 : 0;
    },
    check(x) {
      const out: string[] = [];
      const miss = missing(x, ['VCC', 'GND']);
      if (miss.length) out.push(`pin ${miss.join(', ')} belum tersambung`);
      if (!x.wired('OUT')) out.push('OUT gerbang cahaya belum tersambung ke pin digital');
      return out;
    },
  },
  optbench: {
    outV(pin, x) {
      if (pin !== 'AO' && pin !== 'POS') return null;
      const vcc = vccOf(x);
      if (vcc === null) return x.ground('GND') ? 0 : null;
      const p = x.props;
      const d = Math.min(OPTBENCH.rail, Math.max(5, Number(p.dist ?? 20)));
      if (pin === 'POS') return vcc * (d / OPTBENCH.rail);
      const lux = benchLux(x, d);
      const lab = x.c.lab;
      // derau elektronik ±0,4 % + 0,3 lux; dengan gangguan: bayangan orang lewat & kedip lampu ruang
      let e = lux * (1 + 0.004 * lab.noise()) + 0.3 * lab.noise();
      if (p.gangguan) e = e * lab.shadow(x.id, lab.frameUs / 1e6) + 6 * lab.noise();
      return vcc * clamp01(e / OPTBENCH.luxSat);
    },
    update(x, _dt, o) {
      const on = x.c.powered && vccOf(x) !== null;
      const d = Math.min(OPTBENCH.rail, Math.max(5, Number(x.props.dist ?? 20)));
      o.on = on ? 1 : 0;
      o.lamp = on ? lampLevel(x) : 0;
      o.lux = on ? Math.round(benchLux(x, d)) : 0;
    },
    check(x) {
      const out: string[] = [];
      const miss = missing(x, ['VCC', 'GND', 'LAMP']);
      if (miss.length) out.push(`pin ${miss.join(', ')} belum tersambung`);
      if (!x.wired('AO')) out.push('AO (sensor cahaya) belum tersambung ke pin analog');
      return out;
    },
  },
};

/** terang lampu 0..1 dari pin LAMP (PWM = rata-rata) */
function lampLevel(x: Ctx): number {
  // level sesaat: HIGH = 1, PWM analogWrite = duty (filamen menghaluskan kedip PWM)
  const v = x.v('LAMP', false);
  return v === null ? 0 : clamp01(v / x.c.board.logicV);
}

/** iluminansi di sensor (lux): sumber titik E = I/d² + cahaya ruang */
function benchLux(x: Ctx, dCm: number): number {
  const d = dCm / 100;
  const amb = x.props.gelap === false ? 40 + 260 * x.c.env().light : 0.5;
  return (OPTBENCH.cd * lampLevel(x)) / (d * d) + amb;
}

// Lab Data: perekam data numerik dari Serial + statistik, regresi linear, kolom turunan, ekspor CSV.
// Murni TypeScript (tanpa React/DOM) agar bisa diuji headless. Tab "Data" (src/ui/DataTab.tsx) memakainya.

/** nama kolom waktu simulasi (detik) yang ditambahkan ke setiap baris */
export const T_COL = 't_sim';

const NUM = '-?(?:\\d+\\.?\\d*|\\.\\d+)(?:[eE][-+]?\\d+)?';
const NUM_RE = new RegExp(`^${NUM}$`);
const IDENT = "[A-Za-z_\\u00C0-\\u024F][\\w°%²³()\\/.'\\u00C0-\\u024F-]*";
const IDENT_RE = new RegExp(`^${IDENT}$`);
const PAIR_RE = new RegExp(`(${IDENT})\\s*[:=]\\s*(${NUM}|nan|inf)`, 'gi');

export type ParsedLine =
  | { kind: 'header'; names: string[] }
  | { kind: 'row'; values: number[] }
  | { kind: 'pairs'; names: string[]; values: number[] }
  | null;

/**
 * Kenali satu baris Serial:
 *  • `label: nilai` / `label=nilai` (boleh beberapa pasang, satuan di belakang diabaikan) → pairs
 *  • angka dipisah koma / titik koma / tab / spasi / | → row
 *  • nama kolom dipisah koma / titik koma / tab (mis. `t,s,v`) → header
 *  • teks lain (pesan, satuan saja) → null (diabaikan)
 */
export function parseDataLine(raw: string): ParsedLine {
  const line = raw.replace(/\r/g, '').trim();
  if (!line || line.length > 400) return null;
  PAIR_RE.lastIndex = 0;
  const names: string[] = [];
  const values: number[] = [];
  for (let m = PAIR_RE.exec(line); m; m = PAIR_RE.exec(line)) {
    const v = toNum(m[2]);
    if (v === null) continue;
    const name = m[1].replace(/[.:]+$/, '');
    const at = names.indexOf(name);
    if (at >= 0) values[at] = v;
    else {
      names.push(name);
      values.push(v);
    }
  }
  if (names.length) return { kind: 'pairs', names, values };
  const toks = line.split(/[\s,;|]+/).filter(Boolean);
  if (toks.length && toks.every((t) => NUM_RE.test(t))) return { kind: 'row', values: toks.map(Number) };
  if (/[,;\t]/.test(line)) {
    const hs = line.split(/\s*[,;\t]\s*/).map((t) => t.trim()).filter(Boolean);
    if (hs.length >= 2 && hs.length <= 24 && hs.every((h) => IDENT_RE.test(h) && !NUM_RE.test(h))) return { kind: 'header', names: hs };
  }
  return null;
}

function toNum(s: string): number | null {
  const l = s.toLowerCase();
  if (l === 'nan') return NaN;
  if (l === 'inf') return Infinity;
  const v = Number(s);
  return Number.isFinite(v) ? v : null;
}

// ───────────────────────── kolom turunan ─────────────────────────

export type DerivedOp = 'sq' | 'sqrt' | 'inv' | 'inv2' | 'ln' | 'scale';
export interface Derived { src: string; op: DerivedOp; k?: number }

export const DERIVED_OPS: { op: DerivedOp; label: string }[] = [
  { op: 'sq', label: 'x²' },
  { op: 'sqrt', label: '√x' },
  { op: 'inv', label: '1/x' },
  { op: 'inv2', label: '1/x²' },
  { op: 'ln', label: 'ln x' },
  { op: 'scale', label: 'k·x' },
];

const fmtK = (k: number) => String(+k.toPrecision(6));

export function derivedName(d: Derived): string {
  const x = d.src;
  switch (d.op) {
    case 'sq': return `${x}²`;
    case 'sqrt': return `√${x}`;
    case 'inv': return `1/${x}`;
    case 'inv2': return `1/${x}²`;
    case 'ln': return `ln ${x}`;
    case 'scale': return `${fmtK(d.k ?? 1)}·${x}`;
  }
}

/** terapkan operasi turunan; hasil tak terdefinisi (√ negatif, 1/0, ln ≤ 0) menjadi NaN */
export function applyOp(op: DerivedOp, x: number, k = 1): number {
  switch (op) {
    case 'sq': return x * x;
    case 'sqrt': return x >= 0 ? Math.sqrt(x) : NaN;
    case 'inv': return x !== 0 ? 1 / x : NaN;
    case 'inv2': return x !== 0 ? 1 / (x * x) : NaN;
    case 'ln': return x > 0 ? Math.log(x) : NaN;
    case 'scale': return k * x;
  }
}

// ───────────────────────── statistik & regresi ─────────────────────────

export interface Stats {
  n: number;
  mean: number;
  median: number;
  /** simpangan baku sampel (pembagi n − 1) */
  sd: number;
  min: number;
  max: number;
  q1: number;
  q3: number;
  /** jumlah pencilan menurut aturan 1,5 × IQR */
  outliers: number;
}

/** kuartil dengan interpolasi linear (metode yang sama dengan spreadsheet: QUARTILE.INC) */
function quantile(sorted: number[], p: number): number {
  if (!sorted.length) return NaN;
  const h = (sorted.length - 1) * p;
  const lo = Math.floor(h);
  const hi = Math.ceil(h);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (h - lo);
}

export function stats(xs: number[]): Stats {
  const v = xs.filter((x) => Number.isFinite(x));
  const n = v.length;
  if (!n) return { n: 0, mean: NaN, median: NaN, sd: NaN, min: NaN, max: NaN, q1: NaN, q3: NaN, outliers: 0 };
  let sum = 0;
  for (const x of v) sum += x;
  const mean = sum / n;
  let ss = 0;
  for (const x of v) ss += (x - mean) ** 2;
  const sorted = [...v].sort((a, b) => a - b);
  const q1 = quantile(sorted, 0.25);
  const q3 = quantile(sorted, 0.75);
  const iqr = q3 - q1;
  const lo = q1 - 1.5 * iqr;
  const hi = q3 + 1.5 * iqr;
  return {
    n,
    mean,
    median: quantile(sorted, 0.5),
    sd: n > 1 ? Math.sqrt(ss / (n - 1)) : 0,
    min: sorted[0],
    max: sorted[n - 1],
    q1,
    q3,
    outliers: v.filter((x) => x < lo || x > hi).length,
  };
}

export interface Fit {
  n: number;
  slope: number;
  intercept: number;
  /** koefisien determinasi */
  r2: number;
}

/** regresi linear kuadrat terkecil y = slope·x + intercept (pasangan tak hingga/NaN dilewati) */
export function linreg(xs: number[], ys: number[]): Fit | null {
  let n = 0;
  let sx = 0;
  let sy = 0;
  const len = Math.min(xs.length, ys.length);
  for (let i = 0; i < len; i++) {
    if (!Number.isFinite(xs[i]) || !Number.isFinite(ys[i])) continue;
    n++;
    sx += xs[i];
    sy += ys[i];
  }
  if (n < 2) return null;
  const mx = sx / n;
  const my = sy / n;
  let sxx = 0;
  let sxy = 0;
  let syy = 0;
  for (let i = 0; i < len; i++) {
    if (!Number.isFinite(xs[i]) || !Number.isFinite(ys[i])) continue;
    const dx = xs[i] - mx;
    const dy = ys[i] - my;
    sxx += dx * dx;
    sxy += dx * dy;
    syy += dy * dy;
  }
  if (sxx === 0) return null;
  const slope = sxy / sxx;
  const intercept = my - slope * mx;
  const r2 = syy === 0 ? 1 : (sxy * sxy) / (sxx * syy);
  return { n, slope, intercept, r2 };
}

// ───────────────────────── perekam ─────────────────────────

export interface DataRow {
  /** waktu simulasi (s) */
  t: number;
  /** nilai per kolom (urut sesuai `cols`; NaN = tidak ada) */
  v: number[];
}

export const MAX_ROWS = 5000;

export class DataLog {
  /** kolom data dari Serial (tanpa kolom waktu) */
  cols: string[] = [];
  rows: DataRow[] = [];
  header: string[] | null = null;
  derived: Derived[] = [];
  /** penyangga sudah penuh (rekaman berhenti menerima baris) */
  full = false;
  /** bertambah setiap isi berubah — UI cukup membandingkan angka ini */
  version = 0;
  private partial = '';
  private partialT = 0;

  constructor(public maxRows = MAX_ROWS) {}

  /** hapus semua baris; judul kolom terakhir & kolom turunan tetap (sketsa biasanya mencetak judul sekali saja) */
  clear() {
    this.cols = this.header ? [...this.header] : [];
    this.rows = [];
    this.derived = this.derived.filter((d) => this.allColumns().includes(d.src));
    this.full = false;
    this.partial = '';
    this.version++;
  }

  /** kosongkan total (termasuk judul & kolom turunan) */
  reset() {
    this.header = null;
    this.derived = [];
    this.clear();
  }

  private colIndex(name: string): number {
    let i = this.cols.indexOf(name);
    if (i < 0) {
      i = this.cols.length;
      this.cols.push(name);
    }
    return i;
  }

  /** masukkan satu baris teks Serial yang terekam pada waktu `t` detik; true bila menjadi baris data */
  addLine(line: string, t: number): boolean {
    const p = parseDataLine(line);
    if (!p) return false;
    if (p.kind === 'header') {
      this.header = p.names.filter((n) => n !== T_COL);
      for (const n of this.header) this.colIndex(n);
      this.version++;
      return false;
    }
    if (this.rows.length >= this.maxRows) {
      if (!this.full) {
        this.full = true;
        this.version++;
      }
      return false;
    }
    const v: number[] = [];
    if (p.kind === 'pairs') p.names.forEach((n, i) => { v[this.colIndex(n)] = p.values[i]; });
    else p.values.forEach((x, i) => { v[this.colIndex(this.header?.[i] ?? `c${i + 1}`)] = x; });
    for (let i = 0; i < this.cols.length; i++) if (v[i] === undefined) v[i] = NaN;
    this.rows.push({ t, v });
    this.version++;
    return true;
  }

  /** saat tidak merekam: tetap ingat baris judul kolom terakhir (sketsa biasanya mencetaknya sekali di setup) */
  private watchBuf = '';
  watchHeader(text: string) {
    const all = this.watchBuf + text;
    const parts = all.split('\n');
    this.watchBuf = (parts.pop() ?? '').slice(-200);
    for (const line of parts) {
      const p = parseDataLine(line.replace(/\r$/, ''));
      if (p?.kind !== 'header') continue;
      this.header = p.names.filter((n) => n !== T_COL);
      if (!this.rows.length) this.cols = [...this.header];
      this.version++;
    }
  }

  /** potongan teks Serial (bisa tanpa akhir baris) pada waktu `t` detik */
  feed(chunk: string, t: number) {
    let start = 0;
    for (let i = 0; i < chunk.length; i++) {
      if (chunk[i] !== '\n') continue;
      const piece = chunk.slice(start, i);
      const line = this.partial + piece;
      const tl = this.partial ? this.partialT : t;
      this.partial = '';
      this.addLine(line, tl);
      start = i + 1;
    }
    if (start < chunk.length) {
      if (!this.partial) this.partialT = t;
      this.partial = (this.partial + chunk.slice(start)).slice(-600);
    }
  }

  /** semua nama kolom yang bisa dipilih: waktu, data, lalu turunan */
  allColumns(): string[] {
    return [T_COL, ...this.cols, ...this.derived.map(derivedName)];
  }

  addDerived(d: Derived): string {
    const name = derivedName(d);
    if (!this.allColumns().includes(name) && this.allColumns().includes(d.src)) {
      this.derived.push(d);
      this.version++;
    }
    return name;
  }

  removeDerived(name: string) {
    const n = this.derived.length;
    this.derived = this.derived.filter((d) => derivedName(d) !== name);
    if (this.derived.length !== n) this.version++;
  }

  /** nilai satu kolom untuk semua baris */
  column(name: string, depth = 0): number[] {
    if (name === T_COL) return this.rows.map((r) => r.t);
    const i = this.cols.indexOf(name);
    if (i >= 0) return this.rows.map((r) => (i < r.v.length ? r.v[i] : NaN));
    const d = this.derived.find((x) => derivedName(x) === name);
    if (d && depth < 8) return this.column(d.src, depth + 1).map((x) => applyOp(d.op, x, d.k));
    return this.rows.map(() => NaN);
  }

  /** CSV (pemisah koma, titik desimal) dengan baris judul */
  toCSV(): string {
    const names = this.allColumns();
    const cols = names.map((n) => this.column(n));
    const esc = (s: string) => (/[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
    const out = [names.map(esc).join(',')];
    for (let r = 0; r < this.rows.length; r++) {
      out.push(cols.map((c) => (Number.isFinite(c[r]) ? String(+c[r].toPrecision(10)) : '')).join(','));
    }
    return out.join('\n') + '\n';
  }
}

/** angka ringkas untuk tampilan (4 angka penting, notasi ilmiah bila sangat besar/kecil) */
export function fmtNum(x: number, sig = 4): string {
  if (!Number.isFinite(x)) return '—';
  if (x === 0) return '0';
  const a = Math.abs(x);
  if (a >= 1e6 || a < 1e-3) return x.toExponential(sig - 1).replace('e', '×10^').replace('+', '');
  return String(+x.toPrecision(sig));
}

/**
 * Sadap Serial.print() sebuah Runtime agar setiap potongan teks membawa jam simulasi saat dicetak
 * (bukan saat ditampilkan). Mengembalikan fungsi pelepas.
 */
export function tapSerial(
  rt: { print(s: string, it: any): void; txCount: number },
  fn: (s: string, tSec: number) => void,
): () => void {
  const orig = rt.print;
  const tapped = function (this: unknown, s: string, it: { clock: number }) {
    const before = rt.txCount;
    const t = it.clock / 1e6;
    orig.call(rt, s, it);
    if (rt.txCount !== before) fn(s, t);
  };
  rt.print = tapped;
  return () => {
    if (rt.print === tapped) rt.print = orig;
  };
}

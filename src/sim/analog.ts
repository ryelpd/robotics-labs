// Penghitung rangkaian analog (analisis nodal + Newton-Raphson untuk dioda/LED + kapasitor langkah waktu).
// Semua sumber punya hambatan dalam, jadi cukup matriks konduktansi (tanpa baris tambahan MNA).
// Simpul -1 = ground (GND papan, atau acuan pulau rangkaian).

export type AElem =
  /** hambatan a–b (Ω) */
  | { k: 'R'; id: string; a: number; b: number; r: number }
  /** sumber tegangan a(+)–b(−) dengan hambatan dalam r (Ω) */
  | { k: 'V'; id: string; a: number; b: number; v: number; r: number }
  /** sumber arus: i ampere mengalir keluar dari b, melalui rangkaian luar, masuk ke a */
  | { k: 'I'; id: string; a: number; b: number; i: number }
  /** dioda/LED: anoda a, katoda b; i = Is·(e^(v/nVt) − 1) + v/rs-paralel kecil */
  | { k: 'D'; id: string; a: number; b: number; is: number; nvt: number }
  /** kapasitor a(+)–b(−); v0 = tegangan sebelumnya */
  | { k: 'C'; id: string; a: number; b: number; c: number; v0: number };

export interface ASolution {
  /** tegangan simpul (V) */
  v: Float64Array;
  /** arus tiap elemen (A), arah a → b di dalam elemen (sumber: arus keluar dari kutub +) */
  i: Map<string, number>;
  /** konvergen? */
  ok: boolean;
}

const GMIN = 1e-9;

/** tegangan simpul (ground = 0) */
const nodeV = (v: Float64Array, n: number) => (n < 0 ? 0 : v[n]);

/** batasi lompatan tegangan dioda antar-iterasi (seperti pnjlim SPICE) agar Newton stabil */
function limitJunction(vNew: number, vOld: number, nvt: number, vcrit: number): number {
  if (vNew > vcrit && Math.abs(vNew - vOld) > 2 * nvt) {
    if (vOld > 0) {
      const arg = 1 + (vNew - vOld) / nvt;
      return arg > 0 ? vOld + nvt * Math.log(arg) : vcrit;
    }
    return nvt * Math.log(vNew / nvt);
  }
  return vNew;
}

/** eliminasi Gauss dengan pivot parsial; mengubah A & z; hasil di z. false bila singular */
function gauss(A: Float64Array[], z: Float64Array, n: number): boolean {
  for (let c = 0; c < n; c++) {
    let p = c;
    let best = Math.abs(A[c][c]);
    for (let r = c + 1; r < n; r++) {
      const m = Math.abs(A[r][c]);
      if (m > best) { best = m; p = r; }
    }
    if (best < 1e-18) return false;
    if (p !== c) {
      const t = A[p]; A[p] = A[c]; A[c] = t;
      const tz = z[p]; z[p] = z[c]; z[c] = tz;
    }
    const piv = A[c][c];
    for (let r = c + 1; r < n; r++) {
      const f = A[r][c] / piv;
      if (f === 0) continue;
      const Ar = A[r];
      const Ac = A[c];
      for (let k = c; k < n; k++) Ar[k] -= f * Ac[k];
      z[r] -= f * z[c];
    }
  }
  for (let r = n - 1; r >= 0; r--) {
    let s = z[r];
    const Ar = A[r];
    for (let k = r + 1; k < n; k++) s -= Ar[k] * z[k];
    z[r] = s / Ar[r];
  }
  return true;
}

/**
 * Selesaikan rangkaian berisi `n` simpul.
 * dt > 0: kapasitor memakai model pengganti Euler mundur (C/dt); dt = 0: kapasitor dianggap sumber tegangan
 * tetap (v0) — untuk pembacaan seketika di tengah frame.
 */
export function solve(n: number, elems: AElem[], dt: number, guess?: Float64Array): ASolution {
  const v = new Float64Array(n);
  if (guess && guess.length === n) v.set(guess);
  const diodes = elems.filter((e) => e.k === 'D') as Extract<AElem, { k: 'D' }>[];
  const vd = new Float64Array(diodes.length);
  diodes.forEach((d, i) => { vd[i] = nodeV(v, d.a) - nodeV(v, d.b); });
  const A: Float64Array[] = Array.from({ length: n }, () => new Float64Array(n));
  const z = new Float64Array(n);
  const stampG = (a: number, b: number, g: number) => {
    if (a >= 0) A[a][a] += g;
    if (b >= 0) A[b][b] += g;
    if (a >= 0 && b >= 0) { A[a][b] -= g; A[b][a] -= g; }
  };
  /** arus `i` masuk ke simpul a dan keluar dari simpul b */
  const stampI = (a: number, b: number, i: number) => {
    if (a >= 0) z[a] += i;
    if (b >= 0) z[b] -= i;
  };
  let ok = false;
  const maxIt = diodes.length ? 80 : 1;
  for (let it = 0; it < maxIt; it++) {
    for (let r = 0; r < n; r++) { A[r].fill(0); A[r][r] = GMIN; }
    z.fill(0);
    for (const e of elems) {
      switch (e.k) {
        case 'R': stampG(e.a, e.b, 1 / Math.max(1e-6, e.r)); break;
        case 'V': { const g = 1 / Math.max(1e-6, e.r); stampG(e.a, e.b, g); stampI(e.a, e.b, e.v * g); break; }
        case 'I': stampI(e.a, e.b, e.i); break;
        case 'C': {
          const g = dt > 0 ? e.c / dt : 1e3;
          stampG(e.a, e.b, g);
          stampI(e.a, e.b, g * e.v0);
          break;
        }
        default: break;
      }
    }
    diodes.forEach((d, k) => {
      const x = Math.min(vd[k], 3);
      const ex = Math.exp(x / d.nvt);
      const id = d.is * (ex - 1);
      const gd = (d.is / d.nvt) * ex + 1e-12;
      stampG(d.a, d.b, gd);
      stampI(d.a, d.b, -(id - gd * vd[k]));
    });
    const Az = A.map((r) => r.slice());
    const zz = z.slice();
    if (!gauss(Az, zz, n)) break;
    let conv = true;
    diodes.forEach((d, k) => {
      const raw = nodeV(zz, d.a) - nodeV(zz, d.b);
      const vcrit = d.nvt * Math.log(d.nvt / (Math.SQRT2 * d.is));
      const lim = limitJunction(raw, vd[k], d.nvt, vcrit);
      if (Math.abs(lim - vd[k]) > 1e-6) conv = false;
      vd[k] = lim;
    });
    v.set(zz);
    if (conv) { ok = true; break; }
  }
  // arus elemen
  const i = new Map<string, number>();
  for (const e of elems) {
    const va = nodeV(v, e.a);
    const vb = nodeV(v, e.b);
    switch (e.k) {
      case 'R': i.set(e.id, (va - vb) / Math.max(1e-6, e.r)); break;
      case 'V': i.set(e.id, (e.v - (va - vb)) / Math.max(1e-6, e.r)); break;
      case 'I': i.set(e.id, e.i); break;
      case 'C': i.set(e.id, dt > 0 ? (e.c * ((va - vb) - e.v0)) / dt : 0); break;
      case 'D': {
        const x = Math.min(va - vb, 3);
        i.set(e.id, e.is * (Math.exp(x / e.nvt) - 1));
        break;
      }
    }
  }
  return { v, i, ok };
}

/** parameter dioda dari tegangan maju pada arus acuan */
export function diodeParams(vf: number, atA: number, n: number): { is: number; nvt: number } {
  const nvt = n * 0.025852;
  return { is: atA / Math.exp(vf / nvt), nvt };
}

/** deret E12 (Ω) untuk pemilih resistor */
export const E12 = [10, 12, 15, 18, 22, 27, 33, 39, 47, 56, 68, 82];

/** nilai resistor standar 10 Ω … 1 MΩ */
export const RESISTOR_VALUES: number[] = (() => {
  const out: number[] = [];
  for (let d = 1; d <= 100_000; d *= 10) for (const e of E12) out.push(e * d);
  out.push(1_000_000);
  return out;
})();

/** gelang warna resistor 4-pita: 2 digit, pengali, toleransi emas */
export const BAND_COLORS = ['#111111', '#7a4b23', '#d22b2b', '#f07d1a', '#f2d81c', '#2c9a3b', '#2f62d8', '#8a3fc7', '#8a8a8a', '#f4f4f4'];
export const BAND_NAMES = ['hitam', 'cokelat', 'merah', 'jingga', 'kuning', 'hijau', 'biru', 'ungu', 'abu-abu', 'putih'];
export function resistorBands(ohm: number): number[] {
  const r = Math.max(10, Math.round(ohm));
  const exp = Math.floor(Math.log10(r)) - 1;
  const two = Math.round(r / 10 ** exp);
  return [Math.floor(two / 10) % 10, two % 10, Math.max(0, exp)];
}

/** "220 Ω", "4,7 kΩ", "1 MΩ" */
export function fmtOhm(r: number): string {
  if (!Number.isFinite(r)) return '∞';
  const f = (x: number) => (Number.isInteger(x) ? String(x) : x.toFixed(x < 10 ? 1 : 0)).replace('.', ',');
  if (r >= 1e6) return `${f(r / 1e6)} MΩ`;
  if (r >= 1e3) return `${f(r / 1e3)} kΩ`;
  return `${f(r)} Ω`;
}

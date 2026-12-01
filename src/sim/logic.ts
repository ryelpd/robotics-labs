// Perekam penganalisis logika (tab Logika): riwayat sinyal tiap pin dalam ring buffer.
// Simulator tidak menyimulasikan tiap tepi PWM/servo/nada — hanya (duty, frekuensi) — jadi
// rekaman menyimpan "segmen keadaan" dan bentuk gelombangnya disintesis saat dibaca.
import { MAX_PINS, OUTPUT, type Board, type BoardKind } from './arduino';

/** jenis segmen */
export const K_DIG = 0; // keluaran digital 0/1
export const K_PWM = 1; // PWM (analogWrite / ledc): v = duty, hz = frekuensi
export const K_SERVO = 2; // pulsa servo: v = duty (lebar/periode), hz = frekuensi (50 Hz)
export const K_TONE = 3; // nada tone(): kotak 50 %, fase mulai saat tone() dipanggil
export const K_ANALOG = 4; // DAC ESP32: tegangan rata 0..1
export const K_IN = 5; // masukan (tombol, sensor): v = tegangan 0..1 dari rangkaian
export const K_GAP = 6; // tidak terekam (jeda / tab ditutup)

export type SegKind = number;

export const isPeriodic = (k: SegKind) => k === K_PWM || k === K_SERVO || k === K_TONE;

/** frekuensi bawaan analogWrite() */
export function defaultPwmHz(p: number, kind: BoardKind): number {
  if (kind === 'esp32') return 1000;
  return p === 5 || p === 6 ? 980 : 490;
}

/** Ring buffer segmen satu pin (memori terbatas: `cap` entri). */
export class PinTrace {
  readonly cap: number;
  readonly t: Float64Array;
  readonly v: Float32Array;
  readonly hz: Float32Array;
  readonly k: Uint8Array;
  /** indeks fisik entri tertua */
  private head = 0;
  /** jumlah entri */
  n = 0;
  /** entri yang terbuang karena buffer penuh */
  dropped = 0;

  constructor(cap: number) {
    this.cap = cap;
    this.t = new Float64Array(cap);
    this.v = new Float32Array(cap);
    this.hz = new Float32Array(cap);
    this.k = new Uint8Array(cap);
  }

  /** indeks fisik dari indeks logis i (0 = tertua) */
  ix(i: number): number {
    const j = this.head + i;
    return j >= this.cap ? j - this.cap : j;
  }
  time(i: number) { return this.t[this.ix(i)]; }
  kind(i: number) { return this.k[this.ix(i)]; }
  val(i: number) { return this.v[this.ix(i)]; }
  freq(i: number) { return this.hz[this.ix(i)]; }

  clear() {
    this.head = 0;
    this.n = 0;
    this.dropped = 0;
  }

  push(t: number, k: SegKind, v: number, hz: number) {
    let j: number;
    if (this.n < this.cap) {
      j = this.ix(this.n);
      this.n++;
    } else {
      j = this.head;
      this.head = this.head + 1 === this.cap ? 0 : this.head + 1;
      this.dropped++;
    }
    this.t[j] = t;
    this.k[j] = k;
    this.v[j] = v;
    this.hz[j] = hz;
  }

  /** ganti isi entri terakhir (waktu tetap) */
  patchLast(k: SegKind, v: number, hz: number) {
    const j = this.ix(this.n - 1);
    this.k[j] = k;
    this.v[j] = v;
    this.hz[j] = hz;
  }

  /** indeks logis entri terakhir dengan waktu ≤ t, atau -1 */
  find(t: number): number {
    let lo = 0;
    let hi = this.n - 1;
    if (hi < 0 || this.time(0) > t) return -1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (this.time(mid) <= t) lo = mid;
      else hi = mid - 1;
    }
    return lo;
  }

  /** waktu entri tertua (awal data yang masih tersimpan), NaN bila kosong */
  get first(): number {
    return this.n ? this.time(0) : NaN;
  }
}

export interface LogicOptions {
  /** kapasitas ring buffer per pin (entri) */
  cap?: number;
  /** tegangan masukan pin (0..1 dari tegangan logika) untuk pin yang bukan OUTPUT */
  readInput?: (p: number) => number;
}

/**
 * Perekam: memasang kait `onLevel`/`onFrame` di Board hanya saat aktif.
 * Saat nonaktif Board tidak memanggil apa pun (biaya nol).
 */
export class LogicRecorder {
  readonly traces: (PinTrace | null)[] = new Array(MAX_PINS).fill(null);
  readonly cap: number;
  enabled = false;
  /** bertambah tiap rekaman berubah (UI menggambar ulang bila berbeda) */
  version = 0;
  /** jam simulasi (µs) terakhir yang sudah tercakup rekaman */
  endT = 0;
  private readInput?: (p: number) => number;
  // keadaan sementara (hindari alokasi per panggilan)
  private sk = 0;
  private sv = 0;
  private shz = 0;

  constructor(readonly board: Board, opts: LogicOptions = {}) {
    this.cap = Math.max(16, opts.cap ?? 16384);
    this.readInput = opts.readInput;
  }

  private onLevel = (p: number, _v: number, t: number) => {
    if (!this.board.touched[p] && !this.traces[p]) return;
    this.record(p, t);
    if (t > this.endT) this.endT = t;
    this.version++;
  };

  private onFrame = (t0: number, t1: number) => {
    const b = this.board;
    for (let p = 0; p < MAX_PINS; p++) {
      const tr = this.traces[p];
      if (!b.touched[p] && !(tr && tr.n)) continue;
      this.state(p);
      if (!tr || tr.n === 0) {
        this.trace(p).push(t1, this.sk, this.sv, this.shz);
        continue;
      }
      const L = tr.n - 1;
      if (tr.kind(L) === this.sk && tr.val(L) === Math.fround(this.sv) && tr.freq(L) === Math.fround(this.shz)) continue;
      // Servo/ledc mengubah servoUs/pwmHz di luar Board.set(): bila entri terakhir dari frame ini,
      // perbaiki entri itu (waktunya tepat); selain itu catat perubahan di akhir frame.
      if (tr.time(L) >= t0 && tr.kind(L) !== K_IN && tr.kind(L) !== K_GAP && this.sk !== K_IN) tr.patchLast(this.sk, this.sv, this.shz);
      else tr.push(Math.max(t1, tr.time(L)), this.sk, this.sv, this.shz);
    }
    if (t1 > this.endT) this.endT = t1;
    this.version++;
  };

  private trace(p: number): PinTrace {
    let tr = this.traces[p];
    if (!tr) tr = this.traces[p] = new PinTrace(this.cap);
    return tr;
  }

  /** baca keadaan pin p dari Board → sk/sv/shz */
  private state(p: number) {
    const b = this.board;
    if (b.toneHz[p] > 0) {
      this.sk = K_TONE;
      this.sv = 0.5;
      this.shz = b.toneHz[p];
    } else if (b.servoUs[p] > 0) {
      const hz = b.pwmHz[p] > 0 ? b.pwmHz[p] : 50;
      this.sk = K_SERVO;
      this.sv = Math.min(1, (b.servoUs[p] * hz) / 1e6);
      this.shz = hz;
    } else if (b.dac[p]) {
      this.sk = K_ANALOG;
      this.sv = b.level[p];
      this.shz = 0;
    } else if (b.mode[p] !== OUTPUT) {
      this.sk = K_IN;
      const v = this.readInput ? this.readInput(p) : 0;
      this.sv = v <= 0.02 ? 0 : v >= 0.98 ? 1 : v;
      this.shz = 0;
    } else if (b.pwm[p] && b.level[p] > 0 && b.level[p] < 1) {
      this.sk = K_PWM;
      this.sv = b.level[p];
      this.shz = b.pwmHz[p] > 0 ? b.pwmHz[p] : defaultPwmHz(p, b.kind);
    } else {
      this.sk = K_DIG;
      this.sv = b.level[p] >= 0.5 ? 1 : 0;
      this.shz = 0;
    }
  }

  private record(p: number, t: number) {
    this.state(p);
    const tr = this.trace(p);
    if (tr.n) {
      const L = tr.n - 1;
      const lt = tr.time(L);
      if (tr.kind(L) === this.sk && tr.val(L) === Math.fround(this.sv) && tr.freq(L) === Math.fround(this.shz)) return;
      if (t <= lt) {
        // waktu sama (atau mundur): entri terakhir digantikan, kecuali penanda jeda
        if (tr.kind(L) !== K_GAP) {
          tr.patchLast(this.sk, this.sv, this.shz);
          return;
        }
        t = lt;
      }
    }
    tr.push(t, this.sk, this.sv, this.shz);
  }

  /** nyalakan/matikan perekaman; `now` = jam simulasi saat ini (µs) */
  setEnabled(on: boolean, now = this.endT) {
    if (on === this.enabled) return;
    this.enabled = on;
    const b = this.board;
    if (on) {
      if (now > this.endT) this.endT = now;
      b.onLevel = this.onLevel;
      b.onFrame = this.onFrame;
      for (let p = 0; p < MAX_PINS; p++) if (b.touched[p]) this.record(p, this.endT);
    } else {
      if (b.onLevel === this.onLevel) b.onLevel = undefined;
      if (b.onFrame === this.onFrame) b.onFrame = undefined;
      for (const tr of this.traces) {
        if (tr && tr.n && tr.kind(tr.n - 1) !== K_GAP) tr.push(Math.max(this.endT, tr.time(tr.n - 1)), K_GAP, 0, 0);
      }
    }
    this.version++;
  }

  /** hapus seluruh rekaman (mis. saat simulasi dimulai ulang) */
  clear() {
    for (const tr of this.traces) tr?.clear();
    this.endT = 0;
    this.version++;
  }

  /** pin yang memiliki data rekaman */
  pins(): number[] {
    const out: number[] = [];
    for (let p = 0; p < MAX_PINS; p++) if (this.traces[p]?.n) out.push(p);
    return out;
  }
}

// ── Pembacaan bentuk gelombang ──

/** fase acuan segmen periodik: PWM & servo berjalan dari timer bebas (fase 0 di t = 0), nada mulai saat tone() */
export function phaseOrigin(k: SegKind, segT: number): number {
  return k === K_TONE ? segT : 0;
}

/** level sesaat pada waktu t: 0..1 (sintesis untuk PWM/servo/nada), NaN bila tidak terekam */
export function levelAt(tr: PinTrace, t: number): number {
  return segLevel(tr, tr.find(t), t);
}

/** level segmen ke-i pada waktu t */
function segLevel(tr: PinTrace, i: number, t: number): number {
  if (i < 0) return NaN;
  const k = tr.kind(i);
  if (k === K_GAP) return NaN;
  const v = tr.val(i);
  if (!isPeriodic(k)) return v;
  const T = 1e6 / tr.freq(i);
  let ph = (t - phaseOrigin(k, tr.time(i))) / T;
  ph -= Math.floor(ph);
  return ph < v ? 1 : 0;
}

export interface Measure {
  /** jenis segmen di ujung jendela */
  kind: SegKind;
  /** frekuensi (Hz) */
  freq: number | null;
  /** periode (µs) */
  period: number | null;
  /** duty cycle 0..1 */
  duty: number | null;
  /** lebar pulsa HIGH terakhir (µs) */
  width: number | null;
  /** level di ujung jendela (0..1, NaN = tidak terekam) */
  level: number;
  /** jumlah tepi digital dalam jendela */
  edges: number;
}

/**
 * Ukur sinyal dalam jendela [tA, tB]. Segmen periodik di ujung jendela diukur langsung dari
 * (duty, frekuensi); sinyal digital diukur dari tepi naik/turun yang benar-benar terekam.
 */
export function measure(tr: PinTrace, tA: number, tB: number): Measure {
  const out: Measure = { kind: K_GAP, freq: null, period: null, duty: null, width: null, level: NaN, edges: 0 };
  let iB = tr.find(tB);
  // jendela berakhir di celah (jeda / tab ditutup): ukur data terakhir sebelum celah
  if (iB > 0 && tr.kind(iB) === K_GAP && tr.time(iB) > tA) {
    tB = tr.time(iB);
    iB--;
  }
  if (iB < 0) return out;
  const k = tr.kind(iB);
  out.kind = k;
  out.level = segLevel(tr, iB, tB);
  if (isPeriodic(k)) {
    const hz = tr.freq(iB);
    const d = tr.val(iB);
    out.freq = hz;
    out.period = 1e6 / hz;
    out.duty = d;
    out.width = d * out.period;
    return out;
  }
  if (k === K_GAP || k === K_ANALOG) return out;
  // kumpulkan tepi digital (mundur dari ujung, maks. 256 tepi)
  const rises: number[] = [];
  const falls: number[] = [];
  let hiAfter = tr.val(iB) >= 0.5;
  for (let i = iB; i > 0 && rises.length + falls.length < 256; i--) {
    const t = tr.time(i);
    if (t < tA) break;
    const pk = tr.kind(i - 1);
    if (pk !== K_DIG && pk !== K_IN) break;
    const hiBefore = tr.val(i - 1) >= 0.5;
    if (hiBefore !== hiAfter) (hiAfter ? rises : falls).push(t);
    hiAfter = hiBefore;
  }
  rises.reverse();
  falls.reverse();
  out.edges = rises.length + falls.length;
  // lebar pulsa HIGH terakhir: tepi turun terakhir dan tepi naik sebelumnya
  for (let j = falls.length - 1; j >= 0 && out.width === null; j--) {
    for (let r = rises.length - 1; r >= 0; r--) {
      if (rises[r] < falls[j]) {
        out.width = falls[j] - rises[r];
        break;
      }
    }
  }
  if (rises.length >= 2) out.period = rises[rises.length - 1] - rises[rises.length - 2];
  else if (falls.length >= 2) out.period = falls[falls.length - 1] - falls[falls.length - 2];
  if (out.period !== null && out.period > 0) {
    out.freq = 1e6 / out.period;
    // duty: waktu HIGH dibagi rentang siklus utuh (tepi naik pertama → terakhir)
    if (rises.length >= 2) {
      const a = rises[0];
      const z = rises[rises.length - 1];
      let high = 0;
      for (let r = 0; r < rises.length - 1; r++) {
        const f = falls.find((x) => x > rises[r] && x <= rises[r + 1]);
        high += (f ?? rises[r + 1]) - rises[r];
      }
      out.duty = z > a ? high / (z - a) : null;
    } else if (out.width !== null) out.duty = out.width / out.period;
  }
  return out;
}

// ── Format angka (desimal koma, gaya Indonesia) ──

const num = (x: number, digits: number) => x.toFixed(digits).replace('.', ',');

/** durasi µs → "12,5 µs" / "1,50 ms" / "2,00 s" */
export function fmtDur(us: number): string {
  const a = Math.abs(us);
  if (a < 1000) return `${num(us, a < 10 ? 2 : a < 100 ? 1 : 0)} µs`;
  if (a < 1e6) {
    const ms = us / 1000;
    return `${num(ms, Math.abs(ms) < 10 ? 2 : Math.abs(ms) < 100 ? 1 : 0)} ms`;
  }
  const s = us / 1e6;
  return `${num(s, Math.abs(s) < 10 ? 3 : 2)} s`;
}

/** frekuensi Hz → "490 Hz" / "1,00 kHz" / "0,50 Hz" */
export function fmtHz(hz: number): string {
  if (hz >= 1000) return `${num(hz / 1000, hz >= 10000 ? 1 : 2)} kHz`;
  if (hz >= 100) return `${num(hz, 0)} Hz`;
  return `${num(hz, hz >= 10 ? 1 : 2)} Hz`;
}

export const fmtPct = (x: number) => `${num(x * 100, 1)} %`;

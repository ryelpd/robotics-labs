// Papan Arduino Uno virtual: status pin + pustaka bawaan (pinMode, Serial, Servo, …).
import {
  Interp, bytesToStr, coerce, fmtFloat, toStr,
  type Builtin, type ClassDef, type FuncInfo, type Host, type Method, type RT, type VariantOps,
} from './interp';
import { NetSim } from './net';
import { esp32Extras, printTm } from './esp32x';
import { RadioSim } from './radio';
import { rtcLibrary } from './rtclib';
import type { Node } from './parser';

export type BoardKind = 'uno' | 'esp32';

export const NPINS = 20; // D0–D13, A0–A5 (14–19)
export const MAX_PINS = 40;
export const INPUT = 0;
export const OUTPUT = 1;
export const INPUT_PULLUP = 2;
export const PWM_PINS = new Set([3, 5, 6, 9, 10, 11]);
export const ESP32_PINS = new Set([1, 2, 3, 4, 5, 12, 13, 14, 15, 16, 17, 18, 19, 21, 22, 23, 25, 26, 27, 32, 33, 34, 35, 36, 39]);
export const ESP32_INPUT_ONLY = new Set([34, 35, 36, 39]);
export const ESP32_ADC_PINS = new Set([2, 4, 12, 13, 14, 15, 25, 26, 27, 32, 33, 34, 35, 36, 39]);
/** ADC2 dipakai driver WiFi: analogRead() di pin ini tidak andal saat WiFi aktif */
export const ESP32_ADC2_PINS = new Set([0, 2, 4, 12, 13, 14, 15, 25, 26, 27]);
/** nama pin analog ESP32 (core Arduino-ESP32, varian esp32 DevKit) → GPIO; A1/A2 (GPIO37/38) tidak ada di DevKit V1 */
export const ESP32_ANALOG: Record<string, number> = {
  A0: 36, A3: 39, A4: 32, A5: 33, A6: 34, A7: 35,
  A10: 4, A12: 2, A13: 15, A14: 13, A15: 12, A16: 14, A17: 27, A18: 25, A19: 26,
};

export const WL_IDLE_STATUS = 0;
export const WL_NO_SSID_AVAIL = 1;
export const WL_CONNECTED = 3;
export const WL_CONNECT_FAILED = 4;
export const WL_CONNECTION_LOST = 5;
export const WL_DISCONNECTED = 6;
/** jaringan WiFi di sekitar (hasil WiFi.scanNetworks); jaringan rumah = SSID yang dipakai sketsa */
export const NEARBY_WIFI = [
  { ssid: 'Sekolah-Lab', rssi: -67, enc: 3 },
  { ssid: 'Warung Kopi Gratis', rssi: -79, enc: 0 },
  { ssid: 'Tetangga_2G', rssi: -84, enc: 3 },
];
export const WIFI_STA = 1;
export const WIFI_AP = 2;
export const WIFI_AP_STA = 3;

export const pinName = (p: number, kind: BoardKind = 'uno') =>
  kind === 'esp32' ? (p === 36 ? 'VP' : p === 39 ? 'VN' : `GPIO${p}`) : (p >= 14 ? `A${p - 14}` : `${p}`);

export class Board {
  kind: BoardKind = 'uno';
  mode = new Uint8Array(MAX_PINS);
  /** latch keluaran digital */
  out = new Uint8Array(MAX_PINS);
  /** level efektif saat ini 0..1 (digital, duty PWM, atau 0.5 saat tone) */
  level = new Float32Array(MAX_PINS);
  pwm = new Uint8Array(MAX_PINS);
  /** frekuensi PWM (Hz) bila diketahui (ledc ESP32), 0 = bawaan analogWrite */
  pwmHz = new Float32Array(MAX_PINS);
  /** keluaran DAC 8-bit (GPIO25/26): tegangan rata, bukan PWM */
  dac = new Uint8Array(MAX_PINS);
  /** fade ledc yang sedang berjalan (perangkat keras, tanpa membebani sketsa) */
  fades = new Map<number, { t0: number; t1: number; v0: number; v1: number }>();
  toneHz = new Float32Array(MAX_PINS);
  /** nada yang sempat berbunyi selama frame ini (agar bip yang sangat singkat tetap terdengar) */
  toneLatch = new Float32Array(MAX_PINS);
  toneEnd = new Float64Array(MAX_PINS);
  /** lebar pulsa servo (µs), 0 = tidak ada servo */
  servoUs = new Float32Array(MAX_PINS);
  /** rata-rata level selama frame terakhir (untuk kecerahan LED, kecepatan motor) */
  avg = new Float32Array(MAX_PINS);
  /** pin yang dipakai sketsa */
  touched = new Uint8Array(MAX_PINS);
  /** waktu pulsa pemicu terakhir (HC-SR04), -1 = tidak ada */
  trigT = new Float64Array(MAX_PINS).fill(-1);
  /** status layar LCD 16x2 I2C */
  lcd = { on: false, backlight: true, rows: ['                ', '                '], col: 0, row: 0 };
  /** status tampilan 7-segment TM1637 per pasangan pin "clk:dio" */
  seg7 = new Map<string, { clk: number; dio: number; digits: number[]; colon: boolean; bright: number }>();
  /** status layar OLED SSD1306 128x64 I2C */
  oled = { on: false, invert: false, buf: new Uint8Array(128 * 64) };
  /** status strip/ring NeoPixel WS2812B per pin data */
  neopixels = new Map<number, { count: number; bright: number; pixels: number[] }>();
  /** tombol keypad aktif (jika tidak memakai Circuit.keypadKey) */
  keypadActiveKey = '';
  wifi = {
    status: WL_DISCONNECTED,
    ssid: '',
    ip: '0.0.0.0',
    rssi: 0,
    connectAt: -1,
    txCount: 0,
    lastUrl: '',
    lastPayload: '',
  };
  /** kait perekam tab Logika: tiap perubahan level pin (undefined = tanpa biaya) */
  onLevel?: (p: number, v: number, t: number) => void;
  /** kait perekam tab Logika: akhir tiap frame [t0, t1] (menangkap servo/ledc yang diatur di luar Board) */
  onFrame?: (t0: number, t1: number) => void;
  private riseT = new Float64Array(MAX_PINS).fill(-1);
  private acc = new Float64Array(MAX_PINS);
  private lastT = new Float64Array(MAX_PINS);

  get logicV(): number {
    return this.kind === 'esp32' ? 3.3 : 5;
  }

  get adcMax(): number {
    return this.kind === 'esp32' ? 4095 : 1023;
  }

  get i2cPins(): [number, number] {
    return this.kind === 'esp32' ? [21, 22] : [18, 19];
  }

  reset(kind?: BoardKind) {
    if (kind) this.kind = kind;
    this.mode.fill(0);
    this.out.fill(0);
    this.level.fill(0);
    this.pwm.fill(0);
    this.pwmHz.fill(0);
    this.dac.fill(0);
    this.fades.clear();
    this.toneHz.fill(0);
    this.toneLatch.fill(0);
    this.toneEnd.fill(0);
    this.servoUs.fill(0);
    this.avg.fill(0);
    this.touched.fill(0);
    this.trigT.fill(-1);
    this.lcd.on = false;
    this.lcd.backlight = true;
    this.lcd.rows[0] = '                ';
    this.lcd.rows[1] = '                ';
    this.lcd.col = 0;
    this.lcd.row = 0;
    this.seg7.clear();
    this.oled.on = false;
    this.oled.invert = false;
    this.oled.buf.fill(0);
    this.neopixels.clear();
    this.keypadActiveKey = '';
    this.wifi.status = WL_DISCONNECTED;
    this.wifi.ssid = '';
    this.wifi.ip = '0.0.0.0';
    this.wifi.rssi = 0;
    this.wifi.connectAt = -1;
    this.wifi.txCount = 0;
    this.wifi.lastUrl = '';
    this.wifi.lastPayload = '';
    this.riseT.fill(-1);
    this.acc.fill(0);
    this.lastT.fill(0);
  }

  private set(p: number, v: number, t: number) {
    if (t > this.lastT[p]) {
      this.acc[p] += this.level[p] * (t - this.lastT[p]);
      this.lastT[p] = t;
    }
    this.level[p] = v;
    this.onLevel?.(p, v, t);
  }

  setMode(p: number, m: number, t: number) {
    this.mode[p] = m;
    this.touched[p] = 1;
    if (m === OUTPUT) this.set(p, this.out[p], t);
    else {
      this.pwm[p] = 0;
      this.toneHz[p] = 0;
      this.set(p, 0, t);
    }
  }

  /** @returns false bila pin belum OUTPUT (hanya mengatur pull-up) */
  dWrite(p: number, v: number, t: number): boolean {
    this.touched[p] = 1;
    const was = this.out[p];
    this.out[p] = v;
    if (this.mode[p] !== OUTPUT) {
      this.mode[p] = v ? INPUT_PULLUP : INPUT;
      return false;
    }
    this.pwm[p] = 0;
    if (v && !was) this.riseT[p] = t;
    else if (!v && was && this.riseT[p] >= 0) {
      if (t - this.riseT[p] >= 2) this.trigT[p] = t;
      this.riseT[p] = -1;
    }
    this.set(p, v, t);
    return true;
  }

  aWrite(p: number, duty: number, t: number) {
    this.touched[p] = 1;
    this.mode[p] = OUTPUT;
    this.toneHz[p] = 0;
    this.dac[p] = 0;
    this.fades.delete(p);
    this.pwm[p] = duty > 0 && duty < 1 ? 1 : 0;
    this.out[p] = duty >= 0.5 ? 1 : 0;
    this.set(p, duty, t);
  }

  tone(p: number, hz: number, durMs: number, t: number) {
    this.touched[p] = 1;
    this.mode[p] = OUTPUT;
    this.toneHz[p] = hz;
    this.toneLatch[p] = hz;
    this.toneEnd[p] = durMs > 0 ? t + durMs * 1000 : 0;
    this.pwm[p] = 1;
    this.set(p, 0.5, t);
  }

  /** DAC: tegangan analog sungguhan 0..1 × 3,3 V */
  dacWrite(p: number, frac: number, t: number) {
    this.touched[p] = 1;
    this.mode[p] = OUTPUT;
    this.toneHz[p] = 0;
    this.pwm[p] = 0;
    this.servoUs[p] = 0;
    this.fades.delete(p);
    this.dac[p] = 1;
    this.out[p] = frac >= 0.5 ? 1 : 0;
    this.set(p, frac, t);
  }

  /** deep sleep: semua GPIO kembali mengambang, PWM/servo/nada berhenti */
  powerDown(t: number) {
    for (let p = 0; p < MAX_PINS; p++) {
      this.mode[p] = INPUT;
      this.out[p] = 0;
      this.pwm[p] = 0;
      this.pwmHz[p] = 0;
      this.dac[p] = 0;
      this.toneHz[p] = 0;
      this.toneEnd[p] = 0;
      this.servoUs[p] = 0;
      this.riseT[p] = -1;
      this.set(p, 0, t);
    }
    this.fades.clear();
  }

  noTone(p: number, t: number) {
    if (this.toneHz[p] <= 0) return;
    this.toneHz[p] = 0;
    this.toneEnd[p] = 0;
    this.pwm[p] = 0;
    this.out[p] = 0;
    this.set(p, 0, t);
  }

  /** tutup jendela frame [t0, t1]: hitung rata-rata level, matikan tone yang habis */
  frame(t0: number, t1: number) {
    const span = t1 - t0;
    for (const [p, f] of this.fades) {
      const k = f.t1 > f.t0 ? Math.min(1, Math.max(0, (t1 - f.t0) / (f.t1 - f.t0))) : 1;
      const v = f.v0 + (f.v1 - f.v0) * k;
      this.pwm[p] = v > 0 && v < 1 ? 1 : 0;
      this.out[p] = v >= 0.5 ? 1 : 0;
      this.set(p, v, Math.max(this.lastT[p], Math.min(t1, f.t1)));
      if (k >= 1) this.fades.delete(p);
    }
    for (let p = 0; p < MAX_PINS; p++) {
      if (this.toneHz[p] > 0 && this.toneEnd[p] > 0 && t1 >= this.toneEnd[p]) this.noTone(p, this.toneEnd[p]);
      if (t1 > this.lastT[p]) {
        this.acc[p] += this.level[p] * (t1 - this.lastT[p]);
        this.lastT[p] = t1;
      }
      this.avg[p] = span > 0 ? Math.min(1, this.acc[p] / span) : this.level[p];
      this.acc[p] = 0;
    }
    this.onFrame?.(t0, t1);
    if (this.wifi.connectAt >= 0 && t1 >= this.wifi.connectAt) {
      this.wifi.status = WL_CONNECTED;
      this.wifi.ip = '192.168.1.42';
      this.wifi.rssi = -54;
      this.wifi.connectAt = -1;
    }
  }
}

/** Jembatan ke rangkaian di meja: apa yang "dilihat" pin masukan. */
export interface IO {
  /** `clock` (µs) = jam pernyataan yang membaca; dipakai alat berwaktu-tepat seperti gerbang cahaya */
  digitalIn(pin: number, clock?: number): number;
  analogIn(pin: number): number;
  /** lebar pulsa (µs) pada pin, 0 bila tidak ada */
  pulse(pin: number, level: number, clock: number): number;
  dht(pin: number): { t: number; h: number } | null;
  keypadKey?(rowPins: number[], colPins: number[]): string;
  /** kondisi korsleting aktif saat ini (pin OUTPUT vs rel / pin OUTPUT lain) */
  contention?(): { key: string; msg: string }[];
  /** UID kartu di atas RC522 dengan SDA di pin `ss` ('' = tidak ada) */
  rfidCard?(ss: number): string;
  /** bacaan mentah HX711 (null = modul tidak menjawab) */
  hx711Raw?(dt: number, sck: number): number | null;
  /** gerakkan stepper; arah efektif 1/−1, 0 = urutan pin salah, null = tak ada stepper bertenaga */
  stepperStep?(pins: number[], steps: number, rpm: number): number | null;
  /** balasan server tiruan untuk HTTP GET (diatur di Inspector ESP32) */
  serverReply?(): string | undefined;
  /** nilai touchRead() pin sentuh ESP32 (kecil = disentuh) */
  touchValue?(pin: number): number;
  /** jam awal NTP yang diatur di Inspector ESP32 ('HH:MM' / 'HH:MM:SS'), '' = jam nyata */
  ntpStart?(): string;
  /** kualitas sinyal router WiFi dari Inspector ESP32 */
  wifiEnv?(): 'kuat' | 'lemah' | 'mati';
  /** sketsa baru saja menulis pin digital pada jam `clock` (modul berbasis tepi seperti 74HC595, elektromagnet) */
  pinWritten?(pin: number, clock?: number): void;
  /**
   * Alat berwaktu-tepat (gerbang cahaya): pulsa `level` pertama yang dimulai setelah `clock` dan selesai dalam
   * `timeout` µs → jam awal & lebar tepat. null = habis waktu; undefined = pin bukan alat semacam itu.
   */
  pulseAt?(pin: number, level: number, clock: number, timeout: number): { start: number; width: number } | null | undefined;
  /** tepi tepat pada selang jam (from, to] untuk interupsi; undefined = pin bukan alat berwaktu-tepat */
  edges?(pin: number, from: number, to: number): { t: number; level: number }[] | undefined;
  /** perangkat I²C yang menjawab (alamat 7-bit) */
  i2cDevices?(): { addr: number; type: string; id: string }[];
  /** RTC DS3231 di bus I²C: detik epoch (waktu lokal), bendera OSF, suhu chip (null = tidak menjawab) */
  rtcGet?(): { epoch: number; lostPower: boolean; tempC: number } | null;
  /** atur jam RTC (rtc.adjust); false = RTC tidak menjawab */
  rtcSet?(epoch: number): boolean;
}

/** isi flash NVS (Preferences): namespace → kunci → nilai bertipe */
export type NvsEntry = { t: string; v: number | string };
export type NvsStore = Map<string, Map<string, NvsEntry>>;

export const WAKE_UNDEFINED = 0;
export const WAKE_EXT0 = 2;
export const WAKE_EXT1 = 3;
export const WAKE_TIMER = 4;
export const WAKE_TOUCHPAD = 5;

/** kejadian papan untuk log UI (tidur/bangun) */
export interface BoardEvent { kind: 'sleep' | 'wake' | 'wifi'; msg: string }

// ───────────────────────── ArduinoJson ─────────────────────────
// Nilai JSON disimpan sebagai nilai JS (Map menjaga urutan kunci seperti ArduinoJson).
// JsonDocument/JsonObject/JsonArray/JsonVariant di sketsa = JRef: dokumen + jalur kunci.

export type JV = null | boolean | number | string | JV[] | Map<string, JV>;
interface JHolder {
  root: JV;
}

/** batas kedalaman sarang JSON (ARDUINOJSON_DEFAULT_NESTING_LIMIT) */
const JSON_NESTING = 10;

export class JRef {
  constructor(public h: JHolder, public p: (string | number)[]) {}

  get(): JV | undefined {
    let v: any = this.h.root;
    for (const k of this.p) {
      if (typeof k === 'number') {
        if (!Array.isArray(v)) return undefined;
        v = v[k];
      } else {
        if (!(v instanceof Map)) return undefined;
        v = v.get(k);
      }
      if (v === undefined) return undefined;
    }
    return v;
  }

  /** tulis nilai, membuat objek/larik perantara bila perlu (seperti doc["a"]["b"] = 1) */
  set(val: JV): boolean {
    if (!this.p.length) {
      this.h.root = val;
      return true;
    }
    const put = (node: any, i: number): any => {
      const k = this.p[i];
      const last = i === this.p.length - 1;
      if (typeof k === 'number') {
        const arr = Array.isArray(node) ? node : node === null || node === undefined ? [] : null;
        if (!arr || k < 0 || k > 4096) return undefined;
        while (arr.length < k) arr.push(null);
        const nv = last ? val : put(arr[k], i + 1);
        if (nv === undefined) return undefined;
        arr[k] = nv;
        return arr;
      }
      const m = node instanceof Map ? node : node === null || node === undefined ? new Map<string, JV>() : null;
      if (!m) return undefined;
      const nv = last ? val : put(m.get(k), i + 1);
      if (nv === undefined) return undefined;
      m.set(k, nv);
      return m;
    };
    const r = put(this.h.root, 0);
    if (r === undefined) return false;
    this.h.root = r;
    return true;
  }

  child(key: string | number): JRef {
    return new JRef(this.h, [...this.p, key]);
  }

  /** if (doc["ok"]) … — seperti as<bool>() */
  toBool(): boolean {
    const v = this.get();
    return typeof v === 'boolean' ? v : typeof v === 'number' ? v !== 0 : false;
  }

  toString(): string {
    return jsonText(this.get() ?? null);
  }
}

const jsonNum = (v: number): string => {
  if (!Number.isFinite(v)) return 'null';
  if (Number.isInteger(v) && Math.abs(v) < 1e15) return String(v);
  return String(Number(v.toPrecision(9)));
};
const jsonStr = (s: string): string => {
  let o = '"';
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    const k = c.charCodeAt(0);
    if (c === '"') o += '\\"';
    else if (c === '\\') o += '\\\\';
    else if (c === '\n') o += '\\n';
    else if (c === '\r') o += '\\r';
    else if (c === '\t') o += '\\t';
    else if (c === '\b') o += '\\b';
    else if (c === '\f') o += '\\f';
    else if (k < 0x20) o += '\\u' + k.toString(16).padStart(4, '0');
    else o += c;
  }
  return o + '"';
};

/** serializeJson / serializeJsonPretty (format sama dengan ArduinoJson) */
export function jsonText(v: JV | undefined, pretty = false, ind = 0): string {
  if (v === null || v === undefined) return 'null';
  if (typeof v === 'boolean') return v ? 'true' : 'false';
  if (typeof v === 'number') return jsonNum(v);
  if (typeof v === 'string') return jsonStr(v);
  const nl = pretty ? '\r\n' : '';
  const pad = (d: number) => (pretty ? '  '.repeat(d) : '');
  if (Array.isArray(v)) {
    if (!v.length) return '[]';
    return '[' + nl + v.map((x) => pad(ind + 1) + jsonText(x, pretty, ind + 1)).join(',' + nl) + nl + pad(ind) + ']';
  }
  if (!v.size) return '{}';
  const parts: string[] = [];
  for (const [k, x] of v) parts.push(pad(ind + 1) + jsonStr(k) + (pretty ? ': ' : ':') + jsonText(x, pretty, ind + 1));
  return '{' + nl + parts.join(',' + nl) + nl + pad(ind) + '}';
}

export const DESER_CODES = ['Ok', 'EmptyInput', 'IncompleteInput', 'InvalidInput', 'NoMemory', 'TooDeep'] as const;

/** hasil deserializeJson(): bernilai benar (if (err)) bila gagal */
export class DesErr {
  constructor(public code: number) {}
  toBool() {
    return this.code !== 0;
  }
  toCmp() {
    return this.code;
  }
  toString() {
    return DESER_CODES[this.code] ?? 'InvalidInput';
  }
}

/** pengurai JSON seperti ArduinoJson: komentar & petik tunggal boleh, sisa teks setelah nilai pertama diabaikan */
export function parseJson(src: string): { code: number; v: JV } {
  let i = 0;
  const n = src.length;
  class Fail {
    constructor(public code: number) {}
  }
  const ws = () => {
    for (;;) {
      while (i < n && ' \t\r\n'.includes(src[i])) i++;
      if (src[i] === '/' && src[i + 1] === '/') { while (i < n && src[i] !== '\n') i++; continue; }
      if (src[i] === '/' && src[i + 1] === '*') {
        const e = src.indexOf('*/', i + 2);
        if (e < 0) throw new Fail(2);
        i = e + 2;
        continue;
      }
      break;
    }
  };
  const str = (q: string): string => {
    i++;
    let o = '';
    for (;;) {
      if (i >= n) throw new Fail(2);
      const c = src[i++];
      if (c === q) return o;
      if (c !== '\\') { o += c; continue; }
      if (i >= n) throw new Fail(2);
      const e = src[i++];
      const map: Record<string, string> = { n: '\n', r: '\r', t: '\t', b: '\b', f: '\f', '/': '/', '\\': '\\', '"': '"', "'": "'" };
      if (e === 'u') {
        const h = src.slice(i, i + 4);
        if (h.length < 4) throw new Fail(2);
        if (!/^[0-9a-fA-F]{4}$/.test(h)) throw new Fail(3);
        o += String.fromCharCode(parseInt(h, 16));
        i += 4;
      } else if (e in map) o += map[e];
      else throw new Fail(3);
    }
  };
  const val = (depth: number): JV => {
    ws();
    if (i >= n) throw new Fail(2);
    const c = src[i];
    if (c === '{' || c === '[') {
      if (depth >= JSON_NESTING) throw new Fail(5);
      i++;
      if (c === '[') {
        const a: JV[] = [];
        ws();
        if (src[i] === ']') { i++; return a; }
        for (;;) {
          a.push(val(depth + 1));
          ws();
          if (i >= n) throw new Fail(2);
          if (src[i] === ',') { i++; continue; }
          if (src[i] === ']') { i++; return a; }
          throw new Fail(3);
        }
      }
      const m = new Map<string, JV>();
      ws();
      if (src[i] === '}') { i++; return m; }
      for (;;) {
        ws();
        if (i >= n) throw new Fail(2);
        let k: string;
        if (src[i] === '"' || src[i] === "'") k = str(src[i]);
        else {
          const id = /^[A-Za-z_$][\w$]*/.exec(src.slice(i));
          if (!id) throw new Fail(3);
          k = id[0];
          i += k.length;
        }
        ws();
        if (i >= n) throw new Fail(2);
        if (src[i] !== ':') throw new Fail(3);
        i++;
        m.set(k, val(depth + 1));
        ws();
        if (i >= n) throw new Fail(2);
        if (src[i] === ',') { i++; continue; }
        if (src[i] === '}') { i++; return m; }
        throw new Fail(3);
      }
    }
    if (c === '"' || c === "'") return str(c);
    const lit = /^(true|false|null)/.exec(src.slice(i, i + 5));
    if (lit) {
      i += lit[0].length;
      return lit[0] === 'null' ? null : lit[0] === 'true';
    }
    for (const w of ['true', 'false', 'null']) if (src.length - i < w.length && w.startsWith(src.slice(i))) throw new Fail(2);
    const num = /^-?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?/.exec(src.slice(i, i + 64));
    if (num) {
      i += num[0].length;
      return Number(num[0]);
    }
    if (c === '-' && i + 1 >= n) throw new Fail(2);
    throw new Fail(3);
  };
  ws();
  if (i >= n) return { code: 1, v: null };
  try {
    return { code: 0, v: val(0) };
  } catch (e) {
    if (e instanceof Fail) return { code: e.code, v: null };
    throw e;
  }
}

const jget = (ref: any): JV | undefined => (ref instanceof JRef ? ref.get() : ref);
const INT_ST = new Set(['int', 'uint', 'long', 'ulong', 'byte', 'char']);

/** nilai sketsa (bertipe statis ty) → nilai JSON */
function toJV(v: any, ty: RT): JV {
  if (v instanceof JRef) {
    const x = v.get();
    return x === undefined ? null : cloneJV(x);
  }
  if (ty === 'bool') return !!v;
  if (ty === 'str') return String(v);
  if (typeof v === 'number') return v;
  if (typeof v === 'string') return v;
  return null;
}
function cloneJV(v: JV): JV {
  if (Array.isArray(v)) return v.map(cloneJV);
  if (v instanceof Map) return new Map([...v].map(([k, x]) => [k, cloneJV(x)] as [string, JV]));
  return v;
}

export const VARIANT: VariantOps = {
  index(ref, key) {
    if (!(ref instanceof JRef)) return new JRef({ root: null }, []);
    return ref.child(typeof key === 'number' ? Math.trunc(key) : String(key));
  },
  set(ref, v, ty) {
    if (ref instanceof JRef) ref.set(toJV(v, ty));
  },
  conv(ref, st, wide) {
    const v = jget(ref);
    switch (st) {
      case 'float': return typeof v === 'number' ? v : typeof v === 'boolean' ? +v : 0;
      case 'bool': return v === true || (typeof v === 'number' && v !== 0) ? 1 : 0;
      case 'String': return typeof v === 'string' ? v : v === null || v === undefined ? '' : jsonText(v);
      case 'obj': return ref;
      case 'dyn':
        if (typeof v === 'number' || typeof v === 'string') return v;
        if (typeof v === 'boolean') return v ? 1 : 0;
        return v === null || v === undefined ? 0 : jsonText(v);
      default:
        if (INT_ST.has(st)) return typeof v === 'number' ? coerce(st, Math.trunc(v), wide) : typeof v === 'boolean' ? +v : 0;
        return 0;
    }
  },
  orDefault(ref, d, _ty, st, wide) {
    const v = jget(ref);
    switch (st) {
      case 'String': return typeof v === 'string' ? v : d;
      case 'float': return typeof v === 'number' ? v : d;
      case 'bool': return typeof v === 'boolean' ? (v ? 1 : 0) : d;
      default: return typeof v === 'number' && Number.isInteger(v) ? coerce(st, v, wide) : d;
    }
  },
};

/** cek tipe untuk .is<T>() */
function jsonIs(v: JV | undefined, targ: { base: string; cls?: string }): boolean {
  if (targ.cls === 'JsonObject' || targ.cls === 'JsonObjectConst') return v instanceof Map;
  if (targ.cls === 'JsonArray' || targ.cls === 'JsonArrayConst') return Array.isArray(v);
  if (targ.cls) return v !== undefined;
  if (targ.base === 'float') return typeof v === 'number';
  if (targ.base === 'bool') return typeof v === 'boolean';
  if (targ.base === 'String') return typeof v === 'string';
  if (INT_ST.has(targ.base)) return typeof v === 'number' && Number.isInteger(v);
  return false;
}

export class Runtime {
  board = new Board();
  /** jaringan tiruan: web server di papan & broker MQTT */
  readonly net = new NetSim();
  /** Bluetooth Serial & ESP-NOW tiruan */
  readonly radio = new RadioSim();
  /** callback asinkron (ESP-NOW) yang menunggu dijalankan di titik jeda */
  asyncCbs = { nowRecv: null as FuncInfo | null, nowSend: null as FuncInfo | null };

  /** perlu memeriksa interupsi/callback di titik jeda (delay dipotong per frame) */
  needsTick(): boolean {
    return this.irqs.size > 0 || !!this.asyncCbs.nowRecv || !!this.asyncCbs.nowSend;
  }
  rx: number[] = [];
  serialBegun = false;
  baud = 0;
  timeoutMs = 1000;
  /** jumlah karakter terkirim (untuk LED TX) */
  txCount = 0;
  private txBusyUntil = 0;
  private seed = 0x2f6e2b1;
  private warned = new Set<string>();

  /** flash NVS — TIDAK dihapus saat reset/unggah ulang (seperti papan asli) */
  nvs: NvsStore = new Map();
  /** bertambah tiap isi NVS berubah (untuk UI & penyimpanan) */
  nvsVersion = 0;
  /** deep sleep & sumber bangun */
  sleep = {
    active: false,
    /** jam (µs) bangun oleh timer, Infinity = tanpa timer */
    until: Infinity,
    timerUs: 0,
    ext0: null as { pin: number; level: number } | null,
    touch: null as { pin: number; thr: number } | null,
    touchWake: false,
    cause: WAKE_UNDEFINED,
    boots: 1,
    sleptAt: 0,
  };
  /** jam sistem (time()) & sinkronisasi NTP */
  clock = {
    requested: false,
    synced: false,
    syncAt: -1,
    /** detik epoch pada jam simulasi 0, berlaku setelah tersinkron */
    base: 0,
    /** offset zona waktu + DST (detik) */
    offset: 0,
  };
  /** penyedia jam dunia nyata (detik epoch); test bisa menggantinya agar hasil tetap */
  wallClock: () => number = () => Date.now() / 1000;
  /** kanal & pin ledc ESP32 */
  ledc = {
    api: '' as '' | 'v2' | 'v3',
    ch: new Map<number, { freq: number; res: number; duty: number }>(),
    pins: new Map<number, number>(),
  };
  events: BoardEvent[] = [];
  /** interupsi pin yang terpasang: pin → mode, ISR, level terakhir */
  irqs = new Map<number, { mode: number; fn: FuncInfo; last: number; name: string; at?: number }>();
  /** noInterrupts() menonaktifkan, interrupts() mengaktifkan lagi */
  irqEnabled = true;
  /** sedang menjalankan ISR (ISR tidak bersarang) */
  inIsr = false;
  /** jumlah ISR yang sudah dijalankan (untuk UI/test) */
  isrCount = 0;
  /** WiFi realistis: router mati sementara, auto-reconnect, gagal sambung */
  wifiX = { outageUntil: -1, pendingOutage: 0, failAt: -1, autoReconnect: true, manualOff: false, wasUp: false, mode: 0 };

  /** UI: router dimatikan selama `sec` detik (diterapkan pada jam simulasi berikutnya) */
  routerOutage(sec: number) {
    this.wifiX.pendingOutage = Math.max(0, sec);
  }

  wifiEnv(): 'kuat' | 'lemah' | 'mati' {
    return this.io?.wifiEnv?.() ?? 'kuat';
  }

  /** jeda sambung WiFi (µs) sesuai kualitas sinyal */
  wifiConnectUs(): number {
    return this.wifiEnv() === 'lemah' ? 4_500_000 : 1_200_000;
  }

  /** perbarui keadaan WiFi pada jam `clock`: router mati, sambung ulang otomatis, RSSI */
  wifiTick(clock: number) {
    const b = this.board;
    if (b.kind !== 'esp32') return;
    const w = b.wifi;
    const x = this.wifiX;
    if (x.pendingOutage > 0) {
      x.outageUntil = clock + x.pendingOutage * 1e6;
      x.pendingOutage = 0;
    }
    const env = this.wifiEnv();
    const down = env === 'mati' || clock < x.outageUntil;
    if (w.connectAt >= 0 && clock >= w.connectAt && !down) {
      w.status = WL_CONNECTED;
      w.ip = '192.168.1.42';
      w.connectAt = -1;
    }
    if (down) {
      if (w.status === WL_CONNECTED) {
        w.status = WL_CONNECTION_LOST;
        w.ip = '0.0.0.0';
        w.rssi = 0;
        x.wasUp = true;
        if (this.net.mqtt.connected) this.net.mqttDisconnect();
        this.events.push({ kind: 'wifi', msg: 'WiFi terputus — router tidak menjawab' });
      }
      if (w.connectAt >= 0) {
        w.connectAt = -1;
        x.failAt = clock + 2_500_000;
      }
      if (x.failAt >= 0 && clock >= x.failAt) {
        x.failAt = -1;
        if (w.status !== WL_CONNECTION_LOST) w.status = WL_NO_SSID_AVAIL;
      }
    } else {
      x.failAt = -1;
      const lost = w.status === WL_CONNECTION_LOST || w.status === WL_NO_SSID_AVAIL;
      if (lost && w.ssid && x.autoReconnect && !x.manualOff && w.connectAt < 0) {
        w.connectAt = clock + this.wifiConnectUs();
        this.events.push({ kind: 'wifi', msg: 'Router menyala lagi — ESP32 menyambung ulang otomatis' });
      }
    }
    if (w.status === WL_CONNECTED) {
      // RSSI berfluktuasi sedikit
      const base = env === 'lemah' ? -82 : -54;
      w.rssi = base + Math.round(Math.sin(clock / 7.3e5) * 2 + Math.sin(clock / 2.9e6) * 1.5);
    }
  }

  constructor(
    public io: IO,
    private onSerial: (s: string) => void,
    private onWarn: (msg: string) => void,
  ) {}

  reset(kind?: BoardKind) {
    this.board.reset(kind);
    this.rx.length = 0;
    this.serialBegun = false;
    this.baud = 0;
    this.timeoutMs = 1000;
    this.txCount = 0;
    this.txBusyUntil = 0;
    this.seed = 0x2f6e2b1;
    this.warned.clear();
    this.shorts.clear();
    this.net.reset();
    this.resetPeripherals();
    const sl = this.sleep;
    sl.active = false;
    sl.until = Infinity;
    sl.timerUs = 0;
    sl.ext0 = null;
    sl.touch = null;
    sl.touchWake = false;
    sl.cause = WAKE_UNDEFINED;
    sl.boots = 1;
    sl.sleptAt = 0;
    this.clock.synced = false;
    this.clock.base = 0;
    this.events.length = 0;
  }

  /** keadaan periferal yang hilang saat chip reboot (termasuk bangun dari deep sleep) */
  resetPeripherals() {
    const x = this.wifiX;
    x.failAt = -1;
    x.autoReconnect = true;
    x.manualOff = false;
    x.wasUp = false;
    x.mode = 0;
    this.irqs.clear();
    this.asyncCbs.nowRecv = null;
    this.asyncCbs.nowSend = null;
    this.radio.reset();
    this.irqEnabled = true;
    this.inIsr = false;
    this.ledc.api = '';
    this.ledc.ch.clear();
    this.ledc.pins.clear();
    this.clock.requested = false;
    this.clock.syncAt = -1;
    this.clock.offset = 0;
  }

  warn(msg: string, key: string) {
    if (this.warned.has(key)) return;
    this.warned.add(key);
    this.onWarn(msg);
  }

  /** kondisi korsleting yang sedang aktif (key → pesan) */
  private shorts = new Set<string>();

  /**
   * Periksa perebutan tegangan (pin OUTPUT melawan rel GND/5V/3.3V, atau dua pin OUTPUT berbeda level)
   * lewat io.contention(). Tiap kondisi diperingatkan sekali sampai kondisinya hilang.
   * Aman dipanggil berulang kali; mengembalikan jumlah kondisi yang sedang aktif.
   */
  checkShorts(): number {
    const list = this.io?.contention?.() ?? [];
    const now = new Set<string>();
    for (const c of list) {
      now.add(c.key);
      if (!this.shorts.has(c.key)) this.onWarn(c.msg);
    }
    this.shorts = now;
    return now.size;
  }

  rnd(): number {
    let t = (this.seed += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  setSeed(s: number) {
    this.seed = s | 0;
  }

  print(s: string, it: Interp) {
    if (!this.serialBegun) {
      this.warn('Serial.print() dipanggil sebelum Serial.begin(9600) — tidak ada data yang terkirim', 'nobegin');
      return;
    }
    if (!s.length) return;
    // UART: tiap karakter butuh 10 bit; buffer 64 byte. Bila penuh, sketsa menunggu.
    const charUs = 1e7 / this.baud;
    const start = Math.max(it.clock, this.txBusyUntil);
    this.txBusyUntil = start + s.length * charUs;
    const cap = 64 * charUs;
    if (this.txBusyUntil - it.clock > cap) it.clock = this.txBusyUntil - cap;
    it.clock += 12 + s.length * 2;
    this.txCount += s.length;
    this.onSerial(s);
  }

  feed(text: string) {
    for (let i = 0; i < text.length; i++) this.rx.push(text.charCodeAt(i) & 0xff);
  }
}

const truthy = (v: any) => (typeof v === 'number' ? v !== 0 : !!v);
const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);

function intBase(v: number, base: number): string {
  switch (base | 0) {
    case 16: return (v >>> 0).toString(16).toUpperCase();
    case 8: return (v >>> 0).toString(8);
    case 2: return (v >>> 0).toString(2);
    default: return String(Math.trunc(v));
  }
}

function fmtPrint(a: any[], n: Node): string {
  if (!a.length) return '';
  const ty: RT = n.args[0].ty;
  const v = a[0];
  if (ty === 'float') return fmtFloat(v, a.length > 1 ? a[1] : 2);
  if (ty === 'str') return v;
  if (ty === 'obj') {
    const t = printTm(v, a[1]);
    if (t !== null) return t;
  }
  if (ty === 'char') return a.length > 1 ? intBase(v, a[1]) : String.fromCharCode(v & 0xff);
  if (ty === 'int' || ty === 'bool') return a.length > 1 ? intBase(v, a[1]) : String(v);
  return toStr(v, ty);
}

export function makeHost(rt: Runtime): Host {
  const b = rt.board;

  const pin = (v: any, it: Interp, fn: string): number => {
    const p = v | 0;
    if (typeof v !== 'number' || p !== v) {
      throw it.rte(`${fn}(): nomor pin '${v}' tidak valid`);
    }
    if (b.kind === 'esp32') {
      if (!ESP32_PINS.has(p)) {
        throw it.rte(`${fn}(): pin GPIO${v} tidak tersedia pada ESP32 DevKit V1`);
      }
    } else if (p < 0 || p >= NPINS) {
      throw it.rte(`${fn}(): pin ${v} tidak ada di Arduino Uno (pakai 0–13 atau A0–A5)`);
    }
    return p;
  };

  const guardOutput = (p: number, it: Interp, fn: string) => {
    if (b.kind === 'esp32' && ESP32_INPUT_ONLY.has(p)) {
      throw it.rte(`${fn}(): ${pinName(p, 'esp32')} hanya mendukung INPUT (tidak bisa digunakan sebagai keluaran)`);
    }
  };

  /** nomor interupsi → pin. Uno: hanya interupsi 0 (D2) dan 1 (D3); ESP32: semua GPIO */
  const irqPin = (num: number, it: Interp, fn: string): number => {
    if (b.kind === 'esp32') {
      if (!ESP32_PINS.has(num)) {
        rt.warn(`${fn}(): GPIO${num} tidak ada di ESP32 DevKit — tulis ${fn}(digitalPinToInterrupt(pin), …)`, 'irqpin' + num);
        return -1;
      }
      return num;
    }
    if (num === 0) return 2;
    if (num === 1) return 3;
    rt.warn(
      num === -1
        ? `${fn}(): pin itu tidak mendukung interupsi di Arduino Uno — hanya D2 dan D3 yang bisa`
        : `${fn}(${num}, …): Arduino Uno hanya punya interupsi 0 (D2) dan 1 (D3). Tulis ${fn}(digitalPinToInterrupt(2), …)`,
      'irqnum' + num,
    );
    void it;
    return -1;
  };
  const irqLevel = (p: number): number => (b.mode[p] === OUTPUT ? b.out[p] : rt.io.digitalIn(p) ? 1 : 0);

  const math1 = (f: (x: number) => number): Builtin => ({ ret: 'float', argc: [1, 1], fn: (a) => f(+a[0]) });
  const chr1 = (f: (c: string) => boolean): Builtin => ({
    ret: 'bool', argc: [1, 1], fn: (a) => (f(String.fromCharCode(a[0] & 0xff)) ? 1 : 0),
  });
  const unsupported = (name: string): Builtin => ({
    ret: 'void',
    fn: (_a, it) => { throw it.rte(`${name}() belum didukung di simulator ini`); },
  });

  const fns: Record<string, Builtin> = {
    pinMode: {
      ret: 'void', argc: [2, 2],
      fn: (a, it) => {
        const p = pin(a[0], it, 'pinMode');
        let m = a[1] | 0;
        // ESP32: INPUT_PULLDOWN (pin mengambang dibaca LOW — sama seperti bawaan simulator)
        if (m === 9 && b.kind === 'esp32') m = INPUT;
        if (m < 0 || m > 2) throw it.rte(`pinMode(): mode harus INPUT, OUTPUT, ${b.kind === 'esp32' ? 'INPUT_PULLUP, atau INPUT_PULLDOWN' : 'atau INPUT_PULLUP'}`);
        if (m === OUTPUT) guardOutput(p, it, 'pinMode');
        it.clock += 3;
        b.setMode(p, m, it.clock);
        rt.checkShorts();
      },
    },
    digitalWrite: {
      ret: 'void', argc: [2, 2],
      fn: (a, it) => {
        const p = pin(a[0], it, 'digitalWrite');
        guardOutput(p, it, 'digitalWrite');
        it.clock += 4;
        if (!b.dWrite(p, truthy(a[1]) ? 1 : 0, it.clock)) {
          rt.warn(
            `digitalWrite(${pinName(p, b.kind)}, …) tanpa pinMode(${pinName(p, b.kind)}, OUTPUT) — pin belum menjadi keluaran, hanya pull-up lemah`,
            'nomode' + p,
          );
        } else {
          rt.checkShorts();
          rt.io.pinWritten?.(p, it.clock);
        }
      },
    },
    digitalRead: {
      ret: 'int', argc: [1, 1],
      fn: (a, it) => {
        const p = pin(a[0], it, 'digitalRead');
        it.clock += 3;
        b.touched[p] = 1;
        return b.mode[p] === OUTPUT ? b.out[p] : rt.io.digitalIn(p, it.clock);
      },
    },
    analogRead: {
      ret: 'int', argc: [1, 1],
      fn: (a, it) => {
        let p = a[0] | 0;
        if (typeof a[0] !== 'number' || p !== a[0]) {
          throw it.rte(`analogRead(): pin '${a[0]}' tidak valid`);
        }
        if (b.kind === 'esp32') {
          if (!ESP32_ADC_PINS.has(p)) {
            throw it.rte(`analogRead(): ${pinName(p, 'esp32')} tidak memiliki ADC di ESP32`);
          }
          syncWifi(it.clock);
          if (ESP32_ADC2_PINS.has(p) && (b.wifi.status === WL_CONNECTED || b.wifi.connectAt >= 0)) {
            rt.warn(
              `analogRead(${pinName(p, 'esp32')}): pin ini memakai ADC2, yang dipakai juga oleh WiFi — saat WiFi aktif hasilnya tidak bisa diandalkan di ESP32 asli. Pindahkan sensor ke pin ADC1 (GPIO32–39).`,
              'adc2wifi' + p,
            );
          }
        } else {
          if (p >= 0 && p <= 5) p += 14;
          if (p < 14 || p > 19) throw it.rte(`analogRead(): pin ${a[0]} bukan pin analog — pakai A0 sampai A5`);
        }
        it.clock += 108;
        b.touched[p] = 1;
        return rt.io.analogIn(p);
      },
    },
    analogWrite: {
      ret: 'void', argc: [2, 2],
      fn: (a, it) => {
        const p = pin(a[0], it, 'analogWrite');
        guardOutput(p, it, 'analogWrite');
        const v = clamp(a[1] | 0, 0, 255);
        it.clock += 8;
        if (b.kind === 'uno' && !PWM_PINS.has(p)) {
          rt.warn(`analogWrite(${pinName(p, b.kind)}, …): pin ini tidak punya PWM (~). Pakai pin 3, 5, 6, 9, 10, atau 11`, 'nopwm' + p);
          b.aWrite(p, v >= 128 ? 1 : 0, it.clock);
        } else b.aWrite(p, v / 255, it.clock);
        rt.checkShorts();
      },
    },
    delay: {
      ret: 'void', bl: true, gen: true, argc: [1, 1],
      *fn(a, it) {
        const end = it.clock + Math.max(0, +a[0] || 0) * 1000;
        if (rt.inIsr) {
          rt.warn('delay() di dalam ISR (fungsi interupsi) tidak berjalan semestinya — di papan asli millis() berhenti selama ISR. Buat ISR sesingkat mungkin: cukup ubah variabel volatile.', 'isr-delay');
          return;
        }
        if (!rt.needsTick()) {
          it.clock = end;
          // FreeRTOS: delay() memblokir tugas ini dan menyerahkan CPU ke tugas lain
          if (it.multitask) yield* it.tick();
          return;
        }
        // interupsi aktif: tidur per potongan frame agar ISR bisa menyela delay()
        while (it.clock < end) {
          if (it.deadline > it.clock) it.clock = Math.min(end, it.deadline);
          if (it.clock < end) yield* it.tick();
        }
      },
    },
    delayMicroseconds: { ret: 'void', bl: true, argc: [1, 1], fn: (a, it) => { it.clock += Math.max(0, +a[0] || 0); } },
    millis: { ret: 'int', ct: 'ulong', argc: [0, 0], fn: (_a, it) => Math.floor((it.clock - it.bootClock) / 1000) >>> 0 },
    micros: { ret: 'int', ct: 'ulong', argc: [0, 0], fn: (_a, it) => (Math.floor((it.clock - it.bootClock) / 4) * 4) >>> 0 },
    tone: {
      ret: 'void', argc: [2, 3],
      fn: (a, it) => {
        const p = pin(a[0], it, 'tone');
        guardOutput(p, it, 'tone');
        const hz = +a[1];
        it.clock += 30;
        if (!(hz > 0)) { b.noTone(p, it.clock); return; }
        b.tone(p, clamp(hz, 31, 20000), a.length > 2 ? +a[2] : 0, it.clock);
        rt.checkShorts();
      },
    },
    noTone: { ret: 'void', argc: [1, 1], fn: (a, it) => { b.noTone(pin(a[0], it, 'noTone'), it.clock); it.clock += 10; } },
    pulseIn: {
      ret: 'int', ct: 'ulong', bl: true, argc: [2, 3],
      fn: (a, it) => {
        const p = pin(a[0], it, 'pulseIn');
        const timeout = a.length > 2 ? Math.max(1, +a[2]) : 1e6;
        // alat berwaktu-tepat: tunggu awal pulsa yang sebenarnya, jam maju ke ujung pulsa (+±4 µs keluar fungsi)
        const ex = b.mode[p] === OUTPUT ? undefined : rt.io.pulseAt?.(p, truthy(a[1]) ? 1 : 0, it.clock, timeout);
        if (ex !== undefined) {
          if (ex === null) {
            it.clock += timeout;
            return 0;
          }
          it.clock = Math.max(it.clock, ex.start + ex.width) + 4;
          return Math.max(1, Math.round(ex.width));
        }
        const d = rt.io.pulse(p, truthy(a[1]) ? 1 : 0, it.clock);
        if (d > 0 && d < timeout) {
          it.clock += 450 + d;
          return Math.round(d);
        }
        it.clock += timeout;
        return 0;
      },
    },

    // ── matematika ──
    map: {
      ret: 'int', ct: 'long', argc: [5, 5],
      fn: (a) => {
        const x = Math.trunc(a[0]), i0 = Math.trunc(a[1]), i1 = Math.trunc(a[2]), o0 = Math.trunc(a[3]), o1 = Math.trunc(a[4]);
        if (i1 === i0) return o0;
        return Math.trunc(((x - i0) * (o1 - o0)) / (i1 - i0)) + o0;
      },
    },
    constrain: { ret: 'num', argc: [3, 3], fn: (a) => (a[0] < a[1] ? a[1] : a[0] > a[2] ? a[2] : a[0]) },
    min: { ret: 'num', argc: [2, 2], fn: (a) => Math.min(a[0], a[1]) },
    max: { ret: 'num', argc: [2, 2], fn: (a) => Math.max(a[0], a[1]) },
    abs: { ret: 'same', argc: [1, 1], fn: (a) => Math.abs(a[0]) },
    sq: { ret: 'same', argc: [1, 1], fn: (a) => a[0] * a[0] },
    sqrt: math1(Math.sqrt),
    sin: math1(Math.sin),
    cos: math1(Math.cos),
    tan: math1(Math.tan),
    asin: math1(Math.asin),
    acos: math1(Math.acos),
    atan: math1(Math.atan),
    log: math1(Math.log),
    log10: math1(Math.log10),
    exp: math1(Math.exp),
    fabs: math1(Math.abs),
    floor: math1(Math.floor),
    ceil: math1(Math.ceil),
    radians: math1((x) => (x * Math.PI) / 180),
    degrees: math1((x) => (x * 180) / Math.PI),
    round: { ret: 'int', argc: [1, 1], fn: (a) => (a[0] >= 0 ? Math.floor(a[0] + 0.5) : Math.ceil(a[0] - 0.5)) },
    pow: { ret: 'float', argc: [2, 2], fn: (a) => Math.pow(a[0], a[1]) },
    atan2: { ret: 'float', argc: [2, 2], fn: (a) => Math.atan2(a[0], a[1]) },
    fmod: { ret: 'float', argc: [2, 2], fn: (a) => a[0] % a[1] },
    isnan: { ret: 'bool', argc: [1, 1], fn: (a) => (Number.isNaN(a[0]) ? 1 : 0) },
    isinf: { ret: 'bool', argc: [1, 1], fn: (a) => (a[0] === Infinity || a[0] === -Infinity ? 1 : 0) },
    random: {
      ret: 'int', ct: 'long', argc: [1, 2],
      fn: (a) => {
        const lo = a.length > 1 ? Math.trunc(a[0]) : 0;
        const hi = Math.trunc(a.length > 1 ? a[1] : a[0]);
        if (hi <= lo) return lo;
        return lo + Math.floor(rt.rnd() * (hi - lo));
      },
    },
    randomSeed: { ret: 'void', argc: [1, 1], fn: (a) => rt.setSeed(a[0]) },
    bitRead: { ret: 'int', argc: [2, 2], fn: (a) => (a[0] >> a[1]) & 1 },
    bit: { ret: 'int', argc: [1, 1], fn: (a) => 1 << a[0] },
    lowByte: { ret: 'int', argc: [1, 1], fn: (a) => a[0] & 0xff },
    highByte: { ret: 'int', argc: [1, 1], fn: (a) => (a[0] >> 8) & 0xff },

    // ── karakter & teks ──
    isDigit: chr1((c) => c >= '0' && c <= '9'),
    isAlpha: chr1((c) => /[A-Za-z]/.test(c)),
    isAlphaNumeric: chr1((c) => /[A-Za-z0-9]/.test(c)),
    isSpace: chr1((c) => /\s/.test(c)),
    isWhitespace: chr1((c) => c === ' ' || c === '\t'),
    isUpperCase: chr1((c) => c >= 'A' && c <= 'Z'),
    isLowerCase: chr1((c) => c >= 'a' && c <= 'z'),
    isPunct: chr1((c) => /[!-/:-@[-`{-~]/.test(c)),
    toupper: { ret: 'int', argc: [1, 1], fn: (a) => String.fromCharCode(a[0]).toUpperCase().charCodeAt(0) },
    tolower: { ret: 'int', argc: [1, 1], fn: (a) => String.fromCharCode(a[0]).toLowerCase().charCodeAt(0) },
    String: {
      ret: 'str', argc: [0, 2],
      fn: (a, _it, n) => {
        if (!a.length) return '';
        const ty: RT = n.args[0].ty;
        if (ty === 'float') return fmtFloat(a[0], a.length > 1 ? a[1] : 2);
        if (ty === 'int' && a.length > 1) return intBase(a[0], a[1]);
        return toStr(a[0], ty);
      },
    },
    F: { ret: 'same', argc: [1, 1], fn: (a) => a[0] },
    makeKeymap: { ret: 'same', argc: [1, 1], fn: (a) => a[0] },

    // ── lain-lain ──
    digitalPinToInterrupt: {
      ret: 'int', argc: [1, 1],
      fn: (a) => {
        const p = a[0] | 0;
        if (b.kind === 'esp32') return ESP32_PINS.has(p) ? p : -1;
        return p === 2 ? 0 : p === 3 ? 1 : -1;
      },
    },
    interrupts: { ret: 'void', fn: () => { rt.irqEnabled = true; } },
    noInterrupts: { ret: 'void', fn: () => { rt.irqEnabled = false; } },
    sei: { ret: 'void', fn: () => { rt.irqEnabled = true; } },
    cli: { ret: 'void', fn: () => { rt.irqEnabled = false; } },
    yield: { ret: 'void', fn: () => undefined },
    attachInterrupt: {
      ret: 'void', argc: [3, 3], cb: { arg: 1, params: [], sig: 'void hitung() { jumlah++; }' },
      fn: (a, it, n) => {
        const p = irqPin(a[0] | 0, it, 'attachInterrupt');
        if (p < 0) return;
        const mode = a[2] | 0;
        if (mode < 0 || mode > 3) throw it.rte('attachInterrupt(): mode harus RISING, FALLING, CHANGE, atau LOW');
        b.touched[p] = 1;
        rt.irqs.set(p, { mode, fn: a[1], last: irqLevel(p), name: n.args[1]?.name ?? 'ISR', at: it.clock });
      },
    },
    detachInterrupt: {
      ret: 'void', argc: [1, 1],
      fn: (a, it) => {
        const p = irqPin(a[0] | 0, it, 'detachInterrupt');
        if (p >= 0) rt.irqs.delete(p);
      },
    },
    shiftOut: {
      ret: 'void', argc: [4, 4],
      fn: (a, it) => {
        const dp = pin(a[0], it, 'shiftOut');
        const cp = pin(a[1], it, 'shiftOut');
        guardOutput(dp, it, 'shiftOut');
        guardOutput(cp, it, 'shiftOut');
        if (b.mode[dp] !== OUTPUT || b.mode[cp] !== OUTPUT) {
          rt.warn(`shiftOut(): pin data (${pinName(dp, b.kind)}) dan clock (${pinName(cp, b.kind)}) harus pinMode(…, OUTPUT) lebih dulu`, 'shiftmode' + dp + ':' + cp);
          return;
        }
        const v = a[3] & 0xff;
        const msb = (a[2] | 0) === 1;
        const bitUs = b.kind === 'esp32' ? 2 : 14;
        for (let i = 0; i < 8; i++) {
          const bit = msb ? (v >> (7 - i)) & 1 : (v >> i) & 1;
          b.dWrite(dp, bit, it.clock);
          rt.io.pinWritten?.(dp);
          it.clock += bitUs / 2;
          b.dWrite(cp, 1, it.clock);
          rt.io.pinWritten?.(cp);
          it.clock += bitUs / 2;
          b.dWrite(cp, 0, it.clock);
          rt.io.pinWritten?.(cp);
        }
        rt.checkShorts();
      },
    },
    shiftIn: {
      ret: 'int', ct: 'byte', argc: [3, 3],
      fn: (a, it) => {
        const dp = pin(a[0], it, 'shiftIn');
        const cp = pin(a[1], it, 'shiftIn');
        guardOutput(cp, it, 'shiftIn');
        const msb = (a[2] | 0) === 1;
        let v = 0;
        for (let i = 0; i < 8; i++) {
          b.dWrite(cp, 1, it.clock);
          rt.io.pinWritten?.(cp);
          const bit = rt.io.digitalIn(dp) ? 1 : 0;
          v |= msb ? bit << (7 - i) : bit << i;
          it.clock += b.kind === 'esp32' ? 2 : 14;
          b.dWrite(cp, 0, it.clock);
          rt.io.pinWritten?.(cp);
        }
        b.touched[dp] = 1;
        return v;
      },
    },
    analogReference: { ret: 'void', fn: () => undefined },
    memcpy: {
      ret: 'void', argc: [3, 3],
      fn: (a, it, node) => {
        const dst = a[0];
        const src = a[1];
        const at = (i: number): number =>
          Array.isArray(src) ? (src[i] ?? 0) & 0xff : typeof src === 'string' ? (i < src.length ? src.charCodeAt(i) & 0xff : 0) : (src >>> (8 * i)) & 0xff;
        if (typeof dst === 'string') {
          // larik char tujuan: timpa n karakter pertama; teks berakhir di byte 0 pertama
          const n = Math.max(0, a[2] | 0);
          let t = '';
          for (let i = 0; i < n; i++) t += String.fromCharCode(at(i));
          t += dst.slice(n);
          const z = t.indexOf('\0');
          outText(it, node, 0, z >= 0 ? t.slice(0, z) : t, 'memcpy');
          it.clock += 1 + n / 4;
          return;
        }
        if (!Array.isArray(dst)) throw it.rte('memcpy(): tujuan harus larik (mis. byte data[6] atau char teks[32]) — salin ke struct belum didukung');
        const n = Math.max(0, a[2] | 0);
        if (n > dst.length) throw it.rte(`memcpy(): menyalin ${n} byte ke larik berukuran ${dst.length} — melewati batas memori`);
        for (let i = 0; i < n; i++) dst[i] = at(i);
        it.clock += 1 + n / 4;
      },
    },
    memset: {
      ret: 'void', argc: [3, 3],
      fn: (a, it) => {
        const dst = a[0];
        if (!Array.isArray(dst)) throw it.rte('memset(): tujuan harus larik');
        const n = Math.max(0, a[2] | 0);
        if (n > dst.length) throw it.rte(`memset(): mengisi ${n} byte ke larik berukuran ${dst.length} — melewati batas memori`);
        for (let i = 0; i < n; i++) dst[i] = a[1] & 0xff;
      },
    },
    memcmp: {
      ret: 'int', argc: [3, 3],
      fn: (a) => {
        const n = Math.max(0, a[2] | 0);
        const at = (v: any, i: number) => (Array.isArray(v) ? (v[i] ?? 0) & 0xff : typeof v === 'string' ? (v.charCodeAt(i) || 0) & 0xff : 0);
        for (let i = 0; i < n; i++) { const d = at(a[0], i) - at(a[1], i); if (d) return d; }
        return 0;
      },
    },
  };

  const consts: Record<string, { v: any; ty: RT }> = {
    HIGH: { v: 1, ty: 'int' },
    LOW: { v: 0, ty: 'int' },
    INPUT: { v: INPUT, ty: 'int' },
    OUTPUT: { v: OUTPUT, ty: 'int' },
    INPUT_PULLUP: { v: INPUT_PULLUP, ty: 'int' },
    LED_BUILTIN: { v: b.kind === 'esp32' ? 2 : 13, ty: 'int' },
    SDA: { v: b.i2cPins[0], ty: 'int' },
    SCL: { v: b.i2cPins[1], ty: 'int' },
    WL_IDLE_STATUS: { v: WL_IDLE_STATUS, ty: 'int' },
    WL_NO_SSID_AVAIL: { v: WL_NO_SSID_AVAIL, ty: 'int' },
    WL_CONNECTED: { v: WL_CONNECTED, ty: 'int' },
    WL_DISCONNECTED: { v: WL_DISCONNECTED, ty: 'int' },
    WL_CONNECT_FAILED: { v: WL_CONNECT_FAILED, ty: 'int' },
    WL_CONNECTION_LOST: { v: WL_CONNECTION_LOST, ty: 'int' },
    WL_SCAN_COMPLETED: { v: 2, ty: 'int' },
    WIFI_AUTH_OPEN: { v: 0, ty: 'int' },
    WIFI_AUTH_WPA2_PSK: { v: 3, ty: 'int' },
    HTTPC_ERROR_CONNECTION_REFUSED: { v: -1, ty: 'int' },
    HTTPC_ERROR_READ_TIMEOUT: { v: -11, ty: 'int' },
    WIFI_STA: { v: WIFI_STA, ty: 'int' },
    WIFI_AP: { v: WIFI_AP, ty: 'int' },
    WIFI_AP_STA: { v: WIFI_AP_STA, ty: 'int' },
    SSD1306_SWITCHCAPVCC: { v: 2, ty: 'int' },
    SSD1306_WHITE: { v: 1, ty: 'int' },
    SSD1306_BLACK: { v: 0, ty: 'int' },
    WHITE: { v: 1, ty: 'int' },
    BLACK: { v: 0, ty: 'int' },
    INVERSE: { v: 2, ty: 'int' },
    NEO_GRB: { v: 6, ty: 'int' },
    NEO_RGB: { v: 0, ty: 'int' },
    NEO_KHZ800: { v: 0x0100, ty: 'int' },
    NEO_KHZ400: { v: 0x0000, ty: 'int' },
    PI: { v: Math.PI, ty: 'float' },
    HALF_PI: { v: Math.PI / 2, ty: 'float' },
    TWO_PI: { v: Math.PI * 2, ty: 'float' },
    DEG_TO_RAD: { v: Math.PI / 180, ty: 'float' },
    RAD_TO_DEG: { v: 180 / Math.PI, ty: 'float' },
    DEC: { v: 10, ty: 'int' },
    HEX: { v: 16, ty: 'int' },
    OCT: { v: 8, ty: 'int' },
    BIN: { v: 2, ty: 'int' },
    MSBFIRST: { v: 1, ty: 'int' },
    LSBFIRST: { v: 0, ty: 'int' },
    CHANGE: { v: 1, ty: 'int' },
    FALLING: { v: 2, ty: 'int' },
    RISING: { v: 3, ty: 'int' },
    DHT11: { v: 11, ty: 'int' },
    DHT22: { v: 22, ty: 'int' },
    NULL: { v: 0, ty: 'int' },
  };
  const idHints: Record<string, string> = {};
  if (b.kind === 'esp32') {
    for (const [k, v] of Object.entries(ESP32_ANALOG)) consts[k] = { v, ty: 'int' };
    for (const k of ['A1', 'A2', 'A8', 'A9', 'A11']) {
      idHints[k] = `${k} tidak tersedia di ESP32 DevKit V1 — pakai A0 (GPIO36), A3 (GPIO39), A4 (GPIO32), A5 (GPIO33), A6 (GPIO34), A7 (GPIO35), atau tulis nomor GPIO langsung`;
    }
  } else {
    for (let i = 0; i < 6; i++) consts[`A${i}`] = { v: 14 + i, ty: 'int' };
    const onlyEsp = (what: string, alt: string) => `${what} hanya ada di ESP32 — ${alt}`;
    for (const k of ['ledcAttach', 'ledcSetup', 'ledcAttachPin', 'ledcWrite', 'ledcWriteTone', 'ledcFade']) {
      idHints[k] = onlyEsp(`${k}()`, 'di Arduino Uno pakai analogWrite(pin, 0–255) pada pin ~3, 5, 6, 9, 10, 11');
    }
    idHints.INPUT_PULLDOWN = 'INPUT_PULLDOWN hanya ada di ESP32 — Arduino Uno hanya punya pull-up internal (INPUT_PULLUP); pakai resistor pull-down 10 kΩ di luar';
    idHints.dacWrite = onlyEsp('dacWrite()', 'Arduino Uno tidak punya DAC; pakai analogWrite() (PWM)');
    idHints.touchRead = onlyEsp('touchRead()', 'di Arduino Uno pakai modul tombol atau sensor sentuh TTP223 dengan digitalRead()');
    for (const k of ['configTime', 'configTzTime', 'getLocalTime']) idHints[k] = onlyEsp(`${k}()`, 'jam internet (NTP) butuh WiFi');
    for (const k of ['esp_deep_sleep_start', 'esp_sleep_enable_timer_wakeup', 'esp_sleep_enable_ext0_wakeup']) idHints[k] = onlyEsp(`${k}()`, 'pilih papan ESP32 DevKit V1');
  }
  if (b.kind === 'esp32') {
    consts.INPUT_PULLDOWN = { v: 9, ty: 'int' };
    consts.VP = { v: 36, ty: 'int' };
    consts.VN = { v: 39, ty: 'int' };
    for (const p of ESP32_PINS) {
      if (p <= 35) consts[`D${p}`] = { v: p, ty: 'int' };
    }
  }

  // ── Serial ──
  const isNumCh = (c: number) => c >= 48 && c <= 57;
  const serial: Record<string, Method> = {
    begin: {
      ret: 'void', argc: [1, 2],
      fn: (_s, a) => {
        rt.serialBegun = true;
        rt.baud = Math.max(300, a[0] | 0);
      },
    },
    end: { ret: 'void', fn: () => { rt.serialBegun = false; } },
    print: { ret: 'void', argc: [1, 2], fn: (_s, a, it, n) => rt.print(fmtPrint(a, n), it) },
    println: { ret: 'void', argc: [0, 2], fn: (_s, a, it, n) => rt.print(fmtPrint(a, n) + '\n', it) },
    write: {
      ret: 'void', argc: [1, 1],
      fn: (_s, a, it, n) => rt.print(n.args[0].ty === 'str' ? a[0] : String.fromCharCode(a[0] & 0xff), it),
    },
    available: { ret: 'int', argc: [0, 0], fn: () => rt.rx.length },
    read: { ret: 'int', argc: [0, 0], fn: () => (rt.rx.length ? rt.rx.shift()! : -1) },
    peek: { ret: 'int', argc: [0, 0], fn: () => (rt.rx.length ? rt.rx[0] : -1) },
    flush: { ret: 'void', fn: () => undefined },
    setTimeout: { ret: 'void', argc: [1, 1], fn: (_s, a) => { rt.timeoutMs = Math.max(0, +a[0] || 0); } },
    availableForWrite: { ret: 'int', fn: () => 63 },
    parseInt: {
      ret: 'int', bl: true, argc: [0, 0],
      fn: (_s, _a, it) => {
        const q = rt.rx;
        while (q.length && !(isNumCh(q[0]) || q[0] === 45)) q.shift();
        if (!q.length) { it.clock += rt.timeoutMs * 1000; return 0; }
        let neg = false;
        if (q[0] === 45) { neg = true; q.shift(); }
        let v = 0;
        while (q.length && isNumCh(q[0])) v = v * 10 + (q.shift()! - 48);
        if (!q.length) it.clock += rt.timeoutMs * 1000;
        return neg ? -v : v;
      },
    },
    parseFloat: {
      ret: 'float', bl: true, argc: [0, 0],
      fn: (_s, _a, it) => {
        const q = rt.rx;
        while (q.length && !(isNumCh(q[0]) || q[0] === 45 || q[0] === 46)) q.shift();
        if (!q.length) { it.clock += rt.timeoutMs * 1000; return 0; }
        let s = '';
        while (q.length && (isNumCh(q[0]) || q[0] === 45 || q[0] === 46)) s += String.fromCharCode(q.shift()!);
        if (!q.length) it.clock += rt.timeoutMs * 1000;
        return parseFloat(s) || 0;
      },
    },
    readString: {
      ret: 'str', bl: true, argc: [0, 0],
      fn: (_s, _a, it) => {
        const s = String.fromCharCode(...rt.rx);
        rt.rx.length = 0;
        it.clock += rt.timeoutMs * 1000;
        return s;
      },
    },
    readStringUntil: {
      ret: 'str', bl: true, argc: [1, 1],
      fn: (_s, a, it) => {
        const q = rt.rx;
        const term = a[0] & 0xff;
        const at = q.indexOf(term);
        if (at < 0) {
          const s = String.fromCharCode(...q);
          q.length = 0;
          it.clock += rt.timeoutMs * 1000;
          return s;
        }
        return String.fromCharCode(...q.splice(0, at + 1).slice(0, at));
      },
    },
  };

  // ── Servo ──
  const servoUs = (deg: number) => 544 + (clamp(deg, 0, 180) / 180) * 1856;
  const Servo: ClassDef = {
    header: 'Servo.h',
    make: () => ({ pin: -1, us: 1500 }),
    methods: {
      attach: {
        ret: 'int', argc: [1, 3],
        fn: (s, a, it) => {
          const p = pin(a[0], it, 'Servo.attach');
          guardOutput(p, it, 'Servo.attach');
          if (s.pin >= 0) b.servoUs[s.pin] = 0;
          s.pin = p;
          b.mode[p] = OUTPUT;
          b.touched[p] = 1;
          b.servoUs[p] = s.us;
          it.clock += 10;
          return 1;
        },
      },
      write: {
        ret: 'void', argc: [1, 1],
        fn: (s, a, it) => {
          const v = +a[0] || 0;
          // seperti pustaka Servo: nilai < 544 = sudut (0–180), selebihnya = lebar pulsa µs
          s.us = v < 544 ? servoUs(v) : clamp(v, 544, 2400);
          it.clock += 5;
          if (s.pin >= 0) b.servoUs[s.pin] = s.us;
          else rt.warn('Servo.write() dipanggil sebelum Servo.attach(pin) — servo belum tahu pin sinyalnya', 'servoNoAttach');
        },
      },
      writeMicroseconds: {
        ret: 'void', argc: [1, 1],
        fn: (s, a) => {
          s.us = clamp(+a[0] || 0, 544, 2400);
          if (s.pin >= 0) b.servoUs[s.pin] = s.us;
        },
      },
      read: { ret: 'int', argc: [0, 0], fn: (s) => Math.round(((s.us - 544) / 1856) * 180) },
      readMicroseconds: { ret: 'int', argc: [0, 0], fn: (s) => Math.round(s.us) },
      attached: { ret: 'bool', argc: [0, 0], fn: (s) => (s.pin >= 0 ? 1 : 0) },
      detach: {
        ret: 'void', argc: [0, 0],
        fn: (s) => {
          if (s.pin >= 0) b.servoUs[s.pin] = 0;
          s.pin = -1;
        },
      },
    },
  };

  // ── DHT ──
  const dhtRead = (s: any, it: Interp) => {
    if (it.clock - s.lastT < 1e6) return; // DHT11 hanya diperbarui tiap 1 detik
    s.lastT = it.clock;
    it.clock += 5000;
    const r = rt.io.dht(s.pin);
    s.t = r ? r.t : NaN;
    s.h = r ? r.h : NaN;
  };
  const DHT: ClassDef = {
    header: 'DHT.h',
    make: (a, it) => {
      if (a.length < 2) throw it.rte('DHT butuh pin dan tipe sensor, contoh:  DHT dht(2, DHT11);');
      return { pin: pin(a[0], it, 'DHT'), type: a[1], lastT: -1e12, t: NaN, h: NaN };
    },
    methods: {
      begin: { ret: 'void', fn: (s) => { b.touched[s.pin] = 1; } },
      readTemperature: {
        ret: 'float', argc: [0, 2],
        fn: (s, a, it) => {
          dhtRead(s, it);
          return a[0] ? (s.t * 9) / 5 + 32 : s.t;
        },
      },
      readHumidity: { ret: 'float', argc: [0, 1], fn: (s, _a, it) => { dhtRead(s, it); return s.h; } },
    },
  };

  // ── LiquidCrystal_I2C (16x2) ──
  const lcdWrite = (txt: string) => {
    let r = b.lcd.row;
    let c = b.lcd.col;
    let chars = b.lcd.rows[r].split('');
    for (let i = 0; i < txt.length; i++) {
      if (txt[i] === '\n') {
        b.lcd.rows[r] = chars.join('');
        r = (r + 1) % 2;
        b.lcd.row = r;
        chars = b.lcd.rows[r].split('');
        c = 0;
        continue;
      }
      if (c >= 0 && c < 16) chars[c] = txt[i];
      c++;
    }
    b.lcd.rows[r] = chars.join('');
    b.lcd.col = Math.min(16, c);
  };
  const LiquidCrystal_I2C: ClassDef = {
    header: 'LiquidCrystal_I2C.h',
    make: (a) => ({ addr: a[0] ?? 0x27, cols: a[1] ?? 16, rows: a[2] ?? 2 }),
    methods: {
      init: { ret: 'void', fn: (s) => { const [sda, scl] = b.i2cPins; b.lcd.on = i2cCheck('lcd', s.addr, 'LCD'); b.touched[sda] = 1; b.touched[scl] = 1; } },
      begin: { ret: 'void', argc: [0, 2], fn: (s) => { const [sda, scl] = b.i2cPins; b.lcd.on = i2cCheck('lcd', s.addr, 'LCD'); b.touched[sda] = 1; b.touched[scl] = 1; } },
      backlight: { ret: 'void', fn: () => { b.lcd.backlight = true; } },
      noBacklight: { ret: 'void', fn: () => { b.lcd.backlight = false; } },
      clear: {
        ret: 'void',
        fn: () => {
          b.lcd.rows[0] = '                ';
          b.lcd.rows[1] = '                ';
          b.lcd.col = 0;
          b.lcd.row = 0;
        },
      },
      home: { ret: 'void', fn: () => { b.lcd.col = 0; b.lcd.row = 0; } },
      setCursor: {
        ret: 'void', argc: [2, 2],
        fn: (_s, a) => {
          b.lcd.col = clamp(a[0] | 0, 0, 15);
          b.lcd.row = clamp(a[1] | 0, 0, 1);
        },
      },
      print: { ret: 'int', argc: [1, 2], fn: (_s, a, _it, n) => { const t = fmtPrint(a, n); lcdWrite(t); return t.length; } },
      println: {
        ret: 'int', argc: [0, 2],
        fn: (_s, a, _it, n) => { const t = fmtPrint(a, n); lcdWrite(t); b.lcd.row = (b.lcd.row + 1) % 2; b.lcd.col = 0; return t.length; },
      },
      write: { ret: 'int', argc: [1, 1], fn: (_s, a) => { const ch = typeof a[0] === 'number' ? String.fromCharCode(a[0] & 0xff) : String(a[0] ?? ''); lcdWrite(ch.slice(0, 1)); return 1; } },
    },
  };

  // ── TM1637Display (7-Segment 4-Digit) ──
  const SEG_DIGITS = [0x3f, 0x06, 0x5b, 0x4f, 0x66, 0x6d, 0x7d, 0x07, 0x7f, 0x6f, 0x77, 0x7c, 0x39, 0x5e, 0x79, 0x71];
  const syncSeg7 = (s: any) => {
    b.touched[s.clk] = 1;
    b.touched[s.dio] = 1;
    b.seg7.set(`${s.clk}:${s.dio}`, { clk: s.clk, dio: s.dio, digits: [...s.digits], colon: s.colon, bright: s.bright });
  };
  const showNum = (s: any, num: number, dots: number, leading: boolean, len: number, pos: number) => {
    const n = Math.trunc(num);
    const neg = n < 0;
    let abs = Math.abs(n);
    const l = clamp(len, 1, 4);
    const p = clamp(pos, 0, 3);
    const out = [0, 0, 0, 0];
    if (abs === 0) {
      for (let i = 0; i < l; i++) {
        const idx = p + l - 1 - i;
        if (idx >= 0 && idx < 4) out[idx] = (i === 0 || leading) ? SEG_DIGITS[0] : 0;
      }
    } else {
      for (let i = 0; i < l; i++) {
        const idx = p + l - 1 - i;
        if (idx >= 0 && idx < 4) {
          if (abs > 0) {
            out[idx] = SEG_DIGITS[abs % 10];
            abs = Math.floor(abs / 10);
          } else if (neg && i === l - 1) {
            out[idx] = 0x40;
          } else if (leading) {
            out[idx] = SEG_DIGITS[0];
          }
        }
      }
      if (neg && out[p] === 0) {
        for (let i = p + l - 1; i >= p; i--) {
          if (out[i] === 0) { out[i] = 0x40; break; }
        }
      }
    }
    s.digits = out;
    s.colon = !!(dots & 0x40);
    syncSeg7(s);
  };
  const TM1637Display: ClassDef = {
    header: 'TM1637Display.h',
    make: (a, it) => {
      if (a.length < 2) throw it.rte('TM1637Display butuh pin CLK dan DIO, contoh:  TM1637Display display(2, 3);');
      const s = { clk: pin(a[0], it, 'TM1637Display'), dio: pin(a[1], it, 'TM1637Display'), bright: 7, digits: [0, 0, 0, 0], colon: false };
      syncSeg7(s);
      return s;
    },
    methods: {
      setBrightness: { ret: 'void', argc: [1, 2], fn: (s, a) => { s.bright = a[1] === false || a[1] === 0 ? 0 : clamp((a[0] | 0) + 1, 1, 8); syncSeg7(s); } },
      clear: { ret: 'void', fn: (s) => { s.digits = [0, 0, 0, 0]; s.colon = false; syncSeg7(s); } },
      showNumberDec: { ret: 'void', argc: [1, 4], fn: (s, a) => showNum(s, a[0] ?? 0, 0, !!a[1], a[2] ?? 4, a[3] ?? 0) },
      showNumberDecEx: { ret: 'void', argc: [1, 5], fn: (s, a) => showNum(s, a[0] ?? 0, a[1] ?? 0, !!a[2], a[3] ?? 4, a[4] ?? 0) },
      setSegments: {
        ret: 'void', argc: [1, 3],
        fn: (s, a) => {
          const arr = Array.isArray(a[0]) ? a[0] : [];
          const l = clamp(a[1] ?? 4, 1, 4);
          const p = clamp(a[2] ?? 0, 0, 3);
          for (let i = 0; i < l; i++) if (p + i < 4) s.digits[p + i] = (arr[i] ?? 0) & 0x7f;
          syncSeg7(s);
        },
      },
      encodeDigit: { ret: 'int', argc: [1, 1], fn: (_s, a) => SEG_DIGITS[(a[0] | 0) & 0x0f] },
    },
  };

  // ── TwoWire (Wire) ──
  const hex2 = (n: number) => '0x' + (n & 0x7f).toString(16).toUpperCase().padStart(2, '0');
  /** apakah perangkat I²C di alamat ini menjawab (ACK) */
  const i2cAck = (addr: number) => (rt.io.i2cDevices?.() ?? []).some((d) => d.addr === (addr & 0x7f));
  const TwoWire: ClassDef = {
    header: '',
    make: () => ({ tx: -1, begun: false, rx: [] as number[] }),
    methods: {
      begin: {
        ret: 'bool', argc: [0, 3],
        fn: (s) => {
          const [sda, scl] = b.i2cPins;
          b.touched[sda] = 1;
          b.touched[scl] = 1;
          s.begun = true;
          return 1;
        },
      },
      setClock: { ret: 'void', argc: [1, 1], fn: () => undefined },
      beginTransmission: {
        ret: 'void', argc: [1, 1],
        fn: (s, a) => {
          if (!s.begun) rt.warn('Wire.beginTransmission() sebelum Wire.begin() — panggil Wire.begin() di setup()', 'wire-nobegin');
          s.tx = a[0] & 0x7f;
        },
      },
      write: { ret: 'int', ct: 'uint', argc: [1, 2], fn: (s) => (s.tx >= 0 ? 1 : 0) },
      endTransmission: {
        ret: 'int', ct: 'byte', argc: [0, 1],
        fn: (s, _a, it) => {
          // alamat + ACK ±100 µs pada 100 kHz
          it.clock += 100;
          const addr = s.tx;
          s.tx = -1;
          if (addr < 0) return 4;
          return i2cAck(addr) ? 0 : 2;
        },
      },
      requestFrom: {
        ret: 'int', argc: [2, 3],
        fn: (s, a, it) => {
          it.clock += 100 + (a[1] | 0) * 90;
          s.rx = i2cAck(a[0] | 0) ? new Array(Math.max(0, a[1] | 0)).fill(0) : [];
          return s.rx.length;
        },
      },
      available: { ret: 'int', argc: [0, 0], fn: (s) => s.rx.length },
      read: { ret: 'int', argc: [0, 0], fn: (s) => (s.rx.length ? s.rx.shift() : -1) },
    },
  };
  /** cocokkan alamat di sketsa dengan modul yang tersambung; false = tidak ada yang menjawab */
  const i2cCheck = (type: string, addr: number, what: string): boolean => {
    const devs = (rt.io.i2cDevices?.() ?? []).filter((d) => d.type === type);
    if (!devs.length || devs.some((d) => d.addr === (addr & 0x7f))) return true;
    rt.warn(
      `${what} tidak menjawab di alamat ${hex2(addr)} — modul di meja memakai alamat ${devs.map((d) => hex2(d.addr)).join(', ')}. ` +
        'Jalankan pemindai I²C (Wire.beginTransmission/endTransmission) untuk mencari alamat yang benar.',
      `i2c-addr:${type}:${addr}`,
    );
    return false;
  };

  // ── Adafruit_SSD1306 (OLED 128x64 I2C) ──
  const FONT5X7: Record<string, number[]> = {
    ' ': [0x00, 0x00, 0x00, 0x00, 0x00],
    '!': [0x00, 0x00, 0x5f, 0x00, 0x00],
    '"': [0x00, 0x07, 0x00, 0x07, 0x00],
    '#': [0x14, 0x7f, 0x14, 0x7f, 0x14],
    '$': [0x24, 0x2a, 0x7f, 0x2a, 0x12],
    '%': [0x23, 0x13, 0x08, 0x64, 0x62],
    '&': [0x36, 0x49, 0x55, 0x22, 0x50],
    "'": [0x00, 0x05, 0x03, 0x00, 0x00],
    '(': [0x00, 0x1c, 0x22, 0x41, 0x00],
    ')': [0x00, 0x41, 0x22, 0x1c, 0x00],
    '*': [0x14, 0x08, 0x3e, 0x08, 0x14],
    '+': [0x08, 0x08, 0x3e, 0x08, 0x08],
    ',': [0x00, 0x50, 0x30, 0x00, 0x00],
    '-': [0x08, 0x08, 0x08, 0x08, 0x08],
    '.': [0x00, 0x60, 0x60, 0x00, 0x00],
    '/': [0x20, 0x10, 0x08, 0x04, 0x02],
    '0': [0x3e, 0x51, 0x49, 0x45, 0x3e],
    '1': [0x00, 0x42, 0x7f, 0x40, 0x00],
    '2': [0x42, 0x61, 0x51, 0x49, 0x46],
    '3': [0x21, 0x41, 0x45, 0x4b, 0x31],
    '4': [0x18, 0x14, 0x12, 0x7f, 0x10],
    '5': [0x27, 0x45, 0x45, 0x45, 0x39],
    '6': [0x3c, 0x4a, 0x49, 0x49, 0x30],
    '7': [0x01, 0x71, 0x09, 0x05, 0x03],
    '8': [0x36, 0x49, 0x49, 0x49, 0x36],
    '9': [0x06, 0x49, 0x49, 0x29, 0x1e],
    ':': [0x00, 0x36, 0x36, 0x00, 0x00],
    ';': [0x00, 0x56, 0x36, 0x00, 0x00],
    '<': [0x08, 0x14, 0x22, 0x41, 0x00],
    '=': [0x14, 0x14, 0x14, 0x14, 0x14],
    '>': [0x00, 0x41, 0x22, 0x14, 0x08],
    '?': [0x02, 0x01, 0x51, 0x09, 0x06],
    '@': [0x32, 0x49, 0x79, 0x41, 0x3e],
    'A': [0x7e, 0x11, 0x11, 0x11, 0x7e],
    'B': [0x7f, 0x49, 0x49, 0x49, 0x36],
    'C': [0x3e, 0x41, 0x41, 0x41, 0x22],
    'D': [0x7f, 0x41, 0x41, 0x22, 0x1c],
    'E': [0x7f, 0x49, 0x49, 0x49, 0x41],
    'F': [0x7f, 0x09, 0x09, 0x09, 0x01],
    'G': [0x3e, 0x41, 0x49, 0x49, 0x7a],
    'H': [0x7f, 0x08, 0x08, 0x08, 0x7f],
    'I': [0x00, 0x41, 0x7f, 0x41, 0x00],
    'J': [0x20, 0x40, 0x41, 0x3f, 0x01],
    'K': [0x7f, 0x08, 0x14, 0x22, 0x41],
    'L': [0x7f, 0x40, 0x40, 0x40, 0x40],
    'M': [0x7f, 0x02, 0x0c, 0x02, 0x7f],
    'N': [0x7f, 0x04, 0x08, 0x10, 0x7f],
    'O': [0x3e, 0x41, 0x41, 0x41, 0x3e],
    'P': [0x7f, 0x09, 0x09, 0x09, 0x06],
    'Q': [0x3e, 0x41, 0x51, 0x21, 0x5e],
    'R': [0x7f, 0x09, 0x19, 0x29, 0x46],
    'S': [0x46, 0x49, 0x49, 0x49, 0x31],
    'T': [0x01, 0x01, 0x7f, 0x01, 0x01],
    'U': [0x3f, 0x40, 0x40, 0x40, 0x3f],
    'V': [0x1f, 0x20, 0x40, 0x20, 0x1f],
    'W': [0x3f, 0x40, 0x38, 0x40, 0x3f],
    'X': [0x63, 0x14, 0x08, 0x14, 0x63],
    'Y': [0x07, 0x08, 0x70, 0x08, 0x07],
    'Z': [0x61, 0x51, 0x49, 0x45, 0x43],
    '[': [0x00, 0x7f, 0x41, 0x41, 0x00],
    '\\': [0x02, 0x04, 0x08, 0x10, 0x20],
    ']': [0x00, 0x41, 0x41, 0x7f, 0x00],
    '^': [0x04, 0x02, 0x01, 0x02, 0x04],
    '_': [0x40, 0x40, 0x40, 0x40, 0x40],
    '`': [0x00, 0x01, 0x02, 0x04, 0x00],
    'a': [0x20, 0x54, 0x54, 0x54, 0x78],
    'b': [0x7f, 0x48, 0x44, 0x44, 0x38],
    'c': [0x38, 0x44, 0x44, 0x44, 0x20],
    'd': [0x38, 0x44, 0x44, 0x48, 0x7f],
    'e': [0x38, 0x54, 0x54, 0x54, 0x18],
    'f': [0x08, 0x7e, 0x09, 0x01, 0x02],
    'g': [0x0c, 0x52, 0x52, 0x52, 0x3e],
    'h': [0x7f, 0x08, 0x04, 0x04, 0x78],
    'i': [0x00, 0x44, 0x7d, 0x40, 0x00],
    'j': [0x20, 0x40, 0x44, 0x3d, 0x00],
    'k': [0x7f, 0x10, 0x28, 0x44, 0x00],
    'l': [0x00, 0x41, 0x7f, 0x40, 0x00],
    'm': [0x7c, 0x04, 0x18, 0x04, 0x78],
    'n': [0x7c, 0x08, 0x04, 0x04, 0x78],
    'o': [0x38, 0x44, 0x44, 0x44, 0x38],
    'p': [0x7c, 0x14, 0x14, 0x14, 0x08],
    'q': [0x08, 0x14, 0x14, 0x18, 0x7c],
    'r': [0x7c, 0x08, 0x04, 0x04, 0x08],
    's': [0x48, 0x54, 0x54, 0x54, 0x20],
    't': [0x04, 0x3f, 0x44, 0x40, 0x20],
    'u': [0x3c, 0x40, 0x40, 0x20, 0x7c],
    'v': [0x1c, 0x20, 0x40, 0x20, 0x1c],
    'w': [0x3c, 0x40, 0x30, 0x40, 0x3c],
    'x': [0x44, 0x28, 0x10, 0x28, 0x44],
    'y': [0x0c, 0x50, 0x50, 0x50, 0x3c],
    'z': [0x44, 0x64, 0x54, 0x4c, 0x44],
    '{': [0x00, 0x08, 0x36, 0x41, 0x00],
    '|': [0x00, 0x00, 0x7f, 0x00, 0x00],
    '}': [0x00, 0x41, 0x36, 0x08, 0x00],
    '~': [0x08, 0x04, 0x08, 0x10, 0x08],
  };

  const i16 = (v: number) => ((v | 0) << 16) >> 16;
  const oledPx = (s: any, x: number, y: number, c: number) => {
    const ix = x | 0;
    const iy = y | 0;
    if (ix < 0 || ix >= s.w || iy < 0 || iy >= s.h) return;
    const idx = iy * s.w + ix;
    s.buf[idx] = c === 2 ? (s.buf[idx] ^ 1) : c ? 1 : 0;
  };
  const oledLine = (s: any, x0: number, y0: number, x1: number, y1: number, c: number) => {
    // koordinat Adafruit GFX bertipe int16_t → panjang garis paling banyak ~65 ribu langkah
    let ix0 = i16(x0), iy0 = i16(y0);
    const ix1 = i16(x1), iy1 = i16(y1);
    // seluruhnya di luar layar → tidak ada yang digambar
    if ((ix0 < 0 && ix1 < 0) || (iy0 < 0 && iy1 < 0) || (ix0 >= s.w && ix1 >= s.w) || (iy0 >= s.h && iy1 >= s.h)) return;
    const dx = Math.abs(ix1 - ix0), sx = ix0 < ix1 ? 1 : -1;
    const dy = -Math.abs(iy1 - iy0), sy = iy0 < iy1 ? 1 : -1;
    let err = dx + dy;
    for (;;) {
      oledPx(s, ix0, iy0, c);
      if (ix0 === ix1 && iy0 === iy1) break;
      const e2 = 2 * err;
      if (e2 >= dy) { err += dy; ix0 += sx; }
      if (e2 <= dx) { err += dx; iy0 += sy; }
    }
  };
  /** isi kotak yang sudah dipotong ke batas layar (fillRect raksasa tetap instan) */
  const oledFillRect = (s: any, x: number, y: number, w: number, h: number, c: number) => {
    const x0 = Math.max(0, x | 0), y0 = Math.max(0, y | 0);
    const x1 = Math.min(s.w, (x | 0) + (w | 0)), y1 = Math.min(s.h, (y | 0) + (h | 0));
    for (let j = y0; j < y1; j++) for (let i = x0; i < x1; i++) oledPx(s, i, j, c);
  };
  /** garis horizontal terpotong ke layar */
  const oledHSpan = (s: any, xa: number, xb: number, y: number, c: number) => {
    if (y < 0 || y >= s.h) return;
    const lo = Math.max(0, xa), hi = Math.min(s.w - 1, xb);
    for (let i = lo; i <= hi; i++) oledPx(s, i, y, c);
  };
  const oledCircle = (s: any, cx: number, cy: number, r: number, c: number, fill: boolean) => {
    cx = i16(cx); cy = i16(cy); r = i16(r);
    // lingkaran yang tidak menyentuh layar dilewati
    if (cx + r < 0 || cx - r >= s.w || cy + r < 0 || cy - r >= s.h) return;
    let x = r, y = 0, err = 1 - x;
    while (x >= y) {
      if (fill) {
        oledHSpan(s, cx - x, cx + x, cy + y, c); oledHSpan(s, cx - x, cx + x, cy - y, c);
        oledHSpan(s, cx - y, cx + y, cy + x, c); oledHSpan(s, cx - y, cx + y, cy - x, c);
      } else {
        oledPx(s, cx + x, cy + y, c); oledPx(s, cx + y, cy + x, c);
        oledPx(s, cx - y, cy + x, c); oledPx(s, cx - x, cy + y, c);
        oledPx(s, cx - x, cy - y, c); oledPx(s, cx - y, cy - x, c);
        oledPx(s, cx + y, cy - x, c); oledPx(s, cx + x, cy - y, c);
      }
      y++;
      if (err < 0) err += 2 * y + 1;
      else { x--; err += 2 * (y - x) + 1; }
    }
  };
  const oledWrite = (s: any, txt: string) => {
    const sz = s.size;
    for (let k = 0; k < txt.length; k++) {
      const ch = txt[k];
      if (ch === '\r') continue;
      if (ch === '\n') {
        s.cx = 0;
        s.cy += 8 * sz;
        continue;
      }
      const g = FONT5X7[ch] ?? FONT5X7[' '];
      for (let col = 0; col < 5; col++) {
        const bits = g[col];
        for (let row = 0; row < 7; row++) {
          const on = (bits >> row) & 1;
          if (on) oledFillRect(s, s.cx + col * sz, s.cy + row * sz, sz, sz, s.color);
          else if (s.bg >= 0) oledFillRect(s, s.cx + col * sz, s.cy + row * sz, sz, sz, s.bg);
        }
      }
      if (s.bg >= 0) oledFillRect(s, s.cx + 5 * sz, s.cy, sz, 7 * sz, s.bg);
      s.cx += 6 * sz;
      if (s.cx + 6 * sz > s.w) {
        s.cx = 0;
        s.cy += 8 * sz;
      }
    }
  };

  const Adafruit_SSD1306: ClassDef = {
    header: 'Adafruit_SSD1306.h',
    make: (a) => {
      const w = clamp((a[0] ?? 128) | 0, 1, 128);
      const h = clamp((a[1] ?? 64) | 0, 1, 64);
      return { w, h, buf: new Uint8Array(w * h), cx: 0, cy: 0, size: 1, color: 1, bg: -1 };
    },
    methods: {
      begin: {
        ret: 'bool', argc: [0, 4],
        fn: (_s, a) => {
          const [sda, scl] = b.i2cPins;
          b.touched[sda] = 1;
          b.touched[scl] = 1;
          const ok = i2cCheck('oled', a.length > 1 ? a[1] | 0 : 0x3c, 'OLED SSD1306');
          b.oled.on = ok;
          return ok ? 1 : 0;
        },
      },
      clearDisplay: { ret: 'void', argc: [0, 0], fn: (s) => { s.buf.fill(0); } },
      display: { ret: 'void', argc: [0, 0], fn: (s) => { b.oled.buf.set(s.buf.subarray(0, b.oled.buf.length)); } },
      setTextSize: { ret: 'void', argc: [1, 1], fn: (s, a) => { s.size = clamp(a[0] | 0, 1, 8); } },
      setTextColor: {
        ret: 'void', argc: [1, 2],
        fn: (s, a) => { s.color = a[0] | 0; s.bg = a.length > 1 ? (a[1] | 0) : -1; },
      },
      setCursor: { ret: 'void', argc: [2, 2], fn: (s, a) => { s.cx = a[0] | 0; s.cy = a[1] | 0; } },
      print: { ret: 'int', argc: [1, 2], fn: (s, a, _it, n) => { const t = fmtPrint(a, n); oledWrite(s, t); return t.length; } },
      println: { ret: 'int', argc: [0, 2], fn: (s, a, _it, n) => { const t = fmtPrint(a, n); oledWrite(s, t + '\n'); return t.length; } },
      drawPixel: { ret: 'void', argc: [3, 3], fn: (s, a) => oledPx(s, a[0], a[1], a[2] | 0) },
      drawLine: { ret: 'void', argc: [5, 5], fn: (s, a) => oledLine(s, a[0], a[1], a[2], a[3], a[4] | 0) },
      drawRect: {
        ret: 'void', argc: [5, 5],
        fn: (s, a) => {
          const x = i16(a[0]), y = i16(a[1]), w = i16(a[2]), h = i16(a[3]), c = a[4] | 0;
          if (w <= 0 || h <= 0) return;
          oledLine(s, x, y, x + w - 1, y, c);
          oledLine(s, x, y + h - 1, x + w - 1, y + h - 1, c);
          oledLine(s, x, y, x, y + h - 1, c);
          oledLine(s, x + w - 1, y, x + w - 1, y + h - 1, c);
        },
      },
      fillRect: { ret: 'void', argc: [5, 5], fn: (s, a) => oledFillRect(s, i16(a[0]), i16(a[1]), i16(a[2]), i16(a[3]), a[4] | 0) },
      drawCircle: { ret: 'void', argc: [4, 4], fn: (s, a) => oledCircle(s, a[0] | 0, a[1] | 0, a[2] | 0, a[3] | 0, false) },
      fillCircle: { ret: 'void', argc: [4, 4], fn: (s, a) => oledCircle(s, a[0] | 0, a[1] | 0, a[2] | 0, a[3] | 0, true) },
      invertDisplay: { ret: 'void', argc: [1, 1], fn: (_s, a) => { b.oled.invert = !!a[0]; } },
      width: { ret: 'int', argc: [0, 0], fn: (s) => s.w },
      height: { ret: 'int', argc: [0, 0], fn: (s) => s.h },
    },
  };

  // ── Adafruit_NeoPixel (WS2812B) ──
  const Adafruit_NeoPixel: ClassDef = {
    header: 'Adafruit_NeoPixel.h',
    make: (a, it) => {
      if (a.length < 2) throw it.rte('Adafruit_NeoPixel butuh jumlah LED dan pin data, contoh: Adafruit_NeoPixel strip(12, 6, NEO_GRB + NEO_KHZ800);');
      const count = clamp(a[0] | 0, 1, 256);
      const p = pin(a[1], it, 'Adafruit_NeoPixel');
      guardOutput(p, it, 'Adafruit_NeoPixel');
      const pixels = new Array(count).fill(0);
      b.neopixels.set(p, { count, bright: 255, pixels: [...pixels] });
      return { count, pin: p, bright: 255, pixels };
    },
    methods: {
      begin: { ret: 'void', argc: [0, 0], fn: (s) => { b.mode[s.pin] = OUTPUT; b.touched[s.pin] = 1; } },
      clear: { ret: 'void', argc: [0, 0], fn: (s) => { s.pixels.fill(0); } },
      show: {
        ret: 'void', argc: [0, 0],
        fn: (s) => {
          b.touched[s.pin] = 1;
          b.neopixels.set(s.pin, { count: s.count, bright: s.bright, pixels: [...s.pixels] });
        },
      },
      setBrightness: { ret: 'void', argc: [1, 1], fn: (s, a) => { s.bright = clamp(a[0] | 0, 0, 255); } },
      setPixelColor: {
        ret: 'void', argc: [2, 4],
        fn: (s, a) => {
          const i = a[0] | 0;
          if (i < 0 || i >= s.count) return;
          const c = a.length >= 4
            ? (((a[1] & 0xff) << 16) | ((a[2] & 0xff) << 8) | (a[3] & 0xff)) >>> 0
            : (a[1] >>> 0) & 0xffffff;
          s.pixels[i] = c;
        },
      },
      Color: {
        ret: 'int', argc: [3, 4],
        fn: (_s, a) => (((a[0] & 0xff) << 16) | ((a[1] & 0xff) << 8) | (a[2] & 0xff)) >>> 0,
      },
      fill: {
        ret: 'void', argc: [1, 3],
        fn: (s, a) => {
          const c = (a[0] >>> 0) & 0xffffff;
          const first = Math.max(0, a[1] ?? 0);
          const cnt = a[2] !== undefined ? Math.max(0, a[2] | 0) : s.count - first;
          for (let i = first; i < Math.min(s.count, first + cnt); i++) s.pixels[i] = c;
        },
      },
      numPixels: { ret: 'int', argc: [0, 0], fn: (s) => s.count },
    },
  };

  // ── Keypad 4x4 ──
  const Keypad: ClassDef = {
    header: 'Keypad.h',
    make: (a, it) => {
      let rowPins: number[] = [];
      let colPins: number[] = [];
      if (Array.isArray(a[1]) && Array.isArray(a[2])) {
        rowPins = a[1].map((v: any) => pin(v, it, 'Keypad'));
        colPins = a[2].map((v: any) => pin(v, it, 'Keypad'));
      } else if (a.length >= 8) {
        rowPins = [a[0], a[1], a[2], a[3]].map((v: any) => pin(v, it, 'Keypad'));
        colPins = [a[4], a[5], a[6], a[7]].map((v: any) => pin(v, it, 'Keypad'));
      } else {
        throw it.rte('Keypad butuh 8 pin (baris & kolom) atau makeKeymap(keys), rowPins, colPins, ROWS, COLS');
      }
      for (const p of [...rowPins, ...colPins]) b.touched[p] = 1;
      return { rowPins, colPins, lastKey: '' };
    },
    methods: {
      getKey: {
        ret: 'char', argc: [0, 0],
        fn: (s) => {
          const k = rt.io.keypadKey ? rt.io.keypadKey(s.rowPins, s.colPins) : b.keypadActiveKey;
          if (!k) { s.lastKey = ''; return 0; }
          if (k === s.lastKey) return 0;
          s.lastKey = k;
          return k.charCodeAt(0) & 0xff;
        },
      },
    },
  };

  // ── SPI + RFID RC522 (pustaka MFRC522) ──
  const SPIClass: ClassDef = {
    header: '',
    make: () => ({}),
    methods: {
      begin: { ret: 'void', argc: [0, 4], fn: (s) => { s.begun = true; } },
      end: { ret: 'void', argc: [0, 0], fn: (s) => { s.begun = false; } },
    },
  };
  const spiObj = { spi: true, begun: false };
  const MFRC522_Uid: ClassDef = {
    header: '',
    make: () => ({ size: 0, uidByte: new Array(10).fill(0), sak: 0 }),
    methods: {
      size: { ret: 'int', ct: 'byte', field: true, fn: (u) => u.size },
      sak: { ret: 'int', ct: 'byte', field: true, fn: (u) => u.sak },
      uidByte: { ret: 'arr', st: 'byte', dims: 1, field: true, fn: (u) => u.uidByte },
    },
  };
  const parseUid = (txt: string): number[] =>
    txt.split(/[\s:-]+/).filter(Boolean).slice(0, 10).map((h) => parseInt(h, 16) & 0xff);
  const MFRC522: ClassDef = {
    header: 'MFRC522.h',
    make: (a, it) => {
      const ss = a.length >= 1 ? pin(a[0], it, 'MFRC522') : b.kind === 'esp32' ? 5 : 10;
      const rst = a.length >= 2 ? pin(a[1], it, 'MFRC522') : -1;
      b.touched[ss] = 1;
      if (rst >= 0) b.touched[rst] = 1;
      return { ss, rst, init: false, pending: '', halted: '', uid: { size: 0, uidByte: new Array(10).fill(0), sak: 0 } };
    },
    methods: {
      PCD_Init: {
        ret: 'void', argc: [0, 2],
        fn: (s, _a, it) => {
          if (!spiObj.begun) rt.warn('Panggil SPI.begin() sebelum rfid.PCD_Init() — tanpa itu bus SPI belum aktif', 'rfidSpi');
          s.init = true;
          it.clock += 50_000;
        },
      },
      PCD_DumpVersionToSerial: {
        ret: 'void', argc: [0, 0],
        fn: (s, _a, it) => {
          const ok = s.init && rt.io.rfidCard !== undefined;
          rt.print(ok ? 'Firmware Version: 0x92 = v2.0\r\n' : 'Firmware Version: 0x0 = (unknown)\r\nWARNING: Communication failure, is the MFRC522 properly connected?\r\n', it);
        },
      },
      PCD_PerformSelfTest: { ret: 'bool', argc: [0, 0], fn: (s) => (s.init ? 1 : 0) },
      PICC_IsNewCardPresent: {
        ret: 'bool', argc: [0, 0],
        fn: (s, _a, it) => {
          it.clock += 1_500;
          if (!s.init) {
            rt.warn('rfid.PCD_Init() belum dipanggil di setup() — pembaca belum siap', 'rfidInit');
            return 0;
          }
          const card = rt.io.rfidCard ? rt.io.rfidCard(s.ss) : '';
          if (!card) {
            s.halted = '';
            s.pending = '';
            return 0;
          }
          if (card === s.halted) return 0; // kartu yang sudah di-HaltA tidak menjawab sampai diangkat
          s.pending = card;
          return 1;
        },
      },
      PICC_ReadCardSerial: {
        ret: 'bool', argc: [0, 0],
        fn: (s, _a, it) => {
          it.clock += 3_000;
          if (!s.pending) return 0;
          const bytes = parseUid(s.pending);
          s.uid.size = bytes.length;
          s.uid.uidByte.fill(0);
          bytes.forEach((v: number, i: number) => { s.uid.uidByte[i] = v; });
          s.uid.sak = 0x08; // MIFARE Classic 1K
          s.current = s.pending;
          return 1;
        },
      },
      PICC_HaltA: { ret: 'int', argc: [0, 0], fn: (s) => { s.halted = s.current || s.pending; s.pending = ''; return 0; } },
      PCD_StopCrypto1: { ret: 'void', argc: [0, 0], fn: () => undefined },
      uid: { ret: 'obj', cls: 'MFRC522_Uid', field: true, fn: (s) => s.uid },
    },
  };

  // ── HX711 (penguat load cell 24-bit, pustaka bogde/HX711) ──
  const hxRead = (s: any, it: Interp): number => {
    it.clock += 100_000; // 10 sampel per detik
    const v = rt.io.hx711Raw ? rt.io.hx711Raw(s.dt, s.sck) : null;
    if (v === null) {
      rt.warn('HX711 tidak menjawab — periksa kabel DT/SCK, VCC, dan GND', 'hxNoResp');
      return 0;
    }
    return v;
  };
  const hxAvg = (s: any, a: any[], it: Interp): number => {
    const n = Math.max(1, Math.min(50, (a.length ? +a[0] : 1) | 0));
    let sum = 0;
    for (let i = 0; i < n; i++) sum += hxRead(s, it);
    return sum / n;
  };
  const HX711: ClassDef = {
    header: 'HX711.h',
    make: () => ({ dt: -1, sck: -1, offset: 0, scale: 1 }),
    methods: {
      begin: {
        ret: 'void', argc: [2, 3],
        fn: (s, a, it) => {
          s.dt = pin(a[0], it, 'HX711.begin');
          s.sck = pin(a[1], it, 'HX711.begin');
          guardOutput(s.sck, it, 'HX711.begin');
          b.mode[s.sck] = OUTPUT;
          b.touched[s.dt] = 1;
          b.touched[s.sck] = 1;
        },
      },
      is_ready: { ret: 'bool', argc: [0, 0], fn: (s) => (s.dt >= 0 && rt.io.hx711Raw?.(s.dt, s.sck) != null ? 1 : 0) },
      wait_ready: { ret: 'void', bl: true, argc: [0, 1], fn: (_s, _a, it) => { it.clock += 100_000; } },
      read: { ret: 'int', ct: 'long', bl: true, argc: [0, 0], fn: (s, _a, it) => Math.round(hxRead(s, it)) },
      read_average: { ret: 'int', ct: 'long', bl: true, argc: [0, 1], fn: (s, a, it) => Math.round(hxAvg(s, a, it)) },
      get_value: { ret: 'float', bl: true, argc: [0, 1], fn: (s, a, it) => hxAvg(s, a, it) - s.offset },
      get_units: { ret: 'float', bl: true, argc: [0, 1], fn: (s, a, it) => (hxAvg(s, a, it) - s.offset) / (s.scale || 1) },
      tare: {
        ret: 'void', bl: true, argc: [0, 1],
        fn: (s, a, it) => { s.offset = Math.round(hxAvg(s, a.length ? a : [10], it)); },
      },
      set_scale: { ret: 'void', argc: [0, 1], fn: (s, a) => { s.scale = a.length ? +a[0] || 1 : 1; } },
      get_scale: { ret: 'float', argc: [0, 0], fn: (s) => s.scale },
      set_offset: { ret: 'void', argc: [1, 1], fn: (s, a) => { s.offset = +a[0] || 0; } },
      get_offset: { ret: 'int', ct: 'long', argc: [0, 0], fn: (s) => s.offset },
      power_down: { ret: 'void', argc: [0, 0], fn: () => undefined },
      power_up: { ret: 'void', argc: [0, 0], fn: () => undefined },
    },
  };

  // ── Stepper (pustaka Stepper.h, 4 kabel) ──
  const Stepper: ClassDef = {
    header: 'Stepper.h',
    make: (a, it) => {
      if (a.length !== 5) throw it.rte('Stepper butuh 5 argumen: Stepper(langkahPerPutaran, IN1, IN3, IN2, IN4)');
      const steps = Math.max(1, +a[0] | 0);
      const pins = [a[1], a[2], a[3], a[4]].map((v: any) => pin(v, it, 'Stepper'));
      for (const p of pins) {
        guardOutput(p, it, 'Stepper');
        b.mode[p] = OUTPUT;
        b.touched[p] = 1;
      }
      return { steps, pins, rpm: 0 };
    },
    methods: {
      setSpeed: { ret: 'void', argc: [1, 1], fn: (s, a) => { s.rpm = Math.max(0, +a[0] || 0); } },
      step: {
        ret: 'void', bl: true, argc: [1, 1],
        fn: (s, a, it) => {
          const n = Math.trunc(+a[0] || 0);
          if (!n) return;
          if (s.rpm <= 0) {
            rt.warn('Panggil setSpeed(rpm) sebelum step() — kecepatan stepper masih 0', 'stepperNoSpeed');
            return;
          }
          // waktu per langkah seperti pustaka Stepper: 60 detik / (langkah per putaran × rpm)
          it.clock += Math.abs(n) * (60e6 / (s.steps * s.rpm));
          if (s.rpm > 17) {
            rt.warn(`Stepper ${s.rpm} rpm terlalu cepat — 28BYJ-48 hanya kuat ±15 rpm, motor tergelincir dan tidak berputar`, 'stepperFast');
            rt.io.stepperStep?.(s.pins, 0, s.rpm);
            return;
          }
          const dir = rt.io.stepperStep ? rt.io.stepperStep(s.pins, n, s.rpm) : null;
          if (dir === 0) {
            rt.warn('Stepper hanya bergetar: urutan pin salah. Untuk 28BYJ-48 + ULN2003 tulis Stepper(2048, IN1, IN3, IN2, IN4)', 'stepperOrder');
          }
        },
      },
    },
  };

  // ── WiFi & HTTPClient (ESP32) ──
  const requireEsp32 = (it: Interp) => {
    if (b.kind !== 'esp32') throw it.rte('WiFi hanya tersedia pada papan ESP32 DevKit V1');
  };
  const syncWifi = (clock: number) => rt.wifiTick(clock);
  const WiFiClass: ClassDef = {
    header: '',
    make: () => ({}),
    methods: {
      mode: { ret: 'bool', argc: [1, 1], fn: (_s, a, it) => { requireEsp32(it); rt.wifiX.mode = a[0] | 0; return 1; } },
      begin: {
        ret: 'int', argc: [1, 2],
        fn: (_s, a, it) => {
          requireEsp32(it);
          if (a.length) b.wifi.ssid = String(a[0] ?? '');
          if (!b.wifi.ssid) rt.warn('WiFi.begin() tanpa nama jaringan (SSID)', 'wifi-nossid');
          b.wifi.status = WL_IDLE_STATUS;
          b.wifi.ip = '0.0.0.0';
          b.wifi.rssi = 0;
          rt.wifiX.manualOff = false;
          b.wifi.connectAt = it.clock + rt.wifiConnectUs();
          rt.wifiTick(it.clock);
          return WL_IDLE_STATUS;
        },
      },
      status: {
        ret: 'int', argc: [0, 0],
        fn: (_s, _a, it) => {
          requireEsp32(it);
          syncWifi(it.clock);
          return b.wifi.status;
        },
      },
      localIP: {
        ret: 'str', argc: [0, 0],
        fn: (_s, _a, it) => {
          requireEsp32(it);
          syncWifi(it.clock);
          return b.wifi.ip;
        },
      },
      SSID: {
        ret: 'str', argc: [0, 1],
        fn: (s, a, it) => {
          requireEsp32(it);
          if (!a.length) return b.wifi.ssid;
          return (s.scan as { ssid: string }[] | undefined)?.[a[0] | 0]?.ssid ?? '';
        },
      },
      RSSI: {
        ret: 'int', argc: [0, 1],
        fn: (s, a, it) => {
          requireEsp32(it);
          syncWifi(it.clock);
          if (!a.length) return b.wifi.rssi;
          return (s.scan as { rssi: number }[] | undefined)?.[a[0] | 0]?.rssi ?? 0;
        },
      },
      encryptionType: {
        ret: 'int', argc: [1, 1],
        fn: (s, a) => (s.scan as { enc: number }[] | undefined)?.[a[0] | 0]?.enc ?? 0,
      },
      scanNetworks: {
        ret: 'int', argc: [0, 2], bl: true,
        fn: (s, _a, it) => {
          requireEsp32(it);
          it.clock += 2_200_000; // pindai 13 kanal ±2 detik
          const env = rt.wifiEnv();
          const home = env === 'mati' ? [] : [{ ssid: b.wifi.ssid || 'Rumah-WiFi', rssi: env === 'lemah' ? -82 : -52, enc: 3 }];
          s.scan = [...home, ...NEARBY_WIFI].sort((p, q) => q.rssi - p.rssi);
          return s.scan.length;
        },
      },
      scanDelete: { ret: 'void', argc: [0, 0], fn: (s) => { s.scan = []; } },
      reconnect: {
        ret: 'bool', argc: [0, 0],
        fn: (_s, _a, it) => {
          requireEsp32(it);
          if (!b.wifi.ssid) return 0;
          rt.wifiX.manualOff = false;
          if (b.wifi.status !== WL_CONNECTED && b.wifi.connectAt < 0) {
            b.wifi.status = WL_IDLE_STATUS;
            b.wifi.connectAt = it.clock + rt.wifiConnectUs();
            rt.wifiTick(it.clock);
          }
          return 1;
        },
      },
      setAutoReconnect: { ret: 'bool', argc: [1, 1], fn: (_s, a) => { rt.wifiX.autoReconnect = !!a[0]; return 1; } },
      getAutoReconnect: { ret: 'bool', argc: [0, 0], fn: () => (rt.wifiX.autoReconnect ? 1 : 0) },
      isConnected: { ret: 'bool', argc: [0, 0], fn: (_s, _a, it) => { syncWifi(it.clock); return b.wifi.status === WL_CONNECTED ? 1 : 0; } },
      setHostname: { ret: 'bool', argc: [1, 1], fn: () => 1 },
      gatewayIP: { ret: 'str', argc: [0, 0], fn: (_s, _a, it) => { syncWifi(it.clock); return b.wifi.status === WL_CONNECTED ? '192.168.1.1' : '0.0.0.0'; } },
      macAddress: { ret: 'str', argc: [0, 0], fn: (_s, _a, it) => { requireEsp32(it); return '24:6F:28:AB:CD:EF'; } },
      disconnect: {
        ret: 'bool', argc: [0, 2],
        fn: (_s, _a, it) => {
          requireEsp32(it);
          b.wifi.status = WL_DISCONNECTED;
          b.wifi.ip = '0.0.0.0';
          b.wifi.rssi = 0;
          b.wifi.connectAt = -1;
          rt.wifiX.manualOff = true;
          if (rt.net.mqtt.connected) rt.net.mqttDisconnect();
          return 1;
        },
      },
    },
  };
  /** sinyal lemah: ±1 dari 5 permintaan HTTP habis waktu (acak tetap per seed) */
  const weakFail = () => rt.wifiEnv() === 'lemah' && rt.rnd() < 0.2;
  const HTTPClient: ClassDef = {
    header: 'HTTPClient.h',
    make: (_a, it) => {
      if (b.kind !== 'esp32') throw it.rte('HTTPClient hanya tersedia pada papan ESP32 DevKit V1');
      return { url: '', headers: {} as Record<string, string>, resp: '{"status":"ok"}', timeout: 5000 };
    },
    methods: {
      begin: { ret: 'bool', argc: [1, 1], fn: (s, a) => { s.url = String(a[0] ?? ''); return 1; } },
      setTimeout: { ret: 'void', argc: [1, 1], fn: (s, a) => { s.timeout = Math.max(1, a[0] | 0); } },
      setConnectTimeout: { ret: 'void', argc: [1, 1], fn: () => undefined },
      addHeader: { ret: 'void', argc: [2, 2], fn: (s, a) => { s.headers[String(a[0] ?? '')] = String(a[1] ?? ''); } },
      POST: {
        ret: 'int', bl: true, argc: [1, 1],
        fn: (s, a, it) => {
          syncWifi(it.clock);
          it.clock += 120_000;
          if (b.wifi.status !== WL_CONNECTED) return -1;
          if (weakFail()) { it.clock += s.timeout * 1000; s.resp = ''; return -11; }
          b.wifi.txCount++;
          b.wifi.lastUrl = s.url;
          b.wifi.lastPayload = String(a[0] ?? '');
          s.resp = '{"status":"ok"}';
          return 200;
        },
      },
      GET: {
        ret: 'int', bl: true, argc: [0, 0],
        fn: (s, _a, it) => {
          syncWifi(it.clock);
          it.clock += 100_000;
          if (b.wifi.status !== WL_CONNECTED) return -1;
          if (weakFail()) { it.clock += s.timeout * 1000; s.resp = ''; return -11; }
          b.wifi.txCount++;
          b.wifi.lastUrl = s.url;
          const reply = rt.io.serverReply?.();
          s.resp = reply !== undefined && reply !== '' ? reply : '{"status":"ok"}';
          return 200;
        },
      },
      getString: { ret: 'str', argc: [0, 0], fn: (s) => s.resp },
      end: { ret: 'void', argc: [0, 0], fn: () => undefined },
    },
  };


  // ── teks gaya C: strcmp, strlen, atoi, dtostrf, snprintf ──
  /** argumen teks: String, char*, larik char, larik byte (payload), atau char tunggal */
  const cText = (v: any, ty: RT): string =>
    Array.isArray(v) ? bytesToStr(v) : ty === 'char' ? String.fromCharCode(v & 0xff) : typeof v === 'string' ? v : toStr(v, ty);
  const argText = (a: any[], n: Node, i: number) => cText(a[i], n.args[i]?.ty ?? 'str');
  const cmpText = (x: string, y: string, max = Infinity): number => {
    for (let i = 0; i < max; i++) {
      const p = i < x.length ? x.charCodeAt(i) & 0xff : 0;
      const q = i < y.length ? y.charCodeAt(i) & 0xff : 0;
      if (p !== q) return p - q;
      if (p === 0) return 0;
    }
    return 0;
  };
  /** tulis ke larik char / String tujuan; galat bila tujuan bukan variabel teks */
  const outText = (it: Interp, n: Node, i: number, s: string, fn: string) => {
    if (!it.assignTo(n.args[i], s)) throw it.rte(`${fn}(): tujuan harus variabel larik char atau String`);
  };
  /** printf mini: %d %i %u %ld %lu %x %X %o %c %s %f %e %% (lebar, presisi, -, 0) */
  const cFormat = (fmt: string, vals: any[], tys: RT[], it: Interp): string => {
    let k = 0;
    return fmt.replace(/%([-0+ #]*)(\d+|\*)?(?:\.(\d+|\*))?(hh|h|ll|l|z)?([diuxXocsfeEgG%])/g, (_m, flags: string, w, prec, _len, conv: string) => {
      if (conv === '%') return '%';
      if (w === '*') w = String(vals[k++] | 0);
      if (prec === '*') prec = String(vals[k++] | 0);
      const v = vals[k];
      const ty = tys[k++] ?? 'int';
      let out: string;
      switch (conv) {
        case 'd': case 'i': out = String(Math.trunc(+v || 0)); break;
        case 'u': out = String(Math.trunc(+v || 0) >>> 0); break;
        case 'x': out = (Math.trunc(+v || 0) >>> 0).toString(16); break;
        case 'X': out = (Math.trunc(+v || 0) >>> 0).toString(16).toUpperCase(); break;
        case 'o': out = (Math.trunc(+v || 0) >>> 0).toString(8); break;
        case 'c': out = String.fromCharCode((+v || 0) & 0xff); break;
        case 's': out = cText(v, ty); if (prec !== undefined) out = out.slice(0, +prec); break;
        default:
          // avr-libc (Arduino Uno) tidak mendukung %f: hasilnya '?'
          if (b.kind !== 'esp32') {
            rt.warn(`Baris ${it.line}: sprintf/snprintf di Arduino Uno tidak mendukung %${conv} (hasilnya '?') — pakai dtostrf() atau String(nilai, 2)`, 'printf-f');
            out = '?';
          } else if (conv === 'e' || conv === 'E') {
            out = (+v).toExponential(prec === undefined ? 6 : +prec);
            if (conv === 'E') out = out.toUpperCase();
          } else out = fmtFloat(+v, prec === undefined ? 6 : +prec);
      }
      if (flags.includes('+') && /^[0-9]/.test(out) && 'dif'.includes(conv)) out = '+' + out;
      const width = w ? +w : 0;
      if (out.length < width) {
        if (flags.includes('-')) out = out.padEnd(width);
        else if (flags.includes('0') && !'sc'.includes(conv)) {
          const neg = out[0] === '-' || out[0] === '+';
          out = neg ? out[0] + out.slice(1).padStart(width - 1, '0') : out.padStart(width, '0');
        } else out = out.padStart(width);
      }
      return out;
    });
  };
  Object.assign(fns, {
    strcmp: { ret: 'int', argc: [2, 2], fn: (a: any[], _it: Interp, n: Node) => cmpText(argText(a, n, 0), argText(a, n, 1)) },
    strncmp: { ret: 'int', argc: [3, 3], fn: (a: any[], _it: Interp, n: Node) => cmpText(argText(a, n, 0), argText(a, n, 1), Math.max(0, a[2] | 0)) },
    strcasecmp: {
      ret: 'int', argc: [2, 2],
      fn: (a: any[], _it: Interp, n: Node) => cmpText(argText(a, n, 0).toLowerCase(), argText(a, n, 1).toLowerCase()),
    },
    strlen: { ret: 'int', ct: 'uint', argc: [1, 1], fn: (a: any[], _it: Interp, n: Node) => argText(a, n, 0).length },
    atoi: { ret: 'int', argc: [1, 1], fn: (a: any[], it: Interp, n: Node) => coerce('int', parseInt(argText(a, n, 0).trim(), 10) || 0, it.wide) },
    atol: { ret: 'int', ct: 'long', argc: [1, 1], fn: (a: any[], _it: Interp, n: Node) => (parseInt(argText(a, n, 0).trim(), 10) || 0) | 0 },
    atof: { ret: 'float', argc: [1, 1], fn: (a: any[], _it: Interp, n: Node) => parseFloat(argText(a, n, 0).trim()) || 0 },
    dtostrf: {
      ret: 'str', argc: [4, 4],
      fn: (a: any[], it: Interp, n: Node) => {
        const w = a[1] | 0;
        let s = fmtFloat(+a[0], a[2] | 0);
        s = w < 0 ? s.padEnd(-w) : s.padStart(w);
        outText(it, n, 3, s, 'dtostrf');
        return s;
      },
    },
    sprintf: {
      ret: 'int', argc: [2, 12],
      fn: (a: any[], it: Interp, n: Node) => {
        const s = cFormat(argText(a, n, 1), a.slice(2), n.args.slice(2).map((x: Node) => x.ty), it);
        outText(it, n, 0, s, 'sprintf');
        return s.length;
      },
    },
    snprintf: {
      ret: 'int', argc: [3, 13],
      fn: (a: any[], it: Interp, n: Node) => {
        const s = cFormat(argText(a, n, 2), a.slice(3), n.args.slice(3).map((x: Node) => x.ty), it);
        const size = Math.max(0, a[1] | 0);
        outText(it, n, 0, size ? s.slice(0, size - 1) : '', 'snprintf');
        return s.length;
      },
    },
  } as Record<string, Builtin>);

  // ── ArduinoJson ──
  const docText = (v: any, pretty: boolean) => jsonText(jget(v) ?? null, pretty);
  const serialize = (pretty: boolean, name: string): Builtin => ({
    ret: 'int', ct: 'uint', argc: [1, 3], json: true,
    fn: (a, it, n) => {
      if (!(a[0] instanceof JRef)) throw it.rte(`${name}(): argumen pertama harus dokumen JSON`);
      const txt = docText(a[0], pretty);
      it.clock += 20 + txt.length;
      if (a.length < 2) return txt.length;
      const dst = a[1];
      if (dst && typeof dst === 'object' && dst.serial) rt.print(txt, it);
      else if (n.args[1].ty === 'str') {
        const cap = a.length > 2 ? Math.max(0, (a[2] | 0) - 1) : Infinity;
        const out = txt.slice(0, cap);
        if (!it.assignTo(n.args[1], out)) throw it.rte(`${name}(): tujuan harus variabel String, larik char, atau Serial`);
        return out.length;
      } else if (!(dst && typeof dst === 'object')) {
        throw it.rte(`${name}(): tujuan harus variabel String, larik char, atau Serial`);
      }
      return txt.length;
    },
  });
  Object.assign(fns, {
    serializeJson: serialize(false, 'serializeJson'),
    serializeJsonPretty: serialize(true, 'serializeJsonPretty'),
    measureJson: { ret: 'int', ct: 'uint', argc: [1, 1], json: true, fn: (a: any[]) => docText(a[0], false).length },
    measureJsonPretty: { ret: 'int', ct: 'uint', argc: [1, 1], json: true, fn: (a: any[]) => docText(a[0], true).length },
    deserializeJson: {
      ret: 'obj', cls: 'DeserializationError', argc: [2, 4], json: true,
      fn: (a: any[], it: Interp, n: Node) => {
        if (!(a[0] instanceof JRef)) throw it.rte('deserializeJson(): argumen pertama harus JsonDocument');
        let txt: string;
        const src = a[1];
        if (src && typeof src === 'object' && src.serial) {
          txt = String.fromCharCode(...rt.rx);
          rt.rx.length = 0;
        } else if (Array.isArray(src)) txt = bytesToStr(src, a.length > 2 && typeof a[2] === 'number' ? a[2] : src.length);
        else if (src instanceof JRef) txt = cText(VARIANT.conv(src, 'String', it.wide), 'str');
        else {
          txt = cText(src, n.args[1].ty);
          if (a.length > 2 && typeof a[2] === 'number' && n.args[2].ty !== 'obj') txt = txt.slice(0, Math.max(0, a[2]));
        }
        it.clock += 40 + txt.length * 2;
        const r = parseJson(txt);
        a[0].set(r.code === 0 ? r.v : null);
        return new DesErr(r.code);
      },
    },
  } as Record<string, Builtin>);
  for (let i = 0; i < DESER_CODES.length; i++) consts[`DeserializationError::${DESER_CODES[i]}`] = { v: i, ty: 'int' };

  const JREF_CLASSES = ['JsonObject', 'JsonArray', 'JsonVariant', 'JsonObjectConst', 'JsonArrayConst', 'JsonVariantConst'];
  const jself = (s: any, it: Interp): JRef => {
    if (!(s instanceof JRef)) throw it.rte('Nilai JSON belum terhubung ke dokumen');
    return s;
  };
  const jsonMethods: Record<string, Method> = {
    as: {
      ret: 'obj', tret: true, argc: [0, 0],
      fn: (s, _a, it, n) => (n.targ?.cls ? s : VARIANT.conv(s, n.targ?.base ?? 'dyn', it.wide)),
    },
    is: { ret: 'bool', tmpl: true, argc: [0, 0], fn: (s, _a, _it, n) => (n.targ && jsonIs(jget(s), n.targ) ? 1 : 0) },
    to: {
      ret: 'obj', tret: true, argc: [0, 0],
      fn: (s, _a, it, n) => {
        const r = jself(s, it);
        const c = n.targ?.cls;
        if (c === 'JsonArray') r.set([]);
        else if (c === 'JsonObject') r.set(new Map());
        else r.set(null);
        return r;
      },
    },
    add: {
      ret: 'bool', tret: true, argc: [0, 1],
      fn: (s, a, it, n) => {
        const r = jself(s, it);
        let arr = r.get();
        if (arr === null || arr === undefined) { r.set([]); arr = r.get(); }
        if (!Array.isArray(arr)) return n.targ ? new JRef({ root: null }, []) : 0;
        const c = n.targ?.cls;
        if (c) {
          arr.push(c === 'JsonArray' ? [] : c === 'JsonObject' ? new Map() : null);
          return r.child(arr.length - 1);
        }
        if (!a.length) { arr.push(null); return 1; }
        arr.push(toJV(a[0], n.args[0].ty));
        return 1;
      },
    },
    createNestedObject: {
      ret: 'obj', cls: 'JsonObject', argc: [0, 1],
      fn: (s, a, it) => {
        const r = jself(s, it);
        if (a.length) { const c = r.child(String(a[0])); c.set(new Map()); return c; }
        let arr = r.get();
        if (arr === null || arr === undefined) { r.set([]); arr = r.get(); }
        if (!Array.isArray(arr)) return new JRef({ root: null }, []);
        arr.push(new Map());
        return r.child(arr.length - 1);
      },
    },
    createNestedArray: {
      ret: 'obj', cls: 'JsonArray', argc: [0, 1],
      fn: (s, a, it) => {
        const r = jself(s, it);
        if (a.length) { const c = r.child(String(a[0])); c.set([]); return c; }
        let arr = r.get();
        if (arr === null || arr === undefined) { r.set([]); arr = r.get(); }
        if (!Array.isArray(arr)) return new JRef({ root: null }, []);
        arr.push([]);
        return r.child(arr.length - 1);
      },
    },
    set: { ret: 'bool', argc: [1, 1], fn: (s, a, it, n) => (jself(s, it).set(toJV(a[0], n.args[0].ty)) ? 1 : 0) },
    containsKey: {
      ret: 'bool', argc: [1, 1],
      fn: (s, a) => { const v = jget(s); return v instanceof Map && v.has(String(a[0])) ? 1 : 0; },
    },
    isNull: { ret: 'bool', argc: [0, 0], fn: (s) => { const v = jget(s); return v === null || v === undefined ? 1 : 0; } },
    size: {
      ret: 'int', ct: 'uint', argc: [0, 0],
      fn: (s) => { const v = jget(s); return Array.isArray(v) ? v.length : v instanceof Map ? v.size : 0; },
    },
    clear: { ret: 'void', argc: [0, 0], fn: (s, _a, it) => { jself(s, it).set(null); } },
    remove: {
      ret: 'void', argc: [1, 1],
      fn: (s, a) => {
        const v = jget(s);
        if (v instanceof Map) v.delete(String(a[0]));
        else if (Array.isArray(v) && typeof a[0] === 'number' && a[0] >= 0 && a[0] < v.length) v.splice(a[0] | 0, 1);
      },
    },
    nesting: {
      ret: 'int', argc: [0, 0],
      fn: (s) => {
        const d = (v: any): number => (Array.isArray(v) ? 1 + Math.max(0, ...v.map(d)) : v instanceof Map ? 1 + Math.max(0, ...[...v.values()].map(d)) : 0);
        return d(jget(s));
      },
    },
    overflowed: { ret: 'bool', argc: [0, 0], fn: () => 0 },
    memoryUsage: { ret: 'int', ct: 'uint', argc: [0, 0], fn: (s) => docText(s, false).length },
    capacity: { ret: 'int', ct: 'uint', argc: [0, 0], fn: () => 4096 },
    shrinkToFit: { ret: 'void', argc: [0, 0], fn: () => undefined },
    garbageCollect: { ret: 'bool', argc: [0, 0], fn: () => 1 },
  };
  const jsonClasses: Record<string, ClassDef> = {};
  for (const name of ['JsonDocument', 'StaticJsonDocument', 'DynamicJsonDocument']) {
    jsonClasses[name] = { header: 'ArduinoJson.h', json: true, make: () => new JRef({ root: null }, []), methods: jsonMethods };
  }
  for (const name of JREF_CLASSES) {
    jsonClasses[name] = { header: 'ArduinoJson.h', json: true, assign: true, make: () => new JRef({ root: null }, []), methods: jsonMethods };
  }
  jsonClasses.DeserializationError = {
    header: 'ArduinoJson.h',
    assign: true,
    make: () => new DesErr(0),
    methods: {
      c_str: { ret: 'str', argc: [0, 0], fn: (s) => String(s) },
      f_str: { ret: 'str', argc: [0, 0], fn: (s) => String(s) },
      code: { ret: 'int', argc: [0, 0], fn: (s) => s.code },
    },
  };

  // ── jaringan ESP32: WebServer & PubSubClient ──
  /** WiFi tersambung? (memperbarui status sambungan lebih dulu) */
  const wifiUp = (it: Interp): boolean => {
    requireEsp32(it);
    syncWifi(it.clock);
    return b.wifi.status === WL_CONNECTED;
  };
  const HTTP_GET = 1;
  const HTTP_POST = 3;
  const HTTP_ANY = 255;
  Object.assign(consts, {
    HTTP_GET: { v: HTTP_GET, ty: 'int' },
    HTTP_POST: { v: HTTP_POST, ty: 'int' },
    HTTP_PUT: { v: 4, ty: 'int' },
    HTTP_DELETE: { v: 0, ty: 'int' },
    HTTP_PATCH: { v: 28, ty: 'int' },
    HTTP_ANY: { v: HTTP_ANY, ty: 'int' },
    MQTT_CONNECTION_TIMEOUT: { v: -4, ty: 'int' },
    MQTT_CONNECTION_LOST: { v: -3, ty: 'int' },
    MQTT_CONNECT_FAILED: { v: -2, ty: 'int' },
    MQTT_DISCONNECTED: { v: -1, ty: 'int' },
    MQTT_CONNECTED: { v: 0, ty: 'int' },
  });
  interface Route { path: string; method: number; fn: FuncInfo }
  const HANDLER = { arg: -1, params: [] as string[], sig: 'void NAMA() { server.send(200, "text/plain", "OK"); }' };
  const makeServer = (header: string, name: string): ClassDef => ({
    header,
    make: (a, it) => {
      if (b.kind !== 'esp32') throw it.rte(`${name} hanya tersedia pada papan ESP32 DevKit V1`);
      return { port: a.length ? a[0] | 0 : 80, routes: [] as Route[], notFound: null as FuncInfo | null, cur: null as any, sent: false, begun: false };
    },
    methods: {
      begin: {
        ret: 'void', argc: [0, 1],
        fn: (s, a, it) => {
          requireEsp32(it);
          if (a.length) s.port = a[0] | 0;
          s.begun = true;
          rt.net.serverBegin(s.port);
          for (const r of s.routes as Route[]) rt.net.serverRoute(r.path);
          syncWifi(it.clock);
          if (b.wifi.status !== WL_CONNECTED && b.wifi.connectAt < 0) {
            rt.warn('server.begin() dipanggil tanpa WiFi.begin(...) — ponsel tidak bisa menjangkau ESP32 sebelum WiFi tersambung', 'srv-nowifi');
          }
        },
      },
      on: {
        ret: 'void', argc: [2, 3], cb: HANDLER,
        fn: (s, a, _it, n) => {
          const path = cText(a[0], n.args[0].ty);
          const method = a.length === 3 ? a[1] | 0 : HTTP_ANY;
          (s.routes as Route[]).push({ path, method, fn: a[a.length - 1] });
          rt.net.serverRoute(path);
        },
      },
      onNotFound: { ret: 'void', argc: [1, 1], cb: { ...HANDLER, arg: 0 }, fn: (s, a) => { s.notFound = a[0]; } },
      handleClient: {
        ret: 'void', argc: [0, 0], bl: true, gen: true,
        *fn(s, _a, it) {
          it.clock += 20;
          if (!s.begun) return;
          const p = rt.net.nextRequest();
          if (!p) return;
          if (!wifiUp(it)) {
            rt.net.respond(p, { status: 503, contentType: 'text/plain', body: 'WiFi ESP32 belum tersambung.' });
            return;
          }
          it.clock += 1500;
          s.cur = p;
          s.sent = false;
          const m = p.method === 'POST' ? HTTP_POST : HTTP_GET;
          const route = (s.routes as Route[]).find((r) => r.path === p.path && (r.method === HTTP_ANY || r.method === m));
          try {
            if (route) yield* it.invoke(route.fn, []);
            else if (s.notFound) yield* it.invoke(s.notFound, []);
            else {
              rt.net.respond(p, { status: 404, contentType: 'text/plain', body: `Not found: ${p.path}` });
              s.sent = true;
            }
          } finally {
            if (!s.sent) {
              rt.net.respond(p, { status: 500, contentType: 'text/plain', body: 'Handler tidak memanggil server.send()' });
              rt.warn(`Handler untuk ${p.path} selesai tanpa server.send() — ponsel menerima galat 500`, 'srv-nosend:' + p.path);
            }
            s.cur = null;
          }
        },
      },
      send: {
        ret: 'void', argc: [1, 3],
        fn: (s, a, it, n) => {
          if (!s.cur) {
            rt.warn('server.send() dipanggil di luar fungsi handler server.on(...) — tidak ada permintaan yang dijawab', 'srv-send-out');
            return;
          }
          if (s.sent) {
            rt.warn('server.send() dipanggil dua kali untuk satu permintaan — yang kedua diabaikan', 'srv-send-twice');
            return;
          }
          const body = a.length > 2 ? argText(a, n, 2) : '';
          it.clock += 300 + body.length * 2;
          rt.net.respond(s.cur, { status: a[0] | 0, contentType: a.length > 1 ? argText(a, n, 1) : 'text/plain', body });
          s.sent = true;
        },
      },
      arg: {
        ret: 'str', argc: [1, 1],
        fn: (s, a, _it, n) => {
          const p = s.cur;
          if (!p) return '';
          if (n.args[0].ty !== 'str') return Object.values(p.args as Record<string, string>)[a[0] | 0] ?? '';
          const k = String(a[0]);
          if (k === 'plain') return p.method === 'POST' ? p.body : '';
          return p.args[k] ?? '';
        },
      },
      hasArg: {
        ret: 'bool', argc: [1, 1],
        fn: (s, a) => {
          const p = s.cur;
          if (!p) return 0;
          const k = String(a[0]);
          if (k === 'plain') return p.method === 'POST' && p.body ? 1 : 0;
          return k in p.args ? 1 : 0;
        },
      },
      args: { ret: 'int', argc: [0, 0], fn: (s) => (s.cur ? Object.keys(s.cur.args).length : 0) },
      argName: { ret: 'str', argc: [1, 1], fn: (s, a) => (s.cur ? Object.keys(s.cur.args)[a[0] | 0] ?? '' : '') },
      uri: { ret: 'str', argc: [0, 0], fn: (s) => (s.cur ? s.cur.path : '') },
      method: { ret: 'int', argc: [0, 0], fn: (s) => (s.cur ? (s.cur.method === 'POST' ? HTTP_POST : HTTP_GET) : HTTP_GET) },
      sendHeader: { ret: 'void', argc: [2, 3], fn: () => undefined },
      header: { ret: 'str', argc: [1, 1], fn: () => '' },
      hasHeader: { ret: 'bool', argc: [1, 1], fn: () => 0 },
      setContentLength: { ret: 'void', argc: [1, 1], fn: () => undefined },
      enableCORS: { ret: 'void', argc: [0, 1], fn: () => undefined },
      close: { ret: 'void', argc: [0, 0], fn: (s) => { s.begun = false; } },
      stop: { ret: 'void', argc: [0, 0], fn: (s) => { s.begun = false; } },
    },
  });

  const WiFiClient: ClassDef = {
    header: 'WiFi.h',
    make: () => ({ client: true }),
    methods: {
      connected: { ret: 'bool', argc: [0, 0], fn: () => 0 },
      stop: { ret: 'void', argc: [0, 0], fn: () => undefined },
      setInsecure: { ret: 'void', argc: [0, 0], fn: () => undefined },
    },
  };
  const MQTT_CB = {
    arg: 0,
    params: ['str', 'arr|str', 'num'],
    sig: 'void NAMA(char* topic, byte* payload, unsigned int length)',
  };
  const mqttUp = (s: any, it: Interp): boolean => {
    if (s.state !== 0) return false;
    if (!wifiUp(it) || !rt.net.mqtt.connected) {
      if (rt.net.mqtt.connected) rt.net.mqttDisconnect();
      s.state = -3; // MQTT_CONNECTION_LOST
      return false;
    }
    return true;
  };
  const PubSubClient: ClassDef = {
    header: 'PubSubClient.h',
    make: (_a, it) => {
      if (b.kind !== 'esp32') throw it.rte('PubSubClient (MQTT) di simulator ini hanya tersedia pada papan ESP32 DevKit V1');
      return { host: '', port: 1883, cb: null as FuncInfo | null, state: -1 };
    },
    methods: {
      setServer: { ret: 'void', argc: [1, 2], fn: (s, a, _it, n) => { s.host = argText(a, n, 0); s.port = a.length > 1 ? a[1] | 0 : 1883; } },
      setCallback: { ret: 'void', argc: [1, 1], cb: MQTT_CB, fn: (s, a) => { s.cb = a[0]; } },
      setBufferSize: { ret: 'bool', argc: [1, 1], fn: () => 1 },
      setKeepAlive: { ret: 'void', argc: [1, 1], fn: () => undefined },
      setSocketTimeout: { ret: 'void', argc: [1, 1], fn: () => undefined },
      connect: {
        ret: 'bool', argc: [1, 8], bl: true,
        fn: (s, a, it, n) => {
          requireEsp32(it);
          it.clock += 200_000;
          if (!wifiUp(it)) {
            s.state = -2;
            rt.warn('client.connect() gagal: WiFi belum tersambung — tunggu WiFi.status() == WL_CONNECTED dulu', 'mqtt-nowifi');
            return 0;
          }
          if (!s.host) {
            s.state = -2;
            rt.warn('client.connect() gagal: alamat broker belum diatur — panggil client.setServer(broker, 1883) dulu', 'mqtt-noserver');
            return 0;
          }
          rt.net.mqttConnect(argText(a, n, 0), s.host, s.port);
          s.state = 0;
          return 1;
        },
      },
      connected: { ret: 'bool', argc: [0, 0], fn: (s, _a, it) => (mqttUp(s, it) ? 1 : 0) },
      state: { ret: 'int', argc: [0, 0], fn: (s, _a, it) => { mqttUp(s, it); return s.state; } },
      disconnect: { ret: 'void', argc: [0, 0], fn: (s) => { if (s.state === 0) rt.net.mqttDisconnect(); s.state = -1; } },
      publish: {
        ret: 'bool', argc: [2, 4],
        fn: (s, a, it, n) => {
          if (!mqttUp(s, it)) {
            rt.warn('client.publish() saat belum tersambung ke broker MQTT — pesan tidak terkirim (cek client.connect())', 'mqtt-pub-off');
            return 0;
          }
          const topic = argText(a, n, 0);
          let payload = argText(a, n, 1);
          if (a.length > 2 && n.args[2].ty !== 'bool' && typeof a[2] === 'number') payload = payload.slice(0, Math.max(0, a[a.length - 1] | 0));
          it.clock += 800 + payload.length * 4;
          return rt.net.devicePublish(topic, payload) ? 1 : 0;
        },
      },
      subscribe: {
        ret: 'bool', argc: [1, 2],
        fn: (s, a, it, n) => {
          if (!mqttUp(s, it)) return 0;
          rt.net.mqttSubscribe(argText(a, n, 0));
          it.clock += 500;
          return 1;
        },
      },
      unsubscribe: {
        ret: 'bool', argc: [1, 1],
        fn: (s, a, it, n) => {
          if (!mqttUp(s, it)) return 0;
          rt.net.mqttUnsubscribe(argText(a, n, 0));
          return 1;
        },
      },
      loop: {
        ret: 'bool', argc: [0, 0], bl: true, gen: true,
        *fn(s, _a, it) {
          it.clock += 30;
          if (!mqttUp(s, it)) return 0;
          const cb: FuncInfo | null = s.cb;
          for (const m of rt.net.takeInbox()) {
            if (!cb) continue;
            it.clock += 200 + m.payload.length * 4;
            const bytes: number[] = [];
            for (let i = 0; i < m.payload.length; i++) bytes.push(m.payload.charCodeAt(i) & 0xff);
            const len = bytes.length;
            bytes.push(0); // ruang NUL seperti buffer PubSubClient (payload[length] = '\0' aman)
            const asText = cb.params[1]?.dims === 0;
            yield* it.invoke(cb, [m.topic, asText ? m.payload : bytes, len]);
          }
          return 1;
        },
      },
    },
  };

  // ── RTClib (modul jam DS3231) ──
  const rtcLib = rtcLibrary(rt);
  Object.assign(fns, rtcLib.fns);
  Object.assign(consts, rtcLib.consts);

  const esp = b.kind === 'esp32'
    ? esp32Extras(rt, { pin, guardOutput, syncWifi, text: argText, outText, fmt: fmtPrint })
    : null;
  if (esp) {
    for (const [k, v] of Object.entries(esp.fns)) fns[k] = v;
    Object.assign(consts, esp.consts);
  }
  /** callback ESP-NOW berjalan di "tugas WiFi": dipanggil di titik jeda seperti ISR */
  function* espNowCallbacks(it: Interp): Generator<void, void, void> {
    const { nowRecv, nowSend } = rt.asyncCbs;
    const sends = rt.radio.takeSendResults();
    const msgs = rt.radio.takeNowInbox();
    if (!sends.length && !msgs.length) return;
    rt.inIsr = true;
    const savedLine = it.line;
    try {
      if (nowSend) for (const r of sends) { it.clock += 50; yield* it.invoke(nowSend, [r.mac, r.ok ? 0 : 1]); }
      if (nowRecv) for (const m of msgs) {
        it.clock += 80;
        const len = m.data.length;
        yield* it.invoke(nowRecv, [m.mac, [...m.data, 0], len]);
      }
    } finally {
      rt.inIsr = false;
      it.line = savedLine;
    }
  }

  return {
    fns,
    consts,
    classes: {
      ...(esp?.classes ?? {}),
      ...rtcLib.classes,
      Servo,
      DHT,
      LiquidCrystal_I2C,
      TM1637Display,
      TwoWire,
      Adafruit_SSD1306,
      Adafruit_NeoPixel,
      Keypad,
      WiFiClass,
      HTTPClient,
      SPIClass,
      MFRC522,
      MFRC522_Uid,
      HX711,
      Stepper,
      ...jsonClasses,
      WebServer: makeServer('WebServer.h', 'WebServer'),
      ESP8266WebServer: makeServer('ESP8266WebServer.h', 'ESP8266WebServer'),
      WiFiClient,
      PubSubClient,
      Serial: { header: '', make: () => ({}), methods: serial },
    },
    objects: {
      Serial: { cls: 'Serial', inst: { serial: true } },
      WiFi: { cls: 'WiFiClass', inst: { wifi: true } },
      Wire: { cls: 'TwoWire', inst: { wire: true, tx: -1, begun: false, rx: [] as number[] } },
      SPI: { cls: 'SPIClass', inst: spiObj },
      ...(esp ? { ESP: { cls: 'EspClass', inst: {} } } : {}),
    },
    deepSleep: esp?.deepSleep,
    *irq(it: Interp) {
      if (rt.inIsr) return;
      if (rt.asyncCbs.nowRecv || rt.asyncCbs.nowSend) yield* espNowCallbacks(it);
      if (!rt.irqs.size) return;
      // t = jam tepi tepat (alat berwaktu-tepat) atau NaN (pin biasa: dicuplik di titik jeda)
      const due: { fn: FuncInfo; t: number }[] = [];
      for (const [p, q] of rt.irqs) {
        const from = q.at ?? it.clock;
        q.at = it.clock;
        const ex = q.mode !== 0 && b.mode[p] !== OUTPUT ? rt.io.edges?.(p, from, it.clock) : undefined;
        if (ex) {
          for (const e of ex) {
            const was = q.last;
            q.last = e.level;
            if (was === e.level) continue;
            const fire = q.mode === 1 || (q.mode === 2 ? e.level === 0 : e.level === 1);
            if (fire && rt.irqEnabled) due.push({ fn: q.fn, t: e.t });
          }
          continue;
        }
        const v = irqLevel(p);
        const was = q.last;
        q.last = v;
        const fire = q.mode === 0 ? v === 0 : q.mode === 1 ? v !== was : q.mode === 2 ? was === 1 && v === 0 : was === 0 && v === 1;
        if (fire && rt.irqEnabled) due.push({ fn: q.fn, t: NaN });
      }
      if (!due.length) return;
      due.sort((x, y) => (Number.isNaN(x.t) ? Infinity : x.t) - (Number.isNaN(y.t) ? Infinity : y.t));
      rt.inIsr = true;
      const savedLine = it.line;
      // ISR tepi-tepat berjalan pada jam tepinya (micros() di ISR = waktu tepi); kode utama lalu
      // melanjut setelah tertunda selama total waktu ISR. ISR tidak bersarang: antre berurutan.
      const resume = it.clock;
      let busy = 0;
      let free = -Infinity;
      let exact = false;
      try {
        for (const d of due) {
          rt.isrCount++;
          if (Number.isNaN(d.t)) {
            if (exact) { it.clock = resume + busy; exact = false; }
            it.clock += 3; // latensi masuk ISR ±3 µs
            yield* it.invoke(d.fn, []);
            continue;
          }
          exact = true;
          const t0 = Math.max(d.t, free);
          it.clock = t0 + 3;
          yield* it.invoke(d.fn, []);
          free = it.clock;
          busy += it.clock - t0;
        }
        if (exact) it.clock = resume + busy;
      } finally {
        rt.inIsr = false;
        it.line = savedLine;
      }
    },
    warn: (msg, key) => rt.warn(msg, key),
    kind: b.kind,
    idHints,
    variant: VARIANT,
  };
}

// Papan Arduino Uno virtual: status pin + pustaka bawaan (pinMode, Serial, Servo, …).
import { Interp, fmtFloat, toStr, type Builtin, type ClassDef, type Host, type Method, type RT } from './interp';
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
export const WL_DISCONNECTED = 6;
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
  toneHz = new Float32Array(MAX_PINS);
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
    this.toneHz.fill(0);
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
    this.pwm[p] = duty > 0 && duty < 1 ? 1 : 0;
    this.out[p] = duty >= 0.5 ? 1 : 0;
    this.set(p, duty, t);
  }

  tone(p: number, hz: number, durMs: number, t: number) {
    this.touched[p] = 1;
    this.mode[p] = OUTPUT;
    this.toneHz[p] = hz;
    this.toneEnd[p] = durMs > 0 ? t + durMs * 1000 : 0;
    this.pwm[p] = 1;
    this.set(p, 0.5, t);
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
    for (let p = 0; p < MAX_PINS; p++) {
      if (this.toneHz[p] > 0 && this.toneEnd[p] > 0 && t1 >= this.toneEnd[p]) this.noTone(p, this.toneEnd[p]);
      if (t1 > this.lastT[p]) {
        this.acc[p] += this.level[p] * (t1 - this.lastT[p]);
        this.lastT[p] = t1;
      }
      this.avg[p] = span > 0 ? Math.min(1, this.acc[p] / span) : this.level[p];
      this.acc[p] = 0;
    }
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
  digitalIn(pin: number): number;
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
}

export class Runtime {
  board = new Board();
  rx: number[] = [];
  serialBegun = false;
  baud = 0;
  timeoutMs = 1000;
  /** jumlah karakter terkirim (untuk LED TX) */
  txCount = 0;
  private txBusyUntil = 0;
  private seed = 0x2f6e2b1;
  private warned = new Set<string>();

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
        const m = a[1] | 0;
        if (m < 0 || m > 2) throw it.rte('pinMode(): mode harus INPUT, OUTPUT, atau INPUT_PULLUP');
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
        } else rt.checkShorts();
      },
    },
    digitalRead: {
      ret: 'int', argc: [1, 1],
      fn: (a, it) => {
        const p = pin(a[0], it, 'digitalRead');
        it.clock += 3;
        b.touched[p] = 1;
        return b.mode[p] === OUTPUT ? b.out[p] : rt.io.digitalIn(p);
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
    delay: { ret: 'void', bl: true, argc: [1, 1], fn: (a, it) => { it.clock += Math.max(0, +a[0] || 0) * 1000; } },
    delayMicroseconds: { ret: 'void', bl: true, argc: [1, 1], fn: (a, it) => { it.clock += Math.max(0, +a[0] || 0); } },
    millis: { ret: 'int', ct: 'ulong', argc: [0, 0], fn: (_a, it) => Math.floor(it.clock / 1000) >>> 0 },
    micros: { ret: 'int', ct: 'ulong', argc: [0, 0], fn: (_a, it) => (Math.floor(it.clock / 4) * 4) >>> 0 },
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
    digitalPinToInterrupt: { ret: 'int', argc: [1, 1], fn: (a) => a[0] },
    interrupts: { ret: 'void', fn: () => undefined },
    noInterrupts: { ret: 'void', fn: () => undefined },
    yield: { ret: 'void', fn: () => undefined },
    attachInterrupt: unsupported('attachInterrupt'),
    detachInterrupt: unsupported('detachInterrupt'),
    shiftOut: unsupported('shiftOut'),
    shiftIn: unsupported('shiftIn'),
    analogReference: { ret: 'void', fn: () => undefined },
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
  }
  if (b.kind === 'esp32') {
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
      init: { ret: 'void', fn: () => { const [sda, scl] = b.i2cPins; b.lcd.on = true; b.touched[sda] = 1; b.touched[scl] = 1; } },
      begin: { ret: 'void', argc: [0, 2], fn: () => { const [sda, scl] = b.i2cPins; b.lcd.on = true; b.touched[sda] = 1; b.touched[scl] = 1; } },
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
  const TwoWire: ClassDef = {
    header: '',
    make: () => ({}),
    methods: {
      begin: {
        ret: 'void', argc: [0, 2],
        fn: () => {
          const [sda, scl] = b.i2cPins;
          b.touched[sda] = 1;
          b.touched[scl] = 1;
        },
      },
    },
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
        fn: () => {
          const [sda, scl] = b.i2cPins;
          b.oled.on = true;
          b.touched[sda] = 1;
          b.touched[scl] = 1;
          return 1;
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
  const syncWifi = (clock: number) => {
    if (b.wifi.connectAt >= 0 && clock >= b.wifi.connectAt) {
      b.wifi.status = WL_CONNECTED;
      b.wifi.ip = '192.168.1.42';
      b.wifi.rssi = -54;
      b.wifi.connectAt = -1;
    }
  };
  const WiFiClass: ClassDef = {
    header: '',
    make: () => ({}),
    methods: {
      mode: { ret: 'void', argc: [1, 1], fn: (_s, _a, it) => { requireEsp32(it); } },
      begin: {
        ret: 'int', argc: [1, 2],
        fn: (_s, a, it) => {
          requireEsp32(it);
          b.wifi.ssid = String(a[0] ?? '');
          b.wifi.status = WL_IDLE_STATUS;
          b.wifi.ip = '0.0.0.0';
          b.wifi.rssi = 0;
          b.wifi.connectAt = it.clock + 1_200_000;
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
      SSID: { ret: 'str', argc: [0, 0], fn: (_s, _a, it) => { requireEsp32(it); return b.wifi.ssid; } },
      RSSI: {
        ret: 'int', argc: [0, 0],
        fn: (_s, _a, it) => {
          requireEsp32(it);
          syncWifi(it.clock);
          return b.wifi.rssi;
        },
      },
      macAddress: { ret: 'str', argc: [0, 0], fn: (_s, _a, it) => { requireEsp32(it); return '24:6F:28:AB:CD:EF'; } },
      disconnect: {
        ret: 'bool', argc: [0, 2],
        fn: (_s, _a, it) => {
          requireEsp32(it);
          b.wifi.status = WL_DISCONNECTED;
          b.wifi.ip = '0.0.0.0';
          b.wifi.rssi = 0;
          b.wifi.connectAt = -1;
          return 1;
        },
      },
    },
  };
  const HTTPClient: ClassDef = {
    header: 'HTTPClient.h',
    make: (_a, it) => {
      if (b.kind !== 'esp32') throw it.rte('HTTPClient hanya tersedia pada papan ESP32 DevKit V1');
      return { url: '', headers: {} as Record<string, string>, resp: '{"status":"ok"}' };
    },
    methods: {
      begin: { ret: 'bool', argc: [1, 1], fn: (s, a) => { s.url = String(a[0] ?? ''); return 1; } },
      addHeader: { ret: 'void', argc: [2, 2], fn: (s, a) => { s.headers[String(a[0] ?? '')] = String(a[1] ?? ''); } },
      POST: {
        ret: 'int', bl: true, argc: [1, 1],
        fn: (s, a, it) => {
          syncWifi(it.clock);
          it.clock += 120_000;
          if (b.wifi.status !== WL_CONNECTED) return -1;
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

  return {
    fns,
    consts,
    classes: {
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
      Serial: { header: '', make: () => ({}), methods: serial },
    },
    objects: {
      Serial: { cls: 'Serial', inst: { serial: true } },
      WiFi: { cls: 'WiFiClass', inst: { wifi: true } },
      Wire: { cls: 'TwoWire', inst: { wire: true } },
      SPI: { cls: 'SPIClass', inst: spiObj },
    },
    warn: (msg, key) => rt.warn(msg, key),
    kind: b.kind,
    idHints,
  };
}

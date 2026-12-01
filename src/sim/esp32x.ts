// Paket 2 ESP32: PWM ledc, DAC, pin sentuh, Preferences (NVS), deep/light sleep, dan jam NTP.
// Dipasang ke host oleh makeHost() hanya bila papannya ESP32.
import { DeepSleepSignal, TaskExit, type Builtin, type ClassDef, type FuncInfo, type Interp, type RT } from './interp';
import type { Node } from './parser';
import type { Board, NvsEntry, Runtime } from './arduino';
import { BROADCAST } from './radio';

const OUTPUT = 1;
const WL_CONNECTED = 3;
const W_EXT0 = 2;
const W_TIMER = 4;
const W_TOUCH = 5;

/** pin sentuh kapasitif ESP32: T0..T9 → GPIO */
export const TOUCH_PINS: Record<string, number> = { T0: 4, T1: 0, T2: 2, T3: 15, T4: 13, T5: 12, T6: 14, T7: 27, T8: 33, T9: 32 };
const TOUCH_GPIO = new Set(Object.values(TOUCH_PINS));
/** GPIO RTC: bisa membangunkan dari deep sleep (ext0) */
const RTC_GPIO = new Set([0, 2, 4, 12, 13, 14, 15, 25, 26, 27, 32, 33, 34, 35, 36, 37, 38, 39]);
const DAC_PINS = new Set([25, 26]);
/** jam APB 80 MHz: frekuensi × 2^resolusi tidak boleh melebihinya */
const LEDC_CLK = 80e6;

// ───────────────────────── struct tm & format waktu ─────────────────────────

export class TmObj {
  tm_sec = 0;
  tm_min = 0;
  tm_hour = 0;
  tm_mday = 1;
  tm_mon = 0;
  tm_year = 70;
  tm_wday = 4;
  tm_yday = 0;
  tm_isdst = 0;
}

/** isi struct tm dari detik epoch yang sudah digeser zona waktu */
export function fillTm(tm: TmObj, localEpoch: number): TmObj {
  const d = new Date(Math.floor(localEpoch) * 1000);
  tm.tm_sec = d.getUTCSeconds();
  tm.tm_min = d.getUTCMinutes();
  tm.tm_hour = d.getUTCHours();
  tm.tm_mday = d.getUTCDate();
  tm.tm_mon = d.getUTCMonth();
  tm.tm_year = d.getUTCFullYear() - 1900;
  tm.tm_wday = d.getUTCDay();
  tm.tm_yday = Math.floor((Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) - Date.UTC(d.getUTCFullYear(), 0, 1)) / 864e5);
  tm.tm_isdst = 0;
  return tm;
}

const tmEpoch = (tm: TmObj) => Date.UTC(tm.tm_year + 1900, tm.tm_mon, tm.tm_mday, tm.tm_hour, tm.tm_min, tm.tm_sec) / 1000;

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const p2 = (n: number) => String(n).padStart(2, '0');

/** strftime (lokal "C"): %Y %y %m %d %e %H %I %M %S %p %A %a %B %b %h %j %u %w %F %T %D %R %r %c %x %X %n %t %% */
export function strftime(fmt: string, tm: TmObj): string {
  return fmt.replace(/%([a-zA-Z%])/g, (m, c: string) => {
    const h12 = tm.tm_hour % 12 || 12;
    switch (c) {
      case 'Y': return String(tm.tm_year + 1900);
      case 'y': return p2((tm.tm_year + 1900) % 100);
      case 'C': return p2(Math.floor((tm.tm_year + 1900) / 100));
      case 'm': return p2(tm.tm_mon + 1);
      case 'd': return p2(tm.tm_mday);
      case 'e': return String(tm.tm_mday).padStart(2, ' ');
      case 'H': return p2(tm.tm_hour);
      case 'I': return p2(h12);
      case 'M': return p2(tm.tm_min);
      case 'S': return p2(tm.tm_sec);
      case 'p': return tm.tm_hour < 12 ? 'AM' : 'PM';
      case 'A': return DAYS[tm.tm_wday] ?? '';
      case 'a': return (DAYS[tm.tm_wday] ?? '').slice(0, 3);
      case 'B': return MONTHS[tm.tm_mon] ?? '';
      case 'b': case 'h': return (MONTHS[tm.tm_mon] ?? '').slice(0, 3);
      case 'j': return String(tm.tm_yday + 1).padStart(3, '0');
      case 'u': return String(tm.tm_wday || 7);
      case 'w': return String(tm.tm_wday);
      case 'F': return `${tm.tm_year + 1900}-${p2(tm.tm_mon + 1)}-${p2(tm.tm_mday)}`;
      case 'T': return `${p2(tm.tm_hour)}:${p2(tm.tm_min)}:${p2(tm.tm_sec)}`;
      case 'R': return `${p2(tm.tm_hour)}:${p2(tm.tm_min)}`;
      case 'r': return `${p2(h12)}:${p2(tm.tm_min)}:${p2(tm.tm_sec)} ${tm.tm_hour < 12 ? 'AM' : 'PM'}`;
      case 'D': case 'x': return `${p2(tm.tm_mon + 1)}/${p2(tm.tm_mday)}/${p2((tm.tm_year + 1900) % 100)}`;
      case 'X': return `${p2(tm.tm_hour)}:${p2(tm.tm_min)}:${p2(tm.tm_sec)}`;
      case 'c': return `${(DAYS[tm.tm_wday] ?? '').slice(0, 3)} ${(MONTHS[tm.tm_mon] ?? '').slice(0, 3)} ${String(tm.tm_mday).padStart(2, ' ')} ${p2(tm.tm_hour)}:${p2(tm.tm_min)}:${p2(tm.tm_sec)} ${tm.tm_year + 1900}`;
      case 'n': return '\n';
      case 't': return '\t';
      case 'Z': return '';
      case 'z': return '+0000';
      case '%': return '%';
      default: return m;
    }
  });
}

/** offset (detik) dari string TZ POSIX: "WIB-7" → +7 jam, "UTC0" → 0, "<+08>-8" → +8 jam */
export function parseTz(tz: string): number | null {
  const m = /^(?:<[^>]*>|[A-Za-z]{3,})([+-]?\d{1,2})(?::(\d{2}))?/.exec(tz.trim());
  if (!m) return null;
  const h = parseInt(m[1], 10);
  const mm = m[2] ? parseInt(m[2], 10) : 0;
  const sign = h < 0 || m[1].startsWith('-') ? -1 : 1;
  return -sign * (Math.abs(h) * 3600 + mm * 60);
}

/** 'HH:MM' atau 'HH:MM:SS' → detik sejak tengah malam */
export function parseClock(s: string | undefined): number | null {
  const m = /^\s*(\d{1,2}):(\d{2})(?::(\d{2}))?\s*$/.exec(s ?? '');
  if (!m) return null;
  const h = +m[1], mi = +m[2], se = m[3] ? +m[3] : 0;
  if (h > 23 || mi > 59 || se > 59) return null;
  return h * 3600 + mi * 60 + se;
}

// ───────────────────────── NVS (Preferences) ─────────────────────────

type IntKind = 'i8' | 'u8' | 'i16' | 'u16' | 'i32' | 'u32' | 'i64' | 'u64';
const wrapInt = (k: IntKind, v: number): number => {
  const n = Math.trunc(Number(v) || 0);
  switch (k) {
    case 'i8': return (n << 24) >> 24;
    case 'u8': return n & 0xff;
    case 'i16': return (n << 16) >> 16;
    case 'u16': return n & 0xffff;
    case 'i32': case 'i64': return n | 0;
    default: return n >>> 0;
  }
};
const NVS_TYPES: Record<string, { t: string; ret: RT; size: number; ct?: string }> = {
  Char: { t: 'i8', ret: 'int', size: 1, ct: 'char' },
  UChar: { t: 'u8', ret: 'int', size: 1, ct: 'byte' },
  Short: { t: 'i16', ret: 'int', size: 2 },
  UShort: { t: 'u16', ret: 'int', size: 2, ct: 'uint' },
  Int: { t: 'i32', ret: 'int', size: 4, ct: 'long' },
  UInt: { t: 'u32', ret: 'int', size: 4, ct: 'ulong' },
  Long: { t: 'i32', ret: 'int', size: 4, ct: 'long' },
  ULong: { t: 'u32', ret: 'int', size: 4, ct: 'ulong' },
  Long64: { t: 'i64', ret: 'int', size: 8, ct: 'long' },
  ULong64: { t: 'u64', ret: 'int', size: 8, ct: 'ulong' },
  Float: { t: 'f32', ret: 'float', size: 4 },
  Double: { t: 'f64', ret: 'float', size: 8 },
  Bool: { t: 'u8', ret: 'bool', size: 1 },
  String: { t: 'str', ret: 'str', size: 0 },
};
const NVS_MAX_ENTRIES = 630;
const NVS_MAX_STR = 4000;

export interface EspHelpers {
  pin(v: any, it: Interp, fn: string): number;
  guardOutput(p: number, it: Interp, fn: string): void;
  syncWifi(clock: number): void;
  text(a: any[], n: Node, i: number): string;
  outText(it: Interp, n: Node, i: number, s: string, fn: string): void;
  /** format argumen print/println (sama seperti Serial) */
  fmt(a: any[], n: Node): string;
}

export function esp32Extras(rt: Runtime, h: EspHelpers) {
  const b: Board = rt.board;
  const fns: Record<string, Builtin> = {};
  const consts: Record<string, { v: any; ty: RT }> = {};
  const classes: Record<string, ClassDef> = {};
  const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
  const gp = (p: number) => (p === 36 ? 'VP' : p === 39 ? 'VN' : `GPIO${p}`);

  for (const [k, v] of Object.entries(TOUCH_PINS)) consts[k] = { v, ty: 'int' };
  for (let i = 0; i <= 39; i++) consts[`GPIO_NUM_${i}`] = { v: i, ty: 'int' };
  Object.assign(consts, {
    ESP_OK: { v: 0, ty: 'int' },
    ESP_FAIL: { v: -1, ty: 'int' },
    ESP_ERR_INVALID_ARG: { v: 0x102, ty: 'int' },
    ESP_SLEEP_WAKEUP_UNDEFINED: { v: 0, ty: 'int' },
    ESP_SLEEP_WAKEUP_ALL: { v: 1, ty: 'int' },
    ESP_SLEEP_WAKEUP_EXT0: { v: W_EXT0, ty: 'int' },
    ESP_SLEEP_WAKEUP_EXT1: { v: 3, ty: 'int' },
    ESP_SLEEP_WAKEUP_TIMER: { v: W_TIMER, ty: 'int' },
    ESP_SLEEP_WAKEUP_TOUCHPAD: { v: W_TOUCH, ty: 'int' },
    ESP_SLEEP_WAKEUP_ULP: { v: 6, ty: 'int' },
    ESP_SLEEP_WAKEUP_GPIO: { v: 7, ty: 'int' },
    ESP_SLEEP_WAKEUP_UART: { v: 8, ty: 'int' },
    nullptr: { v: 0, ty: 'int' },
  });
  const NOTES = ['NOTE_C', 'NOTE_Cs', 'NOTE_D', 'NOTE_Eb', 'NOTE_E', 'NOTE_F', 'NOTE_Fs', 'NOTE_G', 'NOTE_Gs', 'NOTE_A', 'NOTE_Bb', 'NOTE_B'];
  NOTES.forEach((k, i) => { consts[k] = { v: i, ty: 'int' }; });

  // ── PWM ledc ──
  const L = rt.ledc;
  const mixWarn = () =>
    rt.warn(
      'Sketsa mencampur API ledc lama (ledcSetup/ledcAttachPin, core ESP32 2.x) dan baru (ledcAttach, core 3.x). Pilih salah satu: di core 3.x ledcWrite() menerima nomor PIN, di 2.x menerima nomor KANAL.',
      'ledc-mix',
    );
  const useApi = (v: 'v2' | 'v3') => {
    if (L.api && L.api !== v) mixWarn();
    L.api = v;
  };
  const resOk = (fn: string, freq: number, res: number): boolean => {
    if (!(res >= 1 && res <= 20)) {
      rt.warn(`${fn}: resolusi ${res} bit tidak didukung — pakai 1 sampai 20 bit (umumnya 8, 10, 12, atau 16)`, 'ledc-res' + res);
      return false;
    }
    if (!(freq > 0) || freq * 2 ** res > LEDC_CLK) {
      const maxBits = freq > 0 ? Math.floor(Math.log2(LEDC_CLK / freq)) : 0;
      rt.warn(
        `${fn}: frekuensi ${freq} Hz dengan resolusi ${res} bit tidak bisa dicapai (frekuensi × 2^resolusi ≤ 80 MHz). ` +
          (maxBits >= 1 ? `Pada ${freq} Hz resolusi maksimal ${maxBits} bit.` : 'Turunkan frekuensinya.'),
        `ledc-freq${freq}:${res}`,
      );
      return false;
    }
    return true;
  };
  const freeChannel = (): number => {
    for (let c = 0; c < 16; c++) if (!L.ch.has(c)) return c;
    return -1;
  };
  /** keluarkan duty kanal ke satu pin: servo bila 40–400 Hz dengan pulsa 0,4–2,7 ms */
  const drive = (p: number, chn: { freq: number; res: number; duty: number }, t: number) => {
    const max = 2 ** chn.res - 1;
    const frac = clamp(chn.duty / max, 0, 1);
    b.aWrite(p, frac, t);
    b.pwmHz[p] = chn.freq;
    const us = (frac * 1e6) / chn.freq;
    b.servoUs[p] = chn.freq >= 40 && chn.freq <= 400 && us >= 400 && us <= 2700 ? us : 0;
  };
  const pinsOf = (c: number) => [...L.pins].filter(([, ch]) => ch === c).map(([p]) => p);
  /** argumen pertama ledcWrite/Read/…: kanal (core 2.x) atau pin (core 3.x) */
  const target = (x: number, fn: string): { c: number; pins: number[] } | null => {
    if (L.api === 'v2' || (L.api === '' && L.ch.has(x) && !L.pins.has(x))) {
      if (!L.ch.has(x)) {
        rt.warn(`${fn}(${x}, …): kanal ${x} belum disiapkan dengan ledcSetup(${x}, frekuensi, resolusi)`, 'ledc-noch' + x);
        return null;
      }
      return { c: x, pins: pinsOf(x) };
    }
    const c = L.pins.get(x);
    if (c === undefined) {
      rt.warn(
        L.api === 'v3'
          ? `${fn}(${x}, …): ${gp(x)} belum disiapkan — panggil ledcAttach(${x}, 5000, 8) dulu`
          : `${fn}(): siapkan PWM dulu dengan ledcAttach(pin, frekuensi, resolusi)`,
        'ledc-nopin' + x,
      );
      return null;
    }
    return { c, pins: [x] };
  };
  const attach = (p: number, c: number, freq: number, res: number, it: Interp) => {
    const old = L.pins.get(p);
    L.pins.set(p, c);
    if (old !== undefined && old !== c && !pinsOf(old).length) L.ch.delete(old);
    const chn = L.ch.get(c) ?? { freq, res, duty: 0 };
    chn.freq = freq;
    chn.res = res;
    L.ch.set(c, chn);
    b.mode[p] = OUTPUT;
    b.touched[p] = 1;
    drive(p, chn, it.clock);
  };
  const detach = (p: number, it: Interp) => {
    const c = L.pins.get(p);
    if (c === undefined) return false;
    L.pins.delete(p);
    if (!pinsOf(c).length && L.api === 'v3') L.ch.delete(c);
    b.servoUs[p] = 0;
    b.pwmHz[p] = 0;
    b.aWrite(p, 0, it.clock);
    return true;
  };
  const writeDuty = (x: number, duty: number, it: Interp, fn: string): boolean => {
    const tg = target(x, fn);
    if (!tg) return false;
    const chn = L.ch.get(tg.c)!;
    const full = 2 ** chn.res;
    if (duty > full) rt.warn(`${fn}(): duty ${duty} melebihi batas ${full} untuk resolusi ${chn.res} bit — dipotong`, 'ledc-duty' + chn.res);
    chn.duty = clamp(Math.trunc(duty), 0, full);
    it.clock += 10;
    for (const p of tg.pins) drive(p, chn, it.clock);
    rt.checkShorts();
    return true;
  };
  const writeTone = (x: number, freq: number, it: Interp, fn: string): number => {
    const tg = target(x, fn);
    if (!tg) return 0;
    const chn = L.ch.get(tg.c)!;
    it.clock += 20;
    if (!(freq > 0)) {
      chn.duty = 0;
      for (const p of tg.pins) { b.noTone(p, it.clock); drive(p, chn, it.clock); }
      return 0;
    }
    chn.freq = freq;
    chn.duty = 2 ** (chn.res - 1);
    for (const p of tg.pins) b.tone(p, clamp(freq, 1, 40000), 0, it.clock);
    return Math.round(freq);
  };

  Object.assign(fns, {
    // core 2.x
    ledcSetup: {
      ret: 'float', argc: [3, 3],
      fn: (a: any[]) => {
        useApi('v2');
        const c = a[0] | 0, freq = +a[1], res = a[2] | 0;
        if (c < 0 || c > 15) { rt.warn(`ledcSetup(): kanal ${c} tidak ada — ESP32 punya kanal 0 sampai 15`, 'ledc-ch' + c); return 0; }
        if (!resOk('ledcSetup()', freq, res)) return 0;
        const chn = L.ch.get(c) ?? { freq, res, duty: 0 };
        chn.freq = freq;
        chn.res = res;
        L.ch.set(c, chn);
        return freq;
      },
    },
    ledcAttachPin: {
      ret: 'void', argc: [2, 2],
      fn: (a: any[], it: Interp) => {
        useApi('v2');
        const p = h.pin(a[0], it, 'ledcAttachPin');
        h.guardOutput(p, it, 'ledcAttachPin');
        const c = a[1] | 0;
        const chn = L.ch.get(c);
        if (!chn) {
          rt.warn(`ledcAttachPin(${p}, ${c}): kanal ${c} belum diatur — panggil ledcSetup(${c}, frekuensi, resolusi) lebih dulu`, 'ledc-attach-noch' + c);
          return;
        }
        attach(p, c, chn.freq, chn.res, it);
      },
    },
    ledcDetachPin: { ret: 'void', argc: [1, 1], fn: (a: any[], it: Interp) => { detach(h.pin(a[0], it, 'ledcDetachPin'), it); } },
    // core 3.x
    ledcAttach: {
      ret: 'bool', argc: [3, 3],
      fn: (a: any[], it: Interp) => {
        useApi('v3');
        const p = h.pin(a[0], it, 'ledcAttach');
        h.guardOutput(p, it, 'ledcAttach');
        const freq = +a[1], res = a[2] | 0;
        if (!resOk('ledcAttach()', freq, res)) return 0;
        const c = L.pins.get(p) ?? freeChannel();
        if (c < 0) { rt.warn('ledcAttach(): semua 16 kanal LEDC sudah terpakai', 'ledc-full'); return 0; }
        attach(p, c, freq, res, it);
        return 1;
      },
    },
    ledcAttachChannel: {
      ret: 'bool', argc: [4, 4],
      fn: (a: any[], it: Interp) => {
        useApi('v3');
        const p = h.pin(a[0], it, 'ledcAttachChannel');
        h.guardOutput(p, it, 'ledcAttachChannel');
        const freq = +a[1], res = a[2] | 0, c = a[3] | 0;
        if (c < 0 || c > 15) { rt.warn(`ledcAttachChannel(): kanal ${c} tidak ada — pakai 0 sampai 15`, 'ledc-ch' + c); return 0; }
        if (!resOk('ledcAttachChannel()', freq, res)) return 0;
        const other = L.ch.get(c);
        if (other && (other.freq !== freq || other.res !== res) && pinsOf(c).some((q) => q !== p)) {
          rt.warn(`ledcAttachChannel(): kanal ${c} sudah dipakai pin lain dengan frekuensi/resolusi berbeda`, 'ledc-chclash' + c);
          return 0;
        }
        attach(p, c, freq, res, it);
        return 1;
      },
    },
    ledcDetach: { ret: 'bool', argc: [1, 1], fn: (a: any[], it: Interp) => (detach(h.pin(a[0], it, 'ledcDetach'), it) ? 1 : 0) },
    // keduanya
    ledcWrite: {
      ret: 'bool', argc: [2, 2],
      fn: (a: any[], it: Interp) => (writeDuty(a[0] | 0, +a[1] || 0, it, 'ledcWrite') ? 1 : 0),
    },
    ledcRead: {
      ret: 'int', ct: 'ulong', argc: [1, 1],
      fn: (a: any[]) => { const tg = target(a[0] | 0, 'ledcRead'); return tg ? L.ch.get(tg.c)!.duty : 0; },
    },
    ledcReadFreq: {
      ret: 'int', ct: 'ulong', argc: [1, 1],
      fn: (a: any[]) => { const tg = target(a[0] | 0, 'ledcReadFreq'); return tg ? Math.round(L.ch.get(tg.c)!.freq) : 0; },
    },
    ledcWriteTone: { ret: 'int', ct: 'ulong', argc: [2, 2], fn: (a: any[], it: Interp) => writeTone(a[0] | 0, +a[1], it, 'ledcWriteTone') },
    ledcWriteNote: {
      ret: 'int', ct: 'ulong', argc: [3, 3],
      fn: (a: any[], it: Interp) => {
        const note = clamp(a[1] | 0, 0, 11), oct = clamp(a[2] | 0, 0, 8);
        return writeTone(a[0] | 0, 440 * 2 ** (oct - 4 + (note - 9) / 12), it, 'ledcWriteNote');
      },
    },
    ledcChangeFrequency: {
      ret: 'int', ct: 'ulong', argc: [3, 3],
      fn: (a: any[], it: Interp) => {
        const tg = target(a[0] | 0, 'ledcChangeFrequency');
        if (!tg) return 0;
        const freq = +a[1], res = a[2] | 0;
        if (!resOk('ledcChangeFrequency()', freq, res)) return 0;
        const chn = L.ch.get(tg.c)!;
        chn.freq = freq;
        chn.res = res;
        for (const p of pinsOf(tg.c)) drive(p, chn, it.clock);
        return freq;
      },
    },
    ledcFade: {
      ret: 'bool', argc: [4, 4],
      fn: (a: any[], it: Interp) => {
        const tg = target(a[0] | 0, 'ledcFade');
        if (!tg) return 0;
        const chn = L.ch.get(tg.c)!;
        const max = 2 ** chn.res - 1;
        const d0 = clamp(Math.trunc(+a[1] || 0), 0, max + 1), d1 = clamp(Math.trunc(+a[2] || 0), 0, max + 1);
        const ms = Math.max(0, +a[3] || 0);
        it.clock += 20;
        chn.duty = d1;
        for (const p of tg.pins) {
          drive(p, { ...chn, duty: d0 }, it.clock);
          b.servoUs[p] = 0;
          b.fades.set(p, { t0: it.clock, t1: it.clock + ms * 1000, v0: clamp(d0 / max, 0, 1), v1: clamp(d1 / max, 0, 1) });
        }
        return 1;
      },
    },

    // ── DAC ──
    dacWrite: {
      ret: 'void', argc: [2, 2],
      fn: (a: any[], it: Interp) => {
        const p = h.pin(a[0], it, 'dacWrite');
        if (!DAC_PINS.has(p)) throw it.rte(`dacWrite(): ESP32 hanya punya DAC di GPIO25 (DAC1) dan GPIO26 (DAC2), bukan ${gp(p)}`);
        const v = clamp(Math.trunc(+a[1] || 0), 0, 255);
        it.clock += 8;
        b.dacWrite(p, v / 255, it.clock);
        rt.checkShorts();
      },
    },
    dacDisable: {
      ret: 'void', argc: [1, 1],
      fn: (a: any[], it: Interp) => { const p = h.pin(a[0], it, 'dacDisable'); b.dac[p] = 0; b.setMode(p, 0, it.clock); },
    },

    // ── pin sentuh ──
    touchRead: {
      ret: 'int', ct: 'uint', argc: [1, 1],
      fn: (a: any[], it: Interp) => {
        const p = a[0] | 0;
        if (!TOUCH_GPIO.has(p)) {
          throw it.rte(`touchRead(): ${gp(p)} bukan pin sentuh — pakai T0 (GPIO4), T3 (GPIO15), T4 (GPIO13), T5 (GPIO12), T6 (GPIO14), T7 (GPIO27), T8 (GPIO33), T9 (GPIO32)`);
        }
        it.clock += 500; // pengukuran kapasitansi ±0,5 ms
        b.touched[p] = 1;
        return Math.max(0, Math.round(rt.io.touchValue?.(p) ?? 72));
      },
    },
    touchSleepWakeUpEnable: {
      ret: 'void', argc: [2, 2],
      fn: (a: any[], it: Interp) => {
        const p = a[0] | 0;
        if (!TOUCH_GPIO.has(p)) throw it.rte(`touchSleepWakeUpEnable(): ${gp(p)} bukan pin sentuh`);
        rt.sleep.touch = { pin: p, thr: +a[1] || 0 };
        rt.sleep.touchWake = true;
      },
    },
    touchAttachInterrupt: {
      ret: 'void', argc: [3, 3], cb: { arg: 1, params: [], sig: 'void saatDisentuh() { }' },
      fn: (a: any[], it: Interp) => {
        const p = a[0] | 0;
        if (!TOUCH_GPIO.has(p)) throw it.rte(`touchAttachInterrupt(): ${gp(p)} bukan pin sentuh`);
        rt.sleep.touch = { pin: p, thr: +a[2] || 0 };
        rt.warn(
          'touchAttachInterrupt(): di simulator ini ambang sentuh dipakai untuk membangunkan dari deep sleep; fungsi callback-nya tidak dipanggil saat sketsa berjalan. Untuk membaca sentuhan di loop() pakai touchRead().',
          'touch-isr',
        );
      },
    },
    esp_sleep_enable_touchpad_wakeup: { ret: 'int', argc: [0, 0], fn: () => { rt.sleep.touchWake = true; return 0; } },

    // ── tidur ──
    esp_sleep_enable_timer_wakeup: {
      ret: 'int', argc: [1, 1],
      fn: (a: any[]) => { rt.sleep.timerUs = Math.max(0, +a[0] || 0); return 0; },
    },
    esp_sleep_enable_ext0_wakeup: {
      ret: 'int', argc: [2, 2],
      fn: (a: any[]) => {
        const p = a[0] | 0;
        if (!RTC_GPIO.has(p)) {
          rt.warn(`esp_sleep_enable_ext0_wakeup(): ${gp(p)} bukan GPIO RTC — hanya GPIO 0, 2, 4, 12–15, 25–27, 32–39 yang bisa membangunkan ESP32`, 'ext0-' + p);
          return 0x102;
        }
        rt.sleep.ext0 = { pin: p, level: a[1] ? 1 : 0 };
        return 0;
      },
    },
    esp_sleep_enable_ext1_wakeup: {
      ret: 'int', argc: [2, 2],
      fn: (_a: any[], it: Interp) => { throw it.rte('esp_sleep_enable_ext1_wakeup() belum didukung — pakai esp_sleep_enable_ext0_wakeup(GPIO_NUM_xx, level) untuk satu tombol'); },
    },
    esp_sleep_disable_wakeup_source: {
      ret: 'int', argc: [1, 1],
      fn: (a: any[]) => {
        const s = a[0] | 0;
        const sl = rt.sleep;
        if (s === W_TIMER || s === 1) sl.timerUs = 0;
        if (s === W_EXT0 || s === 1) sl.ext0 = null;
        if (s === W_TOUCH || s === 1) { sl.touchWake = false; }
        return 0;
      },
    },
    esp_sleep_get_wakeup_cause: { ret: 'int', argc: [0, 0], fn: () => rt.sleep.cause },
    esp_deep_sleep_start: {
      ret: 'void', argc: [0, 0], bl: true,
      fn: () => { pending = 'deep'; throw new DeepSleepSignal(); },
    },
    esp_deep_sleep: {
      ret: 'void', argc: [1, 1], bl: true,
      fn: (a: any[]) => { rt.sleep.timerUs = Math.max(0, +a[0] || 0); pending = 'deep'; throw new DeepSleepSignal(); },
    },
    esp_restart: { ret: 'void', argc: [0, 0], bl: true, fn: () => { pending = 'restart'; throw new DeepSleepSignal(); } },
    esp_light_sleep_start: {
      ret: 'int', argc: [0, 0], bl: true, gen: true,
      *fn(_a: any[], it: Interp) {
        const sl = rt.sleep;
        const until = sl.timerUs > 0 ? it.clock + sl.timerUs : Infinity;
        if (until === Infinity && !sl.ext0 && !(sl.touchWake && sl.touch)) {
          rt.warn('esp_light_sleep_start() tanpa sumber bangun — ESP32 tidur selamanya', 'light-nowake');
        }
        for (;;) {
          const c = wakeCause(it, until);
          if (c) { sl.cause = c; it.clock += 1000; return 0; }
          it.clock = Math.max(it.clock, Math.min(it.deadline, until));
          yield;
        }
      },
    },
  });

  let pending: 'deep' | 'restart' = 'deep';
  const wakeCause = (it: Interp, until: number): number => {
    const sl = rt.sleep;
    if (it.clock >= until) return W_TIMER;
    if (sl.ext0 && rt.io.digitalIn(sl.ext0.pin) === sl.ext0.level) return W_EXT0;
    if (sl.touchWake && sl.touch && (rt.io.touchValue?.(sl.touch.pin) ?? 99) < sl.touch.thr) return W_TOUCH;
    return 0;
  };
  const causeText = (c: number) => (c === W_TIMER ? 'timer' : c === W_EXT0 ? `tombol ${gp(rt.sleep.ext0?.pin ?? 0)}` : c === W_TOUCH ? 'sentuhan' : 'reset');

  /** masa tidur: dipanggil Interp setelah DeepSleepSignal, kembali saat papan bangun */
  function* deepSleep(it: Interp): Generator<void, void, void> {
    const sl = rt.sleep;
    const restart = pending === 'restart';
    pending = 'deep';
    rt.serialBegun = false;
    b.powerDown(it.clock);
    b.wifi.status = 6;
    b.wifi.ip = '0.0.0.0';
    b.wifi.rssi = 0;
    b.wifi.connectAt = -1;
    rt.net.reset();
    rt.radio.reset();
    if (restart) {
      rt.events.push({ kind: 'sleep', msg: 'ESP32 di-restart oleh sketsa (esp_restart)' });
      it.clock += 300_000;
      sl.cause = 0;
    } else {
      const until = sl.timerUs > 0 ? it.clock + sl.timerUs : Infinity;
      const src: string[] = [];
      if (until !== Infinity) src.push(`timer ${+(sl.timerUs / 1e6).toFixed(1)} dtk`);
      if (sl.ext0) src.push(`${gp(sl.ext0.pin)} = ${sl.ext0.level ? 'HIGH' : 'LOW'}`);
      if (sl.touchWake && sl.touch) src.push(`sentuhan ${gp(sl.touch.pin)}`);
      if (!src.length) {
        rt.warn('esp_deep_sleep_start() tanpa sumber bangun — ESP32 tidur selamanya sampai daya dimatikan. Atur esp_sleep_enable_timer_wakeup() atau esp_sleep_enable_ext0_wakeup() dulu.', 'deep-nowake');
      }
      sl.active = true;
      sl.until = until;
      sl.sleptAt = it.clock;
      rt.events.push({ kind: 'sleep', msg: `ESP32 masuk deep sleep${src.length ? ' — bangun oleh ' + src.join(' atau ') : ''}` });
      for (;;) {
        const c = wakeCause(it, until);
        if (c) { sl.cause = c; break; }
        it.clock = Math.max(it.clock, Math.min(it.deadline, until));
        yield;
      }
      sl.active = false;
      sl.until = Infinity;
      it.clock += 250_000; // waktu boot setelah bangun
    }
    sl.timerUs = 0;
    sl.ext0 = null;
    sl.touch = null;
    sl.touchWake = false;
    sl.boots++;
    rt.resetPeripherals();
    rt.events.push({ kind: 'wake', msg: `ESP32 menyala lagi (boot #${sl.boots}) — penyebab: ${causeText(sl.cause)}` });
  }

  // ── jam & NTP ──
  const C = rt.clock;
  const startEpoch = (): number => {
    const wall = rt.wallClock();
    const sec = parseClock(rt.io.ntpStart?.());
    if (sec === null) return wall;
    const local = wall + C.offset;
    const midnight = Math.floor(local / 86400) * 86400;
    return midnight + sec - C.offset;
  };
  const markSynced = (atClock: number) => {
    C.synced = true;
    C.base = startEpoch() - atClock / 1e6;
  };
  /** jam simulasi saat sinkron NTP akan selesai (Infinity = tidak akan) */
  const expectedSync = (it: Interp): number => {
    if (C.synced) return it.clock;
    if (!C.requested) return Infinity;
    h.syncWifi(it.clock);
    if (C.syncAt >= 0) return C.syncAt;
    if (b.wifi.status === WL_CONNECTED) return (C.syncAt = it.clock + 600_000);
    if (b.wifi.connectAt >= 0) return b.wifi.connectAt + 600_000;
    return Infinity;
  };
  const settle = (it: Interp) => {
    if (C.synced) return;
    const t = expectedSync(it);
    if (t <= it.clock) markSynced(t);
  };
  const epochNow = (it: Interp) => {
    settle(it);
    return C.synced ? C.base + it.clock / 1e6 : it.clock / 1e6;
  };
  const tmArg = (v: any, it: Interp, fn: string): TmObj => {
    if (!(v instanceof TmObj)) throw it.rte(`${fn}(): argumen harus variabel struct tm, mis.  struct tm waktu;  ${fn}(&waktu)`);
    return v;
  };
  const writeBack = (it: Interp, n: Node, i: number, v: number) => {
    const arg = n.args[i];
    if (arg && arg.k === 'un' && arg.op === '&') it.setVar(arg.e, v);
  };
  const startSync = (it: Interp, offset: number) => {
    C.offset = offset;
    C.requested = true;
    C.syncAt = -1;
    h.syncWifi(it.clock);
    if (b.wifi.status !== WL_CONNECTED && b.wifi.connectAt < 0) {
      rt.warn('configTime() dipanggil sebelum WiFi.begin(...) — jam internet (NTP) butuh WiFi tersambung', 'ntp-nowifi');
    }
  };

  Object.assign(fns, {
    configTime: {
      ret: 'void', argc: [2, 5],
      fn: (a: any[], it: Interp) => startSync(it, (Math.trunc(+a[0]) || 0) + (Math.trunc(+a[1]) || 0)),
    },
    configTzTime: {
      ret: 'void', argc: [1, 4],
      fn: (a: any[], it: Interp, n: Node) => {
        const tz = h.text(a, n, 0);
        const off = parseTz(tz);
        if (off === null) rt.warn(`configTzTime(): zona waktu "${tz}" tidak dikenali — contoh: "WIB-7", "WITA-8", "WIT-9"`, 'tz:' + tz);
        startSync(it, off ?? 0);
      },
    },
    getLocalTime: {
      ret: 'bool', argc: [1, 2], bl: true,
      fn: (a: any[], it: Interp) => {
        const tm = tmArg(a[0], it, 'getLocalTime');
        const timeout = a.length > 1 ? Math.max(0, +a[1] || 0) : 5000;
        const t = expectedSync(it);
        if (t <= it.clock + timeout * 1000) {
          if (!C.synced) markSynced(Math.max(it.clock, t));
          it.clock = Math.max(it.clock, t) + 50;
          fillTm(tm, C.base + it.clock / 1e6 + C.offset);
          return 1;
        }
        it.clock += timeout * 1000;
        if (!C.requested) rt.warn('getLocalTime() gagal: jam belum diatur — panggil configTime(offsetDetik, 0, "pool.ntp.org") setelah WiFi tersambung', 'ntp-noconfig');
        else rt.warn('getLocalTime() gagal: sinkron NTP butuh WiFi yang tersambung', 'ntp-wifi');
        return 0;
      },
    },
    time: {
      ret: 'int', ct: 'long', argc: [0, 1],
      fn: (_a: any[], it: Interp, n: Node) => {
        const v = Math.floor(epochNow(it));
        writeBack(it, n, 0, v);
        return v;
      },
    },
    localtime_r: {
      ret: 'void', argc: [2, 2],
      fn: (a: any[], it: Interp) => { fillTm(tmArg(a[1], it, 'localtime_r'), (+a[0] || 0) + C.offset); },
    },
    gmtime_r: {
      ret: 'void', argc: [2, 2],
      fn: (a: any[], it: Interp) => { fillTm(tmArg(a[1], it, 'gmtime_r'), +a[0] || 0); },
    },
    mktime: {
      ret: 'int', ct: 'long', argc: [1, 1],
      fn: (a: any[], it: Interp) => {
        const tm = tmArg(a[0], it, 'mktime');
        const e = tmEpoch(tm);
        fillTm(tm, e); // normalisasi (mis. tm_min = 75)
        return Math.floor(e - C.offset);
      },
    },
    difftime: { ret: 'float', argc: [2, 2], fn: (a: any[]) => (+a[0] || 0) - (+a[1] || 0) },
    strftime: {
      ret: 'int', ct: 'ulong', argc: [4, 4],
      fn: (a: any[], it: Interp, n: Node) => {
        const tm = tmArg(a[3], it, 'strftime');
        const s = strftime(h.text(a, n, 2), tm);
        const cap = Math.max(0, a[1] | 0);
        if (s.length + 1 > cap) {
          rt.warn(`strftime(): hasil "${s}" (${s.length} huruf) tidak muat di buffer ${cap} byte — buffer dikosongkan`, 'strftime-cap');
          h.outText(it, n, 0, '', 'strftime');
          return 0;
        }
        h.outText(it, n, 0, s, 'strftime');
        return s.length;
      },
    },
    temperatureRead: { ret: 'float', argc: [0, 0], fn: () => 53.3 },
  });

  const field = (k: keyof TmObj) => ({ ret: 'int' as const, field: true, argc: [0, 0] as [number, number], fn: (s: TmObj) => s[k] });
  classes.tm = {
    header: '',
    builtinType: true,
    make: () => new TmObj(),
    methods: {
      tm_sec: field('tm_sec'), tm_min: field('tm_min'), tm_hour: field('tm_hour'), tm_mday: field('tm_mday'),
      tm_mon: field('tm_mon'), tm_year: field('tm_year'), tm_wday: field('tm_wday'), tm_yday: field('tm_yday'), tm_isdst: field('tm_isdst'),
    },
  };

  // ── Preferences (flash NVS) ──
  let wrote: number[] = [];
  const noteWrite = (it: Interp) => {
    rt.nvsVersion++;
    it.clock += 4000; // tulis flash ±4 ms
    wrote.push(it.clock);
    wrote = wrote.filter((t) => it.clock - t < 10e6);
    if (wrote.length > 60) {
      rt.warn('Preferences ditulis lebih dari 60 kali dalam 10 detik — flash punya batas umur tulis (±100.000 kali). Simpan hanya saat nilainya berubah, jangan di setiap loop().', 'nvs-wear');
    }
  };
  const keyOk = (k: string, fn: string): boolean => {
    if (!k.length || k.length > 15) {
      rt.warn(`prefs.${fn}("${k}", …): nama kunci harus 1–15 huruf — data tidak disimpan`, 'nvs-key:' + k);
      return false;
    }
    return true;
  };
  const space = (s: any, fn: string, write: boolean): Map<string, NvsEntry> | null => {
    if (!s.open) {
      rt.warn(`prefs.${fn}() dipanggil sebelum prefs.begin("nama", false)`, 'nvs-closed:' + fn);
      return null;
    }
    if (write && s.ro) {
      rt.warn(`prefs.${fn}(): namespace "${s.ns}" dibuka hanya-baca (begin(…, true)) — data tidak disimpan`, 'nvs-ro:' + fn);
      return null;
    }
    let m = rt.nvs.get(s.ns);
    if (!m && write) rt.nvs.set(s.ns, (m = new Map()));
    return m ?? null;
  };
  const entries = () => [...rt.nvs.values()].reduce((n, m) => n + m.size, 0);
  const prefMethods: ClassDef['methods'] = {
    begin: {
      ret: 'bool', argc: [1, 3],
      fn: (s, a, it, n) => {
        const name = h.text(a, n, 0);
        const ro = a.length > 1 && !!a[1];
        if (!name.length || name.length > 15) {
          rt.warn(`prefs.begin("${name}"): nama namespace harus 1–15 huruf`, 'nvs-ns:' + name);
          return 0;
        }
        if (ro && !rt.nvs.has(name)) { s.open = false; return 0; }
        s.ns = name;
        s.ro = ro;
        s.open = true;
        if (!ro && !rt.nvs.has(name)) { rt.nvs.set(name, new Map()); rt.nvsVersion++; }
        it.clock += 300;
        return 1;
      },
    },
    end: { ret: 'void', argc: [0, 0], fn: (s) => { s.open = false; } },
    clear: {
      ret: 'bool', argc: [0, 0],
      fn: (s, _a, it) => { const m = space(s, 'clear', true); if (!m) return 0; m.clear(); noteWrite(it); return 1; },
    },
    remove: {
      ret: 'bool', argc: [1, 1],
      fn: (s, a, it, n) => { const m = space(s, 'remove', true); if (!m) return 0; const ok = m.delete(h.text(a, n, 0)); if (ok) noteWrite(it); return ok ? 1 : 0; },
    },
    isKey: {
      ret: 'bool', argc: [1, 1],
      fn: (s, a, _it, n) => { const m = space(s, 'isKey', false); return m?.has(h.text(a, n, 0)) ? 1 : 0; },
    },
    freeEntries: { ret: 'int', ct: 'uint', argc: [0, 0], fn: () => Math.max(0, NVS_MAX_ENTRIES - entries()) },
  };
  for (const [name, d] of Object.entries(NVS_TYPES)) {
    prefMethods['put' + name] = {
      ret: 'int', ct: 'uint', argc: [2, 2],
      fn: (s, a, it, n) => {
        const k = h.text(a, n, 0);
        const m = space(s, 'put' + name, true);
        if (!m || !keyOk(k, 'put' + name)) return 0;
        let v: number | string;
        if (d.t === 'str') {
          v = h.text(a, n, 1);
          if (v.length > NVS_MAX_STR) { rt.warn(`prefs.putString("${k}"): teks lebih dari ${NVS_MAX_STR} byte tidak muat`, 'nvs-big'); return 0; }
        } else if (d.t === 'f32') v = Math.fround(+a[1] || 0);
        else if (d.t === 'f64') v = +a[1] || 0;
        else v = name === 'Bool' ? (a[1] ? 1 : 0) : wrapInt(d.t as IntKind, a[1]);
        if (!m.has(k) && entries() >= NVS_MAX_ENTRIES) { rt.warn('Flash NVS penuh — hapus kunci lama dengan prefs.remove() atau prefs.clear()', 'nvs-full'); return 0; }
        const old = m.get(k);
        if (!old || old.t !== d.t || old.v !== v) {
          m.set(k, { t: d.t, v });
          noteWrite(it);
        } else it.clock += 200; // nilai sama: NVS tidak menulis ulang
        return d.t === 'str' ? (v as string).length : d.size;
      },
    };
    prefMethods['get' + name] = {
      ret: d.ret, ct: d.ct, argc: [1, 2],
      fn: (s, a, it, n) => {
        const k = h.text(a, n, 0);
        const def = a.length > 1 ? (d.t === 'str' ? h.text(a, n, 1) : a[1]) : d.t === 'str' ? '' : 0;
        it.clock += 100;
        const m = space(s, 'get' + name, false);
        const e = m?.get(k);
        if (!e) return def;
        if (e.t !== d.t) {
          rt.warn(`prefs.get${name}("${k}"): kunci ini disimpan dengan tipe lain (${e.t}) — hasilnya nilai bawaan. Pakai pasangan put/get yang sama, mis. putInt ↔ getInt.`, 'nvs-type:' + k + name);
          return def;
        }
        return name === 'Bool' ? (e.v ? 1 : 0) : e.v;
      },
    };
  }
  classes.Preferences = {
    header: 'Preferences.h',
    make: () => ({ ns: '', ro: false, open: false }),
    methods: prefMethods,
  };

  // ── objek ESP ──
  classes.EspClass = {
    header: '',
    make: () => ({}),
    methods: {
      restart: { ret: 'void', argc: [0, 0], bl: true, fn: () => { pending = 'restart'; throw new DeepSleepSignal(); } },
      getFreeHeap: { ret: 'int', ct: 'ulong', argc: [0, 0], fn: () => 283_000 + Math.floor(rt.rnd() * 900) },
      getHeapSize: { ret: 'int', ct: 'ulong', argc: [0, 0], fn: () => 327_680 },
      getChipModel: { ret: 'str', argc: [0, 0], fn: () => 'ESP32-D0WD-V3' },
      getChipRevision: { ret: 'int', argc: [0, 0], fn: () => 3 },
      getChipCores: { ret: 'int', argc: [0, 0], fn: () => 2 },
      getCpuFreqMHz: { ret: 'int', ct: 'ulong', argc: [0, 0], fn: () => 240 },
      getFlashChipSize: { ret: 'int', ct: 'ulong', argc: [0, 0], fn: () => 4_194_304 },
      getSdkVersion: { ret: 'str', argc: [0, 0], fn: () => 'v5.1.4' },
      getEfuseMac: { ret: 'int', ct: 'ulong', argc: [0, 0], fn: () => 0x28abcdef },
    },
  };

  // ── Bluetooth Serial (ESP32 klasik) ──
  const R = rt.radio;
  const btRx = R.bt.rx;
  const btPrint = (s: string, it: Interp) => {
    it.clock += 30 + s.length * 8;
    R.btWrite(s);
  };
  classes.BluetoothSerial = {
    header: 'BluetoothSerial.h',
    make: () => ({ timeout: 1000 }),
    methods: {
      begin: {
        ret: 'bool', argc: [0, 2],
        fn: (_s, a, it, n) => {
          const name = a.length ? h.text(a, n, 0) : 'ESP32';
          it.clock += 300_000; // tumpukan Bluetooth menyala ±0,3 dtk
          R.btBegin(name);
          return 1;
        },
      },
      end: { ret: 'void', argc: [0, 0], fn: () => R.btEnd() },
      hasClient: { ret: 'bool', argc: [0, 0], fn: () => (R.bt.connected ? 1 : 0) },
      connected: { ret: 'bool', argc: [0, 1], fn: () => (R.bt.connected ? 1 : 0) },
      isReady: { ret: 'bool', argc: [0, 2], fn: () => (R.bt.begun ? 1 : 0) },
      available: { ret: 'int', argc: [0, 0], fn: () => btRx.length },
      read: { ret: 'int', argc: [0, 0], fn: () => (btRx.length ? btRx.shift()! : -1) },
      peek: { ret: 'int', argc: [0, 0], fn: () => (btRx.length ? btRx[0] : -1) },
      flush: { ret: 'void', argc: [0, 0], fn: () => undefined },
      setTimeout: { ret: 'void', argc: [1, 1], fn: (s, a) => { s.timeout = Math.max(0, +a[0] || 0); } },
      setPin: { ret: 'bool', argc: [1, 2], fn: () => 1 },
      enableSSP: { ret: 'void', argc: [0, 2], fn: () => undefined },
      print: { ret: 'int', ct: 'uint', argc: [1, 2], fn: (_s, a, it, n) => { const t = h.fmt(a, n); btPrint(t, it); return t.length; } },
      println: { ret: 'int', ct: 'uint', argc: [0, 2], fn: (_s, a, it, n) => { const t = h.fmt(a, n) + '\r\n'; btPrint(t, it); return t.length; } },
      write: {
        ret: 'int', ct: 'uint', argc: [1, 2],
        fn: (_s, a, it, n) => {
          const t = n.args[0].ty === 'str' ? String(a[0]) : String.fromCharCode(a[0] & 0xff);
          btPrint(t, it);
          return t.length;
        },
      },
      readString: {
        ret: 'str', bl: true, argc: [0, 0],
        fn: (s, _a, it) => {
          const t = String.fromCharCode(...btRx.splice(0));
          it.clock += s.timeout * 1000;
          return t;
        },
      },
      readStringUntil: {
        ret: 'str', bl: true, argc: [1, 1],
        fn: (s, a, it) => {
          const at = btRx.indexOf(a[0] & 0xff);
          if (at < 0) {
            const t = String.fromCharCode(...btRx.splice(0));
            it.clock += s.timeout * 1000;
            return t;
          }
          return String.fromCharCode(...btRx.splice(0, at + 1).slice(0, at));
        },
      },
    },
  };

  // ── ESP-NOW ──
  Object.assign(consts, {
    ESP_NOW_SEND_SUCCESS: { v: 0, ty: 'int' },
    ESP_NOW_SEND_FAIL: { v: 1, ty: 'int' },
    ESP_NOW_ETH_ALEN: { v: 6, ty: 'int' },
    ESP_NOW_MAX_DATA_LEN: { v: 250, ty: 'int' },
    ESP_ERR_ESPNOW_NOT_INIT: { v: 0x3065, ty: 'int' },
    ESP_ERR_ESPNOW_ARG: { v: 0x3066, ty: 'int' },
    ESP_ERR_ESPNOW_NOT_FOUND: { v: 0x3069, ty: 'int' },
    ESP_ERR_ESPNOW_EXIST: { v: 0x306c, ty: 'int' },
    WIFI_IF_STA: { v: 0, ty: 'int' },
    WIFI_IF_AP: { v: 1, ty: 'int' },
  });
  const macArg = (v: any, it: Interp, fn: string): number[] => {
    if (!Array.isArray(v) || v.length < 6) throw it.rte(`${fn}: alamat MAC harus larik 6 byte, mis. uint8_t alamat[] = {0xFF, 0xFF, 0xFF, 0xFF, 0xFF, 0xFF};`);
    return v.slice(0, 6).map((x: number) => x & 0xff);
  };
  const dataBytes = (v: any, len: number): number[] => {
    if (Array.isArray(v)) return v.slice(0, len).map((x: number) => x & 0xff);
    if (typeof v === 'string') {
      const out: number[] = [];
      for (let i = 0; i < len; i++) out.push(i < v.length ? v.charCodeAt(i) & 0xff : 0);
      return out;
    }
    const out: number[] = [];
    for (let i = 0; i < Math.min(len, 4); i++) out.push((Number(v) >>> (8 * i)) & 0xff);
    return out;
  };
  const nowReady = (fn: string): boolean => {
    if (R.now.inited) return true;
    rt.warn(`${fn} sebelum esp_now_init() — panggil WiFi.mode(WIFI_STA) lalu esp_now_init() di setup()`, 'now-noinit:' + fn);
    return false;
  };
  classes.esp_now_peer_info_t = {
    header: 'esp_now.h',
    make: () => ({ peer_addr: [0, 0, 0, 0, 0, 0], channel: 0, encrypt: 0, ifidx: 0 }),
    methods: {
      peer_addr: { ret: 'arr', st: 'byte', dims: 1, field: true, argc: [0, 0], fn: (s) => s.peer_addr },
      channel: { ret: 'int', field: true, argc: [0, 0], fn: (s) => s.channel, set: (s, v) => { s.channel = v & 0xff; } },
      encrypt: { ret: 'bool', field: true, argc: [0, 0], fn: (s) => s.encrypt, set: (s, v) => { s.encrypt = v ? 1 : 0; } },
      ifidx: { ret: 'int', field: true, argc: [0, 0], fn: (s) => s.ifidx, set: (s, v) => { s.ifidx = v | 0; } },
    },
  };
  Object.assign(fns, {
    esp_now_init: {
      ret: 'int', argc: [0, 0],
      fn: (_a: any[], it: Interp) => {
        if (!rt.wifiX.mode) {
          rt.warn('esp_now_init() gagal: radio WiFi belum dinyalakan — panggil WiFi.mode(WIFI_STA) lebih dulu', 'now-mode');
          return 0x3066;
        }
        it.clock += 20_000;
        R.nowInit();
        return 0;
      },
    },
    esp_now_deinit: { ret: 'int', argc: [0, 0], fn: () => { R.now.inited = false; R.version++; return 0; } },
    esp_now_add_peer: {
      ret: 'int', argc: [1, 1],
      fn: (a: any[], it: Interp) => {
        if (!nowReady('esp_now_add_peer()')) return 0x3065;
        const p = a[0];
        if (!p || !Array.isArray(p.peer_addr)) throw it.rte('esp_now_add_peer(): argumen harus &peer dengan peer bertipe esp_now_peer_info_t');
        if (p.encrypt) rt.warn('ESP-NOW terenkripsi butuh kunci LMK yang sama di kedua papan — simulator mengirim tanpa enkripsi', 'now-enc');
        return R.nowAddPeer(p.peer_addr);
      },
    },
    esp_now_del_peer: { ret: 'int', argc: [1, 1], fn: (a: any[], it: Interp) => R.nowDelPeer(macArg(a[0], it, 'esp_now_del_peer()')) },
    esp_now_is_peer_exist: { ret: 'bool', argc: [1, 1], fn: (a: any[], it: Interp) => (R.isPeer(macArg(a[0], it, 'esp_now_is_peer_exist()')) ? 1 : 0) },
    esp_now_send: {
      ret: 'int', argc: [3, 3],
      fn: (a: any[], it: Interp) => {
        if (!nowReady('esp_now_send()')) return 0x3065;
        const len = a[2] | 0;
        if (len <= 0 || len > 250) {
          rt.warn(`esp_now_send(): panjang data ${len} byte tidak valid — ESP-NOW mengirim 1 sampai 250 byte`, 'now-len');
          return 0x3066;
        }
        const data = dataBytes(a[1], len);
        it.clock += 300 + len * 8;
        rt.board.wifi.txCount++;
        rt.board.wifi.lastUrl = 'ESP-NOW';
        rt.board.wifi.lastPayload = data.map((x) => (x >= 32 && x < 127 ? String.fromCharCode(x) : '.')).join('');
        if (a[0] === 0) {
          // NULL: kirim ke semua peer
          if (!R.now.peers.length) return 0x3069;
          for (const p of [...R.now.peers]) R.nowSend(p, data);
          return 0;
        }
        const mac = macArg(a[0], it, 'esp_now_send()');
        const r = R.nowSend(mac, data);
        if (r === 0x3069) rt.warn('esp_now_send(): alamat tujuan belum didaftarkan — panggil esp_now_add_peer(&peer) dulu', 'now-nopeer');
        return r;
      },
    },
    esp_now_register_recv_cb: {
      ret: 'int', argc: [1, 1],
      cb: { arg: 0, params: ['arr', 'arr', 'num'], sig: 'void saatTerima(const uint8_t *mac, const uint8_t *data, int len)' },
      fn: (a: any[]) => { rt.asyncCbs.nowRecv = a[0]; return 0; },
    },
    esp_now_register_send_cb: {
      ret: 'int', argc: [1, 1],
      cb: { arg: 0, params: ['arr', 'num'], sig: 'void saatTerkirim(const uint8_t *mac, esp_now_send_status_t status)' },
      fn: (a: any[]) => { rt.asyncCbs.nowSend = a[0]; return 0; },
    },
    esp_now_unregister_recv_cb: { ret: 'int', argc: [0, 0], fn: () => { rt.asyncCbs.nowRecv = null; return 0; } },
    esp_now_unregister_send_cb: { ret: 'int', argc: [0, 0], fn: () => { rt.asyncCbs.nowSend = null; return 0; } },
  });
  void BROADCAST;

  // ── FreeRTOS: tugas, semaphore/mutex, antrean ──
  const MAX_DELAY = 0xffffffff;
  Object.assign(consts, {
    portMAX_DELAY: { v: MAX_DELAY, ty: 'int' },
    portTICK_PERIOD_MS: { v: 1, ty: 'int' },
    configTICK_RATE_HZ: { v: 1000, ty: 'int' },
    pdTRUE: { v: 1, ty: 'int' },
    pdFALSE: { v: 0, ty: 'int' },
    pdPASS: { v: 1, ty: 'int' },
    pdFAIL: { v: 0, ty: 'int' },
    errQUEUE_FULL: { v: 0, ty: 'int' },
    tskNO_AFFINITY: { v: 0x7fffffff, ty: 'int' },
    tskIDLE_PRIORITY: { v: 0, ty: 'int' },
    configMAX_PRIORITIES: { v: 25, ty: 'int' },
    APP_CPU_NUM: { v: 1, ty: 'int' },
    PRO_CPU_NUM: { v: 0, ty: 'int' },
  });
  const sems = new Map<number, { max: number; count: number; owner: number; mutex: boolean }>();
  const queues = new Map<number, { cap: number; items: number[] }>();
  let nextObj = 0x3ffb0000;
  const TASK_CB = { arg: 0, params: ['num'], sig: 'void tugas(void *param) { for (;;) { …; vTaskDelay(500 / portTICK_PERIOD_MS); } }' };
  const spawn = (a: any[], it: Interp, n: Node, core: number): number => {
    const f = a[0] as FuncInfo;
    const name = h.text(a, n, 1);
    const stack = a[2] | 0;
    if (stack < 1024) rt.warn(`xTaskCreate("${name}"): stack ${stack} byte terlalu kecil — tugas yang memakai Serial butuh ±2048 atau lebih, kalau tidak ESP32 crash (stack overflow)`, 'task-stack:' + name);
    if (it.tasks.filter((t) => !t.done).length >= 16) {
      rt.warn('Terlalu banyak tugas FreeRTOS — memori ESP32 habis', 'task-many');
      return 0;
    }
    const id = it.spawnTask(f, name, a[3] ?? 0, core);
    const hn = n.args[5];
    if (hn && hn.k === 'un' && hn.op === '&') it.setVar(hn.e, id);
    it.clock += 150;
    return 1;
  };
  /** tunggu (blok tugas) sampai `ok()` atau habis `ticks` ms; true = berhasil */
  function* waitFor(it: Interp, ticks: number, ok: () => boolean): Generator<void, boolean, void> {
    if (ok()) return true;
    const limit = ticks >= MAX_DELAY ? Infinity : it.clock + Math.max(0, ticks) * 1000;
    while (it.clock < limit) {
      it.clock += 1000;
      yield* it.tick();
      if (ok()) return true;
    }
    return false;
  }
  const writeVar = (it: Interp, n: Node, i: number, v: number) => {
    const arg = n.args[i];
    if (arg && arg.k === 'un' && arg.op === '&') it.setVar(arg.e, v);
    else throw it.rte('xQueueReceive(): argumen kedua harus alamat variabel, mis. xQueueReceive(antrean, &nilai, portMAX_DELAY)');
  };
  Object.assign(fns, {
    xTaskCreate: { ret: 'int', argc: [6, 6], cb: TASK_CB, fn: (a: any[], it: Interp, n: Node) => spawn(a, it, n, 0x7fffffff) },
    xTaskCreatePinnedToCore: {
      ret: 'int', argc: [7, 7], cb: TASK_CB,
      fn: (a: any[], it: Interp, n: Node) => {
        const core = a[6] | 0;
        if (core !== 0 && core !== 1 && core !== 0x7fffffff) rt.warn(`xTaskCreatePinnedToCore(): ESP32 hanya punya inti 0 dan 1, bukan ${core}`, 'task-core');
        return spawn(a, it, n, core);
      },
    },
    vTaskDelay: {
      ret: 'void', argc: [1, 1], bl: true, gen: true,
      *fn(a: any[], it: Interp) {
        const t = Math.max(0, +a[0] || 0);
        if (rt.inIsr) { rt.warn('vTaskDelay() tidak boleh dipanggil di dalam ISR/callback', 'isr-vtd'); return; }
        it.clock += t * 1000;
        yield* it.tick();
      },
    },
    vTaskDelete: {
      ret: 'void', argc: [1, 1],
      fn: (a: any[], it: Interp) => {
        const id = a[0] | 0;
        if (id === 0 || (it.cur && it.cur.id === id)) throw new TaskExit();
        if (!it.killTask(id)) rt.warn('vTaskDelete(): tugas tidak ditemukan (sudah berhenti?)', 'task-del');
      },
    },
    vTaskSuspend: { ret: 'void', argc: [1, 1], bl: true, gen: true, *fn(a: any[], it: Interp) { it.suspendTask(a[0] | 0, true); yield* it.tick(); } },
    vTaskResume: { ret: 'void', argc: [1, 1], fn: (a: any[], it: Interp) => { it.suspendTask(a[0] | 0, false); } },
    taskYIELD: { ret: 'void', argc: [0, 0], bl: true, gen: true, *fn(_a: any[], it: Interp) { it.clock += 5; yield* it.tick(); } },
    pdMS_TO_TICKS: { ret: 'int', ct: 'ulong', argc: [1, 1], fn: (a: any[]) => Math.max(0, Math.trunc(+a[0] || 0)) },
    xTaskGetTickCount: { ret: 'int', ct: 'ulong', argc: [0, 0], fn: (_a: any[], it: Interp) => Math.floor((it.clock - it.bootClock) / 1000) >>> 0 },
    xPortGetCoreID: { ret: 'int', argc: [0, 0], fn: (_a: any[], it: Interp) => { const c = it.cur?.core ?? 1; return c === 0x7fffffff ? (it.cur?.id ?? 0) % 2 : c; } },
    uxTaskGetStackHighWaterMark: { ret: 'int', ct: 'uint', argc: [1, 1], fn: () => 1340 },
    pcTaskGetName: { ret: 'str', argc: [1, 1], fn: (a: any[], it: Interp) => { const id = a[0] | 0; return (id === 0 ? it.cur : it.tasks.find((t) => t.id === id))?.name ?? ''; } },
    xSemaphoreCreateMutex: { ret: 'int', argc: [0, 0], fn: () => { const id = ++nextObj; sems.set(id, { max: 1, count: 1, owner: -1, mutex: true }); return id; } },
    xSemaphoreCreateBinary: { ret: 'int', argc: [0, 0], fn: () => { const id = ++nextObj; sems.set(id, { max: 1, count: 0, owner: -1, mutex: false }); return id; } },
    xSemaphoreCreateCounting: { ret: 'int', argc: [2, 2], fn: (a: any[]) => { const id = ++nextObj; sems.set(id, { max: a[0] | 0, count: a[1] | 0, owner: -1, mutex: false }); return id; } },
    xSemaphoreTake: {
      ret: 'int', argc: [2, 2], bl: true, gen: true,
      *fn(a: any[], it: Interp) {
        const sm = sems.get(a[0] | 0);
        if (!sm) { rt.warn('xSemaphoreTake(): semaphore belum dibuat — panggil xSemaphoreCreateMutex() di setup()', 'sem-null'); return 0; }
        const ok = yield* waitFor(it, a[1] >>> 0, () => sm.count > 0);
        if (!ok) return 0;
        sm.count--;
        sm.owner = it.cur?.id ?? 0;
        return 1;
      },
    },
    xSemaphoreGive: {
      ret: 'int', argc: [1, 1],
      fn: (a: any[], it: Interp) => {
        const sm = sems.get(a[0] | 0);
        if (!sm) return 0;
        if (sm.mutex && sm.owner !== (it.cur?.id ?? 0) && sm.count === 0) {
          rt.warn('xSemaphoreGive(): mutex dilepas oleh tugas yang tidak memegangnya', 'sem-owner');
        }
        if (sm.count >= sm.max) return 0;
        sm.count++;
        sm.owner = -1;
        return 1;
      },
    },
    xQueueCreate: {
      ret: 'int', argc: [2, 2],
      fn: (a: any[]) => { const id = ++nextObj; queues.set(id, { cap: Math.max(1, a[0] | 0), items: [] }); return id; },
    },
    xQueueSend: {
      ret: 'int', argc: [3, 3], bl: true, gen: true,
      *fn(a: any[], it: Interp) {
        const q = queues.get(a[0] | 0);
        if (!q) { rt.warn('xQueueSend(): antrean belum dibuat — panggil xQueueCreate() di setup()', 'q-null'); return 0; }
        const ok = yield* waitFor(it, a[2] >>> 0, () => q.items.length < q.cap);
        if (!ok) return 0;
        q.items.push(+a[1] || 0);
        return 1;
      },
    },
    xQueueReceive: {
      ret: 'int', argc: [3, 3], bl: true, gen: true,
      *fn(a: any[], it: Interp, n: Node) {
        const q = queues.get(a[0] | 0);
        if (!q) { rt.warn('xQueueReceive(): antrean belum dibuat', 'q-null'); return 0; }
        const ok = yield* waitFor(it, a[2] >>> 0, () => q.items.length > 0);
        if (!ok) return 0;
        writeVar(it, n, 1, q.items.shift()!);
        return 1;
      },
    },
    uxQueueMessagesWaiting: { ret: 'int', argc: [1, 1], fn: (a: any[]) => queues.get(a[0] | 0)?.items.length ?? 0 },
  });
  Object.assign(fns, { xQueueSendToBack: fns.xQueueSend });

  return { fns, consts, classes, deepSleep };
}

/** Serial.print(&waktu, "%H:%M") di ESP32 */
export function printTm(v: any, fmt: any): string | null {
  if (!(v instanceof TmObj)) return null;
  return strftime(typeof fmt === 'string' ? fmt : '%c', v);
}

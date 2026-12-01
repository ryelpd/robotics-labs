// Pustaka RTClib (Adafruit) untuk modul jam DS3231: RTC_DS3231 + DateTime.
// Jam disimpan di rangkaian (circuit.ts → SchoolPhysics) sehingga tetap berjalan saat papan dimatikan (baterai CR2032).
import type { Builtin, ClassDef, Interp, RT } from './interp';
import type { Runtime } from './arduino';

/** isi DateTime RTClib: medan mentah (seperti register DS3231, tidak dinormalkan) */
export interface DateTimeObj {
  y: number;
  m: number;
  d: number;
  hh: number;
  mm: number;
  ss: number;
}

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const p2 = (n: number) => String(n).padStart(2, '0');

/** detik epoch naif (waktu lokal diperlakukan sebagai UTC) → DateTime */
export function dtFromEpoch(t: number): DateTimeObj {
  const d = new Date(Math.floor(t) * 1000);
  return { y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate(), hh: d.getUTCHours(), mm: d.getUTCMinutes(), ss: d.getUTCSeconds() };
}
export const dtEpoch = (o: DateTimeObj) => Date.UTC(o.y, o.m - 1, o.d, o.hh, o.mm, o.ss) / 1000;

/** isi DateTime dari argumen konstruktor RTClib; null = format tidak dikenali */
function dtFromArgs(a: any[]): DateTimeObj | null {
  if (a.length === 0) return dtFromEpoch(946684800);
  if (a.length === 1) {
    const v = a[0];
    if (v && typeof v === 'object' && 'hh' in v) return { ...(v as DateTimeObj) };
    if (typeof v === 'number') return dtFromEpoch(v >>> 0);
    if (typeof v === 'string') {
      // ISO 8601: "2026-07-17T06:59:50"
      const m = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2}):(\d{2})/.exec(v.trim());
      return m ? { y: +m[1], m: +m[2], d: +m[3], hh: +m[4], mm: +m[5], ss: +m[6] } : null;
    }
    return null;
  }
  if (a.length === 2 && typeof a[0] === 'string' && typeof a[1] === 'string') {
    // DateTime(F(__DATE__), F(__TIME__)): "Jul 17 2026", "06:59:50"
    const dm = /^([A-Za-z]{3})\s+(\d{1,2})\s+(\d{4})$/.exec(a[0].trim());
    const tm = /^(\d{1,2}):(\d{2}):(\d{2})$/.exec(a[1].trim());
    const mon = dm ? MON.indexOf(dm[1]) : -1;
    if (!dm || !tm || mon < 0) return null;
    return { y: +dm[3], m: mon + 1, d: +dm[2], hh: +tm[1], mm: +tm[2], ss: +tm[3] };
  }
  if (a.length >= 3 && a.every((x) => typeof x === 'number')) {
    let y = a[0] | 0;
    if (y < 2000) y += 2000; // RTClib menyimpan tahun sebagai selisih dari 2000
    return { y, m: a[1] | 0, d: a[2] | 0, hh: (a[3] ?? 0) | 0, mm: (a[4] ?? 0) | 0, ss: (a[5] ?? 0) | 0 };
  }
  return null;
}

const dtValid = (o: DateTimeObj) =>
  o.y >= 2000 && o.y <= 2099 && o.m >= 1 && o.m <= 12 && o.d >= 1 && o.d <= new Date(Date.UTC(o.y, o.m, 0)).getUTCDate() &&
  o.hh >= 0 && o.hh < 24 && o.mm >= 0 && o.mm < 60 && o.ss >= 0 && o.ss < 60;

/** RTClib + konstanta. `rt.io.rtcGet/rtcSet` menghubungkan ke modul DS3231 di meja. */
export function rtcLibrary(rt: Runtime) {
  const b = rt.board;
  const bad = (what: string): DateTimeObj => {
    rt.warn(`${what}: DateTime tidak dikenali — pakai DateTime(2026, 7, 17, 7, 0, 0), DateTime(unixtime), atau DateTime(F(__DATE__), F(__TIME__))`, 'dt-bad');
    return dtFromEpoch(946684800);
  };
  const make = (a: any[]) => dtFromArgs(a) ?? bad('DateTime(...)');

  const DateTime: ClassDef = {
    header: 'RTClib.h',
    assign: true,
    make,
    methods: {
      year: { ret: 'int', ct: 'uint', argc: [0, 0], fn: (s) => s.y },
      month: { ret: 'int', ct: 'byte', argc: [0, 0], fn: (s) => s.m & 0xff },
      day: { ret: 'int', ct: 'byte', argc: [0, 0], fn: (s) => s.d & 0xff },
      hour: { ret: 'int', ct: 'byte', argc: [0, 0], fn: (s) => s.hh & 0xff },
      minute: { ret: 'int', ct: 'byte', argc: [0, 0], fn: (s) => s.mm & 0xff },
      second: { ret: 'int', ct: 'byte', argc: [0, 0], fn: (s) => s.ss & 0xff },
      twelveHour: { ret: 'int', ct: 'byte', argc: [0, 0], fn: (s) => (s.hh % 12 === 0 ? 12 : s.hh % 12) },
      isPM: { ret: 'int', ct: 'byte', argc: [0, 0], fn: (s) => (s.hh >= 12 ? 1 : 0) },
      /** 0 = Minggu, 1 = Senin, …, 6 = Sabtu */
      dayOfTheWeek: { ret: 'int', ct: 'byte', argc: [0, 0], fn: (s) => new Date(Date.UTC(s.y, s.m - 1, s.d)).getUTCDay() },
      unixtime: { ret: 'int', ct: 'ulong', argc: [0, 0], fn: (s) => dtEpoch(s) >>> 0 },
      secondstime: { ret: 'int', ct: 'ulong', argc: [0, 0], fn: (s) => (dtEpoch(s) - 946684800) >>> 0 },
      isValid: { ret: 'bool', argc: [0, 0], fn: (s) => (dtValid(s) ? 1 : 0) },
      timestamp: {
        ret: 'str', argc: [0, 1],
        fn: (s, a) => {
          const date = `${s.y}-${p2(s.m)}-${p2(s.d)}`;
          const time = `${p2(s.hh)}:${p2(s.mm)}:${p2(s.ss)}`;
          const opt = (a[0] ?? 0) | 0;
          return opt === 1 ? time : opt === 2 ? date : `${date}T${time}`;
        },
      },
    },
  };

  const noRtc = (what: string) =>
    rt.warn(
      `${what}: RTC DS3231 tidak menjawab di alamat 0x68 — periksa VCC, GND, SDA (${b.kind === 'esp32' ? 'D21' : 'A4'}) dan SCL (${b.kind === 'esp32' ? 'D22' : 'A5'}).`,
      'rtc-noresp',
    );
  const begun = (s: any, what: string) => {
    if (!s.begun) rt.warn(`${what} dipanggil sebelum rtc.begin() — panggil rtc.begin() di setup()`, 'rtc-nobegin');
  };
  const touchBus = () => {
    const [sda, scl] = b.i2cPins;
    b.touched[sda] = 1;
    b.touched[scl] = 1;
  };

  const RTC_DS3231: ClassDef = {
    header: 'RTClib.h',
    make: () => ({ begun: false }),
    methods: {
      begin: {
        ret: 'bool', argc: [0, 1],
        fn: (s, _a, it: Interp) => {
          touchBus();
          it.clock += 200;
          s.begun = true;
          return rt.io.rtcGet?.() ? 1 : 0;
        },
      },
      now: {
        ret: 'obj', cls: 'DateTime', argc: [0, 0],
        fn: (s, _a, it: Interp) => {
          begun(s, 'rtc.now()');
          it.clock += 820; // alamat + register + 7 byte pada 100 kHz
          const r = rt.io.rtcGet?.() ?? null;
          if (!r) {
            noRtc('rtc.now()');
            // bus I²C tanpa jawaban membaca 0xFF di semua register
            return { y: 2165, m: 165, d: 165, hh: 165, mm: 165, ss: 85 };
          }
          return dtFromEpoch(r.epoch);
        },
      },
      adjust: {
        ret: 'void', argc: [1, 1],
        fn: (s, a, it: Interp) => {
          begun(s, 'rtc.adjust()');
          it.clock += 800;
          const dt: DateTimeObj | undefined = a[0];
          if (!dt || typeof dt !== 'object' || !('hh' in dt)) return;
          if (!dtValid(dt)) rt.warn('rtc.adjust(): tanggal/jam di luar rentang (tahun 2000–2099, bulan 1–12, jam 0–23)', 'rtc-adjust-range');
          if (!(rt.io.rtcSet?.(dtEpoch(dt)) ?? false)) noRtc('rtc.adjust()');
        },
      },
      lostPower: {
        ret: 'bool', argc: [0, 0],
        fn: (s, _a, it: Interp) => {
          begun(s, 'rtc.lostPower()');
          it.clock += 300;
          const r = rt.io.rtcGet?.() ?? null;
          return r ? (r.lostPower ? 1 : 0) : 1;
        },
      },
      getTemperature: {
        ret: 'float', argc: [0, 0],
        fn: (s, _a, it: Interp) => {
          begun(s, 'rtc.getTemperature()');
          it.clock += 300;
          const r = rt.io.rtcGet?.() ?? null;
          if (!r) { noRtc('rtc.getTemperature()'); return 0; }
          return r.tempC;
        },
      },
      disable32K: { ret: 'void', argc: [0, 0], fn: () => undefined },
      enable32K: { ret: 'void', argc: [0, 0], fn: () => undefined },
      writeSqwPinMode: { ret: 'void', argc: [1, 1], fn: () => undefined },
      clearAlarm: { ret: 'void', argc: [1, 1], fn: () => undefined },
      disableAlarm: { ret: 'void', argc: [1, 1], fn: () => undefined },
    },
  };

  const fns: Record<string, Builtin> = {
    /** DateTime(...) sebagai ekspresi: rtc.adjust(DateTime(2026, 7, 17, 7, 0, 0)) */
    DateTime: { ret: 'obj', cls: 'DateTime', argc: [0, 6], fn: (a) => make(a) },
  };
  const consts: Record<string, { v: any; ty: RT }> = {
    TIMESTAMP_FULL: { v: 0, ty: 'int' },
    TIMESTAMP_TIME: { v: 1, ty: 'int' },
    TIMESTAMP_DATE: { v: 2, ty: 'int' },
    DS3231_OFF: { v: 0x1c, ty: 'int' },
    DS3231_SquareWave1Hz: { v: 0x00, ty: 'int' },
    DS3231_SquareWave1kHz: { v: 0x08, ty: 'int' },
    DS3231_SquareWave4kHz: { v: 0x10, ty: 'int' },
    DS3231_SquareWave8kHz: { v: 0x18, ty: 'int' },
  };
  return { fns, consts, classes: { DateTime, RTC_DS3231 } };
}

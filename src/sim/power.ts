// Perkiraan arus yang ditarik papan + modul dari sumber daya (USB/baterai), untuk pencatat daya & umur baterai.
// Angka mengikuti lembar data / pengukuran umum; cukup untuk membandingkan pilihan desain (mis. deep sleep).
import type { PartLike } from './circuit';
import type { Runtime } from './arduino';

const WL_CONNECTED = 3;

export interface PowerBreakdown {
  /** arus total saat ini (mA) */
  ma: number;
  /** arus papan saja (mA) */
  board: number;
  /** arus chip ESP32 saja saat deep sleep (mA) — DevKit tetap boros karena regulator & chip USB */
  chip: number;
  /** rincian per komponen (mA), hanya yang > 0 */
  parts: { id: string; ma: number }[];
}

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

/** arus modul dari keadaan visualnya (live.parts) */
function partMa(type: string, o: Record<string, any> | undefined): number {
  if (!o) return 0;
  switch (type) {
    case 'led': return 12 * clamp01(Number(o.b) || 0);
    case 'rgb': return 12 * (clamp01(+o.r || 0) + clamp01(+o.g || 0) + clamp01(+o.bl || 0));
    case 'buzzer': return o.vol > 0 ? 25 * clamp01(+o.vol) : 0;
    case 'lcd': return o.on ? 1.5 + (o.bl ? 20 : 0) : 0;
    case 'oled': {
      if (!o.on) return 0;
      const buf: Uint8Array | null = o.buf ?? null;
      let lit = 0;
      if (buf) for (let i = 0; i < buf.length; i += 7) lit += buf[i];
      return 2 + 18 * clamp01(buf ? (lit * 7) / buf.length : 0);
    }
    case 'seg7': {
      if (!o.on) return 0;
      const segs = Array.isArray(o.digits) ? o.digits.reduce((n: number, d: number) => n + popcount(d & 0x7f), 0) : 0;
      return 1 + segs * 2.5 * (0.3 + 0.7 * clamp01((+o.bright || 0) / 7));
    }
    case 'neopixel': {
      if (!o.on) return 0;
      const px: number[] = Array.isArray(o.pixels) ? o.pixels : [];
      let sum = 0;
      for (const c of px) sum += ((c >> 16) & 255) + ((c >> 8) & 255) + (c & 255);
      return 0.6 * px.length + (sum / 255) * 20 * clamp01((+o.bright || 255) / 255);
    }
    case 'servo': return o.target === undefined ? 0 : o.active ? 220 : 8;
    case 'relay': return o.pwr ? (o.on ? 72 : 2) : 0;
    case 'ultrasonic': return o.on ? 15 : 0;
    case 'dht': return 1.2;
    case 'pir': return o.on ? 0.1 : 0;
    case 'ir': return o.on ? 12 : 0;
    case 'soil': case 'rain': case 'ldr': return o.on ? 4 : 0;
    case 'mq2': return o.on ? 150 : 0;
    case 'rfid': return 13;
    case 'hx711': return 1.5;
    case 'stepper': return o.on ? 240 * (Array.isArray(o.coils) ? o.coils.filter(Boolean).length / 2 : 1) : 0;
    case 'sr595': return o.on ? 0.1 + popcount(+o.q || 0) * 8 * clamp01(+o.b || 0) : 0;
    case 'pot': case 'joystick': return 0.5;
    case 'pulse': return o.on ? 4 : 0;
    case 'ph': return o.on ? 6 : 0;
    case 'tds': return o.on ? 5 : 0;
    case 'rtc': return o.on ? 0.2 : 0;
    case 'mic': return o.on ? 4 : 0;
    default: return 0;
  }
}

function popcount(v: number): number {
  let n = 0;
  for (let x = v >>> 0; x; x &= x - 1) n++;
  return n;
}

/**
 * Arus total saat ini. `fromBattery(id)` = komponen diberi daya baterai terpisah (tidak dihitung dari papan).
 * `wifiTx` = sedang mengirim paket WiFi (puncak arus radio).
 */
export function estimatePower(
  rt: Runtime,
  running: boolean,
  parts: PartLike[],
  out: Record<string, Record<string, any>>,
  fromBattery: (id: string) => boolean,
  wifiTx: boolean,
): PowerBreakdown {
  if (!running) return { ma: 0, board: 0, chip: 0, parts: [] };
  const b = rt.board;
  let board: number;
  let chip: number;
  if (b.kind === 'esp32') {
    if (rt.sleep.active) {
      chip = 0.01;
      board = 6; // regulator AMS1117 ±5 mA + chip USB-serial
    } else {
      const wifi = b.wifi.status === WL_CONNECTED || b.wifi.connectAt >= 0;
      chip = 42 + (wifi ? 78 : 0) + (wifiTx ? 120 : 0);
      board = chip + 8;
    }
  } else {
    chip = 15;
    board = 46; // ATmega328P + ATmega16U2 (USB) + LED daya
  }
  const list: { id: string; ma: number }[] = [];
  let total = board;
  if (!rt.sleep.active) {
    for (const p of parts) {
      if (p.type === 'uno' || p.type === 'esp32' || p.type === 'breadboard' || p.type === 'battery') continue;
      if (fromBattery(p.id)) continue;
      const ma = partMa(p.type, out[p.id]);
      if (ma > 0.05) {
        list.push({ id: p.id, ma });
        total += ma;
      }
    }
  } else {
    // saat deep sleep GPIO mengambang: modul yang tetap tersambung ke rel daya masih menarik arus diamnya
    for (const p of parts) {
      if (fromBattery(p.id)) continue;
      const q = p.type === 'lcd' ? (out[p.id]?.on ? 21.5 : 0) : p.type === 'dht' ? 0.05 : p.type === 'ultrasonic' ? 2 : p.type === 'mq2' ? 150 : 0;
      if (q > 0) {
        list.push({ id: p.id, ma: q });
        total += q;
      }
    }
  }
  list.sort((a, c) => c.ma - a.ma);
  return { ma: total, board, chip, parts: list };
}

/** akumulator rata-rata & energi sejak daya dinyalakan */
export class PowerMeter {
  /** detik simulasi */
  t = 0;
  /** mA·detik */
  charge = 0;
  peak = 0;
  now: PowerBreakdown = { ma: 0, board: 0, chip: 0, parts: [] };

  reset() {
    this.t = 0;
    this.charge = 0;
    this.peak = 0;
    this.now = { ma: 0, board: 0, chip: 0, parts: [] };
  }

  add(dtSec: number, p: PowerBreakdown) {
    this.now = p;
    if (dtSec <= 0) return;
    this.t += dtSec;
    this.charge += p.ma * dtSec;
    if (p.ma > this.peak) this.peak = p.ma;
  }

  get avgMa(): number {
    return this.t > 0 ? this.charge / this.t : 0;
  }

  get mAh(): number {
    return this.charge / 3600;
  }

  /** perkiraan umur baterai (jam) pada arus rata-rata, dengan efisiensi 85% */
  hours(capacityMah: number): number {
    const a = this.avgMa;
    return a > 0 ? (capacityMah * 0.85) / a : Infinity;
  }
}

export const BATTERIES = [
  { id: 'aa3', name: '3× AA alkaline', mah: 2400 },
  { id: '18650', name: 'Li-ion 18650', mah: 3000 },
  { id: 'pb', name: 'Powerbank 10.000 mAh', mah: 10000 },
  { id: 'cr', name: 'Lipo 1000 mAh', mah: 1000 },
];

/** "3 hari 4 jam", "8,2 bulan", … */
export function fmtDuration(hours: number): string {
  if (!Number.isFinite(hours)) return '—';
  if (hours < 1) return `${Math.round(hours * 60)} menit`;
  if (hours < 48) return `${hours.toFixed(1).replace('.', ',')} jam`;
  const days = hours / 24;
  if (days < 60) return `${days.toFixed(1).replace('.', ',')} hari`;
  const months = days / 30.4;
  if (months < 24) return `${months.toFixed(1).replace('.', ',')} bulan`;
  return `${(months / 12).toFixed(1).replace('.', ',')} tahun`;
}

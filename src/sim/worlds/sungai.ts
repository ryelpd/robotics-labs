// Dunia "Sungai & jembatan" (misi 39 Peringatan dini banjir, ESP32).
// Satuan logika: cm, diukur dari dasar sungai. HC-SR04 tergantung di bawah jembatan 300 cm di atas dasar
// dan menghadap ke bawah: jarak = 300 − tinggi air. Hujan & banjir kiriman menaikkan air dengan kelembaman;
// dunia membandingkan status cincin NeoPixel/sirene alat dengan status sebenarnya.
import { pushEvent, type WorldCtx, type WorldDef, type WorldEvent, type WorldLogic, type WorldStat } from '../world';

export const RIVER = {
  /** sensor ke dasar sungai (cm) */
  sensorH: 300,
  /** puncak tanggul / tanah permukiman (cm dari dasar) */
  bankH: 270,
  /** air di atas ini merendam rumah warga */
  floodH: 280,
  /** batas tertinggi air (di bawah lantai jembatan) */
  maxH: 296,
  /** lebar dasar & puncak saluran (cm) */
  bedW: 220,
  topW: 360,
  /** ambang status: Siaga 3 / 2 / 1 */
  levels: [150, 200, 250],
  startH: 90,
  /** detik status cincin boleh tertinggal sebelum dianggap terlambat */
  lateAfter: 3,
};

export const STATUS_NAMES = ['NORMAL', 'SIAGA 3', 'SIAGA 2', 'SIAGA 1'];

export const WEATHER = [
  { id: 'cerah', label: 'Cerah', rain: 0, eq: 85 },
  { id: 'hujan', label: 'Hujan', rain: 0.45, eq: 178 },
  { id: 'deras', label: 'Deras', rain: 1, eq: 232 },
];

/** status sebenarnya dari tinggi air */
export function statusOf(h: number): number {
  const L = RIVER.levels;
  return h >= L[2] ? 3 : h >= L[1] ? 2 : h >= L[0] ? 1 : 0;
}

/**
 * status yang ditunjukkan cincin NeoPixel dari warna piksel yang menyala:
 * hijau → NORMAL, kuning → SIAGA 3, oranye → SIAGA 2, merah → SIAGA 1; biru/padam → −1 (tak terbaca).
 */
export function ringStatus(pixels: readonly number[] | null | undefined): number {
  if (!pixels) return -1;
  let r = 0;
  let g = 0;
  let b = 0;
  let n = 0;
  for (let i = 0; i < pixels.length; i++) {
    const c = pixels[i] >>> 0;
    if (!c) continue;
    r += (c >> 16) & 0xff;
    g += (c >> 8) & 0xff;
    b += c & 0xff;
    n++;
  }
  if (!n) return -1;
  if (b > r && b > g) return -1; // biru: masih menghubungkan WiFi
  if (r < g * 0.5) return 0;
  const q = g / Math.max(1, r);
  if (q >= 0.6) return 1;
  if (q >= 0.2) return 2;
  return 3;
}

export class SungaiWorld implements WorldLogic {
  readonly events: WorldEvent[] = [];
  /** tinggi air (cm dari dasar) */
  height = RIVER.startH;
  weatherIdx = 0;
  /** intensitas hujan halus 0…1 (untuk tampilan) */
  rain = 0;
  /** tambahan air dari hulu (cm), meluruh */
  surge = 0;
  scenario = false;
  scenarioT = 0;
  /** status cincin terbaca (−1 = belum/padam) */
  ring = -1;
  siren = false;
  /** status tertinggi yang pernah ditunjukkan alat */
  devMax = -1;
  lateWarnings = 0;
  incidents = 0;
  flooded = false;
  private ringHold = 0;
  private ringSeen = -1;
  private lateT = 0;
  private lateFor = -1;
  private okMax = 0;
  private floodDev = -1;
  private sonarId: string | null = null;
  /** id cincin NeoPixel & buzzer di meja (untuk tampilan 3D) */
  neoId: string | null = null;
  buzId: string | null = null;

  reset(ctx: WorldCtx) {
    this.events.length = 0;
    this.height = RIVER.startH;
    this.weatherIdx = 0;
    this.rain = 0;
    this.surge = 0;
    this.scenario = false;
    this.scenarioT = 0;
    this.ring = -1;
    this.siren = false;
    this.devMax = -1;
    this.lateWarnings = 0;
    this.incidents = 0;
    this.flooded = false;
    this.ringHold = 0;
    this.ringSeen = -1;
    this.lateT = 0;
    this.lateFor = -1;
    this.okMax = 0;
    this.floodDev = -1;
    this.bind(ctx);
    this.sense(ctx);
  }

  private bind(ctx: WorldCtx) {
    this.sonarId = ctx.parts.find((p) => p.type === 'ultrasonic')?.id ?? null;
    this.neoId = ctx.parts.find((p) => p.type === 'neopixel')?.id ?? null;
    this.buzId = ctx.parts.find((p) => p.type === 'buzzer')?.id ?? null;
  }

  private sense(ctx: WorldCtx) {
    if (this.sonarId) ctx.setSensor(this.sonarId, { distance: Math.round((RIVER.sensorH - this.height) * 10) / 10 });
  }

  trueStatus(): number {
    return statusOf(this.height);
  }

  setWeather(i: number) {
    this.weatherIdx = Math.max(0, Math.min(WEATHER.length - 1, i));
  }

  sendSurge(ctx: WorldCtx) {
    this.surge = Math.max(this.surge, 115);
    pushEvent(this.events, ctx.time, 'warn', 'Banjir kiriman dari hulu! Air naik cepat.');
  }

  /** linimasa skenario badai: cuaca memburuk bertahap lalu reda */
  private runScenario(dt: number, ctx: WorldCtx) {
    const t0 = this.scenarioT;
    this.scenarioT += dt;
    const at = (t: number) => t0 < t && this.scenarioT >= t;
    if (at(0.001)) this.setWeather(1);
    if (at(30)) this.setWeather(2);
    if (at(60)) this.sendSurge(ctx);
    if (at(100)) this.setWeather(1);
    if (at(125)) this.setWeather(0);
    if (at(150)) {
      this.scenario = false;
      pushEvent(this.events, ctx.time, 'info', 'Skenario badai selesai.');
    }
  }

  step(dt: number, ctx: WorldCtx) {
    if (!this.sonarId || !ctx.parts.some((p) => p.id === this.sonarId)) this.bind(ctx);
    if (this.scenario) this.runScenario(dt, ctx);

    // ── hidrologi sederhana: air menuju tinggi setimbang cuaca + kiriman hulu ──
    const w = WEATHER[this.weatherIdx];
    this.rain += (w.rain - this.rain) * Math.min(1, dt / 4);
    this.surge *= Math.exp(-dt / 50);
    const target = Math.min(RIVER.maxH + 20, w.eq + this.surge);
    const d = target - this.height;
    const rate = d > 0 ? Math.min(d / 18, 3.2) : Math.max(d / 30, -2);
    this.height = Math.max(20, Math.min(RIVER.maxH, this.height + rate * dt));
    this.sense(ctx);

    // ── baca alat: cincin & sirene ──
    const o = this.neoId ? ctx.out[this.neoId] : undefined;
    const seen = o?.on ? ringStatus(o.pixels as number[] | null) : -1;
    this.siren = !!(this.buzId && (ctx.out[this.buzId]?.vol ?? 0) > 0);
    let dev = this.siren ? Math.max(3, seen) : seen;
    // Siaga 1 berkedip: tahan status terakhir sebentar saat cincin padam
    if (dev >= 0) {
      this.ringSeen = dev;
      this.ringHold = 0.7;
    } else if (this.ringHold > 0) {
      this.ringHold -= dt;
      dev = this.ringSeen;
    }
    if (!ctx.powered) dev = -1;
    this.ring = dev;
    if (dev > this.devMax) this.devMax = dev;

    const truth = this.trueStatus();
    // eskalasi tepat waktu
    if (dev > this.okMax && dev >= 1 && dev <= truth) {
      this.okMax = dev;
      if (this.lateFor !== dev) pushEvent(this.events, ctx.time, 'ok', `Alat naik ke ${STATUS_NAMES[dev]} tepat waktu (air ${Math.round(this.height)} cm).`);
    }
    // turun: izinkan event naik lagi (dengan histeresis 10 cm agar tidak berulang di ambang)
    const relaxed = statusOf(this.height + 10);
    if (relaxed < this.okMax) this.okMax = relaxed;

    // peringatan terlambat
    if (truth >= 1 && dev < truth) {
      this.lateT += dt;
      if (this.lateT > RIVER.lateAfter && this.lateFor < truth) {
        this.lateFor = truth;
        this.lateWarnings++;
        pushEvent(this.events, ctx.time, 'warn', `Peringatan terlambat: air sudah ${STATUS_NAMES[truth]} (${Math.round(this.height)} cm), cincin ${dev < 0 ? 'tidak menunjukkan status' : `masih ${STATUS_NAMES[dev]}`}.`);
      }
    } else {
      this.lateT = 0;
      if (relaxed < this.lateFor) this.lateFor = relaxed;
    }

    // banjir merendam permukiman
    if (!this.flooded && this.height > RIVER.floodH) {
      this.flooded = true;
      this.floodDev = this.devMax;
      if (this.devMax >= 3) {
        pushEvent(this.events, ctx.time, 'warn', 'Air meluap ke permukiman — warga sudah mengungsi berkat sirene Siaga 1.');
      } else {
        this.incidents++;
        pushEvent(this.events, ctx.time, 'bad', 'Rumah warga terendam! Alat tidak pernah membunyikan Siaga 1.');
      }
    } else if (this.flooded && this.height < RIVER.bankH - 30) {
      this.flooded = false;
      pushEvent(this.events, ctx.time, 'ok', 'Air surut, permukiman kembali kering.');
    }
  }

  /** air menggenangi permukiman (cm di atas tanah rumah; 0 bila kering) */
  floodDepth(): number {
    return Math.max(0, this.height - RIVER.bankH);
  }

  stats(): WorldStat[] {
    if (!this.sonarId) return [{ label: 'Sensor', value: 'HC-SR04 tidak ada', tone: 'bad' }];
    const truth = this.trueStatus();
    const tone = (s: number) => (s >= 3 ? 'bad' : s >= 1 ? 'warn' : 'ok') as WorldStat['tone'];
    return [
      { label: 'Tinggi air', value: `${Math.round(this.height)} cm (sensor ${Math.round(RIVER.sensorH - this.height)} cm)` },
      { label: 'Status sebenarnya', value: STATUS_NAMES[truth], tone: tone(truth) },
      { label: 'Status alat', value: this.ring < 0 ? '—' : STATUS_NAMES[this.ring], tone: this.ring < truth && truth >= 1 ? 'bad' : this.ring < 0 ? undefined : tone(this.ring) },
      { label: 'Cuaca', value: `${WEATHER[this.weatherIdx].label}${this.surge > 10 ? ' + kiriman hulu' : ''}${this.scenario ? ' (skenario)' : ''}` },
      { label: 'Sirene', value: this.siren ? 'MERAUNG' : 'diam', tone: this.siren ? 'warn' : undefined },
      { label: 'Peringatan telat', value: String(this.lateWarnings), tone: this.lateWarnings ? 'warn' : 'ok' },
      { label: 'Insiden', value: String(this.incidents), tone: this.incidents ? 'bad' : 'ok' },
    ];
  }

  actions() {
    return [
      ...WEATHER.map((w, i) => ({ id: w.id, label: w.label, active: this.weatherIdx === i, title: `Cuaca ${w.label.toLowerCase()}` })),
      { id: 'kiriman', label: 'Banjir kiriman', title: 'Air bah dari hulu: naik cepat lalu surut perlahan' },
      { id: 'skenario', label: 'Skenario badai', active: this.scenario, title: 'Hujan → deras → banjir kiriman → reda (±2,5 menit)' },
    ];
  }

  act(id: string, ctx: WorldCtx) {
    const wi = WEATHER.findIndex((w) => w.id === id);
    if (wi >= 0) {
      this.setWeather(wi);
      this.scenario = false;
    } else if (id === 'kiriman') this.sendSurge(ctx);
    else if (id === 'skenario') {
      this.scenario = !this.scenario;
      this.scenarioT = 0;
      if (this.scenario) pushEvent(this.events, ctx.time, 'info', 'Skenario badai dimulai: hujan makin deras.');
    }
  }
}

export const SUNGAI: WorldDef = {
  id: 'sungai-banjir',
  title: 'Sungai & jembatan',
  desc: 'Hujan dan banjir kiriman menaikkan air sungai di bawah jembatan. Alat harus menaikkan status Siaga tepat waktu dan meraungkan sirene sebelum air merendam rumah warga.',
  missions: ['ews-banjir'],
  fits: (parts) => parts.some((p) => p.type === 'ultrasonic'),
  create: () => new SungaiWorld(),
};

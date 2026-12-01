// Dunia "Kamar kos panas" (misi 36 Kipas termostat pintar).
// Kamar beratap seng di lantai atas: suhu ruang mengikuti suhu luar sepanjang hari + panas matahari di atap
// + panas penghuni & laptop, dengan kelembaman termal. Kipas DC (dibaca dari putaran motor) sedikit menurunkan
// suhu ruang karena menukar udara lewat jendela, tetapi terutama menurunkan "suhu terasa" penghuni (angin di kulit).
// Dunia mengirim suhu ruang ke DHT11 (prop temp) dan menilai kenyamanan Raka yang belajar & tidur di kamar.
import { pushEvent, type WorldAction, type WorldCtx, type WorldDef, type WorldEvent, type WorldLogic, type WorldStat } from '../world';
import { clockText, outOf, pick, sunLight } from './rumah';

export const HEAT = {
  /** menit dunia per detik nyata */
  minPerSec: 3,
  /** jam mulai 11.00: kamar mulai memanas */
  startMin: 11 * 60,
  /** kelembaman termal kamar (detik nyata) */
  tau: 40,
  /** panas atap seng saat terik (°C di atas suhu luar) */
  roofGain: 2.4,
  /** panas penghuni + laptop (°C) */
  bodyGain: 0.8,
  /** penurunan suhu ruang oleh kipas penuh bila jendela terbuka (°C) */
  fanVent: 1.2,
  /** penurunan suhu terasa oleh angin kipas penuh (°C) */
  fanChill: 4.5,
  /** putaran motor kipas penuh (baterai 6 V lewat L298N) */
  fullRpm: 155,
  /** daya kipas penuh (W) */
  watt: 40,
  /** batas nyaman suhu terasa (°C) */
  comfy: 31,
  hot: 34,
  /** saat tidur, suhu terasa di bawah ini membuat kedinginan */
  cold: 24,
};

/** jadwal Raka (menit mulai) */
export const ROUTINE = [
  { at: 0, label: 'tidur', home: true, awake: false },
  { at: 6 * 60, label: 'bersiap kuliah', home: true, awake: true },
  { at: 7 * 60, label: 'kuliah', home: false, awake: false },
  { at: 12 * 60, label: 'belajar', home: true, awake: true },
  { at: 22 * 60 + 30, label: 'tidur', home: true, awake: false },
];

/** suhu luar (°C): terdingin ±24,5 menjelang subuh, terpanas ±33 pukul 14 */
export function outdoorTemp(min: number): number {
  const m = ((min % 1440) + 1440) % 1440;
  return 28.75 + 4.25 * Math.cos(((m - 14 * 60) / 1440) * Math.PI * 2);
}

export class KipasWorld implements WorldLogic {
  readonly events: WorldEvent[] = [];
  clock = HEAT.startMin;
  /** suhu ruang (°C) */
  temp = 30;
  /** putaran kipas 0…1 */
  fan = 0;
  windowOpen = true;
  /** teman datang belajar bersama (panas tubuh tambahan) */
  guests = false;
  /** hari terik (+) atau mendung (−) */
  weather = 0;
  energyWh = 0;
  /** Wh kipas berputar saat kamar kosong */
  emptyWh = 0;
  /** detik nyata Raka gerah (terjaga) */
  sweatyT = 0;
  incidents = 0;
  lcd: [string, string] = ['', ''];
  private dhtId: string | null = null;
  private fanId: string | null = null;
  private lcdId: string | null = null;
  private planIdx = 0;
  private lastSent = NaN;
  private hotT = 0;
  private hotFlag = false;
  private coldT = 0;
  private coldFlag = false;
  private wasFan = false;

  reset(ctx: WorldCtx) {
    this.events.length = 0;
    this.clock = HEAT.startMin;
    this.fan = 0;
    this.windowOpen = true;
    this.guests = false;
    this.weather = 0;
    this.energyWh = 0;
    this.emptyWh = 0;
    this.sweatyT = 0;
    this.incidents = 0;
    this.lcd = ['', ''];
    this.lastSent = NaN;
    this.hotT = 0;
    this.hotFlag = false;
    this.coldT = 0;
    this.coldFlag = false;
    this.wasFan = false;
    this.planIdx = this.slot();
    this.temp = this.equilibrium();
    this.bind(ctx);
    this.sense(ctx);
  }

  private bind(ctx: WorldCtx) {
    this.dhtId = pick(ctx.parts, 'dht')?.id ?? null;
    const motors = ctx.parts.filter((p) => p.type === 'motor');
    this.fanId = (motors.find((p) => p.props.fan) ?? motors[0])?.id ?? null;
    this.lcdId = pick(ctx.parts, 'lcd')?.id ?? null;
  }

  slot(): number {
    let i = 0;
    for (let k = 0; k < ROUTINE.length; k++) if (this.clock >= ROUTINE[k].at) i = k;
    return i;
  }

  routine() {
    return ROUTINE[this.planIdx];
  }

  outdoor(): number {
    return outdoorTemp(this.clock) + this.weather;
  }

  /** suhu ruang yang dituju saat ini (tanpa kipas) */
  equilibrium(): number {
    const r = ROUTINE[this.slot()];
    const sun = sunLight(this.clock) * (this.weather < 0 ? 0.4 : 1);
    const people = r.home ? HEAT.bodyGain * (r.awake ? 1 : 0.5) + (this.guests ? 1.6 : 0) : 0;
    return this.outdoor() + HEAT.roofGain * sun * (this.windowOpen ? 0.85 : 1) + people + (this.windowOpen ? 0 : 1.2);
  }

  /** suhu yang dirasakan Raka: angin kipas mendinginkan kulit */
  felt(): number {
    return this.temp - HEAT.fanChill * Math.sqrt(this.fan);
  }

  private sense(ctx: WorldCtx) {
    const v = Math.round(this.temp * 10) / 10;
    if (this.dhtId && v !== this.lastSent) {
      // mode termal bawaan dimatikan: suhu ruang sepenuhnya milik dunia
      ctx.setSensor(this.dhtId, { temp: v, thermal: false });
      this.lastSent = v;
    }
  }

  step(dt: number, ctx: WorldCtx) {
    if (!this.dhtId || !ctx.parts.some((p) => p.id === this.dhtId)) this.bind(ctx);
    this.clock = (this.clock + dt * HEAT.minPerSec) % 1440;
    const s = this.slot();
    if (s !== this.planIdx) {
      this.planIdx = s;
      pushEvent(this.events, ctx.time, 'info', `${clockText(this.clock)} — Raka ${ROUTINE[s].label}.`);
    }

    const o = outOf(ctx, this.fanId);
    this.fan = o ? Math.min(1, Math.abs(Number(o.rpm) || 0) / HEAT.fullRpm) : 0;
    const lo = outOf(ctx, this.lcdId);
    this.lcd = lo?.init ? [String(lo.r0 ?? ''), String(lo.r1 ?? '')] : ['', ''];

    // suhu ruang: menuju kesetimbangan; kipas + jendela terbuka menukar udara panas dengan udara luar
    const goal = this.equilibrium() - (this.windowOpen ? HEAT.fanVent * this.fan : 0.2 * this.fan);
    const tau = HEAT.tau / (1 + (this.windowOpen ? 1.5 * this.fan : 0.3 * this.fan));
    this.temp += (goal - this.temp) * Math.min(1, dt / tau);

    const r = this.routine();
    const hours = (dt * HEAT.minPerSec) / 60;
    this.energyWh += HEAT.watt * this.fan * hours;
    if (!r.home) this.emptyWh += HEAT.watt * this.fan * hours;

    const felt = this.felt();
    if (this.fan > 0.15 && !this.wasFan) pushEvent(this.events, ctx.time, 'info', `Kipas berputar pada suhu ${this.temp.toFixed(1)} °C.`);
    else if (this.fan < 0.05 && this.wasFan) pushEvent(this.events, ctx.time, 'info', `Kipas berhenti pada suhu ${this.temp.toFixed(1)} °C.`);
    this.wasFan = this.fan > 0.15 ? true : this.fan < 0.05 ? false : this.wasFan;

    // kenyamanan Raka
    if (r.home && r.awake && felt > HEAT.comfy) this.sweatyT += dt;
    if (r.home && felt > HEAT.hot) {
      this.hotT += dt;
      if (this.hotT > 5 && !this.hotFlag) {
        this.hotFlag = true;
        this.incidents++;
        pushEvent(this.events, ctx.time, 'bad', `Raka kepanasan (terasa ${felt.toFixed(1)} °C) — ${r.awake ? 'tidak bisa berkonsentrasi belajar' : 'terbangun berkeringat'}.`);
      }
    } else {
      this.hotT = 0;
      if (felt < HEAT.comfy) this.hotFlag = false;
    }
    if (r.home && !r.awake && felt < HEAT.cold) {
      this.coldT += dt;
      if (this.coldT > 5 && !this.coldFlag) {
        this.coldFlag = true;
        this.incidents++;
        pushEvent(this.events, ctx.time, 'warn', `Raka kedinginan saat tidur (terasa ${felt.toFixed(1)} °C) — kipas terlalu kencang di malam hari.`);
      }
    } else {
      this.coldT = 0;
      if (felt > HEAT.cold + 1.5) this.coldFlag = false;
    }

    this.sense(ctx);
  }

  comfort(): { text: string; tone: 'ok' | 'warn' | 'bad' | 'info' } {
    const r = this.routine();
    if (!r.home) return { text: 'kamar kosong', tone: 'info' };
    const f = this.felt();
    if (f > HEAT.hot) return { text: 'kepanasan', tone: 'bad' };
    if (f > HEAT.comfy) return { text: 'gerah', tone: 'warn' };
    if (!r.awake && f < HEAT.cold) return { text: 'kedinginan', tone: 'warn' };
    return { text: 'nyaman', tone: 'ok' };
  }

  stats(): WorldStat[] {
    if (!this.dhtId) return [{ label: 'Sensor', value: 'DHT11 tidak ada di meja', tone: 'bad' }];
    const c = this.comfort();
    return [
      { label: 'Jam', value: `${clockText(this.clock)} · Raka ${this.routine().label}` },
      { label: 'Suhu luar', value: `${this.outdoor().toFixed(1)} °C${this.weather > 0 ? ' (terik)' : this.weather < 0 ? ' (mendung)' : ''}` },
      { label: 'Suhu kamar (DHT11)', value: `${this.temp.toFixed(1)} °C` },
      { label: 'Kipas', value: this.fan > 0.05 ? `${Math.round(this.fan * 100)}%` : 'MATI', tone: this.fan > 0.05 ? 'info' : undefined },
      { label: 'Suhu terasa', value: `${this.felt().toFixed(1)} °C · ${c.text}`, tone: c.tone },
      { label: 'LCD', value: this.lcd[0] || this.lcd[1] ? `${this.lcd[0].trim()} / ${this.lcd[1].trim()}` : '—' },
      { label: 'Energi kipas', value: `${this.energyWh.toFixed(1)} Wh${this.emptyWh > 0.5 ? ` (${this.emptyWh.toFixed(1)} Wh saat kosong)` : ''}` },
      { label: 'Gerah', value: `${Math.round((this.sweatyT * HEAT.minPerSec))} menit`, tone: this.sweatyT > 20 ? 'warn' : 'ok' },
      { label: 'Insiden', value: String(this.incidents), tone: this.incidents ? 'bad' : 'ok' },
    ];
  }

  actions(): WorldAction[] {
    return [
      { id: 'jendela', label: this.windowOpen ? 'Tutup jendela' : 'Buka jendela', active: !this.windowOpen, title: 'Jendela tertutup: kamar lebih pengap' },
      { id: 'teman', label: this.guests ? 'Teman pulang' : 'Teman datang', active: this.guests, title: 'Tiga teman belajar bersama: panas tubuh menambah suhu' },
      { id: 'cuaca', label: this.weather > 0 ? 'Cuaca: terik' : this.weather < 0 ? 'Cuaca: mendung' : 'Cuaca: biasa', active: this.weather !== 0, title: 'Ganti cuaca hari ini' },
      { id: 'jam', label: 'Lompat 2 jam', title: 'Majukan jam dunia 2 jam' },
    ];
  }

  act(id: string, ctx: WorldCtx) {
    if (id === 'jendela') this.windowOpen = !this.windowOpen;
    else if (id === 'teman') {
      this.guests = !this.guests;
      pushEvent(this.events, ctx.time, 'info', this.guests ? 'Tiga teman datang belajar bersama — kamar makin panas.' : 'Teman-teman pulang.');
    } else if (id === 'cuaca') {
      this.weather = this.weather === 0 ? 2.5 : this.weather > 0 ? -2.5 : 0;
    } else if (id === 'jam') {
      this.clock = (this.clock + 120) % 1440;
      pushEvent(this.events, ctx.time, 'info', `Jam dimajukan ke ${clockText(this.clock)}.`);
    }
  }
}

export const KIPAS: WorldDef = {
  id: 'kamar-kipas',
  title: 'Kamar kos panas',
  desc: 'Kamar beratap seng memanas di siang hari dan mendingin di malam hari. Raka belajar sore sampai malam lalu tidur — kipas harus berputar sesuai panasnya agar ia nyaman, tanpa membuatnya kedinginan saat tidur.',
  missions: ['kipas-termostat'],
  fits: (parts) => parts.some((p) => p.type === 'dht') && parts.some((p) => p.type === 'motor'),
  create: () => new KipasWorld(),
};

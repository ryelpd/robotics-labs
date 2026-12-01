// Dunia "Kamar Dina" (misi 46 Tirai jendela otomatis).
// Kamar tidur dengan jendela besar menghadap jalan. LDR di ambang jendela menghadap keluar, stepper 28BYJ-48
// menggulung tirai (posisi dibaca dari langkah stepper: 4096 langkah = terbuka penuh). Dina punya jadwal:
// tidur, bersiap sekolah, sekolah, tidur siang (menekan tombol TUTUP lalu BUKA), belajar, malam di kamar.
// Ia menyalakan lampu kamar bila kamar terlalu gelap — tirai tertutup di siang hari berarti listrik terbuang,
// tirai terbuka di malam hari saat lampu menyala berarti orang di jalan bisa melihat ke dalam kamar.
import { pushEvent, type WorldAction, type WorldCtx, type WorldDef, type WorldEvent, type WorldLogic, type WorldStat } from '../world';
import { clockText, ldrAdc, outOf, pick, sunLight } from './rumah';

export const ROOM = {
  /** menit dunia per detik nyata */
  minPerSec: 2,
  /** jam mulai: 05.00, sebelum fajar */
  startMin: 5 * 60,
  /** langkah stepper saat tirai terbuka penuh (POSISI_TERBUKA sketsa) */
  openSteps: 4096,
  /** daya lampu kamar (W) */
  watt: 12,
  /** kamar butuh lampu bila terang di dalam di bawah ini */
  needLamp: 0.32,
  /** lampu jalan di malam hari (yang dilihat LDR) */
  street: 0.03,
  /** tombol ditahan sebentar saat ditekan (detik) */
  press: 0.4,
};

/** jadwal Dina (menit mulai) */
export const PLAN = [
  { at: 0, id: 'tidur', label: 'tidur', home: true, awake: false },
  { at: 5 * 60 + 30, id: 'bersiap', label: 'bersiap ke sekolah', home: true, awake: true },
  { at: 6 * 60 + 45, id: 'sekolah', label: 'di sekolah', home: false, awake: false },
  { at: 13 * 60, id: 'santai', label: 'pulang & makan siang', home: true, awake: true },
  { at: 14 * 60, id: 'tidur-siang', label: 'tidur siang', home: true, awake: false },
  { at: 14 * 60 + 50, id: 'belajar', label: 'belajar', home: true, awake: true },
  { at: 18 * 60, id: 'malam', label: 'bersantai di kamar', home: true, awake: true },
  { at: 21 * 60 + 30, id: 'tidur', label: 'tidur', home: true, awake: false },
] as const;

export class TiraiWorld implements WorldLogic {
  readonly events: WorldEvent[] = [];
  clock = ROOM.startMin;
  /** terang di luar (dilihat LDR) & di dalam kamar */
  outside = 0;
  inside = 0;
  /** bukaan tirai 0 (tertutup) … 1 (terbuka penuh) */
  open = 0;
  steps = 0;
  lampOn = false;
  /** Wh lampu dinyalakan karena tirai tertutup padahal di luar terang */
  wasteWh = 0;
  lampWh = 0;
  privacy = 0;
  presses = 0;
  /** tombol yang sedang ditekan & sisa waktunya */
  pressing: { id: string; left: number } | null = null;
  private motorId: string | null = null;
  private openBtn: string | null = null;
  private closeBtn: string | null = null;
  private planIdx = 0;
  private privT = 0;
  private privFlag = false;
  private wasteT = 0;
  private wasteFlag = false;
  private lastSteps = 0;
  private morningDone = false;
  /** detik sejak tirai terakhir bergerak */
  private stillT = 0;

  reset(ctx: WorldCtx) {
    this.events.length = 0;
    this.clock = ROOM.startMin;
    this.open = 0;
    this.steps = 0;
    this.lampOn = false;
    this.wasteWh = 0;
    this.lampWh = 0;
    this.privacy = 0;
    this.presses = 0;
    this.pressing = null;
    this.privT = 0;
    this.privFlag = false;
    this.wasteT = 0;
    this.wasteFlag = false;
    this.lastSteps = 0;
    this.morningDone = false;
    this.stillT = 0;
    this.bind(ctx);
    for (const id of [this.openBtn, this.closeBtn]) if (id) ctx.setSensor(id, { pressed: false });
    this.planIdx = this.slot();
    this.sense(ctx);
  }

  private bind(ctx: WorldCtx) {
    this.motorId = pick(ctx.parts, 'stepper')?.id ?? null;
    const btns = ctx.parts.filter((p) => p.type === 'button');
    this.openBtn = (btns.find((p) => /buka|open/i.test(p.id)) ?? btns[0])?.id ?? null;
    this.closeBtn = (btns.find((p) => /tutup|close/i.test(p.id)) ?? btns.find((p) => p.id !== this.openBtn))?.id ?? null;
  }

  slot(): number {
    let i = 0;
    for (let k = 0; k < PLAN.length; k++) if (this.clock >= PLAN[k].at) i = k;
    return i;
  }

  plan() {
    return PLAN[this.planIdx];
  }

  ldrValue(): number {
    return ldrAdc(this.outside);
  }

  /** tekan tombol BUKA/TUTUP sebentar */
  press(which: 'buka' | 'tutup', ctx: WorldCtx) {
    const id = which === 'buka' ? this.openBtn : this.closeBtn;
    if (!id) return;
    if (this.pressing) ctx.setSensor(this.pressing.id, { pressed: false });
    this.pressing = { id, left: ROOM.press };
    this.presses++;
    ctx.setSensor(id, { pressed: true });
  }

  private sense(ctx: WorldCtx) {
    this.outside = Math.min(1, sunLight(this.clock) + ROOM.street);
    ctx.setLight(this.outside);
  }

  step(dt: number, ctx: WorldCtx) {
    if (!this.motorId || !ctx.parts.some((p) => p.id === this.motorId)) this.bind(ctx);
    this.clock = (this.clock + dt * ROOM.minPerSec) % 1440;
    if (this.clock < 60) this.morningDone = false;

    // tombol dilepas
    if (this.pressing) {
      this.pressing.left -= dt;
      if (this.pressing.left <= 0) {
        ctx.setSensor(this.pressing.id, { pressed: false });
        this.pressing = null;
      }
    }

    // jadwal Dina
    const s = this.slot();
    if (s !== this.planIdx) {
      const prev = PLAN[this.planIdx];
      this.planIdx = s;
      const p = PLAN[s];
      pushEvent(this.events, ctx.time, 'info', `${clockText(this.clock)} — Dina ${p.label}.`);
      if (p.id === 'tidur-siang') {
        this.press('tutup', ctx);
        pushEvent(this.events, ctx.time, 'info', 'Dina menekan tombol TUTUP agar bisa tidur siang.');
      } else if (prev.id === 'tidur-siang') {
        this.press('buka', ctx);
        pushEvent(this.events, ctx.time, 'info', 'Dina bangun dan menekan tombol BUKA.');
      }
    }

    // posisi tirai dari langkah stepper
    const o = outOf(ctx, this.motorId);
    if (o && typeof o.steps === 'number') this.steps = o.steps;
    this.open = Math.max(0, Math.min(1, this.steps / ROOM.openSteps));

    this.stillT = this.steps !== this.lastSteps ? 0 : this.stillT + dt;
    this.lastSteps = this.steps;

    this.sense(ctx);
    const plan = this.plan();
    // terang di dalam: cahaya luar lewat tirai (+ sedikit tembus kain)
    this.inside = this.outside * (0.08 + 0.85 * this.open);
    // Dina menyalakan lampu bila terjaga di kamar & terlalu gelap
    const lamp = plan.home && plan.awake && this.inside < ROOM.needLamp;
    if (lamp !== this.lampOn) {
      this.lampOn = lamp;
    }
    const hours = (dt * ROOM.minPerSec) / 60;
    if (lamp) this.lampWh += ROOM.watt * hours;
    // listrik terbuang: lampu menyala padahal di luar terang & tirai diam tertutup
    if (lamp && this.outside > 0.6 && this.stillT > 1.5) {
      this.wasteWh += ROOM.watt * hours;
      this.wasteT += dt;
      if (this.wasteT > 4 && !this.wasteFlag) {
        this.wasteFlag = true;
        pushEvent(this.events, ctx.time, 'warn', 'Di luar terang tetapi tirai tertutup — Dina terpaksa menyalakan lampu.');
      }
    } else {
      this.wasteT = 0;
      if (!lamp) this.wasteFlag = false;
    }
    // privasi: malam, lampu menyala, tirai terbuka
    if (lamp && sunLight(this.clock) < 0.1 && this.open > 0.3) {
      this.privT += dt;
      if (this.privT > 4 && !this.privFlag) {
        this.privFlag = true;
        this.privacy++;
        pushEvent(this.events, ctx.time, 'bad', 'Malam, lampu menyala, tirai terbuka — orang di jalan bisa melihat ke dalam kamar!');
      }
    } else {
      this.privT = 0;
      if (this.open < 0.1) this.privFlag = false;
    }
    // pagi: cahaya matahari masuk lewat tirai
    if (!this.morningDone && this.clock > 5 * 60 && this.clock < 9 * 60 && this.open > 0.9 && this.outside > 0.5) {
      this.morningDone = true;
      pushEvent(this.events, ctx.time, 'ok', `${clockText(this.clock)} — tirai terbuka penuh, cahaya pagi menerangi kamar tanpa lampu.`);
    }
  }

  stats(): WorldStat[] {
    if (!this.motorId) return [{ label: 'Motor', value: 'Stepper tidak ada di meja', tone: 'bad' }];
    const p = this.plan();
    return [
      { label: 'Jam', value: `${clockText(this.clock)} · Dina ${p.label}` },
      { label: 'Cahaya luar (LDR)', value: String(this.ldrValue()) },
      { label: 'Tirai', value: `${Math.round(this.open * 100)}% terbuka${this.stillT < 0.5 ? ' · bergerak' : ''}` },
      { label: 'Lampu kamar', value: this.lampOn ? 'NYALA' : 'padam', tone: this.lampOn && this.outside > 0.6 ? 'warn' : undefined },
      { label: 'Lampu siang terbuang', value: `${this.wasteWh.toFixed(1)} Wh`, tone: this.wasteWh > 0.5 ? 'warn' : 'ok' },
      { label: 'Privasi bocor', value: String(this.privacy), tone: this.privacy ? 'bad' : 'ok' },
    ];
  }

  actions(): WorldAction[] {
    return [
      { id: 'buka', label: 'Tekan BUKA', active: this.pressing?.id === this.openBtn && !!this.pressing, title: 'Tekan tombol BUKA (mode manual 30 detik)' },
      { id: 'tutup', label: 'Tekan TUTUP', active: this.pressing?.id === this.closeBtn && !!this.pressing, title: 'Tekan tombol TUTUP (mode manual 30 detik)' },
      { id: 'jam', label: 'Lompat 2 jam', title: 'Majukan jam dunia 2 jam' },
    ];
  }

  act(id: string, ctx: WorldCtx) {
    if (id === 'buka' || id === 'tutup') this.press(id, ctx);
    else if (id === 'jam') {
      this.clock = (this.clock + 120) % 1440;
      pushEvent(this.events, ctx.time, 'info', `Jam dimajukan ke ${clockText(this.clock)}.`);
      this.sense(ctx);
    }
  }
}

export const TIRAI: WorldDef = {
  id: 'kamar-tirai',
  title: 'Kamar Dina',
  desc: 'Sehari di kamar Dina: tirai harus terbuka saat pagi terang agar lampu tak perlu menyala, dan tertutup saat malam agar kamar tidak terlihat dari jalan. Dina juga memakai tombol saat tidur siang.',
  missions: ['tirai-otomatis'],
  fits: (parts) => parts.some((p) => p.type === 'stepper') && parts.some((p) => p.type === 'ldr'),
  create: () => new TiraiWorld(),
};

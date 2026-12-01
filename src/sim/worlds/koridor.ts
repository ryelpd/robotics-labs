// Dunia "Koridor kos" (misi 33 Lampu koridor hemat energi; juga misi 17 Lampu pintar PIR).
// Satuan logika: cm. Koridor lurus 14 m: pintu masuk di ujung kiri (x=0), jendela di ujung kanan (x=1400),
// pintu kamar berjajar di dinding belakang. PIR di plafon tengah, LDR di dekat jendela. Senja datang perlahan,
// penghuni lalu-lalang (pulang, keluar, ke kamar mandi) dan berhenti di depan pintu mencari kunci —
// saat diam PIR tidak melihat mereka, jadi lampu yang padam terlalu cepat membuat mereka meraba dalam gelap.
import { pushEvent, type WorldAction, type WorldCtx, type WorldDef, type WorldEvent, type WorldLogic, type WorldStat } from '../world';
import { clockText, ldrAdc, pick, rng, sunLight } from './rumah';

export const HALL = {
  len: 1400,
  width: 200,
  /** zona pandang PIR di plafon (cm sepanjang koridor) */
  pirFrom: 120,
  pirTo: 1300,
  /** HC-SR501: keluaran tetap HIGH sebentar setelah gerakan terakhir (detik) */
  pirHold: 2.5,
  /** menit dunia per detik nyata */
  minPerSec: 1.5,
  /** jam mulai: 17.40, sebentar sebelum senja */
  startMin: 17 * 60 + 40,
  /** daya dua lampu plafon (W) */
  watt: 20,
  /** cahaya lampu yang jatuh ke LDR bila dipasang terlalu dekat lampu */
  lampOnLdr: 0.7,
  /** di bawah terang ini koridor gelap (butuh lampu) */
  darkBelow: 0.3,
  /** di atas terang ini lampu menyala dianggap sia-sia */
  brightAbove: 0.5,
};

/** pintu di dinding belakang koridor (sisi −1) */
export const DOORS = [
  { x: 260, side: -1, label: 'Kamar 1' },
  { x: 520, side: -1, label: 'Kamar 2' },
  { x: 780, side: -1, label: 'Kamar 3' },
  { x: 1040, side: -1, label: 'Kamar 4' },
  { x: 1300, side: -1, label: 'Kamar mandi' },
];

const NAMES = ['Bu Rina', 'Pak Dedi', 'Mas Andi', 'Mbak Sari', 'Dik Tono', 'Kak Wulan', 'Bang Yusuf', 'Mbak Lia'];

export type TripKind = 'pulang' | 'keluar' | 'mandi';

export interface Walker {
  id: number;
  name: string;
  kind: TripKind;
  /** posisi sepanjang koridor (cm) */
  x: number;
  /** posisi melintang (cm, 0 = tengah) */
  z: number;
  dir: 1 | -1;
  speed: number;
  /** urutan langkah: titik tujuan & lama berhenti (detik) di sana */
  plan: { x: number; pause: number; doing: string }[];
  pause: number;
  /** sedang diam (mencari kunci, mengunci pintu) */
  still: boolean;
  doing: string;
  /** detik sejak muncul */
  age: number;
  /** detik berada dalam gelap */
  darkT: number;
  inDark: boolean;
  flagged: boolean;
  look: number;
  gone: boolean;
}

/** penghuni per menit nyata menurut jam */
function rateAt(min: number): number {
  const h = (min / 60) % 24;
  if (h >= 17 && h < 21) return 2.2;
  if (h >= 21) return 0.8;
  if (h < 5) return 0.3;
  if (h < 8) return 2;
  return 1.4;
}

export class KoridorWorld implements WorldLogic {
  /** paling banyak orang sekaligus di koridor */
  static readonly MAX_WALKERS = 5;
  readonly events: WorldEvent[] = [];
  clock = HALL.startMin;
  walkers: Walker[] = [];
  /** terang cahaya alami di koridor 0…1 */
  daylight = 0;
  /** cahaya yang dibaca LDR (termasuk lampu bila LDR dekat lampu) */
  ldrLight = 0;
  ldrNear = false;
  motion = false;
  lampOn = false;
  /** Wh terpakai & Wh bila lampu dinyalakan terus sejak gelap */
  energyWh = 0;
  baselineWh = 0;
  incidents = 0;
  served = 0;
  lampStarts = 0;
  wasteDay = 0;
  wasteEmpty = 0;
  flickers = 0;
  private pirId: string | null = null;
  private relayId: string | null = null;
  private lampIds: string[] = [];
  private holdUntil = -1;
  private lastMotion: boolean | null = null;
  private nextSpawn = 6;
  private seq = 0;
  private rnd = rng(33);
  private emptyT = 0;
  private dayLitT = 0;
  private warnedDay = false;
  private warnedEmpty = false;
  private toggles: number[] = [];
  private warnedFlicker = false;
  private wasLamp = false;
  private wasDark: boolean | null = null;
  private t = 0;

  reset(ctx: WorldCtx) {
    this.events.length = 0;
    this.clock = HALL.startMin;
    this.walkers = [];
    this.motion = false;
    this.lampOn = false;
    this.energyWh = 0;
    this.baselineWh = 0;
    this.incidents = 0;
    this.served = 0;
    this.lampStarts = 0;
    this.wasteDay = 0;
    this.wasteEmpty = 0;
    this.flickers = 0;
    this.holdUntil = -1;
    this.lastMotion = null;
    this.nextSpawn = 6;
    this.seq = 0;
    this.rnd = rng(33);
    this.emptyT = 0;
    this.dayLitT = 0;
    this.warnedDay = false;
    this.warnedEmpty = false;
    this.toggles = [];
    this.warnedFlicker = false;
    this.wasLamp = false;
    this.wasDark = null;
    this.t = 0;
    this.bind(ctx);
    this.sense(ctx);
  }

  private bind(ctx: WorldCtx) {
    this.pirId = pick(ctx.parts, 'pir')?.id ?? null;
    this.relayId = pick(ctx.parts, 'relay')?.id ?? null;
    const leds = ctx.parts.filter((p) => p.type === 'led');
    const named = leds.filter((p) => /lamp/i.test(p.id) || p.props.color === 'white');
    this.lampIds = (named.length ? named : leds).map((p) => p.id);
  }

  /** lampu koridor menyala: LED lampu menyala, atau (tanpa LED) relay aktif */
  private readLamp(ctx: WorldCtx): boolean {
    if (!ctx.powered) return false;
    const leds = this.lampIds.filter((id) => ctx.parts.some((p) => p.id === id));
    if (leds.length) return leds.some((id) => Number(ctx.out[id]?.b ?? 0) > 0.3);
    return !!this.relayId && ctx.out[this.relayId]?.on === 1;
  }

  isDark(): boolean {
    return this.daylight < HALL.darkBelow;
  }

  ldrValue(): number {
    return ldrAdc(this.ldrLight);
  }

  /** hitung cahaya & PIR lalu kirim ke rangkaian */
  private sense(ctx: WorldCtx) {
    this.daylight = 0.03 + 0.85 * sunLight(this.clock);
    this.ldrLight = Math.min(1, this.daylight + (this.ldrNear && this.lampOn ? HALL.lampOnLdr : 0));
    ctx.setLight(this.ldrLight);
    this.motion = this.t < this.holdUntil;
    if (this.pirId && this.motion !== this.lastMotion) {
      ctx.setSensor(this.pirId, { motion: this.motion });
      this.lastMotion = this.motion;
    }
  }

  private spawn(kind?: TripKind) {
    const r = this.rnd;
    const k: TripKind = kind ?? (r() < 0.5 ? 'pulang' : r() < 0.6 ? 'keluar' : 'mandi');
    const rooms = DOORS.slice(0, 4);
    const door = rooms[Math.floor(r() * rooms.length)];
    const bath = DOORS[4];
    const name = NAMES[this.seq % NAMES.length];
    const speed = 105 + r() * 40;
    let x0 = 0;
    let plan: Walker['plan'];
    if (k === 'pulang') {
      x0 = -40;
      plan = [{ x: door.x, pause: 5 + r() * 3, doing: 'mencari kunci' }];
    } else if (k === 'keluar') {
      x0 = door.x;
      plan = [{ x: door.x, pause: 2 + r() * 1.5, doing: 'mengunci pintu' }, { x: -40, pause: 0, doing: '' }];
    } else {
      x0 = door.x;
      plan = [{ x: bath.x, pause: 1.5, doing: 'menunggu kamar mandi' }];
    }
    this.walkers.push({
      id: ++this.seq,
      name,
      kind: k,
      x: x0,
      z: (r() - 0.5) * 50,
      dir: plan[0].x >= x0 ? 1 : -1,
      speed,
      plan,
      pause: 0,
      still: false,
      doing: '',
      age: 0,
      darkT: 0,
      inDark: false,
      flagged: false,
      look: this.seq % 6,
      gone: false,
    });
  }

  private moveWalkers(dt: number, ctx: WorldCtx) {
    const dark = this.isDark();
    for (const w of this.walkers) {
      w.age += dt;
      if (w.pause > 0) {
        w.pause -= dt;
        w.still = true;
        if (w.pause <= 0) {
          w.plan.shift();
          w.still = false;
          w.doing = '';
          if (!w.plan.length) w.gone = true;
          else w.dir = w.plan[0].x >= w.x ? 1 : -1;
        }
      } else if (w.plan.length) {
        const goal = w.plan[0];
        const d = goal.x - w.x;
        const stepX = Math.min(Math.abs(d), w.speed * dt);
        w.x += Math.sign(d) * stepX;
        w.still = false;
        if (Math.abs(goal.x - w.x) < 0.5) {
          if (goal.pause > 0) {
            w.pause = goal.pause;
            w.doing = goal.doing;
            w.still = true;
          } else {
            w.plan.shift();
            if (!w.plan.length) w.gone = true;
          }
        }
      }
      // PIR: melihat orang yang bergerak di zonanya
      if (!w.still && !w.gone && w.x >= HALL.pirFrom && w.x <= HALL.pirTo) this.holdUntil = this.t + HALL.pirHold;
      // dalam gelap? (2,5 detik pertama dimaafkan: lampu perlu sesaat untuk bereaksi)
      const visible = !w.gone && w.x >= 0 && w.x <= HALL.len;
      w.inDark = visible && dark && !this.lampOn;
      if (w.inDark && w.age > 2.5) w.darkT += dt;
      if (!w.flagged && w.darkT > 1.5) {
        w.flagged = true;
        this.incidents++;
        pushEvent(
          this.events,
          ctx.time,
          'bad',
          w.still && w.doing ? `${w.name} ${w.doing} dalam gelap — lampu padam saat ia diam.` : `${w.name} meraba-raba berjalan dalam koridor gelap.`,
        );
      }
    }
    for (const w of this.walkers) {
      if (w.gone) {
        this.served++;
      }
    }
    this.walkers = this.walkers.filter((w) => !w.gone);
  }

  step(dt: number, ctx: WorldCtx) {
    if (!this.pirId || !ctx.parts.some((p) => p.id === this.pirId)) this.bind(ctx);
    this.t += dt;
    this.clock = (this.clock + dt * HALL.minPerSec) % 1440;

    // penghuni datang
    this.nextSpawn -= dt;
    if (this.nextSpawn <= 0) {
      if (this.walkers.length < 3) this.spawn();
      this.nextSpawn = (60 / rateAt(this.clock)) * (0.45 + this.rnd());
    }
    this.moveWalkers(dt, ctx);
    this.sense(ctx);

    // lampu
    const lamp = this.readLamp(ctx);
    this.lampOn = lamp;
    const dark = this.isDark();
    if (this.wasDark !== null && dark !== this.wasDark) {
      pushEvent(this.events, ctx.time, 'info', dark ? `${clockText(this.clock)} — matahari terbenam, koridor mulai gelap.` : `${clockText(this.clock)} — pagi datang, koridor terang oleh cahaya jendela.`);
    }
    this.wasDark = dark;
    if (lamp && !this.wasLamp) {
      this.lampStarts++;
      this.toggles.push(this.t);
    } else if (!lamp && this.wasLamp) this.toggles.push(this.t);
    this.wasLamp = lamp;
    this.toggles = this.toggles.filter((x) => this.t - x < 6);
    if (this.toggles.length >= 6 && !this.warnedFlicker) {
      this.warnedFlicker = true;
      this.flickers++;
      pushEvent(this.events, ctx.time, 'warn', this.ldrNear ? 'Lampu berkedip-kedip! LDR ikut melihat cahaya lampu sendiri.' : 'Lampu berkedip-kedip — nyala-padam terlalu sering.');
    } else if (this.toggles.length === 0) this.warnedFlicker = false;

    const hours = (dt * HALL.minPerSec) / 60;
    if (lamp) this.energyWh += HALL.watt * hours;
    if (dark) this.baselineWh += HALL.watt * hours;

    // lampu menyala sia-sia
    if (lamp && this.daylight > HALL.brightAbove) {
      this.dayLitT += dt;
      this.wasteDay += dt;
      if (this.dayLitT > 3 && !this.warnedDay) {
        this.warnedDay = true;
        pushEvent(this.events, ctx.time, 'warn', 'Lampu menyala padahal koridor masih terang oleh cahaya jendela.');
      }
    } else {
      this.dayLitT = 0;
      if (!lamp) this.warnedDay = false;
    }
    if (lamp && this.walkers.length === 0) {
      this.emptyT += dt;
      if (this.emptyT > 40) this.wasteEmpty += dt;
      if (this.emptyT > 40 && !this.warnedEmpty) {
        this.warnedEmpty = true;
        pushEvent(this.events, ctx.time, 'warn', 'Lampu menyala lebih dari 40 detik di koridor kosong.');
      }
    } else {
      this.emptyT = 0;
      this.warnedEmpty = false;
    }
  }

  savingPct(): number {
    return this.baselineWh > 0.05 ? Math.round((1 - this.energyWh / this.baselineWh) * 100) : 0;
  }

  stats(): WorldStat[] {
    if (!this.pirId) return [{ label: 'Sensor', value: 'PIR tidak ada di meja', tone: 'bad' }];
    const dark = this.isDark();
    return [
      { label: 'Jam', value: `${clockText(this.clock)} · ${dark ? 'gelap' : 'terang'}` },
      { label: 'Cahaya (LDR)', value: `${this.ldrValue()}${this.ldrNear ? ' · dekat lampu' : ''}`, tone: this.ldrNear ? 'warn' : undefined },
      { label: 'PIR', value: this.motion ? 'ADA GERAKAN' : 'diam', tone: this.motion ? 'info' : undefined },
      { label: 'Lampu', value: this.lampOn ? 'NYALA' : 'padam', tone: this.lampOn ? (this.daylight > HALL.brightAbove ? 'warn' : 'ok') : this.walkers.some((w) => w.inDark) ? 'bad' : undefined },
      { label: 'Di koridor', value: this.walkers.length ? this.walkers.map((w) => (w.still ? `${w.name} (${w.doing})` : w.name)).join(', ') : 'kosong' },
      { label: 'Energi lampu', value: `${this.energyWh.toFixed(1)} Wh · hemat ${Math.max(0, this.savingPct())}%` },
      { label: 'Penghuni lewat', value: String(this.served) },
      { label: 'Gelap-gelapan', value: String(this.incidents), tone: this.incidents ? 'bad' : 'ok' },
    ];
  }

  actions(): WorldAction[] {
    return [
      { id: 'orang', label: 'Penghuni pulang', title: 'Seorang penghuni masuk dari pintu depan lalu membuka pintu kamarnya' },
      { id: 'jam', label: 'Lompat 2 jam', title: 'Majukan jam dunia 2 jam' },
      { id: 'ldr', label: this.ldrNear ? 'LDR: dekat lampu' : 'LDR: dekat jendela', active: this.ldrNear, title: 'Pindahkan LDR ke dekat lampu plafon (kesalahan pemasangan yang umum)' },
    ];
  }

  act(id: string, ctx: WorldCtx) {
    if (id === 'orang') {
      if (this.walkers.length >= KoridorWorld.MAX_WALKERS) return;
      this.spawn('pulang');
      pushEvent(this.events, ctx.time, 'info', `${this.walkers[this.walkers.length - 1].name} pulang, masuk dari pintu depan.`);
    } else if (id === 'jam') {
      this.clock = (this.clock + 120) % 1440;
      pushEvent(this.events, ctx.time, 'info', `Jam dimajukan ke ${clockText(this.clock)}.`);
    } else if (id === 'ldr') {
      this.ldrNear = !this.ldrNear;
      pushEvent(this.events, ctx.time, 'info', this.ldrNear ? 'LDR dipindah ke samping lampu plafon.' : 'LDR dikembalikan ke dekat jendela.');
    }
    this.sense(ctx);
  }
}

export const KORIDOR: WorldDef = {
  id: 'koridor',
  title: 'Koridor kos',
  desc: 'Senja turun di koridor kos. Penghuni lalu-lalang dan berhenti di depan pintu mencari kunci — lampu harus menyala saat gelap dan ada orang, lalu padam sendiri agar hemat.',
  missions: ['lampu-koridor', 'lampu-pintar-pir'],
  fits: (parts) => parts.some((p) => p.type === 'pir') && parts.some((p) => p.type === 'relay' || p.type === 'led'),
  create: () => new KoridorWorld(),
};

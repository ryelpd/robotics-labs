// Dunia "Halaman jemuran" (misi 43 Atap jemuran otomatis).
// Cuaca sehari: cerah, berawan, hujan lebat, gerimis, mendung, lalu senja. Hujan membasahi pelat sensor hujan
// dan cucian yang tidak terlindung; awan & malam meredupkan LDR. Servo memutar atap polikarbonat berengsel
// di dinding rumah: 10° = tegak (terbuka), 160° = menutupi tali jemuran. Cucian mengering oleh matahari & angin.
import { pushEvent, type WorldAction, type WorldCtx, type WorldDef, type WorldEvent, type WorldLogic, type WorldStat } from '../world';
import { clockText, ldrAdc, outOf, pick, sunLight } from './rumah';

export const YARD = {
  /** menit dunia per detik nyata */
  minPerSec: 2.5,
  /** jam mulai 08.30: cucian baru dijemur */
  startMin: 8 * 60 + 30,
  /** sudut servo atap terbuka & tertutup (sketsa bawaan) */
  openAngle: 10,
  closedAngle: 160,
  /** % kering per detik nyata di bawah terik penuh (kain tipis) */
  dryRate: 2.2,
  /** % basah per detik nyata saat hujan lebat mengenai cucian */
  soakRate: 12,
  /** detik-terbuka di bawah hujan (berbobot intensitas, 80% = 1) sebelum dihitung kehujanan */
  soakGrace: 3,
  /** jam pemilik pulang & mengangkat jemuran */
  homeMin: 17 * 60,
  /** jam cucian baru dijemur keesokan hari */
  hangMin: 7 * 60,
};

/** prakiraan cuaca harian: mulai menit, label, faktor awan (1 = cerah), intensitas hujan 0…100 */
export const WEATHER = [
  { at: 0, label: 'Cerah', cloud: 1, rain: 0 },
  { at: 10 * 60, label: 'Berawan', cloud: 0.6, rain: 0 },
  { at: 10 * 60 + 20, label: 'Hujan lebat', cloud: 0.35, rain: 85 },
  { at: 11 * 60, label: 'Berawan', cloud: 0.6, rain: 0 },
  { at: 11 * 60 + 30, label: 'Cerah', cloud: 1, rain: 0 },
  { at: 13 * 60 + 20, label: 'Berawan', cloud: 0.6, rain: 0 },
  { at: 13 * 60 + 40, label: 'Gerimis', cloud: 0.5, rain: 40 },
  { at: 14 * 60 + 5, label: 'Cerah', cloud: 0.95, rain: 0 },
  { at: 15 * 60 + 30, label: 'Mendung', cloud: 0.42, rain: 0 },
  { at: 15 * 60 + 50, label: 'Hujan lebat', cloud: 0.32, rain: 90 },
  { at: 16 * 60 + 30, label: 'Berawan', cloud: 0.6, rain: 0 },
  { at: 17 * 60, label: 'Cerah sore', cloud: 1, rain: 0 },
];

/** cucian di tali: nama & faktor kecepatan kering (kain tebal lebih lambat) */
export const CLOTHES = [
  { name: 'Kaus merah', k: 1.1, color: '#d9473f' },
  { name: 'Kemeja biru', k: 1, color: '#3d7fd6' },
  { name: 'Handuk', k: 0.7, color: '#f2c14e' },
  { name: 'Celana jin', k: 0.6, color: '#2f4f86' },
  { name: 'Seragam putih', k: 1, color: '#f4f2ea' },
  { name: 'Sarung', k: 0.85, color: '#3f9a6b' },
];

export interface Cloth {
  name: string;
  /** kadar basah 0 (kering) … 100 (baru dicuci) */
  wet: number;
  k: number;
  color: string;
}

export class JemuranWorld implements WorldLogic {
  readonly events: WorldEvent[] = [];
  clock = YARD.startMin;
  /** keadaan cuaca halus (mengejar prakiraan) */
  cloud = 1;
  rain = 0;
  /** hujan manual dari tombol HUD */
  manualRain = false;
  /** kebasahan pelat sensor 0…100 */
  plate = 0;
  /** terang yang dibaca LDR 0…1 */
  light = 1;
  /** posisi atap 0 (terbuka) … 1 (menutupi jemuran) */
  cover = 0;
  servoAngle = YARD.openAngle;
  clothes: Cloth[] = [];
  /** cucian sedang di tali */
  hung = true;
  incidents = 0;
  rainSpells = 0;
  roofMoves = 0;
  collected = 0;
  private rainId: string | null = null;
  private servoId: string | null = null;
  private slotIdx = -1;
  private raining = false;
  private soak = 0;
  private soaked = false;
  private dewT = 0;
  private dewWarned = false;
  private wasClosed = false;
  private lastPlate = -1;
  private homeDone = false;
  private hangDone = false;

  reset(ctx: WorldCtx) {
    this.events.length = 0;
    this.clock = YARD.startMin;
    this.manualRain = false;
    this.incidents = 0;
    this.rainSpells = 0;
    this.roofMoves = 0;
    this.collected = 0;
    this.raining = false;
    this.soak = 0;
    this.soaked = false;
    this.dewT = 0;
    this.dewWarned = false;
    this.wasClosed = false;
    this.lastPlate = -1;
    this.homeDone = false;
    this.hangDone = false;
    this.cover = 0;
    this.servoAngle = YARD.openAngle;
    this.hang();
    this.slotIdx = this.slot();
    const w = WEATHER[this.slotIdx];
    this.cloud = w.cloud;
    this.rain = w.rain;
    this.plate = 0;
    this.bind(ctx);
    this.sense(ctx);
  }

  private hang() {
    this.clothes = CLOTHES.map((c) => ({ name: c.name, wet: 100, k: c.k, color: c.color }));
    this.hung = true;
  }

  private bind(ctx: WorldCtx) {
    this.rainId = pick(ctx.parts, 'rain')?.id ?? null;
    this.servoId = pick(ctx.parts, 'servo', /atap|roof/i)?.id ?? null;
  }

  slot(): number {
    let i = 0;
    for (let k = 0; k < WEATHER.length; k++) if (this.clock >= WEATHER[k].at) i = k;
    return i;
  }

  weatherLabel(): string {
    if (this.manualRain) return 'Hujan (manual)';
    if (sunLight(this.clock) < 0.05) return 'Malam';
    return WEATHER[this.slotIdx].label;
  }

  sun(): number {
    return sunLight(this.clock);
  }

  isRaining(): boolean {
    return this.rain > 5;
  }

  ldrValue(): number {
    return ldrAdc(this.light);
  }

  private sense(ctx: WorldCtx) {
    this.light = this.sun() * this.cloud;
    ctx.setLight(this.light);
    const p = Math.round(this.plate);
    if (this.rainId && p !== this.lastPlate) {
      ctx.setSensor(this.rainId, { wet: p });
      this.lastPlate = p;
    }
  }

  /** atap dari sudut servo (diam di tempat bila papan mati) */
  private readRoof(ctx: WorldCtx) {
    const o = outOf(ctx, this.servoId);
    if (o && typeof o.angle === 'number' && o.target !== undefined) this.servoAngle = o.angle;
    const c = (this.servoAngle - YARD.openAngle - 10) / (YARD.closedAngle - YARD.openAngle - 20);
    this.cover = Math.max(0, Math.min(1, c));
  }

  /** bagian jemuran yang tidak terlindung atap (0…1) */
  exposure(): number {
    return 1 - this.cover;
  }

  dryCount(): number {
    return this.clothes.filter((c) => c.wet < 10).length;
  }

  avgDry(): number {
    if (!this.clothes.length) return 0;
    return 100 - this.clothes.reduce((a, c) => a + c.wet, 0) / this.clothes.length;
  }

  step(dt: number, ctx: WorldCtx) {
    if (!this.rainId || !ctx.parts.some((p) => p.id === this.rainId)) this.bind(ctx);
    const prev = this.clock;
    this.clock = (this.clock + dt * YARD.minPerSec) % 1440;
    if (this.clock < prev) {
      this.homeDone = false;
      this.hangDone = false;
    }

    // cuaca
    const s = this.slot();
    if (s !== this.slotIdx) {
      this.slotIdx = s;
      const w = WEATHER[s];
      if (this.sun() > 0.05) pushEvent(this.events, ctx.time, w.rain ? 'warn' : 'info', `${clockText(this.clock)} — ${w.label}${w.rain ? '! Awan gelap menurunkan hujan.' : '.'}`);
    }
    const goal = WEATHER[s];
    const goalRain = this.manualRain ? 80 : goal.rain;
    const goalCloud = this.manualRain ? Math.min(goal.cloud, 0.4) : goal.cloud;
    this.cloud += (goalCloud - this.cloud) * Math.min(1, dt / 2.5);
    this.rain += (goalRain - this.rain) * Math.min(1, dt / 0.8);
    if (goalRain === 0 && this.rain < 1) this.rain = 0;

    // pelat sensor hujan: cepat basah, kering pelan (lebih cepat saat terik)
    if (this.rain > 1 && this.rain > this.plate) this.plate += (this.rain - this.plate) * Math.min(1, dt / 0.4);
    else if (this.rain <= 1) this.plate = Math.max(0, this.plate - (2 + 10 * this.sun() * this.cloud) * dt);

    this.readRoof(ctx);
    const closed = this.cover > 0.85;
    if (closed !== this.wasClosed) {
      this.roofMoves++;
      pushEvent(this.events, ctx.time, 'info', closed ? 'Atap jemuran menutup.' : 'Atap jemuran terbuka kembali.');
      this.wasClosed = closed;
    }

    // episode hujan
    const raining = this.isRaining();
    if (raining && !this.raining) {
      this.rainSpells++;
      this.soak = 0;
      this.soaked = false;
    } else if (!raining && this.raining && this.hung && !this.soaked) {
      pushEvent(this.events, ctx.time, 'ok', 'Hujan reda — jemuran tetap kering terlindung atap.');
    }
    this.raining = raining;

    // cucian
    const exp = this.exposure();
    const sun = this.sun() * this.cloud;
    if (this.hung) {
      for (const c of this.clothes) {
        if (raining) {
          c.wet = Math.min(100, c.wet + (this.rain / 100) * YARD.soakRate * exp * dt);
          if (exp < 0.2) c.wet = Math.max(0, c.wet - 0.15 * c.k * dt); // teduh berangin
        } else if (this.sun() > 0.05) {
          // terbuka: matahari + angin; tertutup: hanya angin di bawah atap
          const rate = YARD.dryRate * c.k * (0.2 + 0.8 * sun) * (0.3 + 0.7 * exp);
          c.wet = Math.max(0, c.wet - rate * dt);
        } else {
          // malam: embun membasahi cucian yang tidak terlindung
          c.wet = Math.min(100, c.wet + 0.2 * exp * dt);
        }
      }
      if (raining && this.rain > 20) {
        this.soak += exp * dt * (this.rain / 80);
        if (this.soak > YARD.soakGrace && !this.soaked) {
          this.soaked = true;
          this.incidents++;
          pushEvent(this.events, ctx.time, 'bad', 'Jemuran kehujanan! Atap belum menutup saat hujan turun.');
        }
      }
      if (this.sun() < 0.05 && exp > 0.5) {
        this.dewT += dt;
        if (this.dewT > 10 && !this.dewWarned) {
          this.dewWarned = true;
          pushEvent(this.events, ctx.time, 'warn', 'Malam tiba dan atap masih terbuka — cucian kena embun.');
        }
      } else {
        this.dewT = 0;
        if (this.sun() > 0.2) this.dewWarned = false;
      }
    }

    // pemilik pulang & mengangkat jemuran; esok pagi cucian baru dijemur
    if (!this.homeDone && this.clock >= YARD.homeMin && this.clock < YARD.homeMin + 120 && this.hung) {
      this.homeDone = true;
      const n = this.dryCount();
      this.collected += n;
      pushEvent(
        this.events,
        ctx.time,
        n >= 5 ? 'ok' : n >= 3 ? 'warn' : 'bad',
        n >= 5 ? `Ibu pulang: ${n}/6 cucian kering dan diangkat.` : `Ibu pulang: hanya ${n}/6 cucian yang kering.`,
      );
      this.hung = false;
    }
    if (!this.hangDone && this.clock >= YARD.hangMin && this.clock < YARD.homeMin && !this.hung) {
      this.hangDone = true;
      this.hang();
      pushEvent(this.events, ctx.time, 'info', `${clockText(this.clock)} — cucian baru dijemur.`);
    }

    this.sense(ctx);
  }

  stats(): WorldStat[] {
    if (!this.rainId) return [{ label: 'Sensor', value: 'Sensor hujan tidak ada di meja', tone: 'bad' }];
    const roof = this.cover > 0.85 ? 'TERTUTUP' : this.cover < 0.1 ? 'terbuka' : `bergerak ${Math.round(this.cover * 100)}%`;
    return [
      { label: 'Jam', value: `${clockText(this.clock)} · ${this.weatherLabel()}`, tone: this.isRaining() ? 'warn' : undefined },
      { label: 'Cahaya (LDR)', value: String(this.ldrValue()) },
      { label: 'Pelat hujan', value: `${Math.round(this.plate)}% basah${this.plate >= 30 ? ' · DO LOW' : ''}`, tone: this.plate >= 30 ? 'info' : undefined },
      { label: 'Atap', value: roof, tone: this.isRaining() && this.cover < 0.85 ? 'bad' : undefined },
      {
        label: 'Jemuran',
        value: this.hung ? `${this.dryCount()}/6 kering · rata-rata ${Math.round(this.avgDry())}%` : 'sudah diangkat',
        tone: this.hung && this.clothes.some((c) => c.wet > 95) && this.isRaining() ? 'bad' : undefined,
      },
      { label: 'Kehujanan', value: String(this.incidents), tone: this.incidents ? 'bad' : 'ok' },
    ];
  }

  actions(): WorldAction[] {
    return [
      { id: 'hujan', label: this.manualRain ? 'Hentikan hujan' : 'Turunkan hujan', active: this.manualRain, title: 'Hujan buatan: uji apakah atap menutup' },
      { id: 'jam', label: 'Lompat 1 jam', title: 'Majukan jam dunia 1 jam' },
      { id: 'cuci', label: 'Jemur cucian baru', title: 'Gantung 6 cucian basah yang baru dicuci' },
    ];
  }

  act(id: string, ctx: WorldCtx) {
    if (id === 'hujan') {
      this.manualRain = !this.manualRain;
      pushEvent(this.events, ctx.time, this.manualRain ? 'warn' : 'info', this.manualRain ? 'Hujan buatan turun!' : 'Hujan buatan dihentikan.');
    } else if (id === 'jam') {
      this.clock = (this.clock + 60) % 1440;
      pushEvent(this.events, ctx.time, 'info', `Jam dimajukan ke ${clockText(this.clock)}.`);
    } else if (id === 'cuci') {
      this.hang();
      pushEvent(this.events, ctx.time, 'info', 'Cucian baru yang masih basah dijemur.');
    }
    this.sense(ctx);
  }
}

export const JEMURAN: WorldDef = {
  id: 'jemuran',
  title: 'Halaman jemuran',
  desc: 'Cucian dijemur pagi hari. Cuaca berganti: cerah, hujan lebat, gerimis, mendung, lalu senja. Atap harus menutup saat hujan atau gelap dan terbuka lagi saat cerah agar cucian kering sebelum Ibu pulang.',
  missions: ['jemuran-otomatis'],
  fits: (parts) => parts.some((p) => p.type === 'rain') && parts.some((p) => p.type === 'servo'),
  create: () => new JemuranWorld(),
};

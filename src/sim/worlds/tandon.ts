// Dunia "Tandon air rumah" (misi 31 Tandon air otomatis).
// Satuan logika: cm. Tandon di atas menara samping rumah; HC-SR04 di tutupnya mengukur jarak ke permukaan air.
// Fisika tandon ada di circuit.ts (pompa mengisi ±4 cm/dtk, air terpakai `tankUse` cm/dtk); dunia ini
// hanya mengatur `tankUse` mengikuti kebiasaan penghuni sepanjang hari dan membaca jarak/pompa untuk menilai.
import { pushEvent, type WorldCtx, type WorldDef, type WorldEvent, type WorldLogic, type WorldStat } from '../world';

export const TANK = {
  /** tinggi tandon bawaan (cm) bila prop tankHeight tidak ada */
  height: 100,
  /** jarak terdekat permukaan air ke sensor (batas fisika circuit.ts = bibir pipa luap) */
  brim: 5,
  /** liter per cm tinggi air (500 L ↔ 100 cm) */
  litersPerCm: 5,
  /** laju pompa (cm/dtk) — sama dengan fisika circuit.ts */
  pumpRate: 4,
  /** menit dunia per detik nyata */
  minPerSec: 4,
  /** jam mulai (menit sejak tengah malam): 05.30, menjelang mandi pagi */
  startMin: 5 * 60 + 30,
  /** pemakaian tambahan saat keran halaman dibuka (cm/dtk) */
  tapUse: 1.6,
};

/** jadwal pemakaian air penghuni (jam mulai, cm/dtk pada mode normal) */
export const SCHEDULE = [
  { h: 0, label: 'Malam sepi', use: 0.05 },
  { h: 5, label: 'Mandi pagi', use: 0.9 },
  { h: 8, label: 'Cuci & bersih-bersih', use: 0.35 },
  { h: 11, label: 'Masak siang', use: 0.4 },
  { h: 14, label: 'Siang santai', use: 0.2 },
  { h: 16, label: 'Mandi sore', use: 0.8 },
  { h: 19, label: 'Malam', use: 0.3 },
  { h: 22, label: 'Malam sepi', use: 0.08 },
];

export const USAGE_MODES = [
  { id: 'hemat', label: 'Hemat', k: 0.6 },
  { id: 'normal', label: 'Normal', k: 1 },
  { id: 'ramai', label: 'Ramai (ada tamu)', k: 1.5 },
];

const pad2 = (n: number) => (n < 10 ? `0${n}` : String(n));

export class TandonWorld implements WorldLogic {
  readonly events: WorldEvent[] = [];
  /** menit sejak tengah malam (0…1440) */
  clock = TANK.startMin;
  usageIdx = 1;
  tap = false;
  /** pemakaian yang sedang dikirim ke fisika (cm/dtk) */
  use = 0;
  /** keadaan terbaca dari rangkaian */
  distance = 85;
  tankH = TANK.height;
  pumpOn = false;
  /** liter */
  pumped = 0;
  used = 0;
  incidents = 0;
  dryEvents = 0;
  overflowEvents = 0;
  pumpStarts = 0;
  private sonarId: string | null = null;
  private pumpId: string | null = null;
  private lastSlot = -1;
  private lastUse = -1;
  private dry = false;
  private overflowT = 0;
  private overflowing = false;
  private wasPump = false;
  private lowWarned = false;

  reset(ctx: WorldCtx) {
    this.events.length = 0;
    this.clock = TANK.startMin;
    this.tap = false;
    this.pumped = 0;
    this.used = 0;
    this.incidents = 0;
    this.dryEvents = 0;
    this.overflowEvents = 0;
    this.pumpStarts = 0;
    this.lastSlot = -1;
    this.lastUse = -1;
    this.dry = false;
    this.overflowT = 0;
    this.overflowing = false;
    this.wasPump = false;
    this.lowWarned = false;
    this.bind(ctx);
    // isi tandon kembali ke ketinggian awal (props sensor), bukan sisa simulasi sebelumnya
    if (this.sonarId) ctx.resetPhysics(this.sonarId);
    this.read(ctx);
    this.lastSlot = this.slot();
    this.applyUse(ctx);
  }

  private bind(ctx: WorldCtx) {
    const sonar = ctx.parts.find((p) => p.type === 'ultrasonic' && p.props.tank) ?? ctx.parts.find((p) => p.type === 'ultrasonic');
    const pump = ctx.parts.find((p) => p.type === 'pump');
    this.sonarId = sonar?.id ?? null;
    this.pumpId = pump?.id ?? null;
    this.tankH = Math.max(10, Number(sonar?.props.tankHeight) || TANK.height);
  }

  private read(ctx: WorldCtx) {
    if (!this.sonarId) return;
    const o = ctx.out[this.sonarId];
    const sonar = ctx.parts.find((p) => p.id === this.sonarId);
    const d = Number(o?.distance ?? sonar?.props.distance ?? this.tankH);
    this.distance = Number.isFinite(d) ? d : this.tankH;
    this.pumpOn = !!(ctx.powered && this.pumpId && ctx.out[this.pumpId]?.on === 1);
  }

  /** indeks jadwal saat ini */
  slot(): number {
    const h = this.clock / 60;
    let i = 0;
    for (let k = 0; k < SCHEDULE.length; k++) if (h >= SCHEDULE[k].h) i = k;
    return i;
  }

  /** level air 0…100 % (seperti dihitung sketsa: tinggi air / tinggi tandon) */
  levelPct(): number {
    return Math.max(0, Math.min(100, ((this.tankH - this.distance) / this.tankH) * 100));
  }

  liters(): number {
    return Math.max(0, this.tankH - this.distance) * TANK.litersPerCm;
  }

  timeText(): string {
    const m = Math.floor(this.clock) % 1440;
    return `${pad2(Math.floor(m / 60))}.${pad2(m % 60)}`;
  }

  /** malam: 18.30–05.30 (lampu rumah menyala) */
  isNight(): boolean {
    const h = this.clock / 60;
    return h >= 18.5 || h < 5.5;
  }

  /** pemakaian penghuni (cm/dtk) tanpa keran halaman */
  baseUse(): number {
    return SCHEDULE[this.slot()].use * USAGE_MODES[this.usageIdx].k;
  }

  private applyUse(ctx: WorldCtx) {
    this.use = this.baseUse() + (this.tap ? TANK.tapUse : 0);
    if (this.sonarId && Math.abs(this.use - this.lastUse) > 1e-4) {
      ctx.setSensor(this.sonarId, { tankUse: this.use });
      this.lastUse = this.use;
    }
  }

  step(dt: number, ctx: WorldCtx) {
    if (!this.sonarId || !ctx.parts.some((p) => p.id === this.sonarId)) this.bind(ctx);
    this.read(ctx);
    this.clock += dt * TANK.minPerSec;
    if (this.clock >= 1440) this.clock -= 1440;

    const s = this.slot();
    if (s !== this.lastSlot) {
      this.lastSlot = s;
      pushEvent(this.events, ctx.time, 'info', `${this.timeText()} — ${SCHEDULE[s].label}: pemakaian air ${SCHEDULE[s].use >= 0.6 ? 'naik' : 'turun'}.`);
    }
    this.applyUse(ctx);
    if (!this.sonarId) return;

    const level = this.levelPct();
    const empty = this.distance >= this.tankH - 0.01;
    if (!empty) this.used += this.use * dt * TANK.litersPerCm;
    if (this.pumpOn) this.pumped += TANK.pumpRate * dt * TANK.litersPerCm;

    // pompa mulai / berhenti
    if (this.pumpOn && !this.wasPump) {
      this.pumpStarts++;
      pushEvent(this.events, ctx.time, 'info', `Pompa menyala pada level ${Math.round(level)}%.`);
    } else if (!this.pumpOn && this.wasPump) {
      pushEvent(this.events, ctx.time, level >= 90 ? 'ok' : 'warn', level >= 90 ? `Tandon penuh (${Math.round(level)}%) — pompa berhenti.` : `Pompa berhenti padahal tandon baru ${Math.round(level)}%.`);
    }
    this.wasPump = this.pumpOn;

    // air hampir habis (sekali per episode)
    if (level < 10 && !this.pumpOn && !this.lowWarned && !this.dry) {
      this.lowWarned = true;
      pushEvent(this.events, ctx.time, 'warn', `Air tinggal ${Math.round(level)}% dan pompa belum menyala.`);
    } else if (level > 25) this.lowWarned = false;

    // tandon kering
    if (level <= 2 && !this.dry) {
      this.dry = true;
      this.incidents++;
      this.dryEvents++;
      pushEvent(this.events, ctx.time, 'bad', 'Air habis! Penghuni tidak bisa mandi.');
    } else if (this.dry && level > 10) {
      this.dry = false;
      pushEvent(this.events, ctx.time, 'ok', 'Air kembali mengalir di kamar mandi.');
    }

    // meluap: pompa terus menyala saat air sudah di bibir tandon
    if (this.pumpOn && this.distance <= TANK.brim + 0.3) {
      this.overflowT += dt;
      if (this.overflowT > 2 && !this.overflowing) {
        this.overflowing = true;
        this.incidents++;
        this.overflowEvents++;
        pushEvent(this.events, ctx.time, 'bad', 'Tandon meluap! Pompa tetap menyala saat tandon sudah penuh.');
      }
    } else {
      this.overflowT = 0;
      if (!this.pumpOn || level < 90) this.overflowing = false;
    }
  }

  /** air sedang tumpah dari pipa luap */
  isOverflowing(): boolean {
    return this.pumpOn && this.distance <= TANK.brim + 0.3;
  }

  isDry(): boolean {
    return this.dry;
  }

  stats(): WorldStat[] {
    if (!this.sonarId) return [{ label: 'Sensor', value: 'HC-SR04 tandon tidak ada', tone: 'bad' }];
    const level = this.levelPct();
    return [
      { label: 'Jam', value: `${this.timeText()} · ${SCHEDULE[this.slot()].label}` },
      { label: 'Level air', value: `${Math.round(level)}% · ${Math.round(this.liters())} L`, tone: level <= 2 ? 'bad' : level < 20 ? 'warn' : 'ok' },
      { label: 'Pompa', value: this.pumpOn ? 'MENGISI' : 'mati', tone: this.isOverflowing() ? 'bad' : this.pumpOn ? 'info' : undefined },
      // laju dalam waktu dunia: 1 detik nyata = TANK.minPerSec menit → liter per jam dunia
      { label: 'Pemakaian', value: `${((this.use * TANK.litersPerCm * 60) / TANK.minPerSec).toFixed(0)} L/jam${this.tap ? ' (keran terbuka)' : ''}` },
      { label: 'Air dipompa', value: `${Math.round(this.pumped)} L` },
      { label: 'Air terpakai', value: `${Math.round(this.used)} L` },
      { label: 'Insiden', value: String(this.incidents), tone: this.incidents ? 'bad' : 'ok' },
    ];
  }

  actions() {
    return [
      { id: 'keran', label: 'Buka keran', hold: true, active: this.tap, title: 'Tahan: keran halaman dibuka penuh (pemakaian besar)' },
      { id: 'pemakaian', label: `Penghuni: ${USAGE_MODES[this.usageIdx].label}`, title: 'Ganti kebiasaan pemakaian air penghuni' },
      { id: 'jam', label: 'Lompat 3 jam', title: 'Majukan jam dunia 3 jam' },
    ];
  }

  act(id: string, ctx: WorldCtx, on = true) {
    if (id === 'keran') this.tap = on;
    else if (id === 'pemakaian') this.usageIdx = (this.usageIdx + 1) % USAGE_MODES.length;
    else if (id === 'jam') this.clock = (this.clock + 180) % 1440;
    this.applyUse(ctx);
  }
}

export const TANDON: WorldDef = {
  id: 'tandon-rumah',
  title: 'Tandon air rumah',
  desc: 'Penghuni memakai air sepanjang hari (mandi pagi & sore paling boros). Pompa sumur harus mengisi tandon sebelum habis dan berhenti sebelum meluap.',
  missions: ['tandon-air'],
  fits: (parts) => parts.some((p) => p.type === 'ultrasonic') && parts.some((p) => p.type === 'pump'),
  create: () => new TandonWorld(),
};

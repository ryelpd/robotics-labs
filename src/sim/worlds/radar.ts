// Dunia "Radar pengawas" (misi 28 Radar sonar 180° di OLED, ESP32).
// Satuan logika: cm. Radar di titik asal; sumbu x ke kanan, y ke depan. Sudut servo 0° = kanan,
// 90° = lurus ke depan, 180° = kiri (sama dengan gambar OLED). Sonar membaca jarak lewat raycast
// berkas ±8° ke peti-peti di halaman dan ke penyusup yang mengendap mendekati radar.
import { pushEvent, type WorldCtx, type WorldDef, type WorldEvent, type WorldLogic, type WorldStat } from '../world';

export const RADAR_CFG = {
  /** jangkauan HC-SR04 (cm) */
  range: 400,
  /** jangkauan gambar OLED (cm) */
  screen: 100,
  /** jarak alarm sketsa (cm) */
  alarm: 25,
  /** penyusup dianggap lolos bila sampai sedekat ini tanpa alarm (cm) */
  breach: 15,
  /** jari-jari badan penyusup (cm) */
  bodyR: 14,
  /** jarak muncul penyusup dari radar (cm, permukaan badan) — di luar pagar */
  spawnD: 235,
  /** pagar halaman melingkar (cm) dengan gerbang di depan */
  fenceR: 200,
  gate: [55, 125] as const,
  /** jalan biasa saat masih jauh (cm/dtk) */
  walk: 12,
  /** mulai mengendap pada jarak ini (cm) */
  sneakFrom: 45,
  /** langkah mengendap (cm/dtk) */
  sneak: 2.5,
  /** lari kabur (cm/dtk) */
  flee: 40,
  /** jeda penyusup berikutnya (dtk) saat mode berkala */
  every: 14,
  firstAt: 6,
  crates: 4,
};

/** kode `hit` untuk pagar halaman */
export const FENCE = -2;

/** berkas ±8° seperti sonar robot (src/sim/robot.ts) */
const BEAM = [-0.14, -0.07, 0, 0.07, 0.14];

export interface Crate {
  id: number;
  x: number;
  y: number;
  /** setengah sisi (cm) */
  half: number;
  /** sudut hadap (rad) */
  yaw: number;
  color: string;
  /** terkena berkas pada sapuan ini */
  seen: boolean;
}

export interface Intruder {
  /** sudut datang (derajat servo) */
  deg: number;
  /** jarak pusat badan ke radar (cm) */
  r: number;
  state: 'datang' | 'kabur' | 'lolos';
  seen: boolean;
  alarmed: boolean;
  /** waktu jalan (animasi langkah) */
  walk: number;
}

const CRATE_COLORS = ['#c98b4a', '#b7793c', '#d9a25e', '#a86b33'];

/** pembangkit acak deterministik (mulberry32) */
function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** jarak sepanjang sinar dari titik asal ke lingkaran (cx, cy, r); Infinity bila meleset */
function rayCircle(dx: number, dy: number, cx: number, cy: number, r: number): number {
  const b = cx * dx + cy * dy;
  if (b <= 0) return Infinity;
  const c = cx * cx + cy * cy - r * r;
  const disc = b * b - c;
  if (disc < 0) return Infinity;
  const t = b - Math.sqrt(disc);
  return t > 0 ? t : Infinity;
}

export class RadarWorld implements WorldLogic {
  readonly events: WorldEvent[] = [];
  crates: Crate[] = [];
  intruder: Intruder | null = null;
  auto = true;
  /** sudut servo nyata (derajat) */
  angle = 90;
  /** jarak sonar (cm) */
  distance = RADAR_CFG.range;
  /** yang terkena berkas: −1 = penyusup, −2 = pagar, ≥0 = indeks peti, null = kosong */
  hit: number | null = null;
  alarm = false;
  /** benda (≤ jangkauan layar) yang terkena berkas pada sapuan terakhir yang selesai */
  lastSweepSeen = 0;
  sweeps = 0;
  intruders = 0;
  caught = 0;
  incidents = 0;
  private seed = 7;
  private shuffles = 0;
  private nextIntruder = RADAR_CFG.firstAt;
  private dir = 0;
  private prevAngle = 90;
  private sonarId: string | null = null;
  private servoId: string | null = null;
  private buzId: string | null = null;

  reset(ctx: WorldCtx) {
    this.events.length = 0;
    this.intruder = null;
    this.auto = true;
    this.alarm = false;
    this.lastSweepSeen = 0;
    this.sweeps = 0;
    this.intruders = 0;
    this.caught = 0;
    this.incidents = 0;
    this.shuffles = 0;
    this.nextIntruder = RADAR_CFG.firstAt;
    this.dir = 0;
    this.layout(this.seed);
    this.bind(ctx);
    this.angle = this.prevAngle = this.servoAngle(ctx);
    this.sense(ctx);
  }

  private bind(ctx: WorldCtx) {
    this.sonarId = ctx.parts.find((p) => p.type === 'ultrasonic')?.id ?? null;
    this.servoId = ctx.parts.find((p) => p.type === 'servo')?.id ?? null;
    this.buzId = ctx.parts.find((p) => p.type === 'buzzer')?.id ?? null;
  }

  private servoAngle(ctx: WorldCtx): number {
    const a = Number(this.servoId ? ctx.out[this.servoId]?.angle : undefined);
    return Number.isFinite(a) ? Math.max(0, Math.min(180, a)) : 90;
  }

  /**
   * susun peti acak (deterministik): 44–94 cm (permukaan di luar jarak alarm), tersebar di kiri & kanan
   * sebuah jalan setapak 70–110° yang dibiarkan kosong — jalur datang penyusup.
   */
  layout(seed: number) {
    const rnd = rng(seed);
    const lane = 70 + rnd() * 40;
    const sides = [
      [20, lane - 26],
      [lane + 26, 160],
    ];
    const lenL = sides[0][1] - sides[0][0];
    const lenR = sides[1][1] - sides[1][0];
    const n = RADAR_CFG.crates;
    let nL = Math.round((n * lenL) / (lenL + lenR));
    nL = Math.max(1, Math.min(n - 1, nL));
    const out: Crate[] = [];
    for (let side = 0; side < 2; side++) {
      const [a0, a1] = sides[side];
      const k = side === 0 ? nL : n - nL;
      const slot = (a1 - a0) / k;
      for (let j = 0; j < k; j++) {
        const deg = a0 + slot * (j + 0.5) + (rnd() - 0.5) * Math.max(0, slot - 14);
        const half = 7 + rnd() * 5;
        const a = (deg * Math.PI) / 180;
        // peti dekat jalan setapak harus cukup jauh agar badan penyusup tidak menyerempetnya
        const sinGap = Math.sin((Math.min(90, Math.abs(deg - lane)) * Math.PI) / 180);
        const dMin = Math.min(90, Math.max(44, (half * 1.42 + RADAR_CFG.bodyR + 5) / Math.max(0.2, sinGap)));
        let placed = false;
        for (let tries = 0; tries < 24 && !placed; tries++) {
          const d = dMin + rnd() * (94 - dMin);
          const x = Math.cos(a) * d;
          const y = Math.sin(a) * d;
          if (out.every((c) => Math.hypot(c.x - x, c.y - y) > (c.half + half) * 1.42 + 4)) {
            out.push({ id: out.length, x, y, half, yaw: rnd() * Math.PI, color: CRATE_COLORS[out.length % CRATE_COLORS.length], seen: false });
            placed = true;
          }
        }
      }
    }
    this.crates = out;
  }

  /** jarak bebas (cm) antara jalur lurus penyusup pada sudut `deg` dan peti terdekat */
  laneClearance(deg: number): number {
    const a = (deg * Math.PI) / 180;
    const dx = Math.cos(a);
    const dy = Math.sin(a);
    let clear = Infinity;
    for (const c of this.crates) {
      const b = c.x * dx + c.y * dy;
      const d = b > 0 ? Math.abs(c.x * dy - c.y * dx) : Math.hypot(c.x, c.y);
      clear = Math.min(clear, d - c.half * 1.42 - RADAR_CFG.bodyR);
    }
    return clear;
  }

  /** lajur penyusup di sektor depan (60–120°) yang paling jauh dari peti, sedikit diacak */
  private bestLane(salt: number): { deg: number; clear: number } {
    const rnd = rng(this.seed * 31 + salt * 7 + 3);
    const off = rnd() * 5;
    let best = { deg: 90, clear: -Infinity };
    let bestScore = -Infinity;
    for (let deg = 60 + off; deg <= 120; deg += 5) {
      const clear = this.laneClearance(deg);
      const score = Math.min(clear, 40) + rnd() * 6;
      if (score > bestScore) {
        bestScore = score;
        best = { deg: Math.round(deg), clear };
      }
    }
    return best;
  }

  /** datangkan penyusup (sudut `at` opsional, untuk uji) */
  sendIntruder(ctx: WorldCtx, at?: number) {
    if (this.intruder && this.intruder.state === 'datang') return false;
    const deg = at ?? this.bestLane(this.intruders + 1).deg;
    this.intruders++;
    this.intruder = { deg, r: RADAR_CFG.spawnD + RADAR_CFG.bodyR, state: 'datang', seen: false, alarmed: false, walk: 0 };
    pushEvent(this.events, ctx.time, 'info', `Penyusup datang dari arah ${deg}°.`);
    return true;
  }

  /** posisi penyusup (cm) */
  intruderPos(): { x: number; y: number } | null {
    const it = this.intruder;
    if (!it) return null;
    const a = (it.deg * Math.PI) / 180;
    return { x: Math.cos(a) * it.r, y: Math.sin(a) * it.r };
  }

  /** jarak permukaan badan penyusup ke radar */
  intruderGap(): number {
    return this.intruder ? Math.max(0, this.intruder.r - RADAR_CFG.bodyR) : Infinity;
  }

  /** raycast berkas sonar pada sudut `deg` */
  cast(deg: number): { d: number; hit: number | null } {
    let best = Infinity;
    let hit: number | null = null;
    const base = (deg * Math.PI) / 180;
    const p = this.intruderPos();
    for (const off of BEAM) {
      const dx = Math.cos(base + off);
      const dy = Math.sin(base + off);
      for (let i = 0; i < this.crates.length; i++) {
        const c = this.crates[i];
        const t = rayCircle(dx, dy, c.x, c.y, c.half * 1.12);
        if (t < best) {
          best = t;
          hit = i;
        }
      }
      if (p) {
        const t = rayCircle(dx, dy, p.x, p.y, RADAR_CFG.bodyR);
        if (t < best) {
          best = t;
          hit = -1;
        }
      }
    }
    // pagar halaman (kecuali celah gerbang) memantulkan berkas di 200 cm
    if (best > RADAR_CFG.fenceR) {
      for (const off of BEAM) {
        const a = deg + (off * 180) / Math.PI;
        if (a < RADAR_CFG.gate[0] || a > RADAR_CFG.gate[1]) {
          best = RADAR_CFG.fenceR;
          hit = FENCE;
          break;
        }
      }
    }
    if (best > RADAR_CFG.range) return { d: RADAR_CFG.range, hit: null };
    return { d: Math.max(2, best), hit };
  }

  private sense(ctx: WorldCtx) {
    const r = this.cast(this.angle);
    this.distance = Math.round(r.d * 10) / 10;
    this.hit = r.hit;
    if (this.sonarId) ctx.setSensor(this.sonarId, { distance: this.distance });
  }

  step(dt: number, ctx: WorldCtx) {
    if (!this.sonarId || !ctx.parts.some((p) => p.id === this.sonarId)) this.bind(ctx);
    this.angle = this.servoAngle(ctx);
    this.alarm = !!(ctx.powered && this.buzId && (ctx.out[this.buzId]?.vol ?? 0) > 0);

    // arah sapuan berbalik → satu sapuan selesai
    const dA = this.angle - this.prevAngle;
    if (Math.abs(dA) > 0.5) {
      const d = Math.sign(dA);
      if (this.dir !== 0 && d !== this.dir) {
        this.sweeps++;
        this.lastSweepSeen = this.crates.filter((c) => c.seen).length + (this.intruder?.seen && this.intruder.state === 'datang' && this.intruderGap() <= RADAR_CFG.screen ? 1 : 0);
        for (const c of this.crates) c.seen = false;
      }
      this.dir = d;
    }
    this.prevAngle = this.angle;

    // penyusup berkala
    if (this.auto && ctx.powered && (!this.intruder || this.intruder.state !== 'datang')) {
      this.nextIntruder -= dt;
      if (this.nextIntruder <= 0) {
        this.nextIntruder = RADAR_CFG.every;
        this.sendIntruder(ctx);
      }
    }

    const it = this.intruder;
    if (it) {
      if (it.state === 'datang') {
        const far = this.intruderGap() > RADAR_CFG.sneakFrom;
        it.r -= (far ? RADAR_CFG.walk : RADAR_CFG.sneak) * dt;
        it.walk += dt * (far ? 1.6 : 0.6);
        const gap = this.intruderGap();
        // peti selalu > 25 cm: bip saat penyusup sedekat ini pasti untuknya
        if (this.alarm && gap < RADAR_CFG.alarm + 2) {
          it.alarmed = true;
          it.state = 'kabur';
          this.caught++;
          pushEvent(this.events, ctx.time, 'ok', `Alarm berbunyi saat penyusup ${Math.round(gap)} cm dari radar — penyusup kabur!`);
        } else if (gap <= RADAR_CFG.breach) {
          it.state = 'lolos';
          this.incidents++;
          pushEvent(this.events, ctx.time, 'bad', `Penyusup lolos sampai ${RADAR_CFG.breach} cm dari radar tanpa alarm!`);
        }
      } else {
        it.r += RADAR_CFG.flee * dt * (it.state === 'lolos' ? 0.35 : 1);
        it.walk += dt * (it.state === 'lolos' ? 1 : 3);
        if (it.r > RADAR_CFG.spawnD + 60) this.intruder = null;
      }
    }

    this.sense(ctx);

    // catat yang terkena berkas (selama sketsa berjalan)
    if (ctx.powered && this.hit !== null && this.distance <= RADAR_CFG.screen) {
      if (this.hit >= 0) this.crates[this.hit].seen = true;
      else if (this.hit === -1 && it && it.state === 'datang' && !it.seen) {
        it.seen = true;
        pushEvent(this.events, ctx.time, 'info', `Penyusup terdeteksi di layar radar: ${Math.round(this.distance)} cm, sudut ${Math.round(this.angle)}°.`);
      }
    }
  }

  stats(): WorldStat[] {
    if (!this.sonarId) return [{ label: 'Sensor', value: 'HC-SR04 tidak ada', tone: 'bad' }];
    const inRange = this.crates.filter((c) => Math.hypot(c.x, c.y) - c.half <= RADAR_CFG.screen).length;
    const gap = this.intruderGap();
    return [
      { label: 'Sudut servo', value: `${Math.round(this.angle)}°` },
      { label: 'Sonar', value: this.distance >= RADAR_CFG.range ? '— (kosong)' : `${Math.round(this.distance)} cm` },
      { label: 'Benda terdeteksi', value: `${this.lastSweepSeen} / ${inRange + (this.intruder?.state === 'datang' && gap <= RADAR_CFG.screen ? 1 : 0)} (sapuan lalu)` },
      { label: 'Penyusup', value: !this.intruder ? '—' : this.intruder.state === 'datang' ? `${Math.round(gap)} cm` : this.intruder.state === 'kabur' ? 'kabur' : 'LOLOS', tone: this.intruder?.state === 'lolos' ? 'bad' : this.intruder?.state === 'datang' && gap < RADAR_CFG.alarm ? 'warn' : undefined },
      { label: 'Alarm', value: this.alarm ? 'BERBUNYI' : 'diam', tone: this.alarm ? 'warn' : undefined },
      { label: 'Tertangkap', value: `${this.caught} / ${this.intruders}` },
      { label: 'Insiden', value: String(this.incidents), tone: this.incidents ? 'bad' : 'ok' },
    ];
  }

  actions() {
    return [
      { id: 'penyusup', label: this.intruder?.state === 'datang' ? 'Penyusup datang…' : 'Datangkan penyusup', title: 'Seorang penyusup mengendap mendekati radar' },
      { id: 'acak', label: 'Acak benda', title: 'Susun ulang peti di halaman' },
      { id: 'otomatis', label: 'Penyusup berkala', active: this.auto, title: `Penyusup datang tiap ${RADAR_CFG.every} detik saat sketsa berjalan` },
    ];
  }

  act(id: string, ctx: WorldCtx) {
    if (id === 'penyusup') this.sendIntruder(ctx);
    else if (id === 'acak') {
      this.shuffles++;
      this.layout(this.seed + this.shuffles * 101);
      this.sense(ctx);
    } else if (id === 'otomatis') this.auto = !this.auto;
  }
}

export const RADAR: WorldDef = {
  id: 'radar',
  title: 'Radar pengawas',
  desc: 'Radar menyapu halaman berisi peti. Sesekali penyusup mengendap mendekat — alarm harus berbunyi sebelum ia sampai 15 cm dari radar.',
  missions: ['radar-sonar-oled'],
  fits: (parts) => parts.some((p) => p.type === 'ultrasonic') && parts.some((p) => p.type === 'servo'),
  create: () => new RadarWorld(),
};

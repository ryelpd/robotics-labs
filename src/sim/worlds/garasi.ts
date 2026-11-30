// Dunia "Garasi parkir" (misi 07 Sensor parkir).
// Satuan logika: cm (skala diorama ±1:10 — mobil model 42 cm). Dinding belakang garasi di x = 0,
// mobil mundur ke arah −x; sonar di dinding mengukur celah bemper belakang ↔ dinding (= `gap`).
// Pengemudi otomatis mendengarkan buzzer seperti pengemudi yang awas: melaju saat sunyi,
// memperlambat saat bip, mengerem saat bunyi terus. Rangkaian yang tidak memperingatkan → menabrak.
import { pushEvent, type WorldAction, type WorldCtx, type WorldDef, type WorldEvent, type WorldLogic, type WorldStat } from '../world';

export const GARAGE = {
  /** kedalaman ruang garasi dari dinding belakang ke pintu (cm) */
  depth: 70,
  /** setengah lebar ruang dalam */
  halfW: 17,
  height: 30,
  carLen: 42,
  carW: 18,
  /** jari-jari roda (untuk putaran roda) */
  wheelR: 3.2,
  /** celah awal: mobil di jalan masuk depan garasi */
  startGap: 150,
  range: 400,
  /** kecepatan mundur saat buzzer diam / maksimum saat bip / merayap */
  vFast: 14,
  vBeep: 7,
  vCreep: 3,
  vManual: 9,
  accel: 10,
  /** perlambatan biasa & pengereman (cm/dtk²) */
  bComf: 16,
  bBrake: 30,
  /** waktu reaksi pengemudi (dtk) */
  react: 0.15,
  /** celah parkir yang dianggap rapi */
  okMin: 2,
  okMax: 15,
};

export type BuzzState = 'DIAM' | 'BIP' | 'TERUS';
export type GaragePhase = 'siap' | 'mundur' | 'parkir' | 'keluar' | 'tabrak' | 'manual';

export class GarasiWorld implements WorldLogic {
  readonly events: WorldEvent[] = [];
  /** celah bemper belakang ↔ dinding (cm) */
  gap = GARAGE.startGap;
  /** kecepatan mundur (+ = menuju dinding, − = maju keluar) */
  v = 0;
  /** sudut putar roda (rad) */
  wheel = 0;
  auto = true;
  phase: GaragePhase = 'siap';
  buzz: BuzzState = 'DIAM';
  buzzOn = false;
  braking = false;
  holdRev = false;
  holdFwd = false;
  parks = 0;
  best: number | null = null;
  incidents = 0;
  /** jarak yang dibaca sonar (cm) */
  sonar = GARAGE.range;

  private t = 0;
  private wait = 0;
  private onSince = -99;
  private lastOn = -99;
  private lastOnset = -99;
  private interval = 1;
  private terusT = -1;
  private heardAny = false;
  private judged = false;
  private movedBack = false;

  reset(ctx: WorldCtx) {
    this.events.length = 0;
    this.gap = GARAGE.startGap;
    this.v = 0;
    this.wheel = 0;
    this.phase = this.auto ? 'siap' : 'manual';
    this.buzz = 'DIAM';
    this.buzzOn = false;
    this.braking = false;
    this.holdRev = this.holdFwd = false;
    this.parks = 0;
    this.best = null;
    this.incidents = 0;
    this.t = 0;
    this.wait = 0;
    this.onSince = this.lastOn = this.lastOnset = -99;
    this.interval = 1;
    this.terusT = -1;
    this.heardAny = false;
    this.judged = false;
    this.movedBack = false;
    this.sense(ctx);
  }

  private sense(ctx: WorldCtx) {
    this.sonar = Math.max(2, Math.min(GARAGE.range, this.gap));
    const s = ctx.parts.find((p) => p.type === 'ultrasonic' && p.id === 'sonar') ?? ctx.parts.find((p) => p.type === 'ultrasonic');
    if (s) ctx.setSensor(s.id, { distance: Math.round(this.sonar * 10) / 10 });
  }

  /** dengarkan buzzer: diam, bip (berapa rapat), atau bunyi terus */
  private listen(ctx: WorldCtx) {
    const t = this.t;
    const bz = ctx.parts.find((p) => p.type === 'buzzer' && p.id === 'buzzer') ?? ctx.parts.find((p) => p.type === 'buzzer');
    const on = !!bz && Number(ctx.out[bz.id]?.vol ?? 0) > 0 && Number(ctx.out[bz.id]?.hz ?? 0) > 0;
    if (on && !this.buzzOn) {
      this.onSince = t;
      if (this.lastOnset > 0) this.interval = t - this.lastOnset;
      this.lastOnset = t;
    }
    if (on) {
      this.lastOn = t;
      this.heardAny = true;
    }
    this.buzzOn = on;
    const prev = this.buzz;
    this.buzz = on && t - this.onSince >= 0.3 ? 'TERUS' : t - this.lastOn < 0.9 ? 'BIP' : 'DIAM';
    if (prev === this.buzz) return;
    // catat perubahan bunyi hanya saat mobil mendekat (bukan saat keluar garasi)
    if (this.v <= 0 && this.phase !== 'mundur' && this.phase !== 'manual') return;
    const d = Math.round(this.gap);
    if (this.buzz === 'BIP' && prev === 'DIAM') pushEvent(this.events, t, 'warn', `Bip peringatan mulai berbunyi — jarak ${d} cm.`);
    else if (this.buzz === 'TERUS') pushEvent(this.events, t, 'warn', `Bunyi terus: sangat dekat (${d} cm) — berhenti!`);
  }

  private judge() {
    const g = Math.round(this.gap * 10) / 10;
    if (g >= GARAGE.okMin && g <= GARAGE.okMax) {
      this.parks++;
      if (this.best === null || g < this.best) this.best = g;
      pushEvent(this.events, this.t, 'ok', `Parkir rapi: jarak ${g} cm dari dinding.`);
    } else if (g < GARAGE.okMin) {
      pushEvent(this.events, this.t, 'warn', `Terlalu mepet: hanya ${g} cm dari dinding.`);
    } else {
      pushEvent(this.events, this.t, 'warn', `Berhenti terlalu jauh: ${g} cm dari dinding — mobil belum masuk rapi.`);
    }
  }

  /** mobil sepenuhnya di dalam garasi */
  inside() {
    return this.gap + GARAGE.carLen <= GARAGE.depth + 0.5;
  }

  step(dt: number, ctx: WorldCtx) {
    this.t += dt;
    this.listen(ctx);
    const G = GARAGE;
    const v0 = this.v;
    let target = 0;
    let brake = G.bComf;
    switch (this.phase) {
      case 'siap':
        if (ctx.powered) {
          this.wait += dt;
          if (this.wait > 1.5) {
            this.phase = 'mundur';
            this.wait = 0;
            this.terusT = -1;
            this.heardAny = false;
          }
        } else this.wait = 0;
        break;
      case 'mundur':
        // bunyi terus = berhenti (setelah waktu reaksi), walau bunyinya kemudian berubah lagi
        if (this.buzz === 'TERUS' && this.terusT < 0) this.terusT = this.t;
        if (this.terusT >= 0) {
          target = this.t - this.terusT < G.react ? this.v : 0;
          brake = G.bBrake;
        } else if (this.buzz === 'BIP') {
          // bip makin rapat → makin pelan (bip yang menyambung = paling pelan)
          const iv = this.buzzOn && this.t - this.onSince > 0.1 ? 0 : this.interval;
          target = Math.max(G.vCreep, Math.min(G.vBeep, iv * 16));
        } else target = G.vFast;
        if (this.v <= 0 && target === 0 && this.terusT >= 0) {
          this.phase = 'parkir';
          this.wait = 0;
          this.judge();
        }
        break;
      case 'parkir':
      case 'tabrak':
        this.wait += dt;
        if (this.wait > (this.phase === 'parkir' ? 4 : 3)) {
          this.phase = 'keluar';
          this.wait = 0;
        }
        break;
      case 'keluar':
        target = -10;
        if (this.gap >= G.startGap - (this.v * this.v) / (2 * G.bComf) - 0.5) {
          target = 0;
          if (this.v >= 0) {
            this.phase = 'siap';
            this.wait = 0;
          }
        }
        break;
      case 'manual':
        target = this.holdRev && !this.holdFwd ? G.vManual : this.holdFwd && !this.holdRev ? -G.vManual : 0;
        brake = G.bBrake;
        break;
    }

    // percepatan/pengereman menuju kecepatan sasaran
    if (this.v < target) this.v = Math.min(target, this.v + (this.v < 0 ? brake : G.accel) * dt);
    else if (this.v > target) this.v = Math.max(target, this.v - (this.v > 0 ? brake : G.accel) * dt);
    this.braking = Math.abs(this.v) < Math.abs(v0) - 1e-4 || (this.phase === 'mundur' && this.buzz === 'TERUS');

    const move = this.v * dt;
    this.gap -= move;
    this.wheel += move / G.wheelR;
    if (this.v > 0.2) this.movedBack = true;

    // tabrakan dinding
    if (this.gap <= 0) {
      this.gap = 0;
      this.v = 0;
      this.incidents++;
      const why = this.heardAny ? '' : ' Buzzer tidak berbunyi sama sekali.';
      pushEvent(this.events, this.t, 'bad', `Bemper menabrak dinding!${why}`);
      if (this.phase !== 'manual') {
        this.phase = 'tabrak';
        this.wait = 0;
      }
      this.judged = true;
    }
    if (this.gap > G.startGap + 60) {
      this.gap = G.startGap + 60;
      this.v = 0;
    }

    // mode manual: nilai parkir setelah mobil berhenti di dalam garasi
    if (this.phase === 'manual') {
      if (Math.abs(this.v) > 0.2) {
        if (this.v > 0) this.judged = false;
      } else if (!this.judged && this.movedBack && this.v === 0 && !this.holdRev && !this.holdFwd && this.inside()) {
        this.judged = true;
        this.movedBack = false;
        this.judge();
      }
    }

    this.sense(ctx);
  }

  /** lampu mundur menyala */
  reversing() {
    return this.v > 0.05 || (this.phase === 'mundur' && this.v >= 0) || (this.phase === 'manual' && this.holdRev);
  }

  stats(): WorldStat[] {
    const near = this.gap <= GARAGE.okMax;
    return [
      { label: 'Jarak bemper', value: `${this.gap.toFixed(1)} cm`, tone: this.gap <= 0.01 ? 'bad' : near ? 'warn' : 'info' },
      { label: 'Buzzer', value: this.buzz, tone: this.buzz === 'TERUS' ? 'bad' : this.buzz === 'BIP' ? 'warn' : 'info' },
      {
        label: 'Kecepatan',
        value: Math.abs(this.v) < 0.05 ? 'diam' : `${Math.abs(this.v).toFixed(1)} cm/dtk ${this.v > 0 ? 'mundur' : 'maju'}`,
      },
      { label: 'Parkir terbaik', value: this.best === null ? '—' : `${this.best.toFixed(1)} cm`, tone: this.best === null ? 'info' : 'ok' },
      { label: 'Parkir rapi', value: String(this.parks) },
      { label: 'Insiden', value: String(this.incidents), tone: this.incidents ? 'bad' : 'ok' },
    ];
  }

  actions(): WorldAction[] {
    return [
      { id: 'otomatis', label: 'Parkir otomatis', active: this.auto, title: 'Pengemudi mundur sendiri dan mengerem saat buzzer berbunyi terus' },
      { id: 'mundur', label: 'Mundur', hold: true, active: this.holdRev, title: 'Tahan untuk memundurkan mobil (mode manual)' },
      { id: 'maju', label: 'Maju', hold: true, active: this.holdFwd, title: 'Tahan untuk memajukan mobil (mode manual)' },
      { id: 'ulang', label: 'Ulangi parkir', title: 'Kembalikan mobil ke depan garasi' },
    ];
  }

  act(id: string, _ctx: WorldCtx, on = true) {
    if (id === 'mundur' || id === 'maju') {
      // tombol tahan mengambil alih setir: mode manual
      if (on && this.auto) {
        this.auto = false;
        this.phase = 'manual';
      }
      if (id === 'mundur') this.holdRev = on;
      else this.holdFwd = on;
      if (on) this.judged = false;
    } else if (id === 'otomatis') {
      this.auto = !this.auto;
      this.holdRev = this.holdFwd = false;
      if (this.auto) {
        this.phase = this.gap < GARAGE.startGap - 1 ? 'keluar' : 'siap';
        this.wait = 0;
      } else this.phase = 'manual';
    } else if (id === 'ulang') {
      this.gap = GARAGE.startGap;
      this.v = 0;
      this.holdRev = this.holdFwd = false;
      this.phase = this.auto ? 'siap' : 'manual';
      this.wait = 0;
      this.judged = false;
      this.movedBack = false;
    }
  }
}

export const GARASI: WorldDef = {
  id: 'garasi',
  title: 'Garasi parkir',
  desc: 'Mobil mundur masuk garasi; sonar di dinding belakang mengukur jarak bemper. Pengemudi mengandalkan bunyi buzzer untuk berhenti tepat sebelum dinding.',
  missions: ['sensor-parkir'],
  fits: (parts) => parts.some((p) => p.type === 'ultrasonic') && parts.some((p) => p.type === 'buzzer'),
  create: () => new GarasiWorld(),
};

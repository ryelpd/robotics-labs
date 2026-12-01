// Dunia "Dapur rumah" (misi 42 Detektor kebocoran gas LPG).
// Satuan gas: ppm. Tabung LPG 3 kg di bawah kompor; gas LPG lebih berat dari udara sehingga menggenang di
// lantai — MQ-2 dipasang rendah di dinding dekat tabung. Dunia menghitung kadar gas ruangan sendiri
// (kebocoran − ventilasi jendela − kipas exhaust yang dibaca dari motor) lalu mengirimnya ke MQ-2.
// Ibu menonton TV di ruang tengah: ia hanya datang bila mendengar sirene atau mencium bau gas yang sudah pekat,
// dan pada jadwal memasak ia menyalakan kompor — bila dapur penuh gas tanpa peringatan, api menyambar.
import { pushEvent, type WorldAction, type WorldCtx, type WorldDef, type WorldEvent, type WorldLogic, type WorldStat } from '../world';
import { buzzing, outOf, pick } from './rumah';

export const KITCHEN = {
  /** kadar gas udara bersih (ppm, sama dengan prop bawaan MQ-2) */
  base: 150,
  /** laju ventilasi alami (per detik): jendela tertutup & terbuka */
  ventClosed: 1 / 150,
  ventOpen: 1 / 30,
  /** kipas exhaust penuh menambah laju ventilasi ini */
  ventFan: 1 / 7,
  /** gas menyebar ke sensor dengan jeda (detik) */
  sensorLag: 2.5,
  /** di atas kadar ini ruangan berbahaya (api dapat menyambar) */
  danger: 1000,
  /** bau gas cukup pekat tercium sampai ruang tengah */
  smell: 2500,
  /** reaksi Ibu setelah mendengar sirene (detik) + waktu berjalan ke dapur */
  react: 2,
  walk: 3,
  /** ppm/detik kebocoran tiap skenario */
  leakSlow: 45,
  leakFast: 105,
  leakManual: 60,
};

/** naskah kejadian (detik sejak mulai) */
export const SCRIPT = [
  { t: 14, kind: 'bocor' as const, q: KITCHEN.leakSlow, text: 'Selang regulator retak — gas LPG bocor perlahan ke lantai dapur.' },
  { t: 50, kind: 'masak' as const, q: 0, text: 'Waktunya memasak: Ibu menuju dapur untuk menyalakan kompor.' },
  { t: 120, kind: 'bocor' as const, q: KITCHEN.leakFast, text: 'Tabung baru dipasang, karet regulator rusak — gas menyembur!' },
];

export type MomPlace = 'tv' | 'jalan' | 'dapur';

export class DapurWorld implements WorldLogic {
  readonly events: WorldEvent[] = [];
  /** detik sejak mulai */
  t = 0;
  /** kadar gas ruangan (dekat lantai) & yang sampai ke sensor */
  gas = KITCHEN.base;
  sensed = KITCHEN.base;
  /** kebocoran aktif (ppm/detik) */
  leak = 0;
  windowOpen = false;
  /** 0…1 putaran kipas exhaust dibaca dari motor */
  fan = 0;
  alarm = false;
  ledOn = false;
  /** kompor menyala (detik tersisa) */
  flame = 0;
  /** api menyambar (detik tersisa, untuk tampilan) */
  fire = 0;
  mom: MomPlace = 'tv';
  /** posisi Ibu 0 (sofa) … 1 (depan kompor) */
  momPos = 0;
  momDoing = 'menonton TV';
  peak = KITCHEN.base;
  dangerT = 0;
  incidents = 0;
  alarms = 0;
  leaks = 0;
  /** detik dari bocor sampai regulator ditutup (terakhir) */
  lastResponse: number | null = null;
  private mqId: string | null = null;
  private buzzId: string | null = null;
  private ledId: string | null = null;
  private fanId: string | null = null;
  private scriptIdx = 0;
  private leakAt = 0;
  private alarmedThisLeak = false;
  private heardAt = -1;
  /** tujuan Ibu setelah tiba di dapur */
  private errand: 'tutup' | 'masak' | null = null;
  private wasFan = false;
  private wasAlarm = false;
  private lastPpm = -1;
  private falseT = 0;
  private falseWarned = false;
  private safeT = 0;
  private idleT = 0;
  private cookPending = false;
  private wasDanger = false;

  reset(ctx: WorldCtx) {
    this.events.length = 0;
    this.t = 0;
    this.gas = KITCHEN.base;
    this.sensed = KITCHEN.base;
    this.leak = 0;
    this.windowOpen = false;
    this.fan = 0;
    this.alarm = false;
    this.ledOn = false;
    this.flame = 0;
    this.fire = 0;
    this.mom = 'tv';
    this.momPos = 0;
    this.momDoing = 'menonton TV';
    this.peak = KITCHEN.base;
    this.dangerT = 0;
    this.incidents = 0;
    this.alarms = 0;
    this.leaks = 0;
    this.lastResponse = null;
    this.scriptIdx = 0;
    this.leakAt = 0;
    this.alarmedThisLeak = false;
    this.heardAt = -1;
    this.errand = null;
    this.wasFan = false;
    this.wasAlarm = false;
    this.lastPpm = -1;
    this.falseT = 0;
    this.falseWarned = false;
    this.safeT = 0;
    this.idleT = 0;
    this.cookPending = false;
    this.wasDanger = false;
    this.bind(ctx);
    this.sense(ctx);
  }

  private bind(ctx: WorldCtx) {
    this.mqId = pick(ctx.parts, 'mq2')?.id ?? null;
    this.buzzId = pick(ctx.parts, 'buzzer')?.id ?? null;
    this.ledId = pick(ctx.parts, 'led', /bahaya|alarm/i)?.id ?? null;
    const fans = ctx.parts.filter((p) => p.type === 'motor');
    this.fanId = (fans.find((p) => p.props.fan) ?? fans[0])?.id ?? null;
  }

  private sense(ctx: WorldCtx) {
    const p = Math.round(this.sensed);
    if (this.mqId && p !== this.lastPpm) {
      // kebocoran diatur dunia; matikan centang "Kebocoran" milik inspektor agar tidak dobel
      ctx.setSensor(this.mqId, { ppm: p, leak: false });
      this.lastPpm = p;
    }
  }

  isDanger(): boolean {
    return this.gas >= KITCHEN.danger;
  }

  private startLeak(q: number, ctx: WorldCtx, text: string) {
    this.leak = q;
    this.leaks++;
    this.leakAt = this.t;
    this.alarmedThisLeak = false;
    this.heardAt = -1;
    pushEvent(this.events, ctx.time, 'warn', text);
  }

  private closeRegulator(ctx: WorldCtx, why: string) {
    if (this.leak > 0) {
      this.lastResponse = this.t - this.leakAt;
      pushEvent(this.events, ctx.time, why === 'sirene' ? 'ok' : 'warn', why === 'sirene'
        ? `Ibu mendengar sirene: regulator ditutup & jendela dibuka (${this.lastResponse.toFixed(0)} dtk setelah bocor).`
        : `Ibu baru mencium bau gas — regulator ditutup setelah ${this.lastResponse.toFixed(0)} dtk.`);
    }
    this.leak = 0;
    this.windowOpen = true;
    this.safeT = 0;
  }

  /** kirim Ibu ke dapur untuk suatu urusan */
  private summon(errand: 'tutup' | 'masak', doing: string) {
    if (this.mom === 'dapur' && errand === 'tutup') return;
    if (this.errand === 'tutup') return;
    this.errand = errand;
    this.mom = 'jalan';
    this.momDoing = doing;
  }

  private ignite(ctx: WorldCtx, byUser: boolean) {
    if (this.gas >= KITCHEN.danger) {
      this.fire = 3;
      this.incidents++;
      pushEvent(this.events, ctx.time, 'bad', `Api menyambar saat kompor dinyalakan! Gas ${Math.round(this.gas)} ppm memenuhi dapur${byUser ? '' : ' dan tidak ada peringatan'}.`);
      // gas terbakar habis, Ibu menutup regulator & membuka jendela
      this.gas = KITCHEN.base * 1.5;
      this.leak = 0;
      this.windowOpen = true;
      this.flame = 0;
      this.momDoing = 'memadamkan api';
    } else {
      this.flame = 25;
      this.momDoing = 'memasak';
      pushEvent(this.events, ctx.time, 'ok', `Kompor menyala aman (gas ${Math.round(this.gas)} ppm).`);
    }
  }

  /** Ibu hendak memasak: menunggu bila sirene masih berbunyi (ia tahu ada bahaya) */
  private tryCook(ctx: WorldCtx) {
    if (this.alarm) {
      this.momDoing = 'menunggu sirene berhenti';
      return;
    }
    this.cookPending = false;
    this.ignite(ctx, false);
  }

  step(dt: number, ctx: WorldCtx) {
    if (!this.mqId || !ctx.parts.some((p) => p.id === this.mqId)) this.bind(ctx);
    this.t += dt;

    // naskah
    while (this.scriptIdx < SCRIPT.length && this.t >= SCRIPT[this.scriptIdx].t) {
      const s = SCRIPT[this.scriptIdx++];
      if (s.kind === 'bocor') this.startLeak(s.q, ctx, s.text);
      else {
        pushEvent(this.events, ctx.time, 'info', s.text);
        this.cookPending = true;
        this.summon('masak', 'menuju kompor');
      }
    }

    // aktuator
    const o = outOf(ctx, this.fanId);
    this.fan = o ? Math.min(1, Math.abs(Number(o.rpm) || 0) / 180) : 0;
    this.alarm = buzzing(ctx, this.buzzId);
    this.ledOn = Number(outOf(ctx, this.ledId)?.b ?? 0) > 0.3;

    // fisika gas
    const vent = (this.windowOpen ? KITCHEN.ventOpen : KITCHEN.ventClosed) + KITCHEN.ventFan * this.fan;
    this.gas += (this.leak - vent * (this.gas - KITCHEN.base)) * dt;
    this.gas = Math.max(KITCHEN.base * 0.9, Math.min(20000, this.gas));
    this.sensed += (this.gas - this.sensed) * Math.min(1, dt / KITCHEN.sensorLag);
    this.peak = Math.max(this.peak, this.gas);
    const danger = this.isDanger();
    if (danger) this.dangerT += dt;
    if (danger && !this.wasDanger) pushEvent(this.events, ctx.time, 'bad', `Gas melewati ${KITCHEN.danger} ppm — dapur berbahaya, satu percikan bisa menyulut api.`);
    this.wasDanger = danger;

    // sirene & kipas
    if (this.alarm && !this.wasAlarm) {
      this.alarms++;
      if (this.leak > 0 || this.gas > 300) {
        if (!this.alarmedThisLeak) pushEvent(this.events, ctx.time, 'info', `Sirene berbunyi pada ${Math.round(this.sensed)} ppm.`);
        this.alarmedThisLeak = true;
      }
    }
    this.wasAlarm = this.alarm;
    if (this.fan > 0.15 && !this.wasFan) pushEvent(this.events, ctx.time, 'info', 'Kipas exhaust berputar membuang gas keluar.');
    else if (this.fan < 0.05 && this.wasFan) pushEvent(this.events, ctx.time, this.gas > 400 ? 'warn' : 'info', this.gas > 400 ? `Kipas exhaust berhenti padahal gas masih ${Math.round(this.gas)} ppm.` : 'Kipas exhaust berhenti — udara dapur bersih.');
    this.wasFan = this.fan > 0.15 ? true : this.fan < 0.05 ? false : this.wasFan;

    // alarm palsu: sirene meraung lama padahal udara bersih
    if (this.alarm && this.gas < 250 && this.leak === 0) {
      this.falseT += dt;
      if (this.falseT > 4 && !this.falseWarned) {
        this.falseWarned = true;
        pushEvent(this.events, ctx.time, 'warn', 'Sirene meraung padahal udara dapur bersih (alarm palsu).');
      }
    } else this.falseT = 0;

    // Ibu mendengar sirene / mencium bau
    if (this.leak > 0 && this.mom !== 'dapur') {
      if (this.alarm && this.heardAt < 0) this.heardAt = this.t;
      if (this.heardAt >= 0 && this.t - this.heardAt >= KITCHEN.react) this.summon('tutup', 'berlari ke dapur');
      else if (this.gas >= KITCHEN.smell) this.summon('tutup', 'mencium bau gas');
    }
    if (this.leak > 0 && this.mom === 'dapur' && (this.alarm || this.gas >= KITCHEN.smell) && this.fire <= 0) this.closeRegulator(ctx, this.alarm ? 'sirene' : 'bau');

    // gerak Ibu
    const walkStep = dt / KITCHEN.walk;
    if (this.mom === 'jalan') {
      const goal = this.errand ? 1 : 0;
      this.momPos += Math.sign(goal - this.momPos) * walkStep;
      if (goal === 1 && this.momPos >= 1) {
        this.momPos = 1;
        this.mom = 'dapur';
        const e = this.errand;
        this.errand = null;
        if (e === 'tutup' || (this.leak > 0 && this.alarm)) {
          this.closeRegulator(ctx, this.alarm ? 'sirene' : 'bau');
          this.momDoing = 'membuka jendela';
        } else if (e === 'masak') this.tryCook(ctx);
      } else if (goal === 0 && this.momPos <= 0) {
        this.momPos = 0;
        this.mom = 'tv';
        this.momDoing = 'menonton TV';
      }
    } else if (this.mom === 'dapur' && this.cookPending && this.fire <= 0) {
      this.tryCook(ctx);
    } else if (this.mom === 'dapur' && this.flame <= 0 && this.fire <= 0 && this.leak === 0 && this.gas < 400) {
      // urusan selesai: kembali ke ruang tengah
      this.idleT += dt;
      if (this.idleT > 4) {
        this.idleT = 0;
        this.mom = 'jalan';
        this.momDoing = 'kembali ke ruang tengah';
      }
    } else this.idleT = 0;

    // kompor & api
    if (this.flame > 0) {
      this.flame -= dt;
      if (this.flame <= 0) pushEvent(this.events, ctx.time, 'info', 'Masakan matang, kompor dimatikan.');
    }
    if (this.fire > 0) this.fire -= dt;

    // jendela ditutup lagi setelah udara bersih cukup lama
    if (this.windowOpen && this.leak === 0 && this.gas < 250 && this.mom !== 'dapur') {
      this.safeT += dt;
      if (this.safeT > 10) {
        this.windowOpen = false;
        pushEvent(this.events, ctx.time, 'ok', 'Udara dapur bersih kembali, jendela ditutup.');
      }
    }

    this.sense(ctx);
  }

  stats(): WorldStat[] {
    if (!this.mqId) return [{ label: 'Sensor', value: 'MQ-2 tidak ada di meja', tone: 'bad' }];
    const g = Math.round(this.gas);
    const where = this.mom === 'tv' ? 'ruang tengah' : this.mom === 'dapur' ? 'dapur' : 'berjalan';
    return [
      { label: 'Gas di dapur', value: `${g} ppm${this.leak > 0 ? ' · BOCOR' : ''}`, tone: this.isDanger() ? 'bad' : g > 450 ? 'warn' : 'ok' },
      { label: 'Terbaca MQ-2', value: `${Math.round(this.sensed)} ppm` },
      { label: 'Sirene', value: this.alarm ? 'BERBUNYI' : 'diam', tone: this.alarm ? 'warn' : undefined },
      { label: 'Kipas exhaust', value: this.fan > 0.05 ? `${Math.round(this.fan * 100)}%` : 'mati', tone: this.fan > 0.05 ? 'info' : undefined },
      { label: 'Jendela', value: this.windowOpen ? 'terbuka' : 'tertutup' },
      { label: 'Ibu', value: `${where} · ${this.momDoing}` },
      { label: 'Puncak gas', value: `${Math.round(this.peak)} ppm`, tone: this.peak >= KITCHEN.danger ? 'bad' : undefined },
      { label: 'Waktu berbahaya', value: `${this.dangerT.toFixed(1)} dtk`, tone: this.dangerT > 0 ? 'bad' : 'ok' },
      { label: 'Kebakaran', value: String(this.incidents), tone: this.incidents ? 'bad' : 'ok' },
    ];
  }

  actions(): WorldAction[] {
    return [
      { id: 'bocor', label: 'Bocorkan gas', active: this.leak > 0, title: 'Selang LPG bocor (ppm naik terus sampai regulator ditutup)' },
      { id: 'regulator', label: 'Tutup regulator', title: 'Hentikan kebocoran' },
      { id: 'jendela', label: this.windowOpen ? 'Tutup jendela' : 'Buka jendela', active: this.windowOpen, title: 'Ventilasi alami' },
      { id: 'kompor', label: 'Nyalakan kompor', title: 'Coba nyalakan kompor (berbahaya bila dapur penuh gas!)' },
    ];
  }

  act(id: string, ctx: WorldCtx) {
    if (id === 'bocor') {
      if (this.leak <= 0) this.startLeak(KITCHEN.leakManual, ctx, 'Gas LPG bocor dari selang!');
    } else if (id === 'regulator') {
      if (this.leak > 0) {
        this.leak = 0;
        pushEvent(this.events, ctx.time, 'info', 'Regulator ditutup, kebocoran berhenti.');
      }
    } else if (id === 'jendela') {
      this.windowOpen = !this.windowOpen;
      this.safeT = 0;
    } else if (id === 'kompor') {
      this.ignite(ctx, true);
    }
  }
}

export const DAPUR: WorldDef = {
  id: 'dapur-lpg',
  title: 'Dapur rumah',
  desc: 'Ibu menonton TV saat selang LPG di dapur bocor. Ia hanya datang bila mendengar sirene — dan pada jam memasak ia akan menyalakan kompor. Detektor harus berbunyi dan kipas exhaust membuang gas sebelum terlambat.',
  missions: ['detektor-gas-lpg'],
  fits: (parts) => parts.some((p) => p.type === 'mq2'),
  create: () => new DapurWorld(),
};

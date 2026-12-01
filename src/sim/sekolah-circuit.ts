// Perilaku rangkaian & keadaan fisika komponen paket sekolah: Pulse Sensor, pH, TDS, panel surya, RTC DS3231, sensor suara.
// Dipasang ke circuit.ts lewat SCHOOL_BEHAVIOR (perilaku pin) dan SchoolPhysics (keadaan + umpan balik aktuator).
import type { Circuit, Ctx } from './circuit';
import {
  AB_MIX, PH_DOWN_MMOL, PH_UP_MMOL, RTC_RESET_EPOCH, TITRANT_M, fmtLocalIso, irradiance, parseLocalIso, phToVolt, ppgFrac,
  recoveryBpm, sampleById, solarPoint, solutionPh, soundAmp, tdsToVolt, SOLAR,
} from './sekolah';

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
const clamp01 = (v: number) => clamp(v, 0, 1);
const needs = (x: Ctx, pins: string[]) => pins.filter((p) => !x.wired(p));

interface SchoolBehavior {
  outV?(pin: string, x: Ctx, avg: boolean): number | null;
  update?(x: Ctx, dt: number, o: Record<string, any>): void;
  check?(x: Ctx): string[];
}

/** modul bertenaga: VCC cukup & GND tersambung */
function vccOk(x: Ctx, min: number): number | null {
  const v = x.v('VCC');
  return v !== null && v >= min && x.ground('GND') ? v : null;
}

/** larutan bersama: sensor pH & TDS di meja dianggap tercelup di wadah yang sama */
interface SolState {
  key: string;
  /** basa kuat yang masuk dari pompa (mmol) */
  base: number;
  /** asam kuat dari pompa pH-down (mmol) */
  acid: number;
  /** stok nutrisi AB mix (mL) */
  nutr: number;
  /** volume larutan pH-up/down/titran dari pompa (mL) */
  addMl: number;
  /** titran NaOH 0,1 M dari pompa (mL) */
  titr: number;
  /** bacaan yang tertinggal (pengadukan & respons elektroda) */
  ph: number;
  tds: number;
  /** bacaan terakhir di pH (untuk Inspector) */
  truePh: number;
  trueTds: number;
}

export const SCHOOL_BEHAVIOR: Record<'pulse' | 'ph' | 'tds' | 'solar' | 'rtc' | 'mic', SchoolBehavior> = {
  pulse: {
    outV(pin, x) {
      if (pin !== 'SIG') return null;
      const vcc = vccOk(x, 3);
      if (vcc === null) return x.ground('GND') ? 0 : null;
      return vcc * x.c.school.pulseFrac(x.id);
    },
    update(x, _dt, o) {
      const on = x.c.powered && vccOk(x, 3) !== null;
      const st = x.c.school.pulseState(x.id);
      o.on = on ? 1 : 0;
      o.bpm = st.finger ? Math.round(st.bpm) : 0;
      o.beat = on && st.finger && st.phase % 1 < 0.16 ? 1 : 0;
    },
    check(x) {
      const miss = needs(x, ['SIG', 'VCC', 'GND']);
      return miss.length ? [`pin ${miss.join(', ')} belum tersambung`] : [];
    },
  },
  ph: {
    outV(pin, x) {
      if (pin !== 'PO') return null;
      const vcc = vccOk(x, 4.5);
      if (vcc === null) return x.ground('GND') ? 0 : null;
      const p = x.props;
      const sol = x.c.school.solution();
      const v = phToVolt(sol.ph, Number(p.temp ?? 25), Number(p.offset ?? 0)) + (Math.random() - 0.5) * 0.004;
      return clamp(v, 0, vcc);
    },
    update(x, _dt, o) {
      const on = x.c.powered && vccOk(x, 4.5) !== null;
      const sol = x.c.school.solution();
      o.on = on ? 1 : 0;
      o.ph = Math.round(sol.ph * 100) / 100;
      o.target = Math.round(sol.truePh * 100) / 100;
      o.ml = Math.round(x.c.school.titrantMl() * 100) / 100;
      o.v = Math.round(phToVolt(sol.ph, Number(x.props.temp ?? 25), Number(x.props.offset ?? 0)) * 1000) / 1000;
    },
    check(x) {
      const out: string[] = [];
      const miss = needs(x, ['VCC', 'GND', 'PO']);
      if (miss.length) out.push(`pin ${miss.join(', ')} belum tersambung`);
      if (x.wired('VCC') && !x.net('VCC').v5) out.push('V+ harus 5 V — penguat op-amp modul pH tidak bekerja benar di 3,3 V');
      return out;
    },
  },
  tds: {
    outV(pin, x) {
      if (pin !== 'A') return null;
      const vcc = vccOk(x, 3);
      if (vcc === null) return x.ground('GND') ? 0 : null;
      const sol = x.c.school.solution();
      return clamp(tdsToVolt(sol.tds, Number(x.props.temp ?? 25)) + (Math.random() - 0.5) * 0.003, 0, vcc);
    },
    update(x, _dt, o) {
      const on = x.c.powered && vccOk(x, 3) !== null;
      const sol = x.c.school.solution();
      o.on = on ? 1 : 0;
      o.tds = Math.round(sol.tds);
      o.v = Math.round(tdsToVolt(sol.tds, Number(x.props.temp ?? 25)) * 1000) / 1000;
    },
    check(x) {
      const miss = needs(x, ['VCC', 'GND', 'A']);
      return miss.length ? [`pin ${miss.join(', ')} belum tersambung`] : [];
    },
  },
  solar: {
    outV(pin, x) {
      if (pin !== 'P' && pin !== 'S') return null;
      if (!x.ground('GND')) return null;
      const pt = x.c.school.solarOf(x.id);
      return pin === 'P' ? pt.v : pt.v / SOLAR.divider;
    },
    update(x, _dt, o) {
      const pt = x.c.school.solarOf(x.id);
      o.v = Math.round(pt.v * 100) / 100;
      o.ma = Math.round(pt.i * 10000) / 10;
      o.mw = Math.round(pt.v * pt.i * 10000) / 10;
      o.irr = Math.round(pt.irr);
      o.voc = Math.round(pt.voc * 100) / 100;
      o.eff = pt.irr > 1 ? Math.round(((pt.v * pt.i) / (pt.irr * SOLAR.area)) * 1000) / 10 : 0;
    },
    check(x) {
      const out: string[] = [];
      if (!x.wired('GND')) out.push('kutub (−) belum tersambung ke GND papan — tegangan tidak bisa diukur');
      if (!x.wired('S') && !x.wired('P')) out.push('sambungkan pin S (sensor tegangan) ke pin analog papan');
      if (x.net('P').uno.length) out.push('V+ panel (hingga 7 V) tersambung langsung ke pin papan — bisa merusak pin. Ukur lewat pin S (÷5)');
      return out;
    },
  },
  rtc: {
    update(x, _dt, o) {
      const st = x.c.school.rtcState(x.id);
      const vcc = vccOk(x, 2.3);
      o.on = x.c.powered && vcc !== null ? 1 : 0;
      o.time = fmtLocalIso(st.t);
      o.osf = st.osf ? 1 : 0;
      o.bat = x.props.battery === false ? 0 : 1;
    },
    check(x) {
      const out: string[] = [];
      const [sdaPin, sclPin] = x.c.board.i2cPins;
      const isEsp = x.c.board.kind === 'esp32';
      const miss = needs(x, ['VCC', 'GND', 'SDA', 'SCL']);
      if (miss.length) out.push(`pin ${miss.join(', ')} belum tersambung`);
      if (x.wired('SDA') && !x.net('SDA').uno.includes(sdaPin)) out.push(isEsp ? 'SDA harus terhubung ke pin D21 (SDA)' : 'SDA harus terhubung ke pin A4 / SDA');
      if (x.wired('SCL') && !x.net('SCL').uno.includes(sclPin)) out.push(isEsp ? 'SCL harus terhubung ke pin D22 (SCL)' : 'SCL harus terhubung ke pin A5 / SCL');
      return out;
    },
  },
  mic: {
    outV(pin, x) {
      if (pin !== 'AO' && pin !== 'DO') return null;
      const vcc = vccOk(x, 3);
      if (vcc === null) return x.ground('GND') ? 0 : null;
      const db = x.c.school.micDb(x.id);
      if (pin === 'DO') return db >= Number(x.props.thr ?? 65) ? vcc : 0;
      // AO: sinyal bunyi di sekitar VCC/2; tiap analogRead() mencuplik titik acak pada gelombangnya
      const a = soundAmp(db, vcc);
      return clamp(vcc / 2 + a * Math.sin(Math.random() * Math.PI * 2), 0, vcc);
    },
    update(x, _dt, o) {
      const vcc = vccOk(x, 3);
      const on = x.c.powered && vcc !== null;
      const db = x.c.school.micDb(x.id);
      o.on = on ? 1 : 0;
      o.db = Math.round(db * 10) / 10;
      o.alarm = on && db >= Number(x.props.thr ?? 65) ? 1 : 0;
    },
    check(x) {
      const out: string[] = [];
      const miss = needs(x, ['VCC', 'GND']);
      if (miss.length) out.push(`pin ${miss.join(' dan ')} belum tersambung`);
      if (!x.wired('AO') && !x.wired('DO')) out.push('sambungkan AO (analog) atau DO (digital) ke papan');
      return out;
    },
  },
};

/** keadaan fisika komponen sekolah yang bertahan antar-frame (dan antar Start/Stop dalam satu sesi) */
export class SchoolPhysics {
  /** detik simulasi berjalan */
  t = 0;
  private pulse = new Map<string, { phase: number; bpm: number; mode: string; since: number; finger: boolean }>();
  /** started: osilator mulai menghitung saat modul pertama kali diberi daya di meja ini */
  private rtc = new Map<string, { t: number; osf: boolean; lastProp: string; started: boolean }>();
  private mic = new Map<string, { amb: number; clap: number; clapT: number }>();
  private sol: SolState | null = null;

  constructor(private c: Circuit) {}

  /** meja baru (misi lain): semua keadaan fisik kembali ke awal */
  reset() {
    this.pulse.clear();
    this.rtc.clear();
    this.mic.clear();
    this.sol = null;
  }

  /** hapus keadaan komponen yang sudah tidak ada di meja */
  prune(ids: Set<string>) {
    for (const m of [this.pulse, this.rtc, this.mic] as Map<string, unknown>[]) for (const id of [...m.keys()]) if (!ids.has(id)) m.delete(id);
  }

  private props(id: string) {
    return this.c.getProps(id);
  }

  // ── Pulse Sensor ──
  pulseState(id: string) {
    let s = this.pulse.get(id);
    if (!s) {
      s = { phase: 0.5, bpm: Number(this.props(id).bpm) || 72, mode: '', since: 0, finger: true };
      this.pulse.set(id, s);
    }
    return s;
  }

  pulseFrac(id: string): number {
    const s = this.pulseState(id);
    const noise = clamp01(Number(this.props(id).noise ?? 0.2));
    const wander = 0.012 * Math.sin(this.t * 2 * Math.PI * 0.23);
    const n = (Math.random() - 0.5) * (0.006 + 0.03 * noise);
    if (!s.finger) return 0.5 + wander * 0.4 + n * 2;
    return ppgFrac(s.phase) + wander + n;
  }

  // ── larutan (pH & TDS) ──
  /** komposisi larutan tempat sensor tercelup: sampel sensor pH pertama, atau sensor TDS */
  private sampleId(): string {
    const p = this.c.parts.find((q) => q.type === 'ph') ?? this.c.parts.find((q) => q.type === 'tds');
    return p ? String(this.props(p.id).sample ?? 'ledeng') : 'ledeng';
  }

  /** NaOH 0,1 M yang diteteskan lewat Inspector (mL) */
  private manualNaoh(): number {
    const p = this.c.parts.find((q) => q.type === 'ph');
    return p ? Math.max(0, Number(this.props(p.id).naoh) || 0) : 0;
  }

  /** total titran NaOH 0,1 M (tetes manual + pompa titran) dalam mL */
  titrantMl(): number {
    return this.manualNaoh() + (this.sol?.titr ?? 0);
  }

  private compute(s: SolState): { ph: number; tds: number } {
    const base = sampleById(s.key).make();
    const naoh = this.manualNaoh();
    const baseMmol = s.base + naoh * TITRANT_M;
    const addMl = s.addMl + s.nutr + naoh;
    const ph = solutionPh(base, baseMmol, addMl, s.acid + s.nutr * AB_MIX.strongPerMl, s.nutr * AB_MIX.weak2PerMl);
    const mg = base.tdsMg + s.nutr * AB_MIX.mgPerMl + baseMmol * 40 + s.acid * 49;
    const tds = (mg / (base.vol + addMl)) * 1000;
    return { ph, tds };
  }

  solution(): SolState {
    const key = this.sampleId();
    let s = this.sol;
    if (!s || s.key !== key) {
      const prev = s;
      s = { key, base: 0, acid: 0, nutr: 0, addMl: 0, titr: 0, ph: 7, tds: 0, truePh: 7, trueTds: 0 };
      const r = this.compute(s);
      s.truePh = r.ph;
      s.trueTds = r.tds;
      // probe dipindah ke larutan lain: bacaan bergeser perlahan dari nilai lama
      s.ph = prev ? prev.ph : r.ph;
      s.tds = prev ? prev.tds : r.tds;
      this.sol = s;
    }
    return s;
  }

  /** kembalikan larutan ke keadaan awal sampel (tombol "Ganti larutan" di Inspector) */
  resetSolution() {
    this.sol = null;
  }

  // ── panel surya ──
  solarOf(id: string): { v: number; i: number; irr: number; voc: number } {
    const p = this.props(id);
    const irr = irradiance(this.c.env().light, Number(p.tilt) || 0);
    const pt = solarPoint(irr, Number(p.load) || 47);
    return { v: pt.v, i: pt.i, irr, voc: pt.voc };
  }

  // ── RTC DS3231 ──
  rtcState(id: string) {
    const prop = String(this.props(id).time ?? '');
    let s = this.rtc.get(id);
    if (!s || s.lastProp !== prop) {
      const t = parseLocalIso(prop);
      s = { t: t ?? RTC_RESET_EPOCH, osf: t === null, lastProp: prop, started: s?.started ?? false };
      this.rtc.set(id, s);
    }
    return s;
  }

  /** atur ulang jam dari prop `time` walau nilainya sama (tombol "Terapkan" di Inspector) */
  rtcReload(id: string) {
    const s = this.rtc.get(id);
    if (s) s.lastProp = '\u0000';
  }

  /** RTC bertenaga yang tersambung benar ke bus I²C papan */
  private rtcOnBus(): Ctx | null {
    if (!this.c.powered) return null;
    const [sda, scl] = this.c.board.i2cPins;
    for (const p of this.c.parts) {
      if (p.type !== 'rtc') continue;
      const x = this.c.ctxOf(p.id);
      if (!x || vccOk(x, 2.3) === null) continue;
      if (x.net('SDA').uno.includes(sda) && x.net('SCL').uno.includes(scl)) return x;
    }
    return null;
  }

  rtcGet(): { epoch: number; lostPower: boolean; tempC: number } | null {
    const x = this.rtcOnBus();
    if (!x) return null;
    const s = this.rtcState(x.id);
    // sensor suhu internal DS3231: resolusi 0,25 °C, sedikit lebih hangat dari udara (pemanasan sendiri)
    const tempC = Math.round(((Number(x.props.temp) || 25) + 0.6) * 4) / 4;
    return { epoch: Math.floor(s.t), lostPower: s.osf, tempC };
  }

  rtcSet(epoch: number): boolean {
    const x = this.rtcOnBus();
    if (!x) return false;
    const s = this.rtcState(x.id);
    s.t = Math.floor(epoch) + (s.t % 1);
    s.osf = false;
    return true;
  }

  i2c(): { addr: number; type: string; id: string }[] {
    const out: { addr: number; type: string; id: string }[] = [];
    const [sda, scl] = this.c.board.i2cPins;
    for (const p of this.c.parts) {
      if (p.type !== 'rtc') continue;
      const x = this.c.ctxOf(p.id);
      if (!x || vccOk(x, 2.3) === null) continue;
      if (!x.net('SDA').uno.includes(sda) || !x.net('SCL').uno.includes(scl)) continue;
      out.push({ addr: 0x57, type: 'at24c32', id: p.id }, { addr: 0x68, type: 'rtc', id: p.id });
    }
    return out;
  }

  // ── sensor suara ──
  private micState(id: string) {
    let s = this.mic.get(id);
    if (!s) {
      s = { amb: 0, clap: Number(this.props(id).clap) || 0, clapT: 99 };
      this.mic.set(id, s);
    }
    return s;
  }

  /** tingkat bunyi saat ini (dB SPL): kebisingan ruang yang berfluktuasi + tepukan tangan */
  micDb(id: string): number {
    const s = this.micState(id);
    const base = clamp(Number(this.props(id).db ?? 45), 30, 110);
    const clap = 100 - 72 * s.clapT; // amplitudo meluruh eksponensial (τ ≈ 0,12 dtk) = turun linear dalam dB
    return Math.max(base + s.amb, clap);
  }

  /** maju satu langkah waktu: denyut, RTC, larutan (pompa dosis), kebisingan */
  step(dt: number, out: Record<string, Record<string, any>>) {
    if (dt <= 0) return;
    this.t += dt;
    const c = this.c;
    for (const p of c.parts) {
      const props = this.props(p.id);
      if (p.type === 'pulse') {
        const s = this.pulseState(p.id);
        const mode = String(props.mode ?? 'istirahat');
        if (mode !== s.mode) {
          s.mode = mode;
          s.since = 0;
        }
        s.since += dt;
        const rest = clamp(Number(props.bpm) || 72, 40, 200);
        s.finger = mode !== 'lepas';
        const target = mode === 'olahraga' ? recoveryBpm(rest, Math.max(rest, Number(props.peak) || 140), s.since) : rest;
        // aritmia sinus pernapasan: denyut sedikit naik-turun mengikuti napas (±3 %)
        s.bpm = target * (1 + 0.03 * Math.sin(this.t * 2 * Math.PI * 0.25));
        s.phase += (s.bpm / 60) * dt;
        if (s.phase > 1e6) s.phase %= 1;
      } else if (p.type === 'rtc') {
        const s = this.rtcState(p.id);
        const x = c.ctxOf(p.id);
        const vcc = c.powered && x ? vccOk(x, 2.3) : null;
        if (vcc !== null) s.started = true;
        // jam yang baru diatur menunggu daya pertama; setelah itu baterai menjaganya tetap berjalan
        if (vcc !== null || (s.started && props.battery !== false)) s.t += dt;
        else if (s.started) {
          // tanpa baterai & tanpa daya: isi register hilang, bendera OSF (lostPower) menyala
          s.t = RTC_RESET_EPOCH;
          s.osf = true;
        }
      } else if (p.type === 'mic') {
        const s = this.micState(p.id);
        const clap = Number(props.clap) || 0;
        if (clap !== s.clap) {
          s.clap = clap;
          s.clapT = 0;
        } else s.clapT += dt;
        // obrolan kelas: kebisingan bergeser acak pelan (±4 dB)
        s.amb = clamp(s.amb + (Math.random() - 0.5) * 6 * dt - s.amb * 0.8 * dt, -4, 4);
      }
    }

    // pompa dosis mengubah isi wadah (nutrisi, pH-up, pH-down, titran NaOH)
    if (c.parts.some((p) => p.type === 'ph' || p.type === 'tds')) {
      const s = this.solution();
      for (const p of c.parts) {
        if (p.type !== 'pump' || !c.powered || out[p.id]?.on !== 1) continue;
        const props = this.props(p.id);
        const dose = String(props.dose ?? '');
        const flow = Math.max(0, Number(props.flow) || (dose === 'basa' ? 0.25 : 1));
        const ml = flow * dt;
        if (dose === 'nutrisi') {
          s.nutr += ml;
        } else if (dose === 'phup') {
          s.base += PH_UP_MMOL * ml;
          s.addMl += ml;
        } else if (dose === 'phdown') {
          s.acid += PH_DOWN_MMOL * ml;
          s.addMl += ml;
        } else if (dose === 'basa') {
          s.base += TITRANT_M * ml;
          s.addMl += ml;
          s.titr += ml;
        }
      }
      const r = this.compute(s);
      s.truePh = r.ph;
      s.trueTds = r.tds;
      // pengadukan + respons elektroda: bak besar lambat (τ 4 dtk), gelas kimia berpengaduk cepat (τ 1 dtk)
      const vol = sampleById(s.key).make().vol;
      const k = Math.min(1, dt / (vol > 1000 ? 4 : 1));
      s.ph += (r.ph - s.ph) * k;
      s.tds += (r.tds - s.tds) * k;
    }
  }
}

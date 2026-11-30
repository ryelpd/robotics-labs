// Dunia "Persimpangan jalan" (misi 02 Lampu lalu lintas & 35 Penyeberangan ramah tunanetra).
// Satuan logika: cm (skala diorama ±1:50). Jalan dua lajur sepanjang sumbu x, zebra cross di x = 0,
// pejalan kaki menyeberang sepanjang sumbu z. Lalu lintas lajur kiri (seperti di Indonesia):
// mobil ke +x memakai lajur z < 0, mobil ke −x memakai lajur z > 0.
// Lampu mobil dibaca dari LED rangkaian (merah/kuning/hijau); lampu pejalan kaki, tombol dan buzzer
// hanya ada di misi 35 — pejalan kaki muncul bila lampu hijau pejalan kaki tersedia.
import {
  pushEvent,
  type WorldAction,
  type WorldCtx,
  type WorldDef,
  type WorldEvent,
  type WorldLogic,
  type WorldPart,
  type WorldStat,
} from '../world';

export const STREET = {
  /** setengah lebar badan jalan (|z| tepi trotoar) */
  roadHalf: 6,
  /** posisi tengah lajur (|z|) */
  laneZ: 3,
  /** tepi luar trotoar (|z|) */
  walkOuter: 13,
  /** setengah lebar zebra cross (|x|) */
  zebraHalf: 3.5,
  /** garis berhenti: posisi bemper depan (koordinat s = x × arah) */
  stopS: -7,
  carLen: 8,
  carW: 4.2,
  /** jarak antar-bemper saat antre */
  minGap: 2.5,
  /** kecepatan jelajah (cm/dtk) */
  vMax: 14,
  /** kecepatan hati-hati saat lampu mati */
  vCaution: 6,
  accel: 12,
  /** perlambatan nyaman & darurat (cm/dtk²) */
  bComf: 14,
  bHard: 45,
  /** pada lampu kuning pengemudi berhenti bila cukup dengan perlambatan ini */
  bYellow: 20,
  spawnS: -150,
  despawnS: 150,
  /** pejalan kaki menunggu di bibir trotoar (|z|) */
  curbZ: 6.4,
  /** jalur jalan kaki di tengah trotoar (|z|) */
  walkZ: 9.5,
  /** pejalan kaki muncul / hilang di |x| ini */
  pedFarX: 30,
  pedSpeed: 3.3,
  blindSpeed: 3.0,
  /** tiang lampu: (−x, −z) untuk mobil ke +x, (+x, +z) untuk mobil ke −x */
  poleX: 5.2,
  poleZ: 7.4,
  /** nada tik "boleh menyeberang" minimal (Hz) */
  fastTickHz: 1200,
  maxPeds: 10,
};

/** kepadatan lalu lintas: selang kedatangan mobil per lajur (detik) */
export const DENSITY = [
  { id: 'sepi', label: 'Sepi', min: 4.5, max: 8 },
  { id: 'ramai', label: 'Ramai', min: 1.8, max: 3.2 },
];

export type CarPhase = 'MERAH' | 'KUNING' | 'HIJAU' | 'MATI';

export interface StreetCar {
  id: number;
  /** +1 bergerak ke +x (lajur z < 0), −1 ke −x (lajur z > 0) */
  dir: 1 | -1;
  /** posisi tengah mobil sepanjang arah gerak (x = s × dir) */
  s: number;
  v: number;
  color: number;
  /** sudah memutuskan terus melaju (kuning terlambat / sudah lewat garis) */
  commit: boolean;
  /** keputusan pada kuning kali ini: 'stop' | 'go' | null */
  yellow: 'stop' | 'go' | null;
  passed: boolean;
  entered: boolean;
  /** detik berhenti/antre sebelum lewat */
  waited: number;
  react: number;
  brake: boolean;
}

export type PedState = 'datang' | 'tunggu' | 'seberang' | 'pergi';

export interface Pedestrian {
  id: number;
  /** sisi asal: +1 trotoar z > 0, −1 trotoar z < 0 */
  side: 1 | -1;
  x: number;
  z: number;
  /** arah hadap (rad, sumbu y; 0 = menghadap +z) */
  yaw: number;
  state: PedState;
  blind: boolean;
  speed: number;
  waitX: number;
  /** ke mana pergi setelah menyeberang (±1 sumbu x) */
  exitDir: 1 | -1;
  arriveT: number;
  lastPress: number;
  ready: number;
  /** jarak tempuh (fase ayunan kaki) */
  walk: number;
  moving: boolean;
  /** sedang menekan tombol (detik tersisa) */
  pressing: number;
  warned: boolean;
}

export interface StreetParts {
  red?: string;
  yellow?: string;
  green?: string;
  pedRed?: string;
  pedGreen?: string;
  button?: string;
  buzzer?: string;
}

const COLOR_WORDS: [RegExp, 'red' | 'yellow' | 'green'][] = [
  [/merah|red/i, 'red'],
  [/kuning|yellow|amber/i, 'yellow'],
  [/hijau|green/i, 'green'],
];

function ledColor(p: WorldPart): 'red' | 'yellow' | 'green' | null {
  const c = String(p.props?.color ?? '');
  if (c === 'red' || c === 'yellow' || c === 'green') return c;
  for (const [re, col] of COLOR_WORDS) if (re.test(p.id)) return col;
  return null;
}

/** kenali LED lampu mobil & pejalan kaki (dari id, lalu warna), tombol, dan buzzer */
export function findStreetParts(parts: WorldPart[]): StreetParts {
  const out: StreetParts = {};
  for (const p of parts) {
    if (p.type !== 'led') continue;
    const col = ledColor(p);
    if (!col) continue;
    const ped = !/mobil|kendaraan|car/i.test(p.id) && /jalan|pejalan|orang|ped|walk|seberang/i.test(p.id);
    if (ped) {
      if (col === 'red' && !out.pedRed) out.pedRed = p.id;
      else if (col === 'green' && !out.pedGreen) out.pedGreen = p.id;
    } else if (!out[col]) out[col] = p.id;
  }
  out.button = (parts.find((p) => p.type === 'button' && p.id === 'tombol') ?? parts.find((p) => p.type === 'button'))?.id;
  out.buzzer = (parts.find((p) => p.type === 'buzzer' && p.id === 'buzzer') ?? parts.find((p) => p.type === 'buzzer'))?.id;
  return out;
}

/** penghitung waktu kondisi: menyala sekali per episode setelah kondisi bertahan `delay` detik */
class Watch {
  t = 0;
  fired = false;
  private off = 0;
  update(cond: boolean, dt: number, delay: number): boolean {
    if (cond) {
      this.off = 0;
      this.t += dt;
      if (!this.fired && this.t >= delay) {
        this.fired = true;
        return true;
      }
    } else {
      this.t = 0;
      this.off += dt;
      // episode baru setelah kondisi benar-benar hilang sebentar
      if (this.off > 0.5) this.fired = false;
    }
    return false;
  }
  reset() {
    this.t = 0;
    this.off = 0;
    this.fired = false;
  }
}

/** pseudo-acak berbenih (mulberry32) — dunia tetap deterministik */
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const lit = (v: number) => v > 0.5;

export class PersimpanganWorld implements WorldLogic {
  readonly events: WorldEvent[] = [];
  cars: StreetCar[] = [];
  peds: Pedestrian[] = [];
  /** kecerahan lampu terakhir (0..1) untuk tampilan */
  lamp = { r: 0, y: 0, g: 0, pr: 0, pg: 0 };
  buzzHz = 0;
  buzzVol = 0;
  phase: CarPhase = 'MATI';
  /** komponen yang dikenali; hasPed = ada lampu pejalan kaki (misi 35) */
  ids: StreetParts = {};
  hasPed = false;
  /** tombol penyeberangan sedang ditekan (detik tersisa) */
  btnT = 0;
  dense = 0;
  blindOn = true;
  carsPassed = 0;
  pedsCrossed = 0;
  blindCrossed = 0;
  incidents = 0;
  warnings = 0;

  private rand = rng(35);
  private t = 0;
  private seq = 1;
  private pedSeq = 0;
  private nextCar = [1.2, 3];
  private nextPed = 1.5;
  private btnCool = 0;
  private pgOnSince = -99;
  private pgLastFall = -99;
  private pgWas = false;
  private greenStart = -99;
  private greenOpen = false;
  private greenHeard = false;
  private lastFast = -99;
  private carWaitSum = 0;
  private carWaitN = 0;
  private pedWaitSum = 0;
  private pedWaitN = 0;
  private wConflict = new Watch();
  private wGreenOnPed = new Watch();
  private wDark = new Watch();
  private wDouble = new Watch();
  private redRunWarned = false;

  reset(ctx: WorldCtx) {
    this.events.length = 0;
    this.cars = [];
    this.peds = [];
    this.carsPassed = 0;
    this.pedsCrossed = 0;
    this.blindCrossed = 0;
    this.incidents = 0;
    this.warnings = 0;
    this.rand = rng(35);
    this.t = 0;
    this.seq = 1;
    this.pedSeq = 0;
    this.nextCar = [1.2, 3];
    this.nextPed = 1.5;
    this.btnT = 0;
    this.btnCool = 0;
    this.pgOnSince = -99;
    this.pgLastFall = -99;
    this.pgWas = false;
    this.greenStart = -99;
    this.greenOpen = false;
    this.greenHeard = false;
    this.lastFast = -99;
    this.carWaitSum = this.carWaitN = 0;
    this.pedWaitSum = this.pedWaitN = 0;
    this.wConflict.reset();
    this.wGreenOnPed.reset();
    this.wDark.reset();
    this.wDouble.reset();
    this.redRunWarned = false;
    this.identify(ctx);
    if (this.ids.button) ctx.clearSensor(this.ids.button);
  }

  private identify(ctx: WorldCtx) {
    this.ids = findStreetParts(ctx.parts);
    this.hasPed = !!this.ids.pedGreen;
  }

  private bad(text: string) {
    this.incidents++;
    pushEvent(this.events, this.t, 'bad', text);
  }

  private warn(text: string) {
    this.warnings++;
    pushEvent(this.events, this.t, 'warn', text);
  }

  /** lampu hijau pejalan kaki menyala tetap (bukan berkedip) — boleh mulai menyeberang */
  pedGo(): boolean {
    return this.pgWas && this.t - this.pgOnSince >= 0.3 && this.t - this.pgLastFall >= 0.8;
  }

  /** lampu hijau pejalan kaki sedang berkedip */
  pedBlink(): boolean {
    return this.t - this.pgLastFall < 0.8;
  }

  /** bunyi tik cepat (nada tinggi) terdengar baru-baru ini */
  fastTicking(): boolean {
    return this.t - this.lastFast < 0.6;
  }

  /** ada pejalan kaki di badan jalan (zebra) */
  pedOnRoad(): boolean {
    for (const p of this.peds) if (p.state === 'seberang' && Math.abs(p.z) < STREET.roadHalf + 0.2) return true;
    return false;
  }

  queue(): number {
    let n = 0;
    for (const c of this.cars) if (!c.passed && c.v < 1 && c.s + STREET.carLen / 2 > STREET.stopS - 70) n++;
    return n;
  }

  spawnPed(side?: 1 | -1): boolean {
    if (!this.hasPed || this.peds.length >= STREET.maxPeds) return false;
    this.pedSeq++;
    const sd: 1 | -1 = side ?? (this.rand() < 0.5 ? 1 : -1);
    const blind = this.blindOn && this.pedSeq % 3 === 2;
    const from: 1 | -1 = this.rand() < 0.5 ? 1 : -1;
    // tunanetra berdiri tepat di tiang tombol (ubin pemandu); lainnya menyebar di bibir trotoar
    const waiting = this.peds.filter((p) => p.side === sd && (p.state === 'tunggu' || p.state === 'datang')).length;
    const waitX = blind ? sd * 3 : sd * (0.3 + ((waiting * 0.9 + this.rand() * 0.8) % 2.3));
    this.peds.push({
      id: this.seq++,
      side: sd,
      x: from * STREET.pedFarX,
      z: sd * STREET.walkZ,
      yaw: 0,
      state: 'datang',
      blind,
      speed: blind ? STREET.blindSpeed : STREET.pedSpeed + this.rand() * 0.5,
      waitX,
      exitDir: this.rand() < 0.5 ? 1 : -1,
      arriveT: 0,
      lastPress: -99,
      ready: 0,
      walk: 0,
      moving: true,
      pressing: 0,
      warned: false,
    });
    return true;
  }

  step(dt: number, ctx: WorldCtx) {
    this.t += dt;
    const t = this.t;
    if (!this.ids.red && !this.ids.green) this.identify(ctx);
    const ids = this.ids;
    const b = (id?: string) => (id ? Number(ctx.out[id]?.b ?? 0) : 0);
    const L = this.lamp;
    L.r = b(ids.red);
    L.y = b(ids.yellow);
    L.g = b(ids.green);
    L.pr = b(ids.pedRed);
    L.pg = b(ids.pedGreen);
    const bz = ids.buzzer ? ctx.out[ids.buzzer] : undefined;
    this.buzzVol = Number(bz?.vol ?? 0);
    this.buzzHz = Number(bz?.hz ?? 0);
    if (this.buzzVol > 0 && this.buzzHz >= STREET.fastTickHz) this.lastFast = t;

    const R = lit(L.r);
    const Y = lit(L.y);
    const G = lit(L.g);
    const PG = lit(L.pg);
    // merah (termasuk merah+kuning "bersiap") selalu berarti berhenti
    this.phase = R ? 'MERAH' : Y ? 'KUNING' : G ? 'HIJAU' : 'MATI';

    // lampu hijau pejalan kaki: kapan mulai menyala, kapan terakhir padam (untuk mengenali kedipan)
    if (PG && !this.pgWas) {
      // nyala setelah padam lama = fase hijau baru (bukan kedipan)
      if (t - this.pgLastFall >= 0.8) {
        this.greenStart = t;
        this.greenOpen = true;
        this.greenHeard = false;
      }
      this.pgOnSince = t;
    }
    if (!PG && this.pgWas) this.pgLastFall = t;
    this.pgWas = PG;
    if (this.greenOpen && this.fastTicking()) this.greenHeard = true;
    if (this.greenOpen && !PG && t - this.pgLastFall >= 0.8) {
      // fase hijau pejalan selesai: tunanetra yang menunggu sepanjang fase tanpa mendengar tik cepat
      this.greenOpen = false;
      if (!this.greenHeard) {
        for (const p of this.peds) {
          if (!p.blind || p.warned || p.state !== 'tunggu' || p.arriveT > this.greenStart) continue;
          p.warned = true;
          this.warn('Pejalan tunanetra tidak berani menyeberang: tidak terdengar bunyi tik cepat dari buzzer.');
          break;
        }
      }
    }

    // ── pemeriksaan keselamatan ──
    if (this.wConflict.update(PG && (G || Y), dt, 0.15)) {
      this.bad(`Konflik lampu! Pejalan kaki hijau bersamaan dengan lampu mobil ${G ? 'hijau' : 'kuning'}.`);
    }
    if (this.wGreenOnPed.update(G && !PG && this.pedOnRoad(), dt, 0.15)) {
      this.bad('Lampu mobil sudah hijau padahal masih ada pejalan kaki di zebra!');
    }
    if (this.wDark.update(ctx.powered && !R && !Y && !G, dt, 1.5)) {
      this.warn('Tidak ada lampu mobil yang menyala — pengemudi bingung dan melaju pelan-pelan.');
    }
    // merah + kuning bersamaan = fase "bersiap" yang sah; hijau bersama lampu lain membingungkan
    if (this.wDouble.update(ctx.powered && G && (R || Y), dt, 0.3)) {
      this.warn(`Dua lampu mobil menyala bersamaan (hijau + ${R ? 'merah' : 'kuning'}) — pengemudi bingung!`);
    }
    if (G || this.phase === 'MATI') this.redRunWarned = false;

    this.stepCars(dt);
    if (this.hasPed) this.stepPeds(dt, ctx);
  }

  private stepCars(dt: number) {
    const C = STREET;
    const half = C.carLen / 2;
    for (let lane = 0; lane < 2; lane++) {
      this.nextCar[lane] -= dt;
      if (this.nextCar[lane] <= 0) {
        const dir: 1 | -1 = lane === 0 ? 1 : -1;
        let free = true;
        for (const c of this.cars) if (c.dir === dir && c.s - half < C.spawnS + C.carLen + C.minGap + 2) free = false;
        if (free) {
          this.cars.push({
            id: this.seq++, dir, s: C.spawnS, v: C.vMax * 0.8, color: Math.floor(this.rand() * 7),
            commit: false, yellow: null, passed: false, entered: false, waited: 0, react: 0, brake: false,
          });
          const d = DENSITY[this.dense];
          this.nextCar[lane] = d.min + this.rand() * (d.max - d.min);
        } else {
          this.nextCar[lane] = 0.5;
        }
      }
    }

    const onRoad = this.pedOnRoad();
    const phase = this.phase;
    const vmax = phase === 'MATI' ? C.vCaution : C.vMax;
    for (const c of this.cars) {
      const sf = c.s + half;
      let d = Infinity; // ruang bebas di depan untuk kecepatan
      let hard = Infinity; // bemper depan tidak boleh melewati ini
      // mobil di depan pada lajur sama: jaga jarak (ruang + jarak henti mobil depan)
      let lead: StreetCar | null = null;
      for (const o of this.cars) {
        if (o === c || o.dir !== c.dir || o.s <= c.s) continue;
        if (!lead || o.s < lead.s) lead = o;
      }
      if (lead) {
        const rear = lead.s - half;
        d = Math.min(d, rear - C.minGap - sf + (lead.v * lead.v) / (2 * C.bComf));
        hard = Math.min(hard, rear - 0.6);
      }
      // lampu lalu lintas (hanya sebelum garis berhenti)
      // keputusan kuning berlaku sampai lampu hijau/mati berikutnya
      if (phase === 'HIJAU' || phase === 'MATI') c.yellow = null;
      if (!c.commit && sf <= C.stopS + 0.05) {
        const dist = C.stopS - sf;
        const canStop = dist >= (c.v * c.v) / (2 * C.bHard) - 0.3;
        let stop = false;
        if (phase === 'MERAH') {
          if (c.yellow === 'go') c.commit = true;
          else if (!canStop) {
            // lampu langsung merah tanpa kuning: mobil tidak mungkin berhenti
            c.commit = true;
            if (!this.redRunWarned) {
              this.redRunWarned = true;
              this.warn('Lampu langsung merah tanpa kuning — mobil tidak sempat berhenti dan terpaksa menerobos!');
            }
          } else stop = true;
        } else if (phase === 'KUNING') {
          if (!c.yellow) c.yellow = c.v < 1 || dist >= (c.v * c.v) / (2 * C.bYellow) - 0.2 ? 'stop' : 'go';
          if (c.yellow === 'go') c.commit = true;
          else stop = true;
        }
        if (stop) {
          d = Math.min(d, dist);
          hard = Math.min(hard, C.stopS);
        }
      }
      if (sf > C.stopS + 0.05) c.commit = true;
      // pejalan kaki di zebra: beri jalan bila masih sempat berhenti
      const zebraIn = -C.zebraHalf - 0.6;
      if (onRoad && sf < -C.zebraHalf) {
        const dz = zebraIn - sf;
        if (dz >= 0 && (c.v * c.v) / (2 * Math.max(dz, 0.01)) <= C.bHard) {
          d = Math.min(d, dz);
          hard = Math.min(hard, zebraIn);
        }
      }

      // kecepatan
      const v0 = c.v;
      const vt = Math.min(vmax, Math.sqrt(2 * C.bComf * Math.max(0, d)));
      const areq = d < Infinity ? (c.v * c.v) / (2 * Math.max(d, 0.01)) : 0;
      if (areq > C.bComf) c.v = Math.max(0, c.v - Math.min(C.bHard, areq * 1.05) * dt);
      else if (c.v < vt) c.v = Math.min(vt, c.v + C.accel * dt);
      else c.v = Math.max(vt, c.v - C.bComf * dt);
      // waktu reaksi saat mulai jalan dari diam
      if (v0 < 0.05 && c.v > 0) {
        c.react += dt;
        if (c.react < 0.35) c.v = 0;
      } else if (c.v > 0.5) c.react = 0;
      let move = c.v * dt;
      const lim = Math.max(sf, hard);
      if (sf + move > lim) {
        // sampai di batas (garis/antrean): berhenti tepat di sana
        move = Math.max(0, lim - sf);
        c.v = 0;
      }
      c.brake = c.v < v0 - 0.01 || (c.v < 0.2 && d < 4);
      if (!c.passed && c.v < 1 && c.s > C.spawnS + 5) c.waited += dt;
      c.s += move;
      const nf = c.s + half;
      if (!c.entered && sf < -C.zebraHalf && nf >= -C.zebraHalf) {
        c.entered = true;
        if (this.pedOnRoad()) this.bad('Mobil masuk zebra cross saat ada pejalan kaki menyeberang!');
      }
      if (!c.passed && c.s - half > C.zebraHalf) {
        c.passed = true;
        this.carsPassed++;
        this.carWaitSum += c.waited;
        this.carWaitN++;
      }
    }
    this.cars = this.cars.filter((c) => c.s < C.despawnS);
  }

  private stepPeds(dt: number, ctx: WorldCtx) {
    const C = STREET;
    const t = this.t;
    if (ctx.powered) {
      this.nextPed -= dt;
      if (this.nextPed <= 0) {
        this.spawnPed();
        this.nextPed = 11 + this.rand() * 8;
      }
    }
    const go = this.pedGo();
    const fast = this.fastTicking();
    let wantPress = false;
    for (const p of this.peds) {
      p.pressing = Math.max(0, p.pressing - dt);
      let tx = p.x;
      let tz = p.z;
      if (p.state === 'datang') {
        if (Math.abs(p.x - p.waitX) > 0.05) {
          tx = p.waitX;
          tz = p.side * C.walkZ;
        } else tz = p.side * C.curbZ;
        if (Math.abs(p.x - p.waitX) <= 0.05 && Math.abs(p.z - p.side * C.curbZ) <= 0.05) {
          p.state = 'tunggu';
          p.arriveT = t;
          p.yaw = p.side > 0 ? Math.PI : 0;
        }
      } else if (p.state === 'tunggu') {
        // tekan tombol saat tiba (dan ulangi bila lama belum hijau)
        if (!go && t - p.lastPress > 12) {
          wantPress = true;
          // ikut terhitung menekan bila tombol sedang ditekan orang lain; tunggu jeda antar-tekanan
          if (this.btnT > 0 || this.btnCool <= 0) {
            p.lastPress = t;
            p.pressing = 0.4;
          }
        }
        const cue = go && (!p.blind || fast);
        if (cue) {
          p.ready += dt;
          if (p.ready >= (p.blind ? 0.3 : 0.5)) {
            p.state = 'seberang';
            this.pedWaitSum += t - p.arriveT;
            this.pedWaitN++;
          }
        } else p.ready = 0;
      } else if (p.state === 'seberang') {
        tz = -p.side * C.curbZ;
        if (Math.abs(p.z - tz) <= 0.05) {
          p.state = 'pergi';
          this.pedsCrossed++;
          if (p.blind) {
            this.blindCrossed++;
            pushEvent(this.events, t, 'ok', 'Pejalan tunanetra menyeberang dengan selamat, dipandu bunyi tik.');
          } else if (this.pedsCrossed === 1) {
            pushEvent(this.events, t, 'ok', 'Pejalan kaki pertama menyeberang dengan selamat.');
          }
        }
      } else {
        if (Math.abs(p.z + p.side * C.walkZ) > 0.05) tz = -p.side * C.walkZ;
        else tx = p.exitDir * (C.pedFarX + 2);
      }
      // langkah menuju titik sasaran
      const dx = tx - p.x;
      const dz = tz - p.z;
      const dist = Math.hypot(dx, dz);
      p.moving = dist > 0.01 && p.state !== 'tunggu';
      if (p.moving) {
        const m = Math.min(dist, p.speed * dt);
        p.x += (dx / dist) * m;
        p.z += (dz / dist) * m;
        p.walk += m;
        p.yaw = Math.atan2(dx, dz);
      }
    }
    this.peds = this.peds.filter((p) => !(p.state === 'pergi' && Math.abs(p.x) > C.pedFarX));

    // tombol: tekan ±0,3 dtk lalu lepas (tepi naik terbaca sketsa), jeda sebelum tekanan berikutnya
    const btn = this.ids.button;
    if (this.btnT > 0) {
      this.btnT -= dt;
      if (this.btnT <= 0) {
        this.btnT = 0;
        this.btnCool = 0.4;
        if (btn) ctx.clearSensor(btn);
      }
    } else {
      this.btnCool = Math.max(0, this.btnCool - dt);
      if (wantPress && this.btnCool <= 0 && btn) {
        this.btnT = 0.3;
        ctx.setSensor(btn, { pressed: true });
      }
    }
  }

  stats(): WorldStat[] {
    const tone = this.phase === 'MERAH' ? 'bad' : this.phase === 'KUNING' ? 'warn' : this.phase === 'HIJAU' ? 'ok' : 'info';
    const out: WorldStat[] = [{ label: 'Lampu mobil', value: this.phase, tone }];
    if (this.hasPed) {
      const pg = lit(this.lamp.pg);
      const pr = lit(this.lamp.pr);
      const blink = this.pedBlink() && !pr;
      out.push({ label: 'Lampu pejalan', value: blink ? 'BERKEDIP' : pg ? 'HIJAU' : pr ? 'MERAH' : 'MATI', tone: blink ? 'warn' : pg ? 'ok' : 'info' });
    }
    out.push({ label: 'Mobil lewat', value: String(this.carsPassed) });
    if (this.hasPed) {
      out.push({ label: 'Penyeberang', value: this.blindCrossed ? `${this.pedsCrossed} (${this.blindCrossed} tunanetra)` : String(this.pedsCrossed) });
      out.push({ label: 'Rata-rata tunggu', value: this.pedWaitN ? `${(this.pedWaitSum / this.pedWaitN).toFixed(1)} dtk` : '—' });
    } else {
      out.push({ label: 'Rata-rata tunggu', value: this.carWaitN ? `${(this.carWaitSum / this.carWaitN).toFixed(1)} dtk` : '—' });
    }
    out.push({ label: 'Antrean mobil', value: String(this.queue()) });
    out.push({ label: 'Insiden', value: String(this.incidents), tone: this.incidents ? 'bad' : this.warnings ? 'warn' : 'ok' });
    return out;
  }

  actions(): WorldAction[] {
    const a: WorldAction[] = [
      { id: 'padat', label: `Lalu lintas: ${DENSITY[this.dense].label}`, title: 'Ganti kepadatan mobil (sepi / ramai)' },
    ];
    if (this.hasPed) {
      a.push({ id: 'pejalan', label: 'Datangkan pejalan kaki', title: 'Seorang pejalan kaki datang ke penyeberangan' });
      a.push({ id: 'tunanetra', label: 'Pejalan tunanetra', active: this.blindOn, title: 'Sebagian pejalan kaki adalah tunanetra yang mengandalkan bunyi tik' });
    }
    return a;
  }

  act(id: string) {
    if (id === 'padat') this.dense = (this.dense + 1) % DENSITY.length;
    else if (id === 'pejalan') this.spawnPed();
    else if (id === 'tunanetra') this.blindOn = !this.blindOn;
  }
}

export const PERSIMPANGAN: WorldDef = {
  id: 'persimpangan',
  title: 'Persimpangan jalan',
  desc: 'Mobil mematuhi lampu lalu lintas seperti pengemudi sungguhan; pejalan kaki menekan tombol lalu menyeberang saat lampunya hijau — yang tunanetra menunggu bunyi tik cepat.',
  missions: ['lampu-lalu-lintas', 'penyeberangan-tunanetra'],
  fits: (parts) => {
    const s = findStreetParts(parts);
    return !!s.red && !!s.green;
  },
  create: () => new PersimpanganWorld(),
};

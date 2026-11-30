// Dunia "Perlintasan kereta" (misi 11 Palang kereta).
// Satuan logika: cm (skala diorama/model kereta). Rel sepanjang sumbu x, jalan raya sepanjang sumbu z.
// Sonar dipasang di tepi hilir perlintasan menghadap arah datangnya kereta: melihat kepala kereta
// yang mendekat, lalu badan kereta selama masih melintas — palang baru boleh naik setelah ekornya lewat.
import { pushEvent, type WorldCtx, type WorldDef, type WorldEvent, type WorldLogic, type WorldStat } from '../world';

export const RAIL = {
  /** setengah lebar jalan raya (x) */
  roadHalf: 6,
  /** posisi sonar di sisi rel (x) */
  sensorX: 8,
  /** setengah lebar daerah rel (z) — mobil di sini bisa tertabrak */
  trackHalf: 4.5,
  /** garis berhenti mobil (|z|) */
  stopZ: 12,
  /** posisi palang (|z|) */
  gateZ: 9,
  /** kereta keluar dari terowongan (x kepala) */
  spawnX: -110,
  /** kereta masuk terowongan seberang (x ekor) */
  despawnX: 120,
  trainLen: 56,
  carLen: 8,
  /** lajur mobil (x) */
  laneX: 2.6,
  carSpeed: 14,
  /** jangkauan sonar */
  range: 400,
};

/** kecepatan kereta model (cm/dtk). Makin cepat, makin jauh jarak deteksi yang dibutuhkan. */
export const TRAIN_SPEEDS = [
  { id: 'lambat', label: 'Lambat', v: 8 },
  { id: 'sedang', label: 'Sedang', v: 12 },
  { id: 'cepat', label: 'Cepat', v: 30 },
];

export interface Train {
  /** x kepala kereta */
  front: number;
  v: number;
  /** kejadian per kereta (dicatat sekali) */
  late: boolean;
  open: boolean;
  hit: boolean;
  entered: boolean;
}

export interface RoadCar {
  id: number;
  /** +1 bergerak ke +z, −1 ke −z */
  dir: 1 | -1;
  /** posisi tengah mobil (z) */
  z: number;
  v: number;
  color: string;
  crashed: number;
  passedRail: boolean;
}

const CAR_COLORS = ['#ef4444', '#2b9be0', '#2fbf71', '#ffc93c', '#7457f0', '#ff7a1a', '#f472b6'];

export class KeretaWorld implements WorldLogic {
  readonly events: WorldEvent[] = [];
  train: Train | null = null;
  cars: RoadCar[] = [];
  autoTrain = true;
  traffic = true;
  speedIdx = 1;
  trainsPassed = 0;
  carsPassed = 0;
  incidents = 0;
  /** sudut palang terakhir (90 = terbuka, 0 = tertutup) */
  gate = 90;
  lamp = 0;
  bell = false;
  sonar = RAIL.range;
  private nextTrain = 6;
  private nextCar = [1, 2.5];
  private seq = 1;
  private t = 0;

  reset(ctx: WorldCtx) {
    this.events.length = 0;
    this.train = null;
    this.cars = [];
    this.trainsPassed = 0;
    this.carsPassed = 0;
    this.incidents = 0;
    this.nextTrain = 6;
    this.nextCar = [1, 2.5];
    this.t = 0;
    this.sense(ctx);
  }

  /** jarak yang dibaca sonar (cm) */
  sonarDistance(): number {
    const tr = this.train;
    if (!tr) return RAIL.range;
    const tail = tr.front - RAIL.trainLen;
    if (tr.front < RAIL.sensorX) return Math.min(RAIL.range, Math.max(2, RAIL.sensorX - tr.front));
    if (tail < RAIL.sensorX + 1) return 6; // badan kereta tepat di depan sensor
    return RAIL.range;
  }

  private sense(ctx: WorldCtx) {
    this.sonar = this.sonarDistance();
    const sonar = ctx.parts.find((p) => p.type === 'ultrasonic');
    if (sonar) ctx.setSensor(sonar.id, { distance: this.sonar });
  }

  /** palang tertutup cukup rapat untuk menahan mobil */
  gateClosed() {
    return this.gate < 25;
  }

  /** mobil wajib berhenti: palang tidak terbuka penuh atau lampu/bel menyala */
  private mustStop() {
    return this.gate < 80 || this.lamp > 0.5 || this.bell;
  }

  private onCrossing(tr: Train) {
    const tail = tr.front - RAIL.trainLen;
    return tr.front > -RAIL.roadHalf && tail < RAIL.roadHalf;
  }

  sendTrain() {
    if (this.train) return false;
    this.train = { front: RAIL.spawnX, v: TRAIN_SPEEDS[this.speedIdx].v, late: false, open: false, hit: false, entered: false };
    return true;
  }

  step(dt: number, ctx: WorldCtx) {
    this.t += dt;
    const servo = ctx.parts.find((p) => p.type === 'servo');
    const led = ctx.parts.find((p) => p.type === 'led');
    const buz = ctx.parts.find((p) => p.type === 'buzzer');
    this.gate = Number((servo && ctx.out[servo.id]?.angle) ?? 90);
    this.lamp = Number((led && ctx.out[led.id]?.b) ?? 0);
    this.bell = !!(buz && (ctx.out[buz.id]?.vol ?? 0) > 0);

    // ── kereta ──
    if (!this.train && this.autoTrain && ctx.powered) {
      this.nextTrain -= dt;
      if (this.nextTrain <= 0) {
        this.sendTrain();
        this.nextTrain = 5;
      }
    }
    const tr = this.train;
    if (tr) {
      tr.front += tr.v * dt;
      if (this.onCrossing(tr)) {
        if (!tr.entered) {
          tr.entered = true;
          if (this.gate > 25 && !tr.late) {
            tr.late = true;
            this.incidents++;
            pushEvent(this.events, ctx.time, 'bad', `Palang terlambat! Kereta masuk perlintasan saat palang masih ${Math.round(this.gate)}°.`);
          }
        } else if (this.gate > 60 && !tr.open) {
          tr.open = true;
          this.incidents++;
          pushEvent(this.events, ctx.time, 'bad', 'Palang terbuka saat kereta masih melintas!');
        }
      }
      if (tr.front - RAIL.trainLen > RAIL.despawnX) {
        this.trainsPassed++;
        if (!tr.late && !tr.open && !tr.hit) pushEvent(this.events, ctx.time, 'ok', 'Kereta lewat dengan aman.');
        this.train = null;
      }
    }

    // ── mobil ──
    if (this.traffic) {
      for (let lane = 0; lane < 2; lane++) {
        this.nextCar[lane] -= dt;
        if (this.nextCar[lane] <= 0) {
          const dir: 1 | -1 = lane === 0 ? 1 : -1;
          const startZ = -dir * 140;
          const blocked = this.cars.some((c) => c.dir === dir && Math.abs(c.z - startZ) < RAIL.carLen * 2);
          if (!blocked) {
            this.cars.push({ id: this.seq++, dir, z: startZ, v: RAIL.carSpeed, color: CAR_COLORS[this.seq % CAR_COLORS.length], crashed: 0, passedRail: false });
          }
          this.nextCar[lane] = 2.6 + ((this.seq * 1.7) % 2.2);
        }
      }
    }
    const stop = this.mustStop();
    for (const c of this.cars) {
      if (c.crashed) {
        c.crashed += dt;
        continue;
      }
      // mobil di depan pada lajur sama (jaga jarak)
      let limit = Infinity;
      for (const o of this.cars) {
        if (o === c || o.dir !== c.dir) continue;
        const gap = (o.z - c.z) * c.dir;
        if (gap > 0) limit = Math.min(limit, gap - RAIL.carLen - 3);
      }
      // garis berhenti sebelum palang (hanya bila belum melewatinya)
      const frontZ = c.z + (c.dir * RAIL.carLen) / 2;
      const toStop = (-RAIL.stopZ * c.dir - frontZ) * c.dir;
      if (stop && toStop >= -0.5) limit = Math.min(limit, Math.max(0, toStop));
      // mobil yang terlanjur melewati garis berhenti saat peringatan berbunyi bergegas keluar dari rel
      const clearing = stop && !c.passedRail && toStop < -0.5;
      const move = Math.max(0, Math.min(c.v * (clearing ? 3 : 1) * dt, limit));
      c.z += c.dir * move;
      if (!c.passedRail && (c.z - c.dir * RAIL.carLen / 2) * c.dir > RAIL.trackHalf) {
        c.passedRail = true;
        this.carsPassed++;
      }
    }
    // tabrakan kereta × mobil
    if (tr && this.onCrossing(tr)) {
      for (const c of this.cars) {
        if (c.crashed) continue;
        const z0 = c.z - RAIL.carLen / 2;
        const z1 = c.z + RAIL.carLen / 2;
        // kereta menempati perlintasan & badan mobil berada di daerah rel
        const onRail = z1 > -RAIL.trackHalf && z0 < RAIL.trackHalf;
        if (onRail) {
          c.crashed = 0.001;
          if (!tr.hit) {
            tr.hit = true;
            this.incidents++;
            pushEvent(this.events, ctx.time, 'bad', 'TABRAKAN! Mobil masih di rel saat kereta lewat.');
          }
        }
      }
    }
    this.cars = this.cars.filter((c) => (c.crashed ? c.crashed < 4 : Math.abs(c.z) < 150));

    this.sense(ctx);
  }

  stats(): WorldStat[] {
    const queue = this.cars.filter((c) => !c.crashed && !c.passedRail && Math.abs(c.z) < RAIL.stopZ + 30).length;
    return [
      { label: 'Palang', value: this.gateClosed() ? 'TERTUTUP' : this.gate > 80 ? 'TERBUKA' : 'BERGERAK', tone: this.train && !this.gateClosed() && this.onCrossing(this.train) ? 'bad' : 'info' },
      { label: 'Sonar', value: this.sonar >= RAIL.range ? '— (kosong)' : `${Math.round(this.sonar)} cm` },
      { label: 'Kereta lewat', value: String(this.trainsPassed) },
      { label: 'Mobil lewat', value: String(this.carsPassed) },
      { label: 'Antre di palang', value: String(queue) },
      { label: 'Insiden', value: String(this.incidents), tone: this.incidents ? 'bad' : 'ok' },
    ];
  }

  actions() {
    return [
      { id: 'kirim', label: this.train ? 'Kereta melintas…' : 'Kirim kereta', title: 'Datangkan kereta sekarang' },
      { id: 'kecepatan', label: `Kecepatan: ${TRAIN_SPEEDS[this.speedIdx].label}`, title: 'Ganti kecepatan kereta berikutnya' },
      { id: 'otomatis', label: 'Kereta terjadwal', active: this.autoTrain, title: 'Kereta berikutnya datang 5 detik setelah yang sebelumnya lewat (saat sketsa berjalan)' },
      { id: 'mobil', label: 'Lalu lintas mobil', active: this.traffic },
    ];
  }

  act(id: string) {
    if (id === 'kirim') this.sendTrain();
    else if (id === 'kecepatan') this.speedIdx = (this.speedIdx + 1) % TRAIN_SPEEDS.length;
    else if (id === 'otomatis') this.autoTrain = !this.autoTrain;
    else if (id === 'mobil') this.traffic = !this.traffic;
  }
}

export const KERETA: WorldDef = {
  id: 'rel-kereta',
  title: 'Perlintasan kereta',
  desc: 'Kereta datang dan mobil lalu-lalang. Palang harus turun sebelum kereta masuk perlintasan dan baru naik setelah ekornya lewat.',
  missions: ['palang-kereta'],
  fits: (parts) => parts.some((p) => p.type === 'ultrasonic') && parts.some((p) => p.type === 'servo'),
  create: () => new KeretaWorld(),
};

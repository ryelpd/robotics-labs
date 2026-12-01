// Robot virtual beroda dua (differential drive) yang digerakkan putaran motor di meja.
// Satuan: sentimeter, radian. Dipakai panel "Lintasan robot".

export const ARENA = {
  /** setengah sisi arena */
  half: 110,
  boxes: [
    { x: -62, y: 38, w: 44, h: 30 },
    { x: 48, y: -52, w: 30, h: 52 },
    { x: 58, y: 62, w: 34, h: 26 },
    { x: -48, y: -66, w: 26, h: 26 },
  ],
};

export const TRACK = { rx: 72, ry: 52, width: 8 };

/**
 * Misi yang memakai lapangan berpagar tanpa rintangan: robot mulai di (0, −52) menghadap dinding timur
 * sejauh ±1 m, sehingga sonar membaca jarak yang berkurang tepat sebesar jarak tempuh (GLB/GLBB).
 */
export const WALLED_MISSIONS = new Set(['glb-glbb-mobil']);
/** misi yang memakai lintasan garis oval sebagai dunia robot */
export const isTrackMission = (id: string | null | undefined) => id === 'robot-line-follower' || id === 'line-follower-pid';

const WHEEL_R = 3.25;
const WHEEL_TRACK = 13;
const BODY_R = 9;
const TRAIL_MAX = 900;

export function lineAt(x: number, y: number): boolean {
  const d = Math.abs(Math.hypot(x / TRACK.rx, y / TRACK.ry) - 1) * ((TRACK.rx + TRACK.ry) / 2);
  return d <= TRACK.width / 2;
}

export class RobotSim {
  x = 0;
  y = 0;
  th = 0;
  /** mode arena: dinding + sonar dari raycast */
  arena = false;
  /** mode lintasan oval line follower */
  track = false;
  lineL = false;
  lineR = false;
  /** dinding pembatas di sekeliling lintasan (dipakai Mode Mobil agar mobil tidak keluar dunia) */
  walls = false;
  /** jarak sonar di arena (cm) */
  dist = 400;
  hit = false;
  vl = 0;
  vr = 0;
  /** jejak [x0, y0, x1, y1, …] */
  trail: number[] = [];
  /** jarak tempuh total (cm) */
  odo = 0;

  private updateSensors() {
    if (!this.track) {
      this.lineL = false;
      this.lineR = false;
      return;
    }
    const cos = Math.cos(this.th);
    const sin = Math.sin(this.th);
    const nose = BODY_R + 2;
    const lat = 3.5;
    this.lineL = lineAt(this.x + cos * nose - sin * lat, this.y + sin * nose + cos * lat);
    this.lineR = lineAt(this.x + cos * nose + sin * lat, this.y + sin * nose - cos * lat);
  }

  reset() {
    this.x = this.arena ? -70 : 0;
    this.y = this.arena ? -10 : this.track ? -TRACK.ry : 0;
    this.th = this.arena ? 0.35 : 0;
    this.hit = false;
    this.vl = 0;
    this.vr = 0;
    this.odo = 0;
    this.trail = [this.x, this.y];
    this.dist = this.bounded ? this.sonar() : 400;
    this.updateSensors();
  }

  /** dunia berdinding: arena (dinding + rintangan) atau lintasan berpagar */
  get bounded(): boolean {
    return this.arena || (this.track && this.walls);
  }

  private get boxes() {
    return this.arena ? ARENA.boxes : NO_BOXES;
  }

  /** jarak yang "dilihat" HC-SR04 di hidung robot (berkas ±8°) */
  sonar(): number {
    const ox = this.x + Math.cos(this.th) * (BODY_R - 1);
    const oy = this.y + Math.sin(this.th) * (BODY_R - 1);
    let d = Infinity;
    for (const off of [-0.14, -0.07, 0, 0.07, 0.14]) d = Math.min(d, ray(ox, oy, this.th + off, this.boxes));
    return Math.max(2, Math.min(400, d));
  }

  /** maju satu langkah waktu dari rpm roda kiri/kanan */
  step(dt: number, rpmL: number, rpmR: number) {
    const vl = (rpmL * 2 * Math.PI * WHEEL_R) / 60;
    const vr = (rpmR * 2 * Math.PI * WHEEL_R) / 60;
    this.vl = vl;
    this.vr = vr;
    if (Math.abs(vl) < 0.01 && Math.abs(vr) < 0.01) {
      if (this.bounded) this.dist = this.sonar();
      this.updateSensors();
      return;
    }
    const v = (vl + vr) / 2;
    const w = (vr - vl) / WHEEL_TRACK;
    this.th += w * dt;
    if (this.th > Math.PI) this.th -= Math.PI * 2;
    else if (this.th < -Math.PI) this.th += Math.PI * 2;
    const nx = this.x + Math.cos(this.th) * v * dt;
    const ny = this.y + Math.sin(this.th) * v * dt;
    if (this.bounded) {
      // geser sepanjang dinding bila menabrak
      const bx = this.boxes;
      if (!blocked(nx, ny, bx)) { this.x = nx; this.y = ny; this.hit = false; }
      else if (!blocked(nx, this.y, bx)) { this.x = nx; this.hit = true; }
      else if (!blocked(this.x, ny, bx)) { this.y = ny; this.hit = true; }
      else this.hit = true;
      this.dist = this.sonar();
    } else {
      this.x = nx;
      this.y = ny;
      this.hit = false;
    }
    this.odo += Math.abs(v) * dt;
    const tr = this.trail;
    const n = tr.length;
    if (n < 2 || (this.x - tr[n - 2]) ** 2 + (this.y - tr[n - 1]) ** 2 > 1.2) {
      tr.push(this.x, this.y);
      if (tr.length > TRAIL_MAX * 2) tr.splice(0, 2);
    }
    this.updateSensors();
  }

  snapshot() {
    return {
      x: this.x,
      y: this.y,
      th: this.th,
      dist: this.dist,
      odo: this.odo,
      hit: this.hit,
      arena: this.arena,
      track: this.track,
      lineL: this.lineL,
      lineR: this.lineR,
    };
  }
}

export const robot = new RobotSim();

export function resetRobot() {
  robot.reset();
}

export function sonar(): number {
  return robot.sonar();
}

export function stepRobot(dt: number, rpmL: number, rpmR: number) {
  robot.step(dt, rpmL, rpmR);
}

type Box = { x: number; y: number; w: number; h: number };
const NO_BOXES: Box[] = [];

function blocked(x: number, y: number, boxes: Box[]): boolean {
  const lim = ARENA.half - BODY_R;
  if (x < -lim || x > lim || y < -lim || y > lim) return true;
  for (const b of boxes) {
    const cx = Math.max(b.x - b.w / 2, Math.min(x, b.x + b.w / 2));
    const cy = Math.max(b.y - b.h / 2, Math.min(y, b.y + b.h / 2));
    if ((x - cx) ** 2 + (y - cy) ** 2 < BODY_R * BODY_R) return true;
  }
  return false;
}

function rayBox(ox: number, oy: number, dx: number, dy: number, x0: number, y0: number, x1: number, y1: number): number {
  let tmin = -Infinity;
  let tmax = Infinity;
  if (Math.abs(dx) < 1e-9) {
    if (ox < x0 || ox > x1) return Infinity;
  } else {
    const a = (x0 - ox) / dx;
    const b = (x1 - ox) / dx;
    tmin = Math.max(tmin, Math.min(a, b));
    tmax = Math.min(tmax, Math.max(a, b));
  }
  if (Math.abs(dy) < 1e-9) {
    if (oy < y0 || oy > y1) return Infinity;
  } else {
    const a = (y0 - oy) / dy;
    const b = (y1 - oy) / dy;
    tmin = Math.max(tmin, Math.min(a, b));
    tmax = Math.min(tmax, Math.max(a, b));
  }
  if (tmax < Math.max(tmin, 0)) return Infinity;
  return Math.max(0, tmin);
}

function ray(ox: number, oy: number, ang: number, boxes: Box[]): number {
  const dx = Math.cos(ang);
  const dy = Math.sin(ang);
  const h = ARENA.half;
  // dinding arena: jarak keluar dari kotak besar
  let t = Infinity;
  if (dx > 1e-9) t = Math.min(t, (h - ox) / dx);
  else if (dx < -1e-9) t = Math.min(t, (-h - ox) / dx);
  if (dy > 1e-9) t = Math.min(t, (h - oy) / dy);
  else if (dy < -1e-9) t = Math.min(t, (-h - oy) / dy);
  for (const b of boxes) {
    t = Math.min(t, rayBox(ox, oy, dx, dy, b.x - b.w / 2, b.y - b.h / 2, b.x + b.w / 2, b.y + b.h / 2));
  }
  return t;
}

export const ROBOT_DIM = { wheelR: WHEEL_R, track: WHEEL_TRACK, body: BODY_R };
/** posisi sensor relatif pusat as roda (cm): hidung IR & sonar */
export const SENSOR_POS = { irNose: BODY_R + 2, irLat: 3.5, sonar: BODY_R - 1 };

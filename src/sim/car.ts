// Mode Mobil: masukan setir manual (keyboard / d-pad) → putaran roda kiri/kanan.
// Murni logika, tanpa React/Three: dipakai sim.ts tiap frame.

/** putaran maksimum motor TT di 6 V (sama dengan model motor di circuit.ts) */
export const MAX_RPM = 210;
/** percepatan roda (rpm per detik) — mobil tidak langsung melesat */
const ACCEL = 700;

export type DriveKey = 'up' | 'down' | 'left' | 'right';

export const drive = {
  up: false,
  down: false,
  left: false,
  right: false,
  /** rpm roda kiri/kanan saat ini (setelah akselerasi) */
  l: 0,
  r: 0,
};

export function setDriveKey(k: DriveKey, on: boolean) {
  drive[k] = on;
}

export function releaseAll() {
  drive.up = drive.down = drive.left = drive.right = false;
}

export function resetDrive() {
  releaseAll();
  drive.l = 0;
  drive.r = 0;
}

/** target kecepatan relatif (−1..1) roda kiri & kanan dari tombol yang ditekan */
export function driveTarget(): [number, number] {
  const thr = (drive.up ? 1 : 0) - (drive.down ? 1 : 0);
  const steer = (drive.right ? 1 : 0) - (drive.left ? 1 : 0);
  if (thr === 0) {
    // hanya belok: berputar di tempat
    return [steer * 0.6, -steer * 0.6];
  }
  // maju/mundur sambil belok: roda dalam diperlambat
  const inner = 0.5;
  const l = steer < 0 ? inner : 1;
  const r = steer > 0 ? inner : 1;
  return [thr * l, thr * r];
}

/** majukan akselerasi satu frame; mengembalikan rpm [kiri, kanan] */
export function manualRpm(dt: number): [number, number] {
  const [tl, tr] = driveTarget();
  const step = ACCEL * Math.max(0, dt);
  const toward = (cur: number, want: number) => {
    const d = want * MAX_RPM - cur;
    return cur + Math.max(-step, Math.min(step, d));
  };
  drive.l = toward(drive.l, tl);
  drive.r = toward(drive.r, tr);
  return [drive.l, drive.r];
}

/** perintah Serial ala robot remote (w/a/s/d/x) untuk tombol yang ditekan */
export function serialCommand(): string {
  if (drive.up) return 'w';
  if (drive.down) return 's';
  if (drive.left) return 'a';
  if (drive.right) return 'd';
  return 'x';
}

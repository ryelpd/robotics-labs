// Uji Mode Mobil: dunia berpagar, setir manual, perintah serial, dan robot misi di dunia 3D.
// npx tsx scripts/car-test.ts
import { createSimulation } from '../src/core';
import { drive, driveTarget, manualRpm, MAX_RPM, resetDrive, serialCommand, setDriveKey } from '../src/sim/car';
import { ARENA, RobotSim, TRACK } from '../src/sim/robot';

let pass = 0;
let fail = 0;
function check(name: string, got: unknown, want: unknown) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (ok) pass++;
  else fail++;
  console.log(`${ok ? '  ok ' : 'GAGAL'} ${name}${ok ? '' : `\n      dapat: ${JSON.stringify(got)}\n      harap: ${JSON.stringify(want)}`}`);
}

/** jarak (cm) dari titik ke garis oval lintasan (perkiraan) */
const offTrack = (x: number, y: number) =>
  Math.abs(Math.hypot(x / TRACK.rx, y / TRACK.ry) - 1) * ((TRACK.rx + TRACK.ry) / 2);

// ── fisika dunia ──
{
  const r = new RobotSim();
  r.track = true;
  r.walls = true;
  r.reset();
  check('lintasan berpagar dihitung "bounded"', r.bounded, true);
  for (let i = 0; i < 1500; i++) r.step(0.02, 200, 200); // lurus 30 detik
  const lim = ARENA.half;
  check('mobil berhenti di pagar (tidak keluar lapangan)', Math.abs(r.x) < lim && Math.abs(r.y) < lim, true);
  check('menabrak pagar terdeteksi', r.hit, true);
  check('sonar membaca pagar di depan (< 15 cm)', r.dist < 15, true);
}
{
  const r = new RobotSim();
  r.track = true;
  r.walls = false;
  r.reset();
  for (let i = 0; i < 1500; i++) r.step(0.02, 200, 200);
  check('tanpa pagar (meja kerja) perilaku lama tetap: bebas keluar', Math.abs(r.x) > ARENA.half, true);
  check('tanpa pagar sonar tetap 400', r.dist, 400);
}
{
  const r = new RobotSim();
  r.arena = true;
  r.walls = true;
  r.reset();
  check('arena: start bebas rintangan', r.hit, false);
  for (let i = 0; i < 600; i++) r.step(0.02, 200, 200);
  check('arena: mobil tertahan rintangan/pagar', r.hit, true);
}

// ── setir manual ──
{
  resetDrive();
  check('tanpa tombol: diam', driveTarget(), [0, 0]);
  setDriveKey('up', true);
  check('maju: kedua roda penuh', driveTarget(), [1, 1]);
  let rpm: [number, number] = [0, 0];
  rpm = manualRpm(0.1);
  check('akselerasi bertahap (belum penuh setelah 0,1 dtk)', rpm[0] > 0 && rpm[0] < MAX_RPM, true);
  for (let i = 0; i < 20; i++) rpm = manualRpm(0.05);
  check('mencapai kecepatan penuh', Math.round(rpm[0]), MAX_RPM);
  setDriveKey('right', true);
  const [l, r] = driveTarget();
  check('maju + kanan: roda kiri lebih cepat', l > r && r > 0, true);
  setDriveKey('up', false);
  check('hanya kanan: berputar di tempat', driveTarget()[0] > 0 && driveTarget()[1] < 0, true);
  check('perintah serial saat belok kanan = d', serialCommand(), 'd');
  setDriveKey('right', false);
  check('lepas semua = x', serialCommand(), 'x');
  setDriveKey('down', true);
  check('mundur = s', serialCommand(), 's');
  check('mundur: kedua roda negatif', driveTarget()[0] < 0 && driveTarget()[1] < 0, true);
  resetDrive();
  check('reset setir', [drive.l, drive.r, drive.up], [0, 0, false]);
}
{
  // setir manual menggerakkan robot sesuai arah
  resetDrive();
  const r = new RobotSim();
  r.reset();
  setDriveKey('up', true);
  for (let i = 0; i < 100; i++) {
    const [a, b] = manualRpm(0.02);
    r.step(0.02, a, b);
  }
  check('manual maju 2 dtk: bergerak ke depan (x naik)', r.x > 40 && Math.abs(r.y) < 1, true);
  setDriveKey('left', true);
  const th0 = r.th;
  for (let i = 0; i < 15; i++) {
    const [a, b] = manualRpm(0.02);
    r.step(0.02, a, b);
  }
  // selisih sudut tanpa lompatan ±π
  const dTh = Math.atan2(Math.sin(r.th - th0), Math.cos(r.th - th0));
  check('maju + kiri: berbelok ke kiri (sudut naik)', dTh > 0.2, true);
  resetDrive();
}

// ── misi line follower di lintasan 3D berpagar ──
{
  const s = createSimulation({ missionId: 'robot-line-follower', autoWire: true });
  s.setWorld('track', { walls: true });
  check('line follower: start ok', s.start().ok, true);
  let maxOff = 0;
  let samples = 0;
  let offSum = 0;
  for (let t = 0; t < 30000; t += 100) {
    s.runFor(100, { stepMs: 10 });
    const rb = s.robot;
    const d = offTrack(rb.x, rb.y);
    maxOff = Math.max(maxOff, d);
    offSum += d;
    samples++;
  }
  check('line follower: tetap di dekat garis 30 dtk (maks < 12 cm)', maxOff < 12, true);
  check('line follower: rata-rata simpangan < 5 cm', offSum / samples < 5, true);
  check('line follower: benar-benar berjalan (> 3 m)', s.robot.odo > 300, true);
  check('line follower: tidak menabrak pagar', s.robot.hit, false);
}
// ── robot penghindar di arena 3D ──
{
  const s = createSimulation({ missionId: 'robot-penghindar', autoWire: true });
  s.setWorld('arena', { walls: true });
  s.start();
  let hits = 0;
  for (let t = 0; t < 30000; t += 100) {
    s.runFor(100, { stepMs: 10 });
    if (s.robot.hit) hits++;
  }
  check('penghindar: berjalan jauh di arena (> 2 m)', s.robot.odo > 200, true);
  check('penghindar: jarang menempel dinding (< 15% waktu)', hits / 300 < 0.15, true);
}

console.log(`\n${pass} lulus, ${fail} gagal`);
process.exit(fail ? 1 : 0);

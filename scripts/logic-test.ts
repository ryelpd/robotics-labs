// Uji perekam penganalisis logika (tab Logika) + matematika pengukuran: npx tsx scripts/logic-test.ts
import { createSimulation, type SimulationSession } from '../src/core';
import {
  K_DIG, K_GAP, K_PWM, K_SERVO, K_TONE, LogicRecorder, PinTrace,
  fmtDur, fmtHz, fmtPct, levelAt, measure,
} from '../src/sim/logic';

let pass = 0;
let fail = 0;
function check(name: string, got: unknown, want: unknown) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (ok) pass++;
  else fail++;
  console.log(`${ok ? '  ok ' : 'GAGAL'} ${name}${ok ? '' : `\n      dapat: ${JSON.stringify(got)}\n      harap: ${JSON.stringify(want)}`}`);
}
function near(name: string, got: number | null | undefined, want: number, tol: number) {
  const ok = typeof got === 'number' && Number.isFinite(got) && Math.abs(got - want) <= tol;
  if (ok) pass++;
  else fail++;
  console.log(`${ok ? '  ok ' : 'GAGAL'} ${name}${ok ? '' : `\n      dapat: ${got}\n      harap: ${want} ± ${tol}`}`);
}

function boot(code: string, board: 'uno' | 'esp32' = 'uno', cap?: number): { s: SimulationSession; rec: LogicRecorder } {
  const s = createSimulation({ parts: [{ id: board, type: board, x: 0, z: 0 }], wires: [], code });
  const r = s.start();
  if (!r.ok) throw new Error(JSON.stringify(r));
  const rec = new LogicRecorder(s.rt.board, { cap });
  rec.setEnabled(true, 0);
  return { s, rec };
}

const tail = (rec: LogicRecorder, p: number, spanUs: number) => {
  const tr = rec.traces[p]!;
  return measure(tr, rec.endT - spanUs, rec.endT);
};

// ── 1. digitalWrite: tepi & periode ──
{
  const { s, rec } = boot(`
void setup() { pinMode(8, OUTPUT); }
void loop() {
  digitalWrite(8, HIGH);
  delay(2);
  digitalWrite(8, LOW);
  delay(3);
}`);
  check('hook terpasang di Board saat aktif', typeof s.rt.board.onLevel === 'function' && typeof s.rt.board.onFrame === 'function', true);
  s.runFor(500);
  const tr = rec.traces[8]!;
  check('pin 8 terekam', !!tr && tr.n > 150, true);
  check('hanya pin yang dipakai sketsa', rec.pins(), [8]);
  // waktu monoton & bergantian 1/0
  let mono = true;
  let alt = true;
  for (let i = 1; i < tr.n; i++) {
    if (tr.time(i) < tr.time(i - 1)) mono = false;
    if (tr.kind(i) === K_DIG && tr.kind(i - 1) === K_DIG && tr.val(i) === tr.val(i - 1)) alt = false;
  }
  check('waktu tepi monoton', mono, true);
  check('tepi bergantian HIGH/LOW (tanpa duplikat)', alt, true);
  const m = tail(rec, 8, 100_000);
  check('jenis digital', m.kind, K_DIG);
  // interpreter menambah ~30 µs per putaran loop(), jadi periode nominal 5 ms sedikit lebih panjang
  near('periode ≈ 5 ms', m.period, 5000, 60);
  near('frekuensi ≈ 200 Hz', m.freq, 200, 2.5);
  near('lebar pulsa HIGH ≈ 2 ms', m.width, 2000, 20);
  near('duty ≈ 40 %', m.duty, 0.4, 0.01);
  check('jumlah tepi dalam 100 ms ≈ 40', m.edges >= 38 && m.edges <= 42, true);
  // tepi naik tepat 5 ms terpisah
  let rises: number[] = [];
  for (let i = 1; i < tr.n; i++) if (tr.val(i) === 1 && tr.val(i - 1) === 0) rises.push(tr.time(i));
  rises = rises.slice(-5);
  check('periode terukur = selisih dua tepi naik terakhir', m.period, rises[4] - rises[3]);
  near('selisih tepi naik berurutan ≈ 5 ms', rises[4] - rises[3], 5000, 60);
  near('level sintetis di tengah pulsa HIGH = 1', levelAt(tr, rises[4] + 1000), 1, 0);
  near('level sintetis di tengah LOW = 0', levelAt(tr, rises[4] - 1000), 0, 0);
}

// ── 2. analogWrite 25 % (pin 9, 490 Hz) & 75 % (pin 5, 980 Hz) ──
{
  const { s, rec } = boot(`
void setup() { pinMode(9, OUTPUT); pinMode(5, OUTPUT); analogWrite(9, 64); analogWrite(5, 191); }
void loop() { delay(10); }`);
  s.runFor(200);
  const m9 = tail(rec, 9, 20_000);
  check('pin 9 jenis PWM', m9.kind, K_PWM);
  near('pin 9 duty ≈ 25 %', m9.duty, 0.25, 0.005);
  near('pin 9 frekuensi 490 Hz', m9.freq, 490, 0.01);
  near('pin 9 lebar pulsa ≈ 510 µs', m9.width, (64 / 255) * (1e6 / 490), 0.5);
  const m5 = tail(rec, 5, 20_000);
  near('pin 5 frekuensi 980 Hz', m5.freq, 980, 0.01);
  near('pin 5 duty ≈ 75 %', m5.duty, 0.75, 0.005);
  // gelombang sintetis: proporsi waktu HIGH ≈ duty
  const tr = rec.traces[9]!;
  let hi = 0;
  const N = 4000;
  for (let i = 0; i < N; i++) hi += levelAt(tr, rec.endT - 100_000 + (i * 100_000) / N);
  near('sampel gelombang PWM: 25 % HIGH', hi / N, 64 / 255, 0.01);
}

// ── 3. Servo 1,5 ms pada 50 Hz ──
{
  const { s, rec } = boot(`
#include <Servo.h>
Servo sv;
void setup() { sv.attach(9); sv.writeMicroseconds(1500); }
void loop() { delay(20); }`);
  s.runFor(200);
  const m = tail(rec, 9, 40_000);
  check('servo jenis SERVO', m.kind, K_SERVO);
  near('servo frekuensi 50 Hz', m.freq, 50, 0.001);
  near('servo periode 20 ms', m.period, 20_000, 0.01);
  near('servo lebar pulsa 1500 µs', m.width, 1500, 0.5);
  near('servo duty 7,5 %', m.duty, 0.075, 0.0005);
  const tr = rec.traces[9]!;
  near('pulsa servo HIGH di awal periode', levelAt(tr, 100_000 + 700), 1, 0);
  near('pulsa servo LOW setelah 1,5 ms', levelAt(tr, 100_000 + 1600), 0, 0);
}

// ── 4. Servo.write berubah saat berjalan (di luar Board.set) ──
{
  const { s, rec } = boot(`
#include <Servo.h>
Servo sv;
void setup() { sv.attach(9); sv.write(0); }
void loop() { delay(100); sv.write(180); }`);
  s.runFor(300);
  near('Servo.write(180) → lebar 2400 µs', tail(rec, 9, 40_000).width, 2400, 1);
  const tr = rec.traces[9]!;
  near('riwayat menyimpan lebar 544 µs di awal', measure(tr, 0, 50_000).width, 544, 1);
}

// ── 5. tone 440 Hz ──
{
  const { s, rec } = boot(`
void setup() { pinMode(8, OUTPUT); tone(8, 440); }
void loop() { delay(10); }`);
  s.runFor(100);
  const m = tail(rec, 8, 10_000);
  check('nada jenis TONE', m.kind, K_TONE);
  near('nada 440 Hz', m.freq, 440, 0.01);
  near('nada duty 50 %', m.duty, 0.5, 1e-6);
  near('nada periode ≈ 2,27 ms', m.period, 1e6 / 440, 0.01);
}

// ── 6. tone berdurasi berhenti sendiri ──
{
  const { s, rec } = boot(`
void setup() { pinMode(8, OUTPUT); tone(8, 1000, 50); }
void loop() { delay(10); }`);
  s.runFor(200);
  const tr = rec.traces[8]!;
  near('nada 1 kHz aktif di 20 ms', measure(tr, 0, 20_000).freq, 1000, 0.01);
  check('nada berhenti setelah 50 ms', tail(rec, 8, 10_000).kind, K_DIG);
}

// ── 7. pulsa pemicu HC-SR04 ──
{
  const { s, rec } = boot(`
void setup() { pinMode(7, OUTPUT); }
void loop() {
  digitalWrite(7, LOW);
  delayMicroseconds(2);
  digitalWrite(7, HIGH);
  delayMicroseconds(10);
  digitalWrite(7, LOW);
  delay(60);
}`);
  s.runFor(300);
  const m = tail(rec, 7, 150_000);
  const tr = rec.traces[7]!;
  let rise = NaN;
  let fall = NaN;
  for (let i = 1; i < tr.n; i++) {
    if (tr.val(i) === 1 && tr.val(i - 1) === 0) rise = tr.time(i);
    if (tr.val(i) === 0 && tr.val(i - 1) === 1) fall = tr.time(i);
  }
  check('lebar pulsa pemicu = jarak tepi naik→turun terekam', m.width, fall - rise);
  near('lebar pulsa pemicu ≈ 10 µs (+ waktu digitalWrite)', m.width, 18, 8);
  near('pemicu berulang tiap ≈ 60 ms', m.period, 60_000, 200);
}

// ── 8. ESP32 ledc: PWM 5 kHz & servo lewat ledc (pwmHz/servoUs diatur di luar Board) ──
{
  const { s, rec } = boot(`
void setup() {
  ledcAttach(18, 5000, 8);
  ledcWrite(18, 64);
  ledcAttach(13, 50, 16);
  ledcWrite(13, 4915);
}
void loop() { delay(10); }`, 'esp32');
  s.runFor(100);
  const m = tail(rec, 18, 10_000);
  check('ledc jenis PWM', m.kind, K_PWM);
  near('ledc 5 kHz', m.freq, 5000, 0.01);
  near('ledc duty 25 %', m.duty, 64 / 255, 0.005);
  const sv = tail(rec, 13, 40_000);
  check('ledc 50 Hz dikenali sebagai servo', sv.kind, K_SERVO);
  near('ledc servo lebar ≈ 1,5 ms', sv.width, (4915 / 65535) * 20_000, 1);
}

// ── 9. ESP32 analogWrite memakai 1 kHz ──
{
  const { s, rec } = boot(`
void setup() { pinMode(16, OUTPUT); analogWrite(16, 128); }
void loop() { delay(10); }`, 'esp32');
  s.runFor(50);
  near('ESP32 analogWrite 1 kHz', tail(rec, 16, 10_000).freq, 1000, 0.01);
}

// ── 10. ring buffer terbatas ──
{
  const { s, rec } = boot(`
void setup() { pinMode(8, OUTPUT); }
void loop() { digitalWrite(8, HIGH); delayMicroseconds(50); digitalWrite(8, LOW); delayMicroseconds(50); }`, 'uno', 64);
  s.runFor(100);
  const tr = rec.traces[8]!;
  check('kapasitas tetap 64 entri', tr.n, 64);
  check('entri lama dibuang', tr.dropped > 1000, true);
  let mono = true;
  for (let i = 1; i < tr.n; i++) if (tr.time(i) < tr.time(i - 1)) mono = false;
  check('urutan tetap monoton setelah memutar', mono, true);
  check('data tertua masih dalam 100 ms terakhir', tr.first > rec.endT - 10_000, true);
  near('periode toggle cepat ≈ 100 µs (+ biaya instruksi)', tail(rec, 8, 5000).period, 120, 20);
}

// ── 11. nonaktif = tanpa kait; jeda menandai celah; clear ──
{
  const { s, rec } = boot(`
void setup() { pinMode(8, OUTPUT); }
void loop() { digitalWrite(8, HIGH); delay(5); digitalWrite(8, LOW); delay(5); }`);
  s.runFor(100);
  rec.setEnabled(false);
  check('kait dilepas saat nonaktif', s.rt.board.onLevel === undefined && s.rt.board.onFrame === undefined, true);
  const tr = rec.traces[8]!;
  check('jeda ditandai sebagai celah', tr.kind(tr.n - 1), K_GAP);
  near('pengukuran tetap ada saat dijeda (data sebelum celah)', measure(tr, rec.endT - 50_000, rec.endT).period, 10_000, 120);
  const before = tr.n;
  s.runFor(100);
  check('tidak merekam saat nonaktif', tr.n, before);
  const pausedAt = rec.endT;
  rec.setEnabled(true, 200_000);
  s.runFor(100);
  check('level dalam celah = tidak terekam (NaN)', Number.isNaN(levelAt(tr, (pausedAt + 200_000) / 2)), true);
  check('merekam lagi setelah dilanjutkan', tr.n > before + 5, true);
  rec.clear();
  check('clear mengosongkan rekaman', [rec.pins(), rec.endT], [[], 0]);

  const fresh = createSimulation({ parts: [{ id: 'uno', type: 'uno', x: 0, z: 0 }], wires: [], code: 'void setup(){pinMode(8,OUTPUT);} void loop(){digitalWrite(8,HIGH);delay(1);digitalWrite(8,LOW);delay(1);}' });
  fresh.start();
  fresh.runFor(50);
  check('tanpa perekam: Board tidak punya kait', fresh.rt.board.onLevel === undefined && fresh.rt.board.onFrame === undefined, true);
}

// ── 12. PinTrace & format ──
{
  const tr = new PinTrace(4);
  tr.push(0, K_DIG, 0, 0);
  tr.push(10, K_DIG, 1, 0);
  tr.push(20, K_DIG, 0, 0);
  check('find sebelum data = -1', tr.find(-1), -1);
  check('find tepat di tepi', tr.find(10), 1);
  check('find di antara tepi', tr.find(15), 1);
  tr.push(30, K_DIG, 1, 0);
  tr.push(40, K_DIG, 0, 0);
  check('ring memutar: tertua kini t=10', [tr.n, tr.first, tr.find(45), tr.find(5)], [4, 10, 3, -1]);
  check('fmtDur', [fmtDur(10), fmtDur(1500), fmtDur(20000), fmtDur(2.5e6)], ['10,0 µs', '1,50 ms', '20,0 ms', '2,500 s']);
  check('fmtHz', [fmtHz(490), fmtHz(50), fmtHz(5000), fmtHz(0.5)], ['490 Hz', '50,0 Hz', '5,00 kHz', '0,50 Hz']);
  check('fmtPct', fmtPct(0.251), '25,1 %');
}

console.log(`\n${pass} lulus, ${fail} gagal`);
if (fail) process.exit(1);

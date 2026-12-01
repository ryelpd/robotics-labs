// Uji paket fisika & Lab Data (misi 65–72): npx tsx scripts/fisika-test.ts
//  1. fisika alat (rumus murni)          4. tab Data: parser, kolom turunan, regresi, statistik, CSV
//  2. waktu mikrodetik (pulseIn/ISR/poll) 5. misi 65–72: tata letak, kabel, kurikulum, hasil ukur, tanpa peringatan
//  3. akurasi g & periode bandul dari sketsa
import { createSimulation, type SimulationSession } from '../src/core';
import { MISSIONS } from '../src/lab/missions';
import { MISSIONS_FISIKA } from '../src/lab/missions-fisika';
import { CUR_FISIKA } from '../src/lab/curriculum-fisika';
import { curriculumOf } from '../src/lab/curriculum';
import { CATALOG } from '../src/lab/catalog';
import { BENCH, clampToBench, footprint, overlap } from '../src/lab/geometry';
import { normalizeMission } from '../src/lab/validate';
import { DataLog, T_COL, applyOp, derivedName, linreg, parseDataLine, stats, tapSerial } from '../src/lab/datalog';
import { BALL_VT, fallT, fallY, pendulumPeriod } from '../src/sim/apparatus';

let pass = 0;
let fail = 0;
function check(name: string, got: unknown, want: unknown, extra?: () => string) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (ok) pass++;
  else fail++;
  console.log(`${ok ? '  ok ' : 'GAGAL'} ${name}${ok ? '' : `\n      dapat: ${JSON.stringify(got)}\n      harap: ${JSON.stringify(want)}${extra ? `\n      ${extra()}` : ''}`}`);
}
const near = (x: number, want: number, tol: number) => Number.isFinite(x) && Math.abs(x - want) <= tol;
const rel = (x: number, want: number) => Math.abs(x / want - 1);

/** sesi headless + perekam Data yang menyadap Serial.print (sama seperti tab Data) */
function boot(opts: Parameters<typeof createSimulation>[0]): { s: SimulationSession; log: DataLog } {
  const s = createSimulation({ seed: 5, ...opts });
  const log = new DataLog();
  tapSerial(s.rt, (c, t) => log.feed(c, t));
  const r = s.start();
  if (!r.ok) throw new Error(`gagal mulai: ${JSON.stringify(r)}`);
  return { s, log };
}
const lines = (s: SimulationSession) => s.snapshot().serial.trim().split('\n').filter(Boolean);
const G = 9.8;

// ─────────────────────── 1. fisika alat (rumus) ───────────────────────
{
  const L = 0.75;
  const T0 = 2 * Math.PI * Math.sqrt(L / G);
  check('bandul: sudut kecil (1°) = 2π√(L/g) ±0,01 %', rel(pendulumPeriod(L, G, Math.PI / 180), T0) < 1e-4, true);
  // nilai acuan T/T0 = 2K(sin θ/2)/π
  const ratio = (deg: number) => pendulumPeriod(L, G, (deg * Math.PI) / 180) / T0;
  check('bandul: 10° → +0,19 %', near(ratio(10), 1.00191, 2e-5), true, () => String(ratio(10)));
  check('bandul: 30° → +1,74 %', near(ratio(30), 1.01741, 2e-5), true, () => String(ratio(30)));
  check('bandul: 60° → +7,32 %', near(ratio(60), 1.07318, 2e-5), true, () => String(ratio(60)));
  check('bandul: 90° → +18,0 %', near(ratio(90), 1.18034, 2e-5), true, () => String(ratio(90)));
  // jatuh bebas dengan hambatan udara kecil: dekat ½gt², fallT kebalikan fallY
  const t1 = 0.4;
  check('jatuh bebas: y(0,4 s) ≈ ½gt² (selisih < 0,1 %)', rel(fallY(t1, G), 0.5 * G * t1 * t1) < 1e-3, true);
  check('jatuh bebas: hambatan udara membuat jarak sedikit lebih pendek', fallY(t1, G) < 0.5 * G * t1 * t1, true);
  check('jatuh bebas: fallT(fallY(t)) = t', near(fallT(fallY(0.37, G), G), 0.37, 1e-9), true);
  check('jatuh bebas: kecepatan terminal bola baja realistis (> 40 m/s)', BALL_VT > 40, true);
}

// ─────────────────────── 2. waktu mikrodetik ───────────────────────
const PG_WIRES = [
  { a: 'uno.5V', b: 'pg.VCC' },
  { a: 'uno.GND', b: 'pg.GND' },
  { a: 'uno.D2', b: 'pg.OUT' },
];
const PG_PARTS = (props: Record<string, any> = {}) => [
  { id: 'uno', type: 'uno' as const, x: -60, z: 0 },
  { id: 'pg', type: 'photogate' as const, x: 60, z: 0, props },
];
{
  // pulseIn: kartu 4 cm @ 0,8 m/s → 50 000 µs (±2 % dorongan tangan), jam sketsa ke ujung pulsa
  const { s } = boot({
    parts: PG_PARTS({ cardW: 4, speed: 0.8 }),
    wires: PG_WIRES,
    code: `void setup() { Serial.begin(115200); pinMode(2, INPUT); }
void loop() {
  unsigned long w = pulseIn(2, LOW, 200000);
  unsigned long t = micros();
  Serial.print(w); Serial.print(","); Serial.println(t);
}`,
  });
  s.runFor(100);
  const ws: number[] = [];
  for (let i = 1; i <= 6; i++) {
    s.setPartProp('pg', 'pass', i);
    s.runFor(400);
  }
  for (const l of lines(s)) ws.push(Number(l.split(',')[0]));
  const ok = ws.filter((w) => w > 0);
  check('pulseIn: setiap lintasan kartu terukur', ok.length >= 6, true, () => ws.join(' '));
  check('pulseIn: lebar = lebar/kecepatan (50 ms ±6 %)', ok.every((w) => near(w, 50000, 3000)), true, () => ok.join(' '));
  const st = stats(ok);
  check('pulseIn: variasi dorongan tangan kecil tetapi nyata (0 < s < 3 %)', st.sd > 0 && st.sd / st.mean < 0.03, true, () => JSON.stringify(st));
  check('pulseIn: tanpa peringatan', s.snapshot().warnings, []);
}
{
  // presisi: tiga cara mengukur pulsa yang sama harus sepakat sampai beberapa µs
  const code = `volatile unsigned long tA = 0, tB = 0; volatile byte k = 0;
void isr() { if (digitalRead(2) == LOW) tA = micros(); else { tB = micros(); k++; } }
void setup() { Serial.begin(115200); pinMode(2, INPUT); attachInterrupt(digitalPinToInterrupt(2), isr, CHANGE); }
void loop() {
  static byte seen = 0;
  if (k != seen) { seen = k; Serial.print("isr,"); Serial.println(tB - tA); }
  delay(50);
}`;
  const { s } = boot({ parts: PG_PARTS({ cardW: 0.4, speed: 2 }), wires: PG_WIRES, code });
  s.runFor(100);
  for (let i = 1; i <= 5; i++) {
    s.setPartProp('pg', 'pass', i);
    s.runFor(300);
  }
  // 0,4 cm @ 2 m/s = 2 ms: kedua tepi jatuh di dalam SATU frame 16 ms — interupsi lama (dicuplik per frame) melewatkannya
  const w = lines(s).filter((l) => l.startsWith('isr,')).map((l) => Number(l.slice(4)));
  check('ISR CHANGE: pulsa 2 ms di dalam satu frame tetap tertangkap (5 lintasan)', w.length, 5, () => lines(s).join(' | '));
  check('ISR CHANGE: micros() di ISR = waktu tepi (2000 µs ±6 %, ±8 µs resolusi)', w.every((x) => near(x, 2000, 130)), true, () => w.join(' '));
  check('ISR: tanpa peringatan', s.snapshot().warnings, []);
}
{
  // polling digitalRead + micros, pulseIn, dan ISR pada lintasan yang sama → sepakat ±12 µs
  const code = `volatile unsigned long ia = 0, ib = 0;
void isr() { if (digitalRead(2) == LOW) ia = micros(); else ib = micros(); }
void setup() { Serial.begin(115200); pinMode(2, INPUT); attachInterrupt(digitalPinToInterrupt(2), isr, CHANGE); }
void loop() {
  while (digitalRead(2) == HIGH) {}
  unsigned long a = micros();
  while (digitalRead(2) == LOW) {}
  unsigned long b = micros();
  delay(30);
  Serial.print(b - a); Serial.print(","); Serial.println(ib - ia);
}`;
  const { s } = boot({ parts: PG_PARTS({ cardW: 3, speed: 1.5 }), wires: PG_WIRES, code });
  s.runFor(100);
  for (let i = 1; i <= 4; i++) {
    s.setPartProp('pg', 'pass', i);
    s.runFor(300);
  }
  const pairs = lines(s).map((l) => l.split(',').map(Number));
  check('poll vs ISR: 4 lintasan tercatat', pairs.length, 4, () => lines(s).join(' | '));
  check('poll vs ISR: selisih ≤ 12 µs (resolusi micros 4 µs + putaran poll)', pairs.every(([p, q]) => Math.abs(p - q) <= 12), true, () => JSON.stringify(pairs));
  check('poll: lebar 20 ms ±6 %', pairs.every(([p]) => near(p, 20000, 1200)), true, () => JSON.stringify(pairs));
}
{
  // pulseIn melewati pulsa yang sedang berlangsung & batas waktu
  const { s } = boot({
    parts: PG_PARTS({ blocked: false }),
    wires: PG_WIRES,
    code: `void setup() { Serial.begin(115200); pinMode(2, INPUT); }
void loop() {
  unsigned long w = pulseIn(2, LOW, 200000);
  Serial.println(w);
  delay(100);
}`,
  });
  s.runFor(1000);
  check('pulseIn: tanpa kartu → 0 setelah batas waktu', lines(s).every((l) => l === '0') && lines(s).length >= 2, true, () => lines(s).join(' '));
  s.setPartProp('pg', 'blocked', true);
  s.runFor(500);
  const n0 = lines(s).length;
  s.setPartProp('pg', 'blocked', false);
  s.runFor(500);
  check('pulseIn: pulsa yang sudah berlangsung saat dipanggil tidak dihitung (seperti Arduino asli)', lines(s).slice(n0).every((l) => l === '0'), true, () => lines(s).slice(n0).join(' '));
}
{
  // ISR untuk pin biasa tetap dicuplik per frame (tombol) — perilaku lama tidak berubah
  const { s } = boot({
    parts: [
      { id: 'uno', type: 'uno', x: -60, z: 0 },
      { id: 'tb', type: 'button', x: 60, z: 0 },
    ],
    wires: [
      { a: 'uno.5V', b: 'tb.VCC' },
      { a: 'uno.GND', b: 'tb.GND' },
      { a: 'uno.D2', b: 'tb.OUT' },
    ],
    code: `volatile int n = 0; void isr() { n++; }
void setup() { Serial.begin(115200); pinMode(2, INPUT); attachInterrupt(digitalPinToInterrupt(2), isr, RISING); }
void loop() { Serial.println(n); delay(100); }`,
  });
  s.runFor(200);
  s.setPartProp('tb', 'pressed', true);
  s.runFor(100);
  s.setPartProp('tb', 'pressed', false);
  s.runFor(200);
  check('ISR pin biasa (tombol): tetap 1 kali per tekan', lines(s).at(-1), '1');
}
{
  // elektromagnet: bola lepas pada jam digitalWrite + jeda magnet 3–9 ms; waktu ke G1 sesuai fisika
  const { s } = boot({
    parts: [
      { id: 'uno', type: 'uno', x: -90, z: 0 },
      { id: 'ff', type: 'freefall', x: 70, z: 0, props: { h1: 30, h2: 80 } },
    ],
    wires: [
      { a: 'uno.5V', b: 'ff.VCC' },
      { a: 'uno.GND', b: 'ff.GND' },
      { a: 'uno.D7', b: 'ff.MAG' },
      { a: 'uno.D2', b: 'ff.G1' },
      { a: 'uno.D3', b: 'ff.G2' },
    ],
    code: `void setup() { Serial.begin(115200); pinMode(7, OUTPUT); pinMode(2, INPUT); pinMode(3, INPUT); digitalWrite(7, HIGH); delay(300); }
void loop() {
  unsigned long t0 = micros();
  digitalWrite(7, LOW);
  while (digitalRead(2) == HIGH) {}
  unsigned long t1 = micros();
  while (digitalRead(3) == HIGH) {}
  unsigned long t2 = micros();
  Serial.print(t1 - t0); Serial.print(","); Serial.println(t2 - t0);
  delay(1500); digitalWrite(7, HIGH); delay(500);
}`,
  });
  s.runFor(4500);
  const rows = lines(s).map((l) => l.split(',').map(Number));
  // bola memotong berkas saat tepi bawahnya (h − r) sampai garis berkas
  const r = 0.008;
  const tG1 = Math.sqrt((2 * (0.3 - r)) / G) * 1e6;
  const tG2 = Math.sqrt((2 * (0.8 - r)) / G) * 1e6;
  check('magnet: dua jatuhan tercatat', rows.length >= 2, true, () => lines(s).join(' | '));
  check('magnet: waktu ke G1 = √(2h/g) + jeda magnet 3–9 ms', rows.every(([a]) => a - tG1 > 2500 && a - tG1 < 9600), true, () => `${JSON.stringify(rows)} teori ${tG1.toFixed(0)}`);
  check('magnet: G1→G2 sesuai jatuh bebas (±0,5 %)', rows.every(([a, b]) => rel(b - a, tG2 - tG1) < 0.005), true, () => `${JSON.stringify(rows)} teori ${(tG2 - tG1).toFixed(0)}`);
  check('magnet: bola dipasang lagi lalu jatuh lagi (jeda acak berbeda)', rows.length >= 2 && rows[0][0] !== rows[1][0], true);
}
{
  // tombol Inspector (tanpa MAG): lepas lalu pasang lagi
  const { s } = boot({
    parts: [
      { id: 'uno', type: 'uno', x: -90, z: 0 },
      { id: 'ff', type: 'freefall', x: 70, z: 0 },
    ],
    wires: [
      { a: 'uno.5V', b: 'ff.VCC' },
      { a: 'uno.GND', b: 'ff.GND' },
      { a: 'uno.D2', b: 'ff.G1' },
    ],
    code: `void setup() { Serial.begin(115200); pinMode(2, INPUT); }
void loop() {
  while (digitalRead(2) == HIGH) {}
  unsigned long a = micros();
  while (digitalRead(2) == LOW) {}
  Serial.println(micros() - a);
}`,
  });
  s.runFor(300);
  check('Inspector: bola siap di atas', s.snapshot().parts.ff?.phase, 'siap');
  s.setPartProp('ff', 'drop', 1);
  s.runFor(150);
  check('Inspector: bola jatuh setelah "Lepas bola"', s.snapshot().parts.ff?.phase, 'jatuh');
  s.runFor(800);
  check('Inspector: bola di dasar', s.snapshot().parts.ff?.phase, 'mendarat');
  const v = 0.016 / (Number(lines(s)[0]) / 1e6);
  check('Inspector: v di G1 (20 cm) ≈ √(2gh) ±1 %', rel(v, Math.sqrt(2 * G * 0.2)) < 0.01, true, () => String(v));
  s.setPartProp('ff', 'drop', 2);
  s.runFor(100);
  check('Inspector: "Pasang bola lagi" mengembalikan bola ke atas', s.snapshot().parts.ff?.phase, 'siap');
}

// ─────────────────────── 3. akurasi dari sketsa misi ───────────────────────
{
  const { s, log } = boot({ missionId: 'jatuh-bebas-g', autoWire: true });
  s.runFor(26000);
  const g = log.column('g').filter(Number.isFinite);
  const st = stats(g);
  check('65: 8 percobaan tercatat di tab Data', g.length, 8, () => lines(s).join(' | '));
  check('65: rata-rata g dalam ±2 % dari 9,8 m/s²', rel(st.mean, G) < 0.02, true, () => JSON.stringify(st));
  check('65: setiap percobaan dalam ±2 %', g.every((x) => rel(x, G) < 0.02), true, () => g.join(' '));
  check('65: hambatan udara → g sedikit di bawah 9,8', st.mean < G, true, () => String(st.mean));
  check('65: kolom data n,v1,v2,dt,g', log.cols, ['n', 'v1', 'v2', 'dt', 'g']);
  check('65: tanpa peringatan', s.snapshot().warnings, []);
}
{
  const { s, log } = boot({ missionId: 'bandul-periode', autoWire: true });
  const Ls = [20, 40, 60, 80, 100, 120];
  for (const L of Ls) {
    s.setPartProp('bandul', 'L', L);
    s.runFor(Math.ceil(2 * Math.PI * Math.sqrt(L / 100 / G) * 6 * 1000));
  }
  const L = log.column('L');
  const T = log.column('T');
  const bad = L.map((l, i) => [l, T[i]]).filter(([l, t]) => rel(t, 2 * Math.PI * Math.sqrt(l / G)) > 0.01);
  check('66: setiap L terukur (≥ 2 periode)', Ls.every((x) => L.filter((l) => Math.abs(l - x / 100) < 0.005).length >= 2), true, () => JSON.stringify(L));
  check('66: periode dalam ±1 % dari 2π√(L/g) (simpangan 8°)', bad, []);
  const fit = linreg(L, log.column('T2'))!;
  const g = (4 * Math.PI ** 2) / fit.slope;
  check('66: g dari regresi T² terhadap L dalam ±1 %', rel(g, G) < 0.01, true, () => JSON.stringify({ fit, g }));
  check('66: R² > 0,9999', fit.r2 > 0.9999, true, () => String(fit.r2));
  check('66: tanpa peringatan', s.snapshot().warnings, []);
  // sudut besar: periode lebih panjang dari rumus sudut kecil (sesuai integral eliptik)
  s.setPartProp('bandul', 'L', 50);
  s.setPartProp('bandul', 'amp', 45);
  log.clear();
  s.runFor(9000);
  const T45 = stats(log.column('T')).median;
  const want = pendulumPeriod(0.5, G, (45 * Math.PI) / 180);
  check('66: simpangan 45° → periode ±4 % lebih panjang, sesuai T eksak (±0,5 %)', rel(T45, want) < 0.005 && T45 / (2 * Math.PI * Math.sqrt(0.5 / G)) > 1.035, true, () => `${T45} vs ${want}`);
}

// ─────────────────────── 4. tab Data (fungsi murni) ───────────────────────
{
  check('parse: judul t,s,v', parseDataLine('t,s,v'), { kind: 'header', names: ['t', 's', 'v'] });
  check('parse: judul dipisah tab & titik koma', parseDataLine('L(cm)\tT;T2'), { kind: 'header', names: ['L(cm)', 'T', 'T2'] });
  check('parse: CSV angka', parseDataLine('0.12,3.5,-2e3\r'), { kind: 'row', values: [0.12, 3.5, -2000] });
  check('parse: dipisah spasi/tab', parseDataLine('  1  2.5\t-3 '), { kind: 'row', values: [1, 2.5, -3] });
  check('parse: pasangan label: nilai (satuan diabaikan)', parseDataLine('suhu: 30.2 C, lembap=61 %'), { kind: 'pairs', names: ['suhu', 'lembap'], values: [30.2, 61] });
  check('parse: pasangan dipisah spasi', parseDataLine('t: 0.5 s: 12'), { kind: 'pairs', names: ['t', 's'], values: [0.5, 12] });
  check('parse: kalimat biasa diabaikan', [parseDataLine('Bola dilepas'), parseDataLine('Suhu 28.5 C (inti 1)'), parseDataLine('Sekarang rumus 40.2 cm | map 40 cm'), parseDataLine('')], [null, null, null, null]);
  check('parse: kata tunggal bukan judul', parseDataLine('Selesai'), null);

  const log = new DataLog();
  log.feed('Mulai\nt,s', 0.1);
  log.feed(',v\n0,0,', 0.2);
  log.feed('0\n1,2,4\n', 0.5);
  log.feed('2,8,8\n3,18,12\nx: 7\n', 1.0);
  check('rekam: judul terbagi potongan & baris lengkap', log.cols, ['t', 's', 'v', 'x']);
  check('rekam: 5 baris data', log.rows.length, 5);
  check('rekam: waktu baris = waktu awal baris dicetak', log.column(T_COL), [0.2, 0.5, 1, 1, 1]);
  check('rekam: kolom pasangan baru, sel lain NaN', log.column('x').map((v) => (Number.isNaN(v) ? null : v)), [null, null, null, null, 7]);
  check('rekam: kolom t', log.column('t').slice(0, 4), [0, 1, 2, 3]);

  // kolom turunan
  check('turunan: nama', [
    derivedName({ src: 'd', op: 'sq' }), derivedName({ src: 'd', op: 'sqrt' }), derivedName({ src: 'd', op: 'inv' }),
    derivedName({ src: 'd', op: 'inv2' }), derivedName({ src: 'd', op: 'ln' }), derivedName({ src: 'd', op: 'scale', k: 100 }),
  ], ['d²', '√d', '1/d', '1/d²', 'ln d', '100·d']);
  check('turunan: nilai', [applyOp('sq', 3), applyOp('sqrt', 16), applyOp('inv', 4), applyOp('inv2', 2), applyOp('ln', Math.E), applyOp('scale', 2.5, 4)], [9, 4, 0.25, 0.25, 1, 10]);
  check('turunan: tak terdefinisi → NaN', [applyOp('sqrt', -1), applyOp('inv', 0), applyOp('inv2', 0), applyOp('ln', 0), applyOp('ln', -2)].every(Number.isNaN), true);
  const sq = log.addDerived({ src: 't', op: 'sq' });
  check('turunan: kolom t² tersedia & dihitung', log.column(sq).slice(0, 4), [0, 1, 4, 9]);
  check('turunan: s terhadap t² lurus (s = 2t²)', linreg(log.column(sq), log.column('s'))?.slope, 2);
  log.addDerived({ src: 't', op: 'sq' });
  check('turunan: tidak ganda', log.allColumns().filter((c) => c === 't²').length, 1);
  log.addDerived({ src: sq, op: 'scale', k: 0.5 });
  check('turunan bertingkat: 0.5·t²', log.column('0.5·t²').slice(0, 4), [0, 0.5, 2, 4.5]);
  log.removeDerived('0.5·t²');
  check('turunan: bisa dihapus', log.allColumns().includes('0.5·t²'), false);

  // regresi & statistik dengan nilai acuan
  const fit = linreg([1, 2, 3, 4, 5], [2.1, 3.9, 6.2, 7.8, 10.1])!;
  check('regresi: gradien 1,99', near(fit.slope, 1.99, 1e-9), true, () => JSON.stringify(fit));
  check('regresi: titik potong 0,05', near(fit.intercept, 0.05, 1e-9), true, () => JSON.stringify(fit));
  check('regresi: R² 0,997305', near(fit.r2, 0.9973053, 1e-6), true, () => JSON.stringify(fit));
  check('regresi: garis sempurna R² = 1', linreg([0, 1, 2], [5, 3, 1])?.r2, 1);
  check('regresi: NaN dilewati, X sama semua → null', [linreg([1, NaN, 3], [2, 5, 6])?.n, linreg([2, 2, 2], [1, 2, 3])], [2, null]);
  const st = stats([10, 12, 11, 13, 54]);
  check('statistik: rata-rata, median, min, maks', [st.mean, st.median, st.min, st.max, st.n], [20, 12, 10, 54, 5]);
  check('statistik: simpangan baku sampel (n − 1)', near(st.sd, Math.sqrt((100 + 64 + 81 + 49 + 1156) / 4), 1e-9), true, () => String(st.sd));
  check('statistik: pencilan 1,5·IQR', [st.q1, st.q3, st.outliers], [11, 13, 1]);
  check('statistik: median jumlah genap', stats([4, 1, 3, 2]).median, 2.5);
  check('statistik: kosong', stats([NaN]).n, 0);

  // CSV
  const csv = new DataLog();
  csv.addLine('a,b', 0);
  csv.addLine('1,2', 0.25);
  csv.addLine('3,4', 0.5);
  csv.addDerived({ src: 'a', op: 'sq' });
  check('CSV: judul + baris + kolom turunan', csv.toCSV(), 't_sim,a,b,a²\n0.25,1,2,1\n0.5,3,4,9\n');
  // memori terbatas
  const small = new DataLog(3);
  for (let i = 0; i < 6; i++) small.addLine(String(i), i);
  check('memori: penyangga berhenti di batas & ditandai penuh', [small.rows.length, small.full], [3, true]);
  small.clear();
  check('Hapus: kosong lagi', [small.rows.length, small.cols.length, small.full], [0, 0, false]);
  // Hapus di tengah percobaan: judul kolom (dicetak sekali di setup) tetap berlaku
  csv.clear();
  csv.addLine('5,6', 1);
  check('Hapus: judul & kolom turunan tetap, baris baru memakai nama kolom', [csv.cols, csv.column('a²'), csv.rows.length], [['a', 'b'], [25], 1]);
  csv.reset();
  check('reset: judul & turunan ikut hilang', [csv.cols, csv.derived.length, csv.header], [[], 0, null]);
}
{
  // waktu baris dari jam simulasi saat Serial.print (bukan saat ditampilkan)
  const { s, log } = boot({
    parts: [{ id: 'uno', type: 'uno', x: 0, z: 0 }],
    wires: [],
    code: `void setup() { Serial.begin(115200); Serial.println("k,x"); }
void loop() { static int k = 0; delay(250); k++; Serial.print(k); Serial.print(","); Serial.println(k * k); if (k >= 4) while (true) delay(1000); }`,
  });
  s.runFor(1500);
  check('sadap Serial: 4 baris', log.rows.length, 4);
  check('sadap Serial: waktu tiap baris 0,25 s ±2 ms', log.column(T_COL).every((t, i) => near(t, 0.25 * (i + 1), 0.002)), true, () => JSON.stringify(log.column(T_COL)));
  check('sadap Serial: keluaran Serial tetap utuh', lines(s), ['k,x', '1,1', '2,4', '3,9', '4,16']);
}

// ─────────────────────── 5. misi 65–72 ───────────────────────
check('8 misi fisika, nomor 65–72', MISSIONS_FISIKA.map((m) => m.no), ['65', '66', '67', '68', '69', '70', '71', '72']);
check('misi fisika terdaftar tepat sekali di MISSIONS', MISSIONS_FISIKA.every((m) => MISSIONS.filter((x) => x.id === m.id).length === 1), true);
check('alat praktikum ada di katalog', ['photogate', 'freefall', 'pendulum', 'optbench'].every((t) => CATALOG[t as keyof typeof CATALOG]?.category === 'praktikum'), true);
for (const m of MISSIONS_FISIKA) {
  check(`${m.id}: normalizeMission menerima misi`, normalizeMission(m).wires.length, m.wires.length);
  check(`${m.id}: kode berkomentar dengan setup/loop`, m.code.includes('void setup()') && m.code.includes('void loop()') && (m.code.match(/\/\//g) ?? []).length >= 5, true);
  check(`${m.id}: runHint, tryIt, learn terisi`, m.runHint.length > 40 && m.tryIt.length >= 3 && m.learn.length >= 4, true);
  check(`${m.id}: mengarahkan ke tab Data`, /tab Data/.test(m.runHint), true);
  check(`${m.id}: setiap kabel punya catatan`, m.wires.every((w) => w.note.length > 5), true);
  const rects = m.parts.map((p) => ({ id: p.id, r: footprint(p.type, { x: p.x, z: p.z, rot: p.rot ?? 0 }) }));
  const ov: string[] = [];
  for (let i = 0; i < rects.length; i++) for (let j = i + 1; j < rects.length; j++) if (overlap(rects[i].r, rects[j].r)) ov.push(`${rects[i].id}×${rects[j].id}`);
  check(`${m.id}: komponen tidak tumpang tindih`, ov, []);
  const off = m.parts.filter((p) => {
    const [cx, cz] = clampToBench(p.x, p.z);
    const r = rects.find((x) => x.id === p.id)!.r;
    return cx !== p.x || cz !== p.z || r.x0 < -BENCH.w / 2 || r.x1 > BENCH.w / 2 || r.z0 < -BENCH.d / 2 || r.z1 > BENCH.d / 2;
  }).map((p) => p.id);
  check(`${m.id}: semua komponen di atas alas`, off, []);
  const s = createSimulation({ missionId: m.id, autoWire: true, seed: 2 });
  check(`${m.id}: rangkai otomatis menuntaskan semua langkah`, s.snapshot().stepsDone.every(Boolean), true);
  const pr = s.check();
  check(`${m.id}: rangkaian tanpa error/peringatan`, [pr.errors, pr.warnings], [[], []]);
  const r = s.start();
  check(`${m.id}: sketsa terkompilasi`, r.ok, true, () => JSON.stringify(r));
  if (m.id === 'glb-glbb-mobil') s.setWorld('track', { walls: true });
  s.runFor(3000);
  check(`${m.id}: berjalan 3 dtk tanpa peringatan`, s.snapshot().warnings, []);
  const c = curriculumOf(m.id);
  check(`${m.id}: kurikulum lengkap (jenjang, mapel, fase, tujuan, LKPD, refleksi)`,
    !!c && c.jenjang.length > 0 && c.mapel.length > 0 && (c.fase?.length ?? 0) > 0 && c.tujuan.length >= 2 && c.tujuan.every((t) => t.startsWith('Peserta didik dapat')) &&
      (c.tabel?.kolom.length ?? 0) >= 3 && (c.tabel?.baris ?? 0) > 0 && (c.pertanyaan?.length ?? 0) >= 3, true);
  const kuis = c?.kuis ?? [];
  check(`${m.id}: 3–5 soal kuis valid dengan penjelasan`,
    kuis.length >= 3 && kuis.length <= 5 && kuis.every((k) => k.pilihan.length >= 3 && k.benar >= 0 && k.benar < k.pilihan.length && new Set(k.pilihan).size === k.pilihan.length && (k.alasan?.length ?? 0) > 10), true);
}
check('kurikulum fisika hanya untuk misi 65–72', Object.keys(CUR_FISIKA).sort(), MISSIONS_FISIKA.map((m) => m.id).sort());

{
  // 67 GLB & GLBB
  const { s, log } = boot({ missionId: 'glb-glbb-mobil', autoWire: true });
  s.setWorld('track', { walls: true });
  s.runFor(5000);
  const fit = linreg(log.column('t'), log.column('s'))!;
  check('67 GLB: s–t lurus (R² > 0,999)', fit.r2 > 0.999, true, () => JSON.stringify(fit));
  check('67 GLB: kecepatan 20–35 cm/s', fit.slope > 20 && fit.slope < 35, true, () => JSON.stringify(fit));
  check('67 GLB: berhenti sebelum dinding', (s.snapshot().robot?.dist ?? 0) > 10, true, () => JSON.stringify(s.snapshot().robot));
  check('67 GLB: tanpa peringatan', s.snapshot().warnings, []);
  const m = MISSIONS.find((x) => x.id === 'glb-glbb-mobil')!;
  const { s: s2, log: l2 } = boot({ mission: { ...m, code: m.code.replace('const int MODE = 1;', 'const int MODE = 2;') }, autoWire: true });
  s2.setWorld('track', { walls: true });
  s2.runFor(5000);
  const t = l2.column('t');
  const v = l2.column('v');
  const sel = t.map((x, i) => [x, v[i]]).filter(([x]) => x >= 0.3 && x <= 2.0);
  const fv = linreg(sel.map((p) => p[0]), sel.map((p) => p[1]))!;
  // v dari selisih 0,1 s berderau (posisi robot diperbarui per frame) — regresi tetap memberi a yang stabil
  check('67 GLBB: v–t naik teratur (gradien 14–26 cm/s², R² > 0,7)', fv.slope > 14 && fv.slope < 26 && fv.r2 > 0.7, true, () => JSON.stringify(fv));
  l2.addDerived({ src: 't', op: 'sq' });
  const fs = linreg(l2.column('t²'), l2.column('s'))!;
  check('67 GLBB: s–t² hampir lurus (R² > 0,98)', fs.r2 > 0.98, true, () => JSON.stringify(fs));
}
{
  // 68 pendinginan Newton: k = 1/60 s⁻¹ (konstanta waktu termal DHT di circuit.ts)
  const { s, log } = boot({ missionId: 'pendinginan-newton', autoWire: true });
  s.runFor(250000);
  log.addDerived({ src: 'dT', op: 'ln' });
  const fit = linreg(log.column('t'), log.column('ln dT'))!;
  check('68: ±60 baris pendinginan', log.rows.length >= 55 && log.rows.length <= 62, true, () => String(log.rows.length));
  check('68: suhu awal ≈ 45 °C, akhir mendekati suhu ruang', near(log.column('T')[0], 45, 0.6) && log.column('dT').at(-1)! < 4, true, () => `${log.column('T')[0]} ${log.column('dT').at(-1)}`);
  check('68: ln dT terhadap t lurus (R² > 0,99)', fit.r2 > 0.99, true, () => JSON.stringify(fit));
  check('68: k = −gradien ≈ 1/60 s⁻¹ (±10 %)', rel(-fit.slope, 1 / 60) < 0.1, true, () => JSON.stringify(fit));
  check('68: tanpa peringatan', s.snapshot().warnings, []);
}
{
  // 69 hukum kuadrat terbalik: gradien E terhadap 1/d² (d dalam cm) = I·10⁴ = 18·10⁴
  const { s, log } = boot({ missionId: 'cahaya-kuadrat-terbalik', autoWire: true });
  for (const d of [10, 15, 20, 30, 40, 60]) {
    s.setPartProp('optik', 'dist', d);
    s.runFor(2200);
  }
  const fit = linreg(log.column('d'), log.column('E'));
  log.addDerived({ src: 'd', op: 'inv2' });
  const f2 = linreg(log.column('1/d²'), log.column('E'))!;
  check('69: E–d tidak lurus (R² < 0,9)', (fit?.r2 ?? 1) < 0.9, true, () => JSON.stringify(fit));
  check('69: E–1/d² lurus (R² > 0,999)', f2.r2 > 0.999, true, () => JSON.stringify(f2));
  check('69: I = gradien/10⁴ ≈ 18 cd (±3 %)', rel(f2.slope / 1e4, 18) < 0.03, true, () => JSON.stringify(f2));
  check('69: kotak gelap → titik potong ≈ 0 (< 10 lux)', Math.abs(f2.intercept) < 10, true, () => JSON.stringify(f2));
  s.setPartProp('optik', 'gelap', false);
  log.clear();
  for (const d of [15, 30, 60]) {
    s.setPartProp('optik', 'dist', d);
    s.runFor(2200);
  }
  log.addDerived({ src: 'd', op: 'inv2' });
  const f3 = linreg(log.column('1/d²'), log.column('E'))!;
  check('69: kotak dibuka → cahaya ruang menaikkan titik potong (> 40 lux), gradien tetap', f3.intercept > 40 && rel(f3.slope / 1e4, 18) < 0.05, true, () => JSON.stringify(f3));
}
{
  // 70 bunyi: ln f terhadap n bergradien ln2/12, buzzer berbunyi di frekuensi itu
  const { s, log } = boot({ missionId: 'bunyi-frekuensi-nada', autoWire: true });
  const hz: number[] = [];
  for (let i = 0; i < 40; i++) {
    s.runFor(200);
    const h = Number(s.snapshot().parts.buzzer?.hz ?? 0);
    if (h > 0 && !hz.some((x) => Math.abs(x - h) < 1)) hz.push(h);
  }
  log.addDerived({ src: 'f', op: 'ln' });
  const fit = linreg(log.column('n'), log.column('ln f'))!;
  check('70: 8 nada tercatat', log.rows.length, 8);
  check('70: gradien ln f–n = ln2/12 (±0,1 %)', rel(fit.slope, Math.LN2 / 12) < 0.001, true, () => JSON.stringify(fit));
  check('70: T = 10⁶/f', log.column('T').every((T, i) => rel(T, 1e6 / log.column('f')[i]) < 1e-3), true);
  check('70: buzzer membunyikan 8 frekuensi berbeda (Do 262 … Do\' 523 Hz)', hz.length === 8 && near(Math.min(...hz), 261.6, 1) && near(Math.max(...hz), 523.3, 1), true, () => hz.join(' '));
}
{
  // 71 kalibrasi: gradien = 58,3 µs/cm → v bunyi 343 m/s
  const { s, log } = boot({ missionId: 'kalibrasi-sensor-linear', autoWire: true });
  s.runFor(300);
  for (const d of [10, 20, 40, 60, 80, 100]) {
    s.setPartProp('sonar', 'distance', d);
    s.sendSerial(`${d}\n`);
    s.runFor(1200);
  }
  const fit = linreg(log.column('jarak'), log.column('durasi'))!;
  check('71: 6 pasangan kalibrasi (baris "Sekarang …" tidak ikut)', [log.rows.length, log.cols], [6, ['jarak', 'durasi']]);
  check('71: durasi = a·jarak + b, a ≈ 58,3 µs/cm (±1 %)', rel(fit.slope, 58.31) < 0.01, true, () => JSON.stringify(fit));
  check('71: kecepatan bunyi 2/a ≈ 343 m/s (±1 %)', rel(2e4 / fit.slope, 343) < 0.01, true);
  check('71: R² > 0,9999', fit.r2 > 0.9999, true, () => String(fit.r2));
  check('71: tanpa peringatan', s.snapshot().warnings, []);
}
{
  // 72 statistik: gangguan → pencilan, rata-rata < median; tanpa gangguan sebaran kecil
  const run = (gangguan: boolean) => {
    const m = MISSIONS.find((x) => x.id === 'statistik-data-sensor')!;
    const parts = m.parts.map((p) => (p.id === 'optik' ? { ...p, props: { ...p.props, gangguan } } : p));
    const { s, log } = boot({ mission: { ...m, parts }, autoWire: true });
    s.runFor(17000);
    return { st: stats(log.column('lux')), warn: s.snapshot().warnings };
  };
  const a = run(true);
  const b = run(false);
  check('72: 150 bacaan', [a.st.n, b.st.n], [150, 150]);
  check('72: median ≈ 200 lux (E = 18/0,3²)', near(a.st.median, 200, 6) && near(b.st.median, 200, 4), true, () => JSON.stringify([a.st, b.st]));
  check('72: gangguan → ada pencilan & rata-rata < median', a.st.outliers >= 2 && a.st.mean < a.st.median, true, () => JSON.stringify(a.st));
  check('72: tanpa gangguan simpangan baku jauh lebih kecil', b.st.sd < a.st.sd / 3, true, () => JSON.stringify([a.st.sd, b.st.sd]));
  check('72: tanpa peringatan', [a.warn, b.warn], [[], []]);
}

// ── judul kolom tercetak sebelum Rekam tetap dipakai ──
{
  const log = new DataLog();
  log.watchHeader('Mulai\nvolume_');
  log.watchHeader('mL,pH\n');
  log.addLine('1.5,3.2', 0.1);
  check('Data: judul dari potongan Serial sebelum merekam dipakai', log.cols, ['volume_mL', 'pH']);
}

console.log(`\n${pass} lulus, ${fail} gagal`);
process.exit(fail ? 1 : 0);

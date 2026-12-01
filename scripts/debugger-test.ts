// Uji debugger sketsa (titik henti, langkah, panel variabel): npx tsx scripts/debugger-test.ts
import { createSimulation, type DebugVar, type SimulationSession } from '../src/core';

let pass = 0;
let fail = 0;
function check(name: string, got: unknown, want: unknown) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (ok) pass++;
  else fail++;
  console.log(`${ok ? '  ok ' : 'GAGAL'} ${name}${ok ? '' : `\n      dapat: ${JSON.stringify(got)}\n      harap: ${JSON.stringify(want)}`}`);
}

type P = { id: string; type: any; props?: Record<string, any> };
type W = { a: string; b: string };
function boot(board: 'uno' | 'esp32', code: string, bps: number[] = [], parts: P[] = [], wires: W[] = []): SimulationSession {
  const s = createSimulation({ parts: [{ id: board, type: board }, ...parts], wires, code, seed: 3 });
  s.debug.setBreakpoints(bps);
  const r = s.start();
  if (!r.ok) throw new Error(JSON.stringify(r));
  return s;
}
/** jalankan sampai debugger berhenti (atau batas waktu simulasi habis) */
function until(s: SimulationSession, maxMs = 3000): boolean {
  for (let t = 0; t < maxMs && !s.debug.paused; t += 10) s.step(0.01);
  return s.debug.paused;
}
const vars = (list: DebugVar[] | undefined) => Object.fromEntries((list ?? []).map((v) => [v.name, v.value]));
const types = (list: DebugVar[] | undefined) => Object.fromEntries((list ?? []).map((v) => [v.name, v.type]));
const line = (s: SimulationSession) => s.debug.stop?.line ?? 0;

const DASAR = `int hitung = 0;
float suhu = 21.5;
int data[5] = {1, 2, 3, 4, 5};
String nama = "DEV-IO";
char buf[8] = "abc";
const int LED = 13;

int kali(int a, int b) {
  int hasil = a * b;
  return hasil;
}

void setup() {
  Serial.begin(9600);
  pinMode(LED, OUTPUT);
}

void loop() {
  int lokal = hitung * 2;
  hitung++;
  int k = kali(hitung, 3);
  data[0] = k;
  Serial.println(k);
  delay(100);
}
`;

// ───────── titik henti, jam beku, variabel ─────────
{
  const s = boot('uno', DASAR, [20]);
  check('berhenti di titik henti', until(s), true);
  check('baris 20', line(s), 20);
  check('alasan: titik henti', s.debug.stop?.reason, 'breakpoint');
  check('fungsi loop()', s.debug.stop?.fn, 'loop');
  check('tugas loopTask', s.debug.stop?.task, 'loopTask');
  const c0 = s.peek().clockUs;
  s.runFor(500);
  check('jam simulasi membeku saat berhenti', s.peek().clockUs, c0);
  check('masih berhenti setelah runFor', s.debug.paused, true);
  check('jam berhenti = jam saat titik henti', Math.abs(c0 - (s.debug.stop?.clockUs ?? 0)) < 1, true);
  const v = s.debugView()!;
  check('global: nilai', vars(v.globals), { hitung: '0', suhu: '21.5', data: '{1, 2, 3, 4, 5}', nama: '"DEV-IO"', buf: '"abc"' });
  check('global: tipe', types(v.globals), { hitung: 'int', suhu: 'float', data: 'int[5]', nama: 'String', buf: 'char[8]' });
  check('konstanta terpisah', vars(v.consts), { LED: '13' });
  check('lokal: hanya yang sudah dalam cakupan', vars(v.locals), { lokal: '0' });

  s.debug.step();
  check('Langkah → baris 21', until(s) && line(s), 21);
  check('lokal k terlihat (belum diisi)', vars(s.debugView()!.locals), { lokal: '0', k: '—' });
  check('hitung sudah naik', vars(s.debugView()!.globals).hitung, '1');
  s.debug.step();
  check('Langkah masuk ke kali() baris 9', until(s) && line(s), 9);
  check('fungsi kali()', s.debug.stop?.fn, 'kali');
  check('kedalaman 2', s.debug.stop?.depth, 2);
  check('lokal parameter a, b', vars(s.debugView()!.locals), { a: '1', b: '3', hasil: '—' });
  s.debug.step();
  check('Langkah → baris 10', until(s) && line(s), 10);
  check('hasil = 3', vars(s.debugView()!.locals).hasil, '3');
  s.debug.step();
  check('Langkah keluar dari kali() → baris 22', until(s) && line(s), 22);
  check('k = 3', vars(s.debugView()!.locals).k, '3');
  s.debug.stepOver();
  check('Langkah lewati → baris 23', until(s) && line(s), 23);
  check('data[0] = 3', vars(s.debugView()!.globals).data, '{3, 2, 3, 4, 5}');
  check('Serial belum mencetak', s.snapshot().serial, '');
  s.debug.stepOver();
  check('Langkah lewati → baris 24', until(s) && line(s), 24);
  check('Serial mencetak 3', s.snapshot().serial, '3\n');
  s.debug.resume();
  check('Lanjut → titik henti lagi di baris 20', until(s) && line(s), 20);
  check('putaran kedua: hitung = 1', vars(s.debugView()!.globals).hitung, '1');
  check('waktu ±100 ms berlalu', Math.round((s.debug.stop!.clockUs - c0) / 1000), 100);

  // langkah lewati di atas panggilan fungsi
  s.debug.step();
  until(s);
  s.debug.stepOver();
  check('Langkah lewati melompati kali() → baris 22', until(s) && line(s), 22);
  check('k = 6', vars(s.debugView()!.locals).k, '6');

  // hapus titik henti + Lanjut: kembali ke mode biasa (tanpa pemeriksaan per pernyataan)
  s.debug.setBreakpoints([]);
  check('masih berhenti setelah titik henti dihapus', s.debug.paused, true);
  s.debug.resume();
  check('debugger nonaktif setelah Lanjut tanpa titik henti', s.debug.isActive, false);
  s.runFor(1000);
  check('berjalan normal lagi', s.snapshot().serial.trim().split('\n').length >= 10, true);

  // titik henti dipasang saat berjalan (tanpa unggah ulang)
  s.debug.setBreakpoints([9]);
  check('titik henti baru di kali() kena', until(s) && line(s), 9);
  check('fungsi kali() dipanggil dari loop', s.debug.stop?.fn, 'kali');
  const h = Number(vars(s.debugView()!.globals).hitung);
  check('parameter a = hitung', vars(s.debugView()!.locals).a, String(h));
  s.debug.stepOut();
  check('Langkah keluar → kembali ke loop() baris 22', until(s) && line(s), 22);
  s.stop();
  check('stop melepas debugger', s.debug.attached, false);
}

// ───────── Jeda (pause sekarang) & baris kosong ─────────
{
  const s = boot('uno', DASAR);
  s.runFor(250);
  check('tanpa titik henti: debugger nonaktif', s.debug.isActive, false);
  s.debug.pause();
  check('Jeda langsung membekukan', s.debug.paused, true);
  check('Jeda: alasan pause', s.debug.stop?.reason, 'pause');
  check('Jeda di baris delay (24)', line(s), 24);
  const c0 = s.peek().clockUs;
  s.runFor(300);
  check('Jeda: jam membeku', s.peek().clockUs, c0);
  s.debug.step();
  check('Langkah setelah Jeda → pernyataan berikutnya (baris 19)', until(s) && line(s), 19);
  s.debug.resume();
  check('Lanjut setelah Jeda: nonaktif lagi', s.debug.isActive, false);
  // titik henti di baris kosong/komentar digeser ke pernyataan berikutnya; di '}' terakhir diabaikan
  s.debug.setBreakpoints([18]);
  check('baris 18 (void loop() {) → berhenti di 19', until(s) && line(s), 19);
  check('baris efektif', s.debug.effectiveBreakpoints, [19]);
  s.debug.setBreakpoints([25]);
  check('titik henti di } penutup loop diabaikan', s.debug.effectiveBreakpoints, []);
  s.debug.resume();
  s.runFor(300);
  check('tidak berhenti lagi', s.debug.paused, false);
  s.stop();
}

// ───────── beberapa pernyataan dalam satu baris ─────────
{
  const code = `int a = 0;
int b = 0;
void setup() {}
void loop() {
  a++; b++;
  delay(10);
}
`;
  const s = boot('uno', code, [5]);
  until(s);
  check('satu baris dua pernyataan: berhenti sekali', [line(s), vars(s.debugView()!.globals)], [5, { a: '0', b: '0' }]);
  s.debug.resume();
  until(s);
  check('putaran berikutnya berhenti lagi (bukan di b++)', [line(s), vars(s.debugView()!.globals)], [5, { a: '1', b: '1' }]);
  s.debug.step();
  check('Langkah dari baris 5 → baris 6', until(s) && line(s), 6);
  s.stop();
}

// ───────── titik henti di ISR (attachInterrupt) ─────────
{
  const code = `volatile int tekan = 0;
void hitungIsr() {
  tekan++;
}
void setup() {
  attachInterrupt(digitalPinToInterrupt(2), hitungIsr, RISING);
}
void loop() {
  delay(10);
}
`;
  const parts: P[] = [{ id: 'tb', type: 'button' }];
  const wires: W[] = [{ a: 'uno.D2', b: 'tb.OUT' }, { a: 'uno.5V', b: 'tb.VCC' }, { a: 'uno.GND', b: 'tb.GND' }];
  const s = boot('uno', code, [3], parts, wires);
  s.runFor(100);
  check('ISR belum terpanggil', s.debug.paused, false);
  s.setPartProp('tb', 'pressed', true);
  check('titik henti di ISR kena', until(s, 200) && line(s), 3);
  check('ditandai di dalam ISR', s.debug.stop?.isr, true);
  check('fungsi hitungIsr()', s.debug.stop?.fn, 'hitungIsr');
  check('rt.inIsr tetap true selama berhenti di ISR', s.rt.inIsr, true);
  const c0 = s.peek().clockUs;
  s.runFor(200);
  check('jam membeku di ISR', s.peek().clockUs, c0);
  s.debug.step();
  check('Langkah keluar ISR → kode utama (baris 9)', until(s, 200) && line(s), 9);
  check('bukan lagi ISR', s.debug.stop?.isr, false);
  check('rt.inIsr kembali false', s.rt.inIsr, false);
  check('tekan = 1', vars(s.debugView()!.globals).tekan, '1');
  s.debug.resume();
  s.setPartProp('tb', 'pressed', false);
  s.runFor(50);
  s.setPartProp('tb', 'pressed', true);
  check('ISR kena lagi pada tekan kedua', until(s, 200) && line(s), 3);
  check('isrCount 2', s.rt.isrCount, 2);
  s.debug.setBreakpoints([]);
  s.debug.resume();
  s.setPartProp('tb', 'pressed', false);
  s.runFor(50);
  s.setPartProp('tb', 'pressed', true);
  s.runFor(50);
  check('ISR tetap jalan setelah debugger nonaktif', [s.rt.isrCount, s.rt.inIsr], [3, false]);
  s.stop();
}

// ───────── titik henti di tugas FreeRTOS (xTaskCreate) ─────────
{
  const code = `int a = 0;
int b = 0;
void tugasB(void *p) {
  for (;;) {
    b++;
    vTaskDelay(50);
  }
}
void setup() {
  xTaskCreate(tugasB, "tugasB", 2048, NULL, 1, NULL);
}
void loop() {
  a++;
  delay(20);
}
`;
  const s = boot('esp32', code, [5]);
  check('titik henti di tugas kena', until(s) && line(s), 5);
  check('nama tugas', s.debug.stop?.task, 'tugasB');
  check('id tugas', s.debug.stop?.taskId, 1);
  check('fungsi tugasB()', s.debug.stop?.fn, 'tugasB');
  check('lokal parameter p', Object.keys(vars(s.debugView()!.locals)), ['p']);
  const a0 = Number(vars(s.debugView()!.globals).a);
  s.runFor(500);
  check('seluruh papan berhenti (loop tidak jalan)', Number(vars(s.debugView()!.globals).a), a0);
  s.debug.step();
  check('Langkah di tugas → baris 6', until(s) && line(s), 6);
  check('masih tugasB', s.debug.stop?.task, 'tugasB');
  s.debug.step();
  check('Langkah melewati vTaskDelay → baris 5 lagi (tugas yang sama)', until(s) && line(s), 5);
  check('loop() tetap berjalan selama tugas menunggu', Number(vars(s.debugView()!.globals).a) - a0 >= 2, true);
  check('b naik 1', vars(s.debugView()!.globals).b, '1');
  s.debug.setBreakpoints([13]);
  s.debug.resume();
  check('titik henti di loop() saat ada tugas lain', until(s) && line(s), 13);
  check('tugas loopTask', s.debug.stop?.task, 'loopTask');
  s.stop();
}

// ───────── tanpa titik henti: perilaku sama persis ─────────
{
  // derau sensor memakai Math.random: patok ke PRNG berbiji agar keluaran bisa dibandingkan persis
  const realRandom = Math.random;
  const run = (bps: number[] | null, missionId: string, ms: number) => {
    let x = 12345;
    Math.random = () => ((x = (Math.imul(x, 1103515245) + 12345) >>> 0) / 4294967296);
    try {
      const s = createSimulation({ missionId, autoWire: true, seed: 7, epoch: 1_700_000_000 });
      if (bps) s.debug.setBreakpoints(bps);
      s.start();
      const snap = s.runFor(ms);
      const active = s.debug.isActive;
      s.stop();
      return { serial: snap.serial, active };
    } finally {
      Math.random = realRandom;
    }
  };
  for (const [m, ms] of [['jemuran-otomatis', 6000], ['stasiun-cuaca-esp32', 6000], ['ews-banjir', 6000], ['penyiram-tanaman', 6000]] as const) {
    const plain = run(null, m, ms);
    check(`${m}: serial tidak kosong & deterministik`, plain.serial.length > 0 && run(null, m, ms).serial === plain.serial, true);
    check(`${m}: tanpa titik henti debugger tidak aktif`, plain.active, false);
    const cleared = run([], m, ms);
    check(`${m}: serial sama (titik henti kosong)`, cleared.serial, plain.serial);
    // mode debug aktif (titik henti di baris yang tidak pernah dijalankan) tetap memberi keluaran sama
    const dbg = run([100000], m, ms);
    check(`${m}: mode debug aktif`, dbg.active, true);
    check(`${m}: serial sama saat mode debug aktif`, dbg.serial, plain.serial);
  }
}

console.log(`\n${pass} lulus, ${fail} gagal`);
if (fail) process.exit(1);

// Uji regresi misi 31–41 (headless): npx tsx scripts/missions-extra-test.ts
import { createSimulation, type SimSnapshot, type SimulationSession } from '../src/core';
import { MISSIONS, type Mission } from '../src/lab/missions';
import { EXTRA_MISSIONS } from '../src/lab/missions-extra';
import { normalizeMission } from '../src/lab/validate';
import { BENCH, clampToBench, footprint, overlap } from '../src/lab/geometry';

let pass = 0;
let fail = 0;
let skip = 0;
function check(name: string, got: unknown, want: unknown) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (ok) pass++;
  else fail++;
  console.log(`${ok ? '  ok ' : 'GAGAL'} ${name}${ok ? '' : `\n      dapat: ${JSON.stringify(got)}\n      harap: ${JSON.stringify(want)}`}`);
}
function lewati(name: string) {
  skip++;
  console.log(`lewati (fisika belum tersedia): ${name}`);
}

// ── pembantu ──
const mission = (id: string): Mission => {
  const m = EXTRA_MISSIONS.find((x) => x.id === id);
  if (!m) throw new Error(`misi ${id} tidak ada`);
  return m;
};

/** salinan misi dengan props komponen diubah (mis. mematikan fisika untuk uji logika murni) */
function withProps(m: Mission, partId: string, props: Record<string, any>): Mission {
  return {
    ...m,
    parts: m.parts.map((p) => (p.id === partId ? { ...p, props: { ...(p.props ?? {}), ...props } } : p)),
  };
}

function boot(m: Mission): SimulationSession {
  const s = createSimulation({ mission: m, autoWire: true });
  const r = s.start();
  if (!r.ok) throw new Error(`${m.id}: start gagal ${JSON.stringify(r)}`);
  return s;
}

/** jalankan per langkah 16 ms sambil mengamati snapshot */
function watch(s: SimulationSession, ms: number, fn: (snap: SimSnapshot) => void): SimSnapshot {
  let snap = s.snapshot();
  for (let t = 0; t < ms; t += 16) {
    snap = s.runFor(Math.min(16, ms - t));
    fn(snap);
  }
  return snap;
}

function maxHz(s: SimulationSession, ms: number, part = 'buzzer'): { max: number; set: Set<number> } {
  let max = 0;
  const set = new Set<number>();
  watch(s, ms, (snap) => {
    const hz = snap.parts[part]?.hz ?? 0;
    if (hz > max) max = hz;
    if (hz > 0) set.add(Math.round(hz));
  });
  return { max, set };
}

function key(s: SimulationSession, k: string, part = 'keypad') {
  s.setPartProp(part, 'activeKey', k);
  s.runFor(120);
  s.setPartProp(part, 'activeKey', '');
  s.runFor(120);
}
const keys = (s: SimulationSession, seq: string, part = 'keypad') => {
  for (const k of seq) key(s, k, part);
};

function tap(s: SimulationSession, btn: string, ms = 200) {
  s.setPartProp(btn, 'pressed', true);
  s.runFor(ms);
  s.setPartProp(btn, 'pressed', false);
}

const row = (snap: SimSnapshot, i: 0 | 1) => snap.board.lcd.rows[i];
const num = (re: RegExp, text: string) => {
  const m = re.exec(text);
  return m ? Number(m[1]) : NaN;
};
const on = (snap: SimSnapshot, id: string) => (snap.parts[id]?.b ?? 0) > 0.5;
const count = (hay: string, needle: string) => hay.split(needle).length - 1;

const SEG = [0x3f, 0x06, 0x5b, 0x4f, 0x66, 0x6d, 0x7d, 0x07, 0x7f, 0x6f];
const segText = (snap: SimSnapshot, id: string): string => {
  const d: number[] | null = snap.parts[id]?.digits ?? null;
  if (!d) return '';
  return d.map((v) => (v === 0 ? ' ' : SEG.indexOf(v & 0x7f) >= 0 ? String(SEG.indexOf(v & 0x7f)) : '?')).join('');
};
const litPixels = (snap: SimSnapshot, id = 'neopixel') => ((snap.parts[id]?.pixels ?? []) as number[]).filter((c) => c !== 0).length;

// ── 1. pemeriksaan umum untuk setiap misi ──
check('jumlah misi tambahan = 11', EXTRA_MISSIONS.length, 11);
check(
  'nomor misi 31..41 berurutan',
  EXTRA_MISSIONS.map((m) => m.no),
  ['31', '32', '33', '34', '35', '36', '37', '38', '39', '40', '41'],
);
{
  const ids = EXTRA_MISSIONS.map((m) => m.id);
  check('id misi unik', new Set(ids).size, ids.length);
  // setelah digabung: tiap misi tambahan terdaftar tepat sekali & semua id MISSIONS unik
  check('misi tambahan terdaftar sekali di MISSIONS', ids.map((id) => MISSIONS.filter((m) => m.id === id).length), ids.map(() => 1));
  check('semua id MISSIONS unik', new Set(MISSIONS.map((m) => m.id)).size, MISSIONS.length);
}

const HALF_W = BENCH.w / 2;
const HALF_D = BENCH.d / 2;

for (const m of EXTRA_MISSIONS) {
  let norm: Mission | null = null;
  let err = '';
  try {
    norm = normalizeMission(m);
  } catch (e) {
    err = (e as Error).message;
  }
  check(`${m.id}: normalizeMission menerima`, err, '');
  if (norm) {
    check(`${m.id}: normalizeMission tidak mengubah kabel`, norm.wires.length, m.wires.length);
    check(`${m.id}: normalizeMission mempertahankan level`, norm.level, m.level);
  }
  check(`${m.id}: kode cukup panjang & ada setup/loop`, m.code.includes('void setup()') && m.code.includes('void loop()'), true);
  check(`${m.id}: tryIt & learn terisi`, m.tryIt.length >= 2 && m.learn.length >= 2, true);
  check(`${m.id}: setiap kabel punya catatan`, m.wires.every((w) => w.note.length > 5), true);

  // tata letak: tidak tumpang tindih & di atas alas
  const rects = m.parts.map((p) => ({ id: p.id, r: footprint(p.type, { x: p.x, z: p.z, rot: p.rot ?? 0 }) }));
  const overlaps: string[] = [];
  for (let i = 0; i < rects.length; i++) {
    for (let j = i + 1; j < rects.length; j++) {
      if (overlap(rects[i].r, rects[j].r)) overlaps.push(`${rects[i].id}×${rects[j].id}`);
    }
  }
  check(`${m.id}: komponen tidak tumpang tindih`, overlaps, []);
  const off = m.parts.filter((p) => {
    const [cx, cz] = clampToBench(p.x, p.z);
    const r = rects.find((x) => x.id === p.id)!.r;
    return cx !== p.x || cz !== p.z || r.x0 < -HALF_W || r.x1 > HALF_W || r.z0 < -HALF_D || r.z1 > HALF_D;
  }).map((p) => p.id);
  check(`${m.id}: semua komponen di atas alas`, off, []);

  // rangkaian & sketsa
  const s = createSimulation({ mission: m, autoWire: true });
  const pre = s.snapshot();
  check(`${m.id}: semua langkah kabel tersambung`, pre.stepsDone.length === m.wires.length && pre.stepsDone.every(Boolean), true);
  const pr = s.check();
  check(`${m.id}: check() tanpa error`, pr.errors, []);
  check(`${m.id}: check() tanpa peringatan`, pr.warnings, []);
  check(`${m.id}: rangkai otomatis tanpa peringatan`, pre.warnings, []);
  const r = s.start();
  check(`${m.id}: start() ok`, r.ok, true);
  if (!r.ok) console.log('      ', JSON.stringify(r));
  const snap = s.runFor(1500);
  check(`${m.id}: berjalan 1,5 dtk tanpa SketchError`, snap.warnings.filter((w) => w.includes('Baris')), []);
  check(`${m.id}: tanpa peringatan apa pun`, snap.warnings, []);
  check(`${m.id}: masih berjalan`, snap.running, true);
  s.stop();
}

// ── 2. deteksi fisika (tandon, termal, balasan server) ──
const PHYS_TANK = (() => {
  const s = boot(mission('tandon-air'));
  const snap = s.runFor(8000);
  return num(/Level air: (\d+) %/, row(snap, 0)) > 25;
})();
const PHYS_THERMAL = (() => {
  const s = boot(mission('inkubator-telur'));
  const snap = s.runFor(10000);
  return num(/T:(\d+\.\d)C/, row(snap, 0)) > 31.5;
})();
const PHYS_REPLY = (() => {
  const s = boot(mission('saklar-jarak-jauh'));
  const snap = s.runFor(3000);
  return snap.serial.includes('Balasan server: OFF');
})();
console.log(`\nfisika: tandon=${PHYS_TANK} termal=${PHYS_THERMAL} balasanServer=${PHYS_REPLY}\n`);

// ── 3. perilaku inti per misi ──

// 31 tandon-air: logika histeresis (fisika dimatikan agar jarak tetap)
{
  const s = boot(withProps(mission('tandon-air'), 'sonar', { tank: false }));
  let snap = s.runFor(1500);
  const lvl = num(/Level air: (\d+) %/, row(snap, 0));
  check('tandon: level awal ~15 %', lvl >= 14 && lvl <= 16, true);
  check('tandon: pompa menyala saat < 20 %', [snap.parts.relay?.on, snap.parts.pompa?.on], [1, 1]);
  check('tandon: LCD MENGISI', row(snap, 1).includes('MENGISI'), true);
  s.setPartProp('sonar', 'distance', 50);
  snap = s.runFor(1000);
  check('tandon: 50 % saat mengisi -> tetap mengisi (histeresis)', snap.parts.pompa?.on, 1);
  s.setPartProp('sonar', 'distance', 4);
  snap = s.runFor(1000);
  check('tandon: >= 95 % -> pompa mati', [snap.parts.relay?.on, snap.parts.pompa?.on], [0, 0]);
  check('tandon: serial mencatat penuh', snap.serial.includes('Tandon penuh'), true);
  s.setPartProp('sonar', 'distance', 50);
  snap = s.runFor(1000);
  check('tandon: turun ke 50 % -> pompa tetap mati (histeresis)', snap.parts.pompa?.on, 0);
  s.setPartProp('sonar', 'distance', 85);
  snap = s.runFor(1000);
  check('tandon: turun ke 15 % -> pompa menyala lagi', snap.parts.pompa?.on, 1);
}
// 31 tandon-air: fisika pompa mengisi tandon sampai penuh
if (PHYS_TANK) {
  const s = boot(mission('tandon-air'));
  let snap = s.runFor(10000);
  const l1 = num(/Level air: (\d+) %/, row(snap, 0));
  check('tandon (fisika): level naik selama pompa mengisi', l1 >= 40 && l1 < 95, true);
  snap = s.runFor(15000);
  const l2 = num(/Level air: (\d+) %/, row(snap, 0));
  check('tandon (fisika): pompa berhenti setelah penuh', [snap.parts.pompa?.on, row(snap, 1).trim()], [0, 'Pompa: MATI']);
  check('tandon (fisika): level akhir tinggi', l2 >= 90, true);
} else {
  lewati('tandon: pompa mengisi sampai penuh lalu berhenti');
}

// 32 inkubator-telur: logika histeresis & alarm (fisika dimatikan)
{
  const s = boot(withProps(mission('inkubator-telur'), 'dht', { thermal: false }));
  let snap = s.runFor(1500);
  check('inkubator: 30 C -> pemanas menyala', [snap.parts.relay?.on, on(snap, 'lampu')], [1, true]);
  check('inkubator: LCD suhu & kelembapan', /T:30\.\dC|T:29\.9C/.test(row(snap, 0)) && row(snap, 0).includes('RH:'), true);
  check('inkubator: belum hangat -> tanpa alarm', maxHz(s, 1500).max, 0);
  s.setPartProp('dht', 'temp', 37.8);
  snap = s.runFor(1500);
  check('inkubator: 37,8 C saat memanaskan -> tetap nyala (histeresis)', snap.parts.relay?.on, 1);
  s.setPartProp('dht', 'temp', 38.2);
  snap = s.runFor(1500);
  check('inkubator: 38,2 C -> pemanas mati', [snap.parts.relay?.on, on(snap, 'lampu')], [0, false]);
  s.setPartProp('dht', 'temp', 37.8);
  snap = s.runFor(1500);
  check('inkubator: 37,8 C saat mendingin -> tetap mati (histeresis)', snap.parts.relay?.on, 0);
  s.setPartProp('dht', 'temp', 37.1);
  snap = s.runFor(1500);
  check('inkubator: 37,1 C -> pemanas nyala lagi', snap.parts.relay?.on, 1);
  s.setPartProp('dht', 'temp', 39.8);
  snap = s.runFor(1500);
  check('inkubator: 39,8 C -> alarm PANAS di LCD', row(snap, 1).includes('ALARM: PANAS'), true);
  check('inkubator: 39,8 C -> buzzer berbunyi', maxHz(s, 1500).max > 0, true);
  check('inkubator: 39,8 C -> pemanas mati', s.snapshot().parts.relay?.on, 0);
  s.setPartProp('dht', 'temp', 34);
  snap = s.runFor(1500);
  check('inkubator: 34 C setelah hangat -> alarm DINGIN', row(snap, 1).includes('ALARM: DINGIN'), true);
  check('inkubator: 34 C -> buzzer berbunyi & pemanas nyala', [maxHz(s, 1500).max > 0, s.snapshot().parts.relay?.on], [true, 1]);
}
if (PHYS_THERMAL) {
  const s = boot(mission('inkubator-telur'));
  const temps: number[] = [];
  watch(s, 60000, (snap) => {
    const t = num(/T:(\d+\.\d)C/, row(snap, 0));
    if (!Number.isNaN(t)) temps.push(t);
  });
  const snap = s.snapshot();
  const late = temps.slice(Math.floor(temps.length * 0.5));
  check('inkubator (fisika): suhu naik dari 30 C ke target', Math.max(...temps) >= 37.5, true);
  check('inkubator (fisika): paruh akhir tetap di 36,8–38,8 C', Math.min(...late) >= 36.8 && Math.max(...late) <= 38.8, true);
  check('inkubator (fisika): pemanas berganti nyala-mati', count(snap.serial, 'Lampu pemanas MATI') >= 1 && count(snap.serial, 'Lampu pemanas NYALA') >= 2, true);
  check('inkubator (fisika): tanpa alarm saat terkendali', snap.serial.includes('ALARM'), false);
} else {
  lewati('inkubator: lampu pemanas menjaga suhu 37,5–38 C');
}

// 33 lampu-koridor
{
  const s = boot(mission('lampu-koridor'));
  s.setLight(0.8);
  s.setPartProp('pir', 'motion', true);
  let snap = s.runFor(1000);
  check('koridor: terang + gerakan -> lampu padam', [snap.parts.relay?.on, on(snap, 'lampu')], [0, false]);
  s.setLight(0.15);
  snap = s.runFor(500);
  check('koridor: gelap + gerakan -> lampu menyala', [snap.parts.relay?.on, on(snap, 'lampu')], [1, true]);
  s.setPartProp('pir', 'motion', false);
  snap = s.runFor(20000);
  check('koridor: 20 dtk tanpa gerakan -> masih menyala', snap.parts.relay?.on, 1);
  snap = s.runFor(10800);
  check('koridor: 30 dtk tanpa gerakan -> padam', snap.parts.relay?.on, 0);
  check('koridor: serial mencatat alasan padam', snap.serial.includes('30 detik tanpa gerakan'), true);
  // gerakan memperpanjang waktu nyala
  s.setPartProp('pir', 'motion', true);
  s.runFor(300);
  s.setPartProp('pir', 'motion', false);
  s.runFor(20000);
  s.setPartProp('pir', 'motion', true);
  s.runFor(300);
  s.setPartProp('pir', 'motion', false);
  snap = s.runFor(20000);
  check('koridor: gerakan baru memperpanjang waktu nyala', snap.parts.relay?.on, 1);
  // gelap tanpa gerakan tidak menyalakan; terang mematikan
  s.setLight(0.85);
  snap = s.runFor(500);
  check('koridor: hari terang -> lampu padam seketika', snap.parts.relay?.on, 0);
  s.setLight(0.15);
  snap = s.runFor(2000);
  check('koridor: gelap tanpa gerakan -> tetap padam', snap.parts.relay?.on, 0);
}

// 34 alarm-rumah-pin
{
  const s = boot(mission('alarm-rumah-pin'));
  let snap = s.runFor(500);
  check('alarm: awal SIAGA', row(snap, 0).startsWith('SIAGA'), true);
  check('alarm: LED hijau saat SIAGA', (snap.parts.rgb?.g ?? 0) > 0.2 && (snap.parts.rgb?.r ?? 0) === 0, true);
  keys(s, '1234#');
  snap = s.runFor(300);
  check('alarm: PIN tanpa A tidak mengaktifkan', row(snap, 0).startsWith('SIAGA'), true);
  keys(s, 'A1111#');
  snap = s.runFor(1000);
  check('alarm: A + PIN salah tetap SIAGA', row(snap, 0).startsWith('SIAGA'), true);
  keys(s, 'A1234#');
  snap = s.runFor(200);
  check('alarm: A + PIN benar -> jeda keluar', row(snap, 0).startsWith('Keluar:'), true);
  s.setPartProp('pir', 'motion', true);
  snap = s.runFor(1500);
  check('alarm: gerakan saat jeda keluar diabaikan', snap.serial.includes('Mode -> ALARM'), false);
  s.setPartProp('pir', 'motion', false);
  snap = s.runFor(8500);
  check('alarm: setelah 10 dtk -> AKTIF', row(snap, 0).trim(), 'ALARM AKTIF');
  check('alarm: LED biru saat AKTIF', (snap.parts.rgb?.bl ?? 0) > 0.2 && (snap.parts.rgb?.g ?? 0) === 0, true);
  s.setPartProp('pir', 'motion', true);
  snap = s.runFor(300);
  check('alarm: gerakan saat AKTIF -> ALARM', row(snap, 0).includes('MALING'), true);
  const siren = maxHz(s, 1500);
  check('alarm: sirene naik-turun (banyak frekuensi)', siren.set.size >= 5, true);
  check('alarm: LED merah saat ALARM', (s.snapshot().parts.rgb?.r ?? 0) > 0.1, true);
  s.setPartProp('pir', 'motion', false);
  keys(s, '1234#');
  snap = s.runFor(300);
  check('alarm: PIN benar + # -> kembali SIAGA', row(snap, 0).startsWith('SIAGA'), true);
  check('alarm: sirene berhenti', maxHz(s, 600).max, 0);
  // tiga kali PIN salah saat AKTIF
  keys(s, 'A1234#');
  s.runFor(10500);
  check('alarm: aktif lagi', row(s.snapshot(), 0).trim(), 'ALARM AKTIF');
  for (let i = 0; i < 2; i++) {
    keys(s, '9999#');
    s.runFor(900);
  }
  check('alarm: dua kali PIN salah belum ALARM', row(s.snapshot(), 0).trim(), 'ALARM AKTIF');
  keys(s, '9999#');
  snap = s.runFor(300);
  check('alarm: tiga kali PIN salah -> ALARM', row(snap, 0).includes('MALING'), true);
  check('alarm: sirene berbunyi setelah 3x salah', maxHz(s, 500).max > 0, true);
}

// 35 penyeberangan-tunanetra
{
  const lights = (snap: SimSnapshot) =>
    ['mobilMerah', 'mobilKuning', 'mobilHijau', 'jalanMerah', 'jalanHijau'].map((id) => (on(snap, id) ? 1 : 0)).join('');
  const s = boot(mission('penyeberangan-tunanetra'));
  let snap = s.runFor(1500);
  check('penyeberangan: awal mobil hijau, pejalan merah', lights(snap), '00110');
  tap(s, 'tombol');
  snap = s.runFor(2100); // t ≈ 3,8 dtk
  check('penyeberangan: menunggu setelah tombol, mobil masih hijau', lights(snap), '00110');
  check('penyeberangan: permintaan tercatat di serial', snap.serial.includes('Permintaan menyeberang diterima'), true);
  snap = s.runFor(2200); // ≈ 6,0
  check('penyeberangan: mobil kuning', lights(snap), '01010');
  snap = s.runFor(2500); // ≈ 8,5
  check('penyeberangan: mobil merah, pejalan hijau', lights(snap), '10001');
  const ticks = maxHz(s, 800);
  check('penyeberangan: tik cepat 1600 Hz saat menyeberang', ticks.set.has(1600), true);
  // tekan lagi saat menyeberang -> dicatat untuk siklus berikutnya
  tap(s, 'tombol');
  const seen = new Set<number>();
  watch(s, 4000, () => {}); // ≈ 13,5
  watch(s, 2000, (sn) => seen.add(on(sn, 'jalanHijau') ? 1 : 0)); // ≈ 15,5 (fase kedip)
  check('penyeberangan: lampu pejalan hijau berkedip', seen.has(0) && seen.has(1), true);
  snap = s.runFor(4000); // ≈ 19,5
  check('penyeberangan: kembali mobil hijau', lights(snap), '00110');
  const slow = maxHz(s, 1200);
  check('penyeberangan: tik pelan 500 Hz saat mobil jalan', slow.set.has(500) && !slow.set.has(1600), true);
  snap = s.runFor(2600); // ≈ 23,3
  check('penyeberangan: permintaan tertunda menunggu hijau minimal', lights(snap), '00110');
  snap = s.runFor(1500); // ≈ 24,8
  check('penyeberangan: permintaan tertunda dilayani (kuning)', lights(snap), '01010');
}
{
  const s = boot(mission('penyeberangan-tunanetra'));
  const snap = s.runFor(15000);
  check('penyeberangan: tanpa tombol mobil tetap hijau', snap.parts.mobilHijau?.b > 0.5 && !(snap.parts.jalanHijau?.b > 0.5), true);
}

// 36 kipas-termostat
{
  const s = boot(withProps(mission('kipas-termostat'), 'dht', { thermal: false }));
  let snap = s.runFor(2500);
  const p34 = num(/Kipas: (\d+) %/, row(snap, 1));
  check('kipas: 34 C -> ~65 %', p34 >= 60 && p34 <= 70, true);
  const t34 = num(/Suhu : (\d+\.\d) C/, row(snap, 0));
  check('kipas: LCD menampilkan suhu ~34 C', t34 >= 33.8 && t34 <= 34.2, true);
  const rpm34 = snap.parts.kipas?.rpm ?? 0;
  check('kipas: motor berputar', rpm34 > 20, true);
  // di atas batas 40 °C (derau DHT ±0,15 °C tidak boleh menurunkannya ke 99 %)
  s.setPartProp('dht', 'temp', 41);
  snap = s.runFor(2500);
  check('kipas: 41 C -> 100 %', num(/Kipas: (\d+) %/, row(snap, 1)), 100);
  check('kipas: lebih panas -> lebih kencang', (snap.parts.kipas?.rpm ?? 0) > rpm34 + 20, true);
  s.setPartProp('dht', 'temp', 27.5);
  snap = s.runFor(2500);
  check('kipas: 27,5 C saat nyala -> tetap pelan (dead band)', [num(/Kipas: (\d+) %/, row(snap, 1)), (snap.parts.kipas?.rpm ?? 0) > 5], [30, true]);
  s.setPartProp('dht', 'temp', 26);
  snap = s.runFor(3000);
  check('kipas: 26 C -> MATI', [row(snap, 1).trim(), snap.parts.kipas?.rpm], ['Kipas: MATI', 0]);
  s.setPartProp('dht', 'temp', 27.5);
  snap = s.runFor(2000);
  check('kipas: 27,5 C saat mati -> tetap mati (dead band)', row(snap, 1).trim(), 'Kipas: MATI');
  s.setPartProp('dht', 'temp', 29);
  snap = s.runFor(2000);
  check('kipas: 29 C -> menyala lagi', row(snap, 1).includes('%'), true);
}
if (PHYS_THERMAL) {
  const s = boot(mission('kipas-termostat'));
  const snap = s.runFor(20000);
  const t = num(/Suhu : (\d+\.\d) C/, row(snap, 0));
  check('kipas (fisika): tanpa pemanas suhu tetap di sekitar suhu ruang', t >= 33 && t <= 35, true);
  check('kipas (fisika): kipas tetap berputar', (snap.parts.kipas?.rpm ?? 0) > 20, true);
} else {
  lewati('kipas: suhu ruang stabil dengan kipas berputar');
}

// 37 timer-dapur
{
  const s = boot(mission('timer-dapur'));
  let snap = s.runFor(300);
  check('timer: awal 0000', segText(snap, 'disp'), '0000');
  check('timer: titik dua menyala', snap.parts.disp?.colon, true);
  keys(s, '0010');
  snap = s.runFor(100);
  check('timer: ketik 0010', segText(snap, 'disp'), '0010');
  key(s, 'A');
  snap = s.runFor(2800);
  const t1 = segText(snap, 'disp');
  check('timer: hitung mundur setelah ~3 dtk', ['0007', '0008'].includes(t1), true);
  const colons = new Set<boolean>();
  watch(s, 1200, (sn) => colons.add(!!sn.parts.disp?.colon));
  check('timer: titik dua berkedip saat berjalan', colons.size, 2);
  key(s, 'B');
  const paused = segText(s.snapshot(), 'disp');
  snap = s.runFor(2000);
  check('timer: B menjeda hitungan', segText(snap, 'disp'), paused);
  key(s, 'B');
  snap = s.runFor(8000);
  check('timer: waktu habis -> serial', snap.serial.includes('Waktu habis!'), true);
  const shows = new Set<string>();
  const alarm = (() => {
    let max = 0;
    watch(s, 1600, (sn) => {
      shows.add(segText(sn, 'disp'));
      max = Math.max(max, sn.parts.bip?.hz ?? 0);
    });
    return max;
  })();
  check('timer: alarm berbunyi saat habis', alarm >= 2000, true);
  check('timer: 0000 berkedip saat habis', shows.has('0000') && shows.has('    '), true);
  key(s, 'C');
  snap = s.runFor(300);
  check('timer: C menghentikan alarm', [segText(snap, 'disp'), maxHz(s, 900, 'bip').max], ['0000', 0]);
  keys(s, '130');
  check('timer: ketik 130 -> 0130', segText(s.snapshot(), 'disp'), '0130');
  key(s, 'A');
  snap = s.runFor(1300);
  check('timer: 01:30 dihitung sebagai 90 dtk', ['0128', '0129'].includes(segText(snap, 'disp')), true);
  check('timer: serial 90 detik', snap.serial.includes('Mulai hitung mundur 90 detik'), true);
}

// 38 lengan-pan-tilt
{
  const ang = (snap: SimSnapshot, id: string) => snap.parts[id]?.angle ?? NaN;
  const s = boot(mission('lengan-pan-tilt'));
  let snap = s.runFor(1500);
  check('pan-tilt: awal 90/90', [Math.round(ang(snap, 'pan')), Math.round(ang(snap, 'tilt'))], [90, 90]);
  s.setPartProp('joystick', 'x', 0.05);
  snap = s.runFor(1000);
  check('pan-tilt: zona mati -> diam', Math.round(ang(snap, 'pan')), 90);
  s.setPartProp('joystick', 'x', 0.5);
  snap = s.runFor(400);
  const d1 = ang(snap, 'pan') - 90;
  s.setPartProp('joystick', 'x', 0);
  snap = s.runFor(500);
  const mid = ang(snap, 'pan');
  check('pan-tilt: tuas dilepas -> lengan tetap di posisi', Math.abs(mid - (90 + d1)) < 6 && mid > 100, true);
  s.setPartProp('joystick', 'x', 1);
  snap = s.runFor(400);
  const d2 = ang(snap, 'pan') - mid;
  check('pan-tilt: setengah tuas menggeser > 10°', d1 > 10, true);
  check('pan-tilt: tuas penuh ~2× lebih cepat', d2 > d1 * 1.5, true);
  snap = s.runFor(3000);
  check('pan-tilt: dibatasi 170°', Math.round(ang(snap, 'pan')), 170);
  s.setPartProp('joystick', 'x', -1);
  snap = s.runFor(4000);
  check('pan-tilt: dibatasi 10°', Math.round(ang(snap, 'pan')), 10);
  s.setPartProp('joystick', 'x', 0);
  s.setPartProp('joystick', 'y', -1);
  snap = s.runFor(2500);
  check('pan-tilt: sumbu Y menggerakkan tilt', Math.round(ang(snap, 'tilt')), 10);
  s.setPartProp('joystick', 'y', 0);
  s.setPartProp('joystick', 'sw', true);
  snap = s.runFor(200);
  s.setPartProp('joystick', 'sw', false);
  snap = s.runFor(600);
  check('pan-tilt: tombol tuas -> kembali 90/90', [Math.round(ang(snap, 'pan')), Math.round(ang(snap, 'tilt'))], [90, 90]);
  check('pan-tilt: serial kembali ke tengah', snap.serial.includes('Kembali ke tengah'), true);
}

// 39 ews-banjir
{
  const s = boot(mission('ews-banjir'));
  let snap = s.runFor(1500);
  check('ews: WiFi terhubung', snap.board.wifi.status, 3);
  check('ews: status awal NORMAL', snap.serial.includes('Status: NORMAL'), true);
  check('ews: NORMAL -> 3 LED', litPixels(snap), 3);
  check('ews: laporan awal terkirim', snap.board.wifi.txCount >= 1 && snap.board.wifi.lastPayload.includes('"status":"NORMAL"'), true);
  check('ews: payload berisi tinggi air 120 cm', /"tinggi_cm":1(19|20|21)/.test(snap.board.wifi.lastPayload), true);
  let tx = snap.board.wifi.txCount;
  snap = s.runFor(25000);
  const normalSends = snap.board.wifi.txCount - tx;
  check('ews: NORMAL lapor tiap 10 dtk', normalSends >= 2 && normalSends <= 3, true);
  check('ews: NORMAL tanpa sirene', maxHz(s, 800).max, 0);

  s.setPartProp('sonar', 'distance', 120);
  tx = s.snapshot().board.wifi.txCount;
  snap = s.runFor(600);
  check('ews: 180 cm -> SIAGA 3', snap.serial.includes('Status: SIAGA 3'), true);
  check('ews: SIAGA 3 -> 6 LED', litPixels(snap), 6);
  check('ews: perubahan status langsung dilaporkan', snap.board.wifi.txCount > tx && snap.board.wifi.lastPayload.includes('"status":"SIAGA 3"'), true);

  s.setPartProp('sonar', 'distance', 80);
  snap = s.runFor(600);
  check('ews: 220 cm -> SIAGA 2 (9 LED)', [snap.serial.includes('Status: SIAGA 2'), litPixels(snap)], [true, 9]);

  s.setPartProp('sonar', 'distance', 30);
  snap = s.runFor(600);
  check('ews: 270 cm -> SIAGA 1', snap.serial.includes('Status: SIAGA 1'), true);
  tx = snap.board.wifi.txCount;
  const blink = new Set<number>();
  let hz = 0;
  watch(s, 5000, (sn) => {
    blink.add(litPixels(sn));
    hz = Math.max(hz, sn.parts.buzzer?.hz ?? 0);
  });
  snap = s.snapshot();
  check('ews: SIAGA 1 -> 12 LED berkedip', blink.has(12) && blink.has(0), true);
  check('ews: SIAGA 1 -> sirene', hz, 2500);
  const fast = snap.board.wifi.txCount - tx;
  check('ews: SIAGA 1 lapor tiap detik', fast >= 4 && fast <= 6, true);

  s.setPartProp('sonar', 'distance', 180);
  snap = s.runFor(600);
  check('ews: air surut -> NORMAL lagi', snap.board.wifi.lastPayload.includes('"status":"NORMAL"') && litPixels(snap) === 3, true);
  check('ews: sirene berhenti', maxHz(s, 800).max, 0);
}

// 40 bel-pintu-pintar
{
  const s = boot(mission('bel-pintu-pintar'));
  let snap = s.runFor(1500);
  check('bel: WiFi terhubung tanpa kiriman', [snap.board.wifi.status, snap.board.wifi.txCount], [3, 0]);
  check('bel: OLED menyala', snap.parts.oled?.on === 1 && (snap.parts.oled?.buf as Uint8Array).some((v) => v), true);
  s.setPartProp('tombol', 'pressed', true);
  const ding = maxHz(s, 200);
  s.setPartProp('tombol', 'pressed', false);
  const dong = maxHz(s, 1500);
  snap = s.snapshot();
  check('bel: nada ding-dong', ding.set.has(1319) && dong.set.has(1047), true);
  check('bel: satu notifikasi terkirim', snap.board.wifi.txCount, 1);
  check('bel: payload tamu ke-1', snap.board.wifi.lastPayload, '{"event":"bel","tamu":1}');
  check('bel: serial ada tamu', snap.serial.includes('Ada tamu ke-1'), true);
  tap(s, 'tombol');
  snap = s.runFor(1200);
  check('bel: tekan lagi dalam 5 dtk diabaikan', [snap.board.wifi.txCount, snap.serial.includes('Bel diabaikan')], [1, true]);
  snap = s.runFor(3000);
  tap(s, 'tombol');
  snap = s.runFor(1500);
  check('bel: setelah jeda 5 dtk bel bunyi lagi', snap.board.wifi.txCount, 2);
  check('bel: payload tamu ke-2', snap.board.wifi.lastPayload.includes('"tamu":2'), true);
  snap = s.runFor(5000);
  s.setPartProp('tombol', 'pressed', true);
  snap = s.runFor(8000);
  s.setPartProp('tombol', 'pressed', false);
  snap = s.runFor(500);
  check('bel: ditahan lama hanya dihitung sekali', snap.board.wifi.txCount, 3);
}

// 41 saklar-jarak-jauh
{
  const s = boot(mission('saklar-jarak-jauh'));
  let snap = s.runFor(1500);
  check('saklar: WiFi terhubung, LED biru menyala', [snap.board.wifi.status, on(snap, 'ledWifi')], [3, true]);
  check('saklar: lampu awal padam', [snap.parts.relay?.on, on(snap, 'lampu')], [0, false]);
  const tx0 = snap.board.wifi.txCount;
  snap = s.runFor(9000);
  const polls = snap.board.wifi.txCount - tx0;
  check('saklar: polling tiap 3 dtk', polls, 3);
  check('saklar: GET ke URL perintah', snap.board.wifi.lastUrl.includes('/api/saklar/'), true);
  check('saklar: serial mencetak balasan', snap.serial.includes('Balasan server: '), true);
}
if (PHYS_REPLY) {
  const s = boot(mission('saklar-jarak-jauh'));
  s.runFor(2000);
  const seq: [string, number][] = [
    ['ON', 1],
    ['{"lampu":"OFF"}', 0],
    ['{"lampu":"ON"}', 1],
    ['off', 0],
    ['on', 1],
    ['{"status":"ok"}', 1],
  ];
  for (const [reply, want] of seq) {
    s.setPartProp('esp32', 'serverReply', reply);
    const snap = s.runFor(3300);
    check(`saklar (server): balasan ${reply} -> relay ${want}`, [snap.parts.relay?.on, on(snap, 'lampu') ? 1 : 0], [want, want]);
  }
} else {
  lewati('saklar: relay mengikuti balasan server ON/OFF/JSON');
}

console.log(`\n${pass} lulus, ${fail} gagal${skip ? `, ${skip} dilewati` : ''}`);
process.exit(fail ? 1 : 0);

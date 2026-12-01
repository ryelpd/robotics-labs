// Uji misi 53–56 (74HC595 + interupsi, Bluetooth, ESP-NOW, FreeRTOS): npx tsx scripts/p3-missions-test.ts
import { createSimulation, type SimulationSession } from '../src/core';

let pass = 0;
let fail = 0;
function check(name: string, got: unknown, want: unknown, extra?: () => string) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (ok) pass++;
  else fail++;
  console.log(`${ok ? '  ok ' : 'GAGAL'} ${name}${ok ? '' : `\n      dapat: ${JSON.stringify(got)}\n      harap: ${JSON.stringify(want)}${extra ? `\n      ${extra()}` : ''}`}`);
}
function boot(id: string): SimulationSession {
  const s = createSimulation({ missionId: id, autoWire: true, seed: 4 });
  const r = s.start();
  if (!r.ok) throw new Error(`${id}: ${JSON.stringify(r)}`);
  return s;
}
const lines = (s: SimulationSession) => s.snapshot().serial.trim().split('\n').filter(Boolean);
const radio = (s: SimulationSession) => (s.rt as any).radio;

// ── 53 ──
{
  const s = boot('lampu-berjalan-595');
  const seen = new Set<number>();
  for (let i = 0; i < 10; i++) { s.runFor(150); seen.add(s.snapshot().parts.sr?.q ?? 0); }
  check('53: satu lampu berjalan (pola 0)', [...seen].every((q) => q && (q & (q - 1)) === 0), true, () => [...seen].join(','));
  s.setPartProp('tombol', 'pressed', true);
  s.runFor(60);
  s.setPartProp('tombol', 'pressed', false);
  s.runFor(400);
  check('53: tombol interupsi → pola 1', lines(s).at(-1), 'Pola 1');
  s.setPartProp('tombol', 'pressed', true);
  s.runFor(60);
  s.setPartProp('tombol', 'pressed', false);
  s.runFor(400);
  const q = new Set<number>();
  for (let i = 0; i < 4; i++) { s.runFor(150); q.add(s.snapshot().parts.sr?.q ?? 0); }
  check('53: pola 2 kedip selang-seling', [...q].sort(), [0b01010101, 0b10101010].sort(), () => [...q].join(','));
  check('53: tanpa peringatan', s.snapshot().warnings, []);
}

// ── 54 ──
{
  const s = boot('remote-bluetooth');
  s.runFor(800);
  const R = radio(s);
  R.btConnect();
  R.btSend('lampu on');
  s.runFor(200);
  R.btSend('KIPAS ON');
  s.runFor(200);
  R.btSend('SUHU');
  s.runFor(300);
  const p = s.snapshot().parts;
  check('54: LAMPU ON & KIPAS ON menyalakan LED', [(p.lampu?.b ?? 0) > 0.9, (p.kipas?.b ?? 0) > 0.9], [true, true]);
  check('54: SUHU dibalas ke ponsel', /^Suhu kamar (28\.[89]|29\.[01]) C$/.test(R.bt.log.at(-1)?.text ?? ''), true, () => JSON.stringify(R.bt.log.at(-1)));
  R.btSend('menari');
  s.runFor(200);
  check('54: perintah tak dikenal → daftar perintah', R.bt.log.at(-1)?.text, 'Perintah: LAMPU ON/OFF, KIPAS ON/OFF, SUHU');
  check('54: tanpa peringatan', s.snapshot().warnings, []);
}

// ── 55 ──
{
  const s = boot('bel-nirkabel-espnow');
  s.runFor(500);
  const R = radio(s);
  s.setPartProp('tombol', 'pressed', true);
  s.runFor(200);
  s.setPartProp('tombol', 'pressed', false);
  s.runFor(200);
  check('55: bel terkirim & ESP32 kedua menerima TING-TONG', [lines(s).includes('Bel sampai di rumah'), R.now.log.at(-1)?.text], [true, 'TING-TONG']);
  R.remoteSend('BUKA');
  s.runFor(200);
  check('55: BUKA dari rumah membuka kunci', [(s.snapshot().parts.kunci?.b ?? 0) > 0.9, lines(s).at(-1)], [true, 'Pintu dibuka dari dalam rumah']);
  s.runFor(3200);
  check('55: kunci menutup lagi setelah 3 dtk', (s.snapshot().parts.kunci?.b ?? 1) < 0.1, true);
  R.setRemoteOn(false);
  s.setPartProp('tombol', 'pressed', true);
  s.runFor(200);
  s.setPartProp('tombol', 'pressed', false);
  s.runFor(200);
  check('55: ESP32 kedua mati → kiriman gagal', lines(s).at(-1), 'Bel GAGAL terkirim');
  check('55: tanpa peringatan', s.snapshot().warnings, []);
}

// ── 56 ──
{
  const s = boot('multitasking-freertos');
  let toggles = 0;
  let prev = -1;
  for (let i = 0; i < 80; i++) {
    s.runFor(50);
    const b = (s.snapshot().parts.status?.b ?? 0) > 0.5 ? 1 : 0;
    if (prev >= 0 && b !== prev) toggles++;
    prev = b;
  }
  const temps = lines(s).filter((l) => l.startsWith('Suhu'));
  check('56: LED berkedip tiap 250 ms (±16 ganti dalam 4 dtk)', toggles >= 14 && toggles <= 17, true, () => `toggles=${toggles}`);
  check('56: suhu tiap 2 dtk lewat antrean (2 baris dalam 4 dtk)', temps.length, 2, () => lines(s).join(' | '));
  check('56: data dari antrean benar', /^Suhu 2[67]\.\d C \(diterima di inti 1\)$/.test(temps[0] ?? ''), true, () => String(temps[0]));
  s.setPartProp('dht', 'temp', 33);
  s.runFor(4200);
  check('56: perubahan suhu sampai lewat tugas sensor', /^Suhu 3[23]\.\d C/.test(lines(s).filter((l) => l.startsWith('Suhu')).at(-1) ?? ''), true, () => lines(s).slice(-2).join(' | '));
  check('56: tanpa peringatan', s.snapshot().warnings, []);
}

console.log(`\n${pass} lulus, ${fail} gagal`);
process.exit(fail ? 1 : 0);

// Uji Lab Listrik (penghitung rangkaian analog, komponen dasar, multimeter, misi 57–64): npx tsx scripts/listrik-test.ts
import { createSimulation, type SimulationSession } from '../src/core';
import { solve, diodeParams, resistorBands, fmtOhm } from '../src/sim/analog';
import { MISSIONS } from '../src/lab/missions';
import { CURRICULUM } from '../src/lab/curriculum';

let pass = 0;
let fail = 0;
function check(name: string, got: unknown, want: unknown, extra?: () => string) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (ok) pass++;
  else fail++;
  console.log(`${ok ? '  ok ' : 'GAGAL'} ${name}${ok ? '' : `\n      dapat: ${JSON.stringify(got)}\n      harap: ${JSON.stringify(want)}${extra ? `\n      ${extra()}` : ''}`}`);
}
const near = (a: number, b: number, tol: number) => Math.abs(a - b) <= tol;

type P = { id: string; type: any; props?: Record<string, any> };
type W = { a: string; b: string };
function sess(parts: P[], wires: W[], code = 'void setup(){}\nvoid loop(){}'): SimulationSession {
  return createSimulation({ parts, wires, code, seed: 2 });
}
function boot(parts: P[], wires: W[], code?: string): SimulationSession {
  const s = sess(parts, wires, code);
  const r = s.start();
  if (!r.ok) throw new Error(JSON.stringify(r));
  return s;
}
const out = (s: SimulationSession, id: string) => s.snapshot().parts[id] ?? {};
const warns = (s: SimulationSession) => s.snapshot().warnings;

// ───────── penghitung murni ─────────
{
  const s = solve(2, [{ k: 'V', id: 's', a: 0, b: -1, v: 9, r: 0 }, { k: 'R', id: 'a', a: 0, b: 1, r: 1000 }, { k: 'R', id: 'b', a: 1, b: -1, r: 2000 }], 0);
  check('pembagi tegangan 9 V, 1k/2k → 6 V', near(s.v[1], 6, 1e-3), true, () => String(s.v[1]));
  const red = diodeParams(1.9, 0.02, 2);
  const d = solve(1, [{ k: 'V', id: 's', a: 0, b: -1, v: 1.9, r: 1e-3 }, { k: 'D', id: 'd', a: 0, b: -1, ...red }], 0);
  check('model LED: 20 mA pada 1,9 V', near(d.i.get('d')!, 0.02, 0.002), true, () => String(d.i.get('d')));
  check('gelang warna 220 Ω = merah-merah-cokelat', resistorBands(220), [2, 2, 1]);
  check('gelang warna 4,7 kΩ = kuning-ungu-merah', resistorBands(4700), [4, 7, 2]);
  check('format Ω', [fmtOhm(220), fmtOhm(4700), fmtOhm(1e6)], ['220 Ω', '4,7 kΩ', '1 MΩ']);
}

// ───────── LED + resistor dari pin Arduino ─────────
const LED_CIRCUIT = (ohm?: number): [P[], W[]] => {
  const parts: P[] = [{ id: 'uno', type: 'uno' }, { id: 'led', type: 'ledbare' }];
  const wires: W[] = [{ a: 'uno.GND', b: 'led.K' }];
  if (ohm) {
    parts.push({ id: 'r', type: 'resistor', props: { ohm } });
    wires.push({ a: 'uno.D9', b: 'r.A' }, { a: 'r.B', b: 'led.A' });
  } else wires.push({ a: 'uno.D9', b: 'led.A' });
  return [parts, wires];
};
const BLINK = 'void setup(){ pinMode(9, OUTPUT); digitalWrite(9, HIGH); }\nvoid loop(){}';
{
  const s = boot(...LED_CIRCUIT(220), BLINK);
  s.runFor(200);
  const o = out(s, 'led');
  check('LED merah + 220 Ω dari 5 V: ±12–14 mA', o.i > 0.011 && o.i < 0.015, true, () => `i=${o.i}`);
  check('LED menyala terang (b > 0.7), tidak putus', [o.b > 0.7, o.burnt], [true, 0], () => JSON.stringify(o));
  check('tegangan maju LED ±1,85 V', near(o.v, 1.87, 0.08), true, () => String(o.v));
  check('tanpa peringatan', warns(s), []);
}
{
  const s = boot(...LED_CIRCUIT(), BLINK);
  s.runFor(400);
  check('LED tanpa resistor → putus + peringatan arus pin', [out(s, 'led').burnt, warns(s).some((m) => /putus/.test(m)), warns(s).some((m) => /melebihi batas aman/.test(m))], [1, true, true], () => warns(s).join(' | '));
  s.circuit.analog.repair('led');
  check('Ganti LED memperbaiki', s.circuit.analog.burnt.has('led'), false);
}
{
  const s = boot(...LED_CIRCUIT(220), 'void setup(){ pinMode(9, OUTPUT); analogWrite(9, 64); }\nvoid loop(){}');
  s.runFor(300);
  const i = out(s, 'led').i;
  check('PWM 25% → arus rata-rata ±25% dari penuh', i > 0.0025 && i < 0.0045, true, () => `i=${i}`);
}
{
  // LED terbalik: tidak menyala
  const s = boot([{ id: 'uno', type: 'uno' }, { id: 'led', type: 'ledbare' }, { id: 'r', type: 'resistor' }],
    [{ a: 'uno.D9', b: 'r.A' }, { a: 'r.B', b: 'led.K' }, { a: 'uno.GND', b: 'led.A' }], BLINK);
  s.runFor(200);
  check('LED terbalik tidak menyala', [out(s, 'led').b < 0.01, out(s, 'led').rev], [true, 1]);
}

// ───────── baterai, saklar, lampu seri & paralel (tanpa Arduino berjalan) ─────────
{
  const seri = sess([{ id: 'uno', type: 'uno' }, { id: 'bat', type: 'cellpack', props: { v: 6 } }, { id: 'sw', type: 'switch' }, { id: 'l1', type: 'lamp' }, { id: 'l2', type: 'lamp' }],
    [{ a: 'bat.P', b: 'sw.A' }, { a: 'sw.B', b: 'l1.A' }, { a: 'l1.B', b: 'l2.A' }, { a: 'l2.B', b: 'bat.N' }]);
  seri.step(0.1);
  check('saklar terbuka → lampu padam', out(seri, 'l1').b ?? 0, 0);
  seri.setPartProp('sw', 'closed', true);
  for (let i = 0; i < 20; i++) seri.step(0.02);
  const b1 = out(seri, 'l1').b;
  const v1 = out(seri, 'l1').v;
  const par = sess([{ id: 'uno', type: 'uno' }, { id: 'bat', type: 'cellpack', props: { v: 6 } }, { id: 'l1', type: 'lamp' }, { id: 'l2', type: 'lamp' }],
    [{ a: 'bat.P', b: 'l1.A' }, { a: 'bat.P', b: 'l2.A' }, { a: 'l1.B', b: 'bat.N' }, { a: 'l2.B', b: 'bat.N' }]);
  for (let i = 0; i < 20; i++) par.step(0.02);
  const b2 = out(par, 'l1').b;
  check('seri: tiap lampu ±3 V; paralel: tiap lampu ±6 V', [near(v1, 3, 0.15), near(out(par, 'l1').v, 6, 0.3)], [true, true], () => `${v1} ${out(par, 'l1').v}`);
  check('paralel lebih terang dari seri', b2 > b1 * 2, true, () => `seri ${b1} paralel ${b2}`);
  check('paralel: arus baterai = jumlah arus cabang', near(out(par, 'bat').i, out(par, 'l1').i + out(par, 'l2').i, 1e-3), true);
}

// ───────── multimeter ─────────
const METER_BASE: P[] = [{ id: 'uno', type: 'uno' }, { id: 'bat', type: 'cellpack', props: { v: 3 } }, { id: 'r1', type: 'resistor', props: { ohm: 1000 } }, { id: 'r2', type: 'resistor', props: { ohm: 2000 } }];
const METER_W: W[] = [{ a: 'bat.P', b: 'r1.A' }, { a: 'r1.B', b: 'r2.A' }, { a: 'r2.B', b: 'bat.N' }];
{
  const s = sess([...METER_BASE, { id: 'm', type: 'multimeter', props: { mode: 'V' } }], [...METER_W, { a: 'm.V', b: 'r2.A' }, { a: 'm.COM', b: 'r2.B' }]);
  s.step(0.05);
  check('voltmeter di R2: ±2,0 V', near(Number(out(s, 'm').val), 2.0, 0.02), true, () => JSON.stringify(out(s, 'm')));
  check('tampilan voltmeter', out(s, 'm').text, '2.000');
}
{
  // amperemeter seri: bat.P → m.A ; m.COM → r1
  const s = sess([...METER_BASE, { id: 'm', type: 'multimeter', props: { mode: 'A' } }], [{ a: 'bat.P', b: 'm.A' }, { a: 'm.COM', b: 'r1.A' }, { a: 'r1.B', b: 'r2.A' }, { a: 'r2.B', b: 'bat.N' }]);
  s.step(0.05);
  check('amperemeter seri: ±1,0 mA', near(Number(out(s, 'm').val), 1.0, 0.01), true, () => JSON.stringify(out(s, 'm')));
}
{
  const s = sess([...METER_BASE, { id: 'm', type: 'multimeter', props: { mode: 'A' } }], [...METER_W, { a: 'm.A', b: 'bat.P' }, { a: 'm.COM', b: 'bat.N' }]);
  s.step(0.05);
  check('amperemeter paralel ke baterai → sekring putus', [out(s, 'm').fuse, s.circuit.analog.fuseBlown.has('m')], [1, true]);
}
{
  const s = sess([{ id: 'uno', type: 'uno' }, { id: 'r1', type: 'resistor', props: { ohm: 4700 } }, { id: 'm', type: 'multimeter', props: { mode: 'R' } }], [{ a: 'm.V', b: 'r1.A' }, { a: 'm.COM', b: 'r1.B' }]);
  s.step(0.05);
  check('ohmmeter: 4,7 kΩ', [out(s, 'm').text, out(s, 'm').unit], ['4.70', 'kΩ']);
}
{
  const s = sess([...METER_BASE, { id: 'm', type: 'multimeter', props: { mode: 'R' } }], [...METER_W, { a: 'm.V', b: 'r2.A' }, { a: 'm.COM', b: 'r2.B' }]);
  s.step(0.05);
  check('ohmmeter pada rangkaian bertegangan → Err', out(s, 'm').text, 'Err');
}
{
  const s = sess([{ id: 'uno', type: 'uno' }, { id: 'm', type: 'multimeter', props: { mode: 'beep' } }, { id: 'sw', type: 'switch', props: { closed: true } }], [{ a: 'm.V', b: 'sw.A' }, { a: 'm.COM', b: 'sw.B' }]);
  s.step(0.05);
  check('uji sambung saklar ON → bunyi', out(s, 'm').beep, 1);
}

// ───────── Arduino membaca pembagi tegangan & tombol pull-down ─────────
{
  const s = boot([{ id: 'uno', type: 'uno' }, { id: 'r1', type: 'resistor', props: { ohm: 10000 } }, { id: 'r2', type: 'resistor', props: { ohm: 10000 } }],
    [{ a: 'uno.5V', b: 'r1.A' }, { a: 'r1.B', b: 'r2.A' }, { a: 'r2.B', b: 'uno.GND' }, { a: 'uno.A0', b: 'r1.B' }],
    'void setup(){ Serial.begin(9600); }\nvoid loop(){ Serial.println(analogRead(A0)); delay(100); }');
  s.runFor(250);
  const v = Number(s.snapshot().serial.trim().split('\n').pop());
  check('analogRead pembagi 10k/10k ≈ 511', near(v, 511, 3), true, () => String(v));
}
{
  const code = 'void setup(){ Serial.begin(9600); pinMode(2, INPUT); }\nvoid loop(){ Serial.println(digitalRead(2)); delay(50); }';
  const s = boot([{ id: 'uno', type: 'uno' }, { id: 'tb', type: 'pushbtn' }, { id: 'rd', type: 'resistor', props: { ohm: 10000 } }],
    [{ a: 'uno.5V', b: 'tb.A' }, { a: 'tb.B', b: 'uno.D2' }, { a: 'uno.D2', b: 'rd.A' }, { a: 'rd.B', b: 'uno.GND' }], code);
  s.runFor(120);
  const lo = s.snapshot().serial.trim().split('\n').pop();
  s.setPartProp('tb', 'pressed', true);
  s.runFor(120);
  const hi = s.snapshot().serial.trim().split('\n').pop();
  check('tombol + pull-down 10k: lepas 0, tekan 1', [lo, hi], ['0', '1']);
}
{
  // INPUT_PULLUP + tombol ke GND
  const s = boot([{ id: 'uno', type: 'uno' }, { id: 'tb', type: 'pushbtn' }], [{ a: 'uno.D3', b: 'tb.A' }, { a: 'tb.B', b: 'uno.GND' }],
    'void setup(){ Serial.begin(9600); pinMode(3, INPUT_PULLUP); }\nvoid loop(){ Serial.println(digitalRead(3)); delay(50); }');
  s.runFor(120);
  const hi = s.snapshot().serial.trim().split('\n').pop();
  s.setPartProp('tb', 'pressed', true);
  s.runFor(120);
  check('INPUT_PULLUP: lepas 1, tekan 0', [hi, s.snapshot().serial.trim().split('\n').pop()], ['1', '0']);
}

// ───────── kapasitor RC ─────────
{
  const s = boot([{ id: 'uno', type: 'uno' }, { id: 'r', type: 'resistor', props: { ohm: 10000 } }, { id: 'c', type: 'capacitor', props: { uf: 100 } }],
    [{ a: 'uno.D7', b: 'r.A' }, { a: 'r.B', b: 'c.P' }, { a: 'c.N', b: 'uno.GND' }],
    'void setup(){ pinMode(7, OUTPUT); digitalWrite(7, HIGH); }\nvoid loop(){}');
  s.runFor(1000);
  const v1 = out(s, 'c').v;
  check('RC τ = 1 dtk: setelah 1 τ ≈ 63% (3,16 V)', near(v1, 3.16, 0.12), true, () => String(v1));
  s.runFor(4000);
  check('setelah 5 τ ≈ 5 V', near(out(s, 'c').v, 4.97, 0.06), true, () => String(out(s, 'c').v));
}

// ───────── dioda & LDR ─────────
{
  const s = sess([{ id: 'uno', type: 'uno' }, { id: 'bat', type: 'cellpack', props: { v: 3 } }, { id: 'd', type: 'diode' }, { id: 'r', type: 'resistor', props: { ohm: 100 } }],
    [{ a: 'bat.P', b: 'd.A' }, { a: 'd.K', b: 'r.A' }, { a: 'r.B', b: 'bat.N' }]);
  s.step(0.05);
  check('dioda maju: ±0,7 V, arus ±22 mA', [near(out(s, 'd').v, 0.72, 0.08), near(out(s, 'd').i, 0.022, 0.003)], [true, true], () => JSON.stringify(out(s, 'd')));
}
{
  const s = sess([{ id: 'uno', type: 'uno' }, { id: 'ldr', type: 'ldrbare' }], []);
  s.setLight(0.9);
  s.step(0.02);
  const bright = out(s, 'ldr').r;
  s.setLight(0.05);
  s.step(0.02);
  const dark = out(s, 'ldr').r;
  check('LDR: terang ±1–3 kΩ, gelap > 100 kΩ', [bright > 800 && bright < 4000, dark > 1e5], [true, true], () => `${bright} ${dark}`);
}

// ───────── tanpa komponen dasar: rangkaian lama tidak berubah ─────────
{
  const s = boot([{ id: 'uno', type: 'uno' }, { id: 'l', type: 'led' }], [{ a: 'uno.D13', b: 'l.SIG' }, { a: 'uno.GND', b: 'l.GND' }], 'void setup(){ pinMode(13, OUTPUT); digitalWrite(13, HIGH); }\nvoid loop(){}');
  s.runFor(100);
  check('modul LED biasa tetap seperti dulu', [out(s, 'l').b > 0.9, s.circuit.analog.active], [true, false]);
}

// ───────── misi 57–64 ─────────
const mine = MISSIONS.filter((m) => Number(m.no) >= 57 && Number(m.no) <= 64);
check('8 misi Lab Listrik terdaftar', mine.length, 8);
for (const m of mine) {
  const s = createSimulation({ missionId: m.id, autoWire: true, seed: 3 });
  const r = s.start();
  check(`${m.no} ${m.id}: mulai tanpa galat`, r.ok, true, () => JSON.stringify(r));
  if (!r.ok) continue;
  s.runFor(1500);
  check(`${m.no} ${m.id}: tanpa peringatan`, s.snapshot().warnings, []);
  const cur = CURRICULUM[m.id];
  check(`${m.no} ${m.id}: data kurikulum lengkap`, !!cur && cur.tujuan.length > 0 && (cur.kuis?.length ?? 0) >= 3 && cur.kuis!.every((q) => q.benar >= 0 && q.benar < q.pilihan.length), true);
}


const bootM = (id: string) => {
  const s = createSimulation({ missionId: id, autoWire: true, seed: 3 });
  const r = s.start();
  if (!r.ok) throw new Error(id + JSON.stringify(r));
  return s;
};
const lastLine = (s: SimulationSession) => s.snapshot().serial.trim().split('\n').pop() ?? '';
{
  const s = bootM('led-dan-resistor');
  s.runFor(1000);
  const m = out(s, 'meter');
  check('57: multimeter seri menunjukkan ±13 mA saat LED menyala', [m.unit, Number(m.val) > 12 && Number(m.val) < 15, out(s, 'led1').b > 0.7], ['mA', true, true], () => JSON.stringify(m));
  s.runFor(1500);
  check('57: LED padam → 0 mA', Math.abs(Number(out(s, 'meter').val)) < 0.05, true);
}
{
  const s = bootM('seri-paralel');
  s.runFor(300);
  check('58: saklar terbuka → semua lampu padam', [out(s, 'l1').b ?? 0, out(s, 'l3').b ?? 0].every((x) => x < 0.01), true);
  s.setPartProp('sw', 'closed', true);
  s.runFor(1200);
  const [b1, b2, b3] = ['l1', 'l2', 'l3'].map((k) => out(s, k).b);
  check('58: lampu paralel jauh lebih terang dari lampu seri', b3 > 2 * b1 && Math.abs(b1 - b2) < 0.05, true, () => `${b1} ${b2} ${b3}`);
  check('58: Arduino membaca ±3 V di lampu 2', /Tegangan lampu 2 \(seri\): (2\.[89]\d|3\.[01]\d) V/.test(lastLine(s)), true, () => lastLine(s));
  check('58: multimeter di lampu paralel ±6 V', Number(out(s, 'meter').val) > 5.6 && Number(out(s, 'meter').val) < 6.05, true, () => JSON.stringify(out(s, 'meter')));
}
{
  const s = bootM('hukum-ohm');
  const rs: number[] = [];
  for (const k of [0.3, 0.5, 0.8, 1.0]) {
    s.setPartProp('pot', 'value', k);
    s.runFor(700);
    const [v, i, r] = lastLine(s).split(',').map(Number);
    rs.push(r);
    void v; void i;
  }
  check('59: R = V/I ≈ 1000 Ω di berbagai posisi kenop (±8%, galat kuantisasi ADC)', rs.every((r) => Math.abs(r - 1000) < 80), true, () => rs.join(','));
}
{
  const s = bootM('karakteristik-led');
  s.setPartProp('pot', 'value', 0.3);
  s.runFor(700);
  const lowI = Number(lastLine(s).split(',')[1]);
  s.setPartProp('pot', 'value', 1.0);
  s.runFor(700);
  const [vHi, iHi] = lastLine(s).split(',').map(Number);
  check('60: di bawah ambang hampir tanpa arus', lowI < 0.1, true, () => String(lowI));
  check('60: di atas ambang: V_LED ±1,8–2,0 V, arus ±12–14 mA', vHi > 1.75 && vHi < 2.05 && iHi > 11 && iHi < 15, true, () => lastLine(s));
}
{
  const s = bootM('pembagi-tegangan-ldr');
  s.setLight(0.9);
  s.runFor(800);
  const terang = out(s, 'led1').b;
  s.setLight(0.05);
  s.runFor(800);
  check('61: terang → LED padam, gelap → LED menyala', [terang < 0.05, out(s, 'led1').b > 0.5], [true, true], () => lastLine(s));
}
{
  const s = bootM('tombol-pull-down');
  s.runFor(300);
  const idle = lastLine(s);
  s.setPartProp('tombolA', 'pressed', true);
  s.runFor(300);
  const a = lastLine(s);
  s.setPartProp('tombolA', 'pressed', false);
  s.setPartProp('tombolB', 'pressed', true);
  s.runFor(300);
  check('62: logika pull-down & pull-up', [idle, a, lastLine(s)], ['A=0 B=1', 'A=1 B=1  -> ada tombol ditekan', 'A=0 B=0  -> ada tombol ditekan']);
  check('62: LED hijau menyala saat tombol ditekan', out(s, 'led1').b > 0.5, true);
}
{
  const s = bootM('pengisian-kapasitor');
  s.runFor(12000);
  const rows = s.snapshot().serial.trim().split('\n').slice(1).map((l) => l.split(',').map(Number));
  const at = (t: number) => rows.reduce((b, r) => (Math.abs(r[0] - t) < Math.abs(b[0] - t) ? r : b), rows[0]);
  check('63: t = 1 s → Vc ≈ 3,16 V (63%)', Math.abs(at(1)[1] - 3.16) < 0.15, true, () => JSON.stringify(at(1)));
  check('63: t = 6 s (1 τ pengosongan) → Vc ≈ 1,84 V (37%)', Math.abs(at(6)[1] - 1.84) < 0.15, true, () => JSON.stringify(at(6)));
}
{
  const s = bootM('dioda-polaritas');
  s.runFor(1200);
  check('64: LED A menyala, LED B padam', [out(s, 'ledA').b > 0.5, out(s, 'ledB').b < 0.01], [true, true]);
  check('64: tegangan setelah dioda ±3,7–3,9 V', /Setelah dioda maju: 3\.[6-9]\d V/.test(lastLine(s)), true, () => lastLine(s));
}


console.log(`\n${pass} lulus, ${fail} gagal`);
process.exit(fail ? 1 : 0);

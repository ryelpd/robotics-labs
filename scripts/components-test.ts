// Uji komponen tambahan (MQ-2, sensor hujan, RC522, HX711, stepper) & fisika umpan balik:
// npx tsx scripts/components-test.ts
import { createSimulation } from '../src/core';
import { footprint, overlap, clampToBench } from '../src/lab/geometry';
import { MISSIONS_C } from '../src/lab/missions-c';
import { normalizeMission } from '../src/lab/validate';
import type { MissionPart } from '../src/lab/missions';
import type { WireLike } from '../src/sim/circuit';

let pass = 0;
let fail = 0;
function check(name: string, got: unknown, want: unknown) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (ok) pass++;
  else fail++;
  console.log(`${ok ? '  ok ' : 'GAGAL'} ${name}${ok ? '' : `\n      dapat: ${JSON.stringify(got)}\n      harap: ${JSON.stringify(want)}`}`);
}

const P = (id: string, type: MissionPart['type'], props?: Record<string, any>): MissionPart => ({ id, type, x: 0, z: 0, props });
const W = (a: string, b: string): WireLike => ({ a, b });

function sim(parts: MissionPart[], wires: WireLike[], code: string) {
  const s = createSimulation({ parts, wires, code, seed: 7 });
  const r = s.start();
  if (!r.ok) console.log('      start gagal:', JSON.stringify(r));
  return { s, ok: r.ok };
}
const lastNum = (serial: string, tag: string): number => {
  const all = [...serial.matchAll(new RegExp(`${tag}=(-?[\\d.]+)`, 'g'))];
  return all.length ? Number(all[all.length - 1][1]) : NaN;
};

// ── RC522 ──
const RFID_WIRES = [
  W('uno.3V3', 'rf.3V3'), W('uno.GND', 'rf.GND'), W('uno.D10', 'rf.SDA'), W('uno.D13', 'rf.SCK'),
  W('uno.D11', 'rf.MOSI'), W('uno.D12', 'rf.MISO'), W('uno.D9', 'rf.RST'),
];
const RFID_CODE = `
#include <SPI.h>
#include <MFRC522.h>
MFRC522 rfid(10, 9);
void setup() { Serial.begin(9600); SPI.begin(); rfid.PCD_Init(); }
void loop() {
  if (!rfid.PICC_IsNewCardPresent()) return;
  if (!rfid.PICC_ReadCardSerial()) return;
  Serial.print("UID:");
  for (byte i = 0; i < rfid.uid.size; i++) {
    Serial.print(rfid.uid.uidByte[i] < 0x10 ? " 0" : " ");
    Serial.print(rfid.uid.uidByte[i], HEX);
  }
  Serial.println();
  rfid.PICC_HaltA();
  rfid.PCD_StopCrypto1();
}`;
{
  const { s, ok } = sim([P('uno', 'uno'), P('rf', 'rfid')], RFID_WIRES, RFID_CODE);
  check('RC522: start ok', ok, true);
  check('RC522: tanpa warning rangkaian', s.check().warnings, []);
  s.runFor(300);
  s.setPartProp('rf', 'card', 'DE AD BE EF');
  let snap = s.runFor(1500);
  check('RC522: UID terbaca HEX', snap.serial.includes('UID: DE AD BE EF'), true);
  check('RC522: kartu ditahan hanya terbaca sekali (HaltA)', snap.serial.split('UID:').length - 1, 1);
  s.setPartProp('rf', 'card', '');
  s.runFor(300);
  s.setPartProp('rf', 'card', '0F 0E 0D 0C');
  snap = s.runFor(600);
  check('RC522: byte < 0x10 diberi nol di depan', snap.serial.includes('UID: 0F 0E 0D 0C'), true);
}
{
  const wires = RFID_WIRES.map((w) => (w.a === 'uno.3V3' ? W('uno.5V', 'rf.3V3') : w));
  const s = createSimulation({ parts: [P('uno', 'uno'), P('rf', 'rfid')], wires, code: RFID_CODE });
  check('RC522: daya 5 V diperingatkan', s.check().warnings.some((w) => w.includes('3,3 V')), true);
  const bad = RFID_WIRES.map((w) => (w.a === 'uno.D13' ? W('uno.D7', 'rf.SCK') : w));
  const s2 = createSimulation({ parts: [P('uno', 'uno'), P('rf', 'rfid')], wires: bad, code: RFID_CODE });
  check('RC522: SCK salah pin diperingatkan', s2.check().warnings.some((w) => w.includes('SCK harus ke pin SPI D13')), true);
}
{
  // akses data anggota: .uid harus tanpa kurung, fungsi tetap harus dengan kurung
  const s = createSimulation({
    parts: [P('uno', 'uno'), P('rf', 'rfid')], wires: RFID_WIRES,
    code: RFID_CODE.replace('rfid.uid.size', 'rfid.uid().size'),
  });
  const r = s.start();
  check('field dengan () ditolak', !r.ok && /data, bukan fungsi/.test(r.error?.msg ?? ''), true);
  const s2 = createSimulation({
    parts: [P('uno', 'uno')], wires: [],
    code: 'void setup(){ Serial.begin(9600); int n = Serial.available; }\nvoid loop(){}',
  });
  const r2 = s2.start();
  check('fungsi tanpa () ditolak', !r2.ok && /tanda kurung/.test(r2.error?.msg ?? ''), true);
}

// ── HX711 ──
{
  const { s, ok } = sim(
    [P('uno', 'uno'), P('hx', 'hx711', { grams: 0 })],
    [W('uno.5V', 'hx.VCC'), W('uno.GND', 'hx.GND'), W('uno.D3', 'hx.DT'), W('uno.D2', 'hx.SCK')],
    `#include <HX711.h>
HX711 scale;
void setup() { Serial.begin(9600); scale.begin(3, 2); scale.set_scale(420.0); scale.tare(); }
void loop() { Serial.print("g="); Serial.println(scale.get_units(5), 1); }`,
  );
  check('HX711: start ok', ok, true);
  let snap = s.runFor(2500);
  check('HX711: wadah kosong ≈ 0 g setelah tare', Math.abs(lastNum(snap.serial, 'g')) < 2, true);
  s.setPartProp('hx', 'grams', 250);
  snap = s.runFor(1500);
  check('HX711: beban 250 g terbaca ±2 g', Math.abs(lastNum(snap.serial, 'g') - 250) < 2, true);
}

// ── Stepper ──
const STEP_PARTS = [P('uno', 'uno'), P('st', 'stepper'), P('bat', 'battery')];
const STEP_WIRES = [
  W('uno.D8', 'st.IN1'), W('uno.D9', 'st.IN2'), W('uno.D10', 'st.IN3'), W('uno.D11', 'st.IN4'),
  W('bat.P', 'st.VCC'), W('bat.N', 'st.GND'), W('uno.GND', 'bat.N'),
];
const stepCode = (order: string, rpm = 10) => `#include <Stepper.h>
Stepper motor(2048, ${order});
void setup() { motor.setSpeed(${rpm}); motor.step(512); }
void loop() {}`;
{
  const { s, ok } = sim(STEP_PARTS, STEP_WIRES, stepCode('8, 10, 9, 11'));
  check('Stepper: start ok', ok, true);
  const snap = s.runFor(4000);
  check('Stepper: 512 langkah = seperempat putaran', snap.parts.st?.steps, 512);
}
{
  const { s } = sim(STEP_PARTS, STEP_WIRES, stepCode('11, 9, 10, 8'));
  const snap = s.runFor(4000);
  check('Stepper: urutan terbalik berputar arah sebaliknya', snap.parts.st?.steps, -512);
}
{
  const { s } = sim(STEP_PARTS, STEP_WIRES, stepCode('8, 9, 10, 11'));
  const snap = s.runFor(4000);
  check('Stepper: urutan IN1..IN4 salah → hanya bergetar', snap.parts.st?.steps, 0);
  check('Stepper: peringatan urutan pin', snap.warnings.some((w) => w.includes('IN1, IN3, IN2, IN4')), true);
}
{
  const { s } = sim(STEP_PARTS, STEP_WIRES, stepCode('8, 10, 9, 11', 25));
  const snap = s.runFor(3000);
  check('Stepper: 25 rpm terlalu cepat → tidak berputar', snap.parts.st?.steps, 0);
}
{
  const { s } = sim(STEP_PARTS, STEP_WIRES, `#include <Stepper.h>
Stepper motor(2048, 8, 10, 9, 11);
unsigned long t0;
void setup() { Serial.begin(9600); motor.setSpeed(10); t0 = millis(); motor.step(1024); Serial.print("ms="); Serial.println(millis() - t0); }
void loop() {}`);
  const snap = s.runFor(5000);
  // 1024 langkah × 60 dtk / (2048 × 10 rpm) = 3 detik
  check('Stepper: step() memblokir sesuai kecepatan (±3000 ms)', Math.abs(lastNum(snap.serial, 'ms') - 3000) < 30, true);
}

// ── MQ-2 ──
{
  const { s, ok } = sim(
    [P('uno', 'uno'), P('gas', 'mq2')],
    [W('uno.5V', 'gas.VCC'), W('uno.GND', 'gas.GND'), W('uno.A0', 'gas.AO'), W('uno.D7', 'gas.DO')],
    `void setup() { Serial.begin(9600); pinMode(7, INPUT); }
void loop() { Serial.print("a="); Serial.print(analogRead(A0)); Serial.print(" d="); Serial.println(digitalRead(7)); delay(250); }`,
  );
  check('MQ-2: start ok', ok, true);
  let snap = s.runFor(1000);
  const cold = lastNum(snap.serial, 'a');
  snap = s.runFor(9000);
  const warm = lastNum(snap.serial, 'a');
  check('MQ-2: bacaan turun setelah pemanasan', cold > warm + 50, true);
  check('MQ-2: udara bersih DO = HIGH', lastNum(snap.serial, 'd'), 1);
  s.setPartProp('gas', 'leak', true);
  snap = s.runFor(6000);
  check('MQ-2: kebocoran menaikkan AO', lastNum(snap.serial, 'a') > warm + 200, true);
  check('MQ-2: kebocoran membuat DO = LOW', lastNum(snap.serial, 'd'), 0);
  s.setPartProp('gas', 'leak', false);
  snap = s.runFor(60000, { stepMs: 50 });
  check('MQ-2: gas menghilang perlahan tanpa bocor', (snap.parts.gas?.ppm ?? 9999) < 600, true);
}

// ── Sensor hujan ──
{
  const { s } = sim(
    [P('uno', 'uno'), P('hj', 'rain')],
    [W('uno.5V', 'hj.VCC'), W('uno.GND', 'hj.GND'), W('uno.A1', 'hj.AO'), W('uno.D6', 'hj.DO')],
    `void setup() { Serial.begin(9600); }
void loop() { Serial.print("a="); Serial.print(analogRead(A1)); Serial.print(" d="); Serial.println(digitalRead(6)); delay(200); }`,
  );
  let snap = s.runFor(500);
  const dry = lastNum(snap.serial, 'a');
  check('Hujan: kering → AO tinggi & DO HIGH', dry > 900 && lastNum(snap.serial, 'd') === 1, true);
  s.setPartProp('hj', 'wet', 80);
  snap = s.runFor(500);
  check('Hujan: basah → AO turun & DO LOW', lastNum(snap.serial, 'a') < 400 && lastNum(snap.serial, 'd') === 0, true);
}

// ── Fisika termal (DHT + lampu pemanas) ──
{
  const { s } = sim(
    [P('uno', 'uno'), P('dht', 'dht', { temp: 30, hum: 60, thermal: true }), P('lamp', 'led', { heat: true, color: 'yellow' })],
    [W('uno.5V', 'dht.VCC'), W('uno.GND', 'dht.GND'), W('uno.D2', 'dht.DATA'), W('uno.D7', 'lamp.SIG'), W('uno.GND2', 'lamp.GND')],
    `#include <DHT.h>
DHT dht(2, DHT11);
void setup() { Serial.begin(9600); dht.begin(); pinMode(7, OUTPUT); digitalWrite(7, HIGH); }
void loop() { Serial.print("t="); Serial.println(dht.readTemperature(), 1); delay(1000); }`,
  );
  let snap = s.runFor(1500);
  const t0 = lastNum(snap.serial, 't');
  snap = s.runFor(20000, { stepMs: 50 });
  const t1 = lastNum(snap.serial, 't');
  check('Termal: pemanas menaikkan suhu (> +5 °C dalam 20 dtk)', t1 - t0 > 5, true);
  check('Termal: suhu tetap di bawah batas pemanas 48 °C', t1 < 48, true);
}

// ── Fisika tandon (HC-SR04 + pompa) ──
{
  const { s } = sim(
    [P('uno', 'uno'), P('us', 'ultrasonic', { distance: 80, tank: true, tankHeight: 100 }), P('rl', 'relay'), P('pm', 'pump')],
    [
      W('uno.5V', 'us.VCC'), W('uno.GND', 'us.GND'), W('uno.D9', 'us.TRIG'), W('uno.D10', 'us.ECHO'),
      W('uno.5V', 'rl.VCC'), W('uno.GND2', 'rl.GND'), W('uno.D7', 'rl.IN'), W('uno.5V', 'rl.COM'), W('rl.NO', 'pm.P'), W('uno.GND3', 'pm.N'),
    ],
    `void setup() { Serial.begin(9600); pinMode(9, OUTPUT); pinMode(10, INPUT); pinMode(7, OUTPUT); digitalWrite(7, HIGH); }
void loop() {
  digitalWrite(9, LOW); delayMicroseconds(2); digitalWrite(9, HIGH); delayMicroseconds(10); digitalWrite(9, LOW);
  long cm = pulseIn(10, HIGH) / 58;
  Serial.print("cm="); Serial.println(cm);
  delay(500);
}`,
  );
  let snap = s.runFor(1000);
  const d0 = lastNum(snap.serial, 'cm');
  snap = s.runFor(10000, { stepMs: 50 });
  const d1 = lastNum(snap.serial, 'cm');
  check('Tandon: pompa menyala → permukaan air naik (jarak −40 cm ±6)', Math.abs(d0 - d1 - 40) < 6, true);
}

// ── HTTP GET: balasan server diatur di ESP32 ──
{
  const { s } = sim(
    [P('esp', 'esp32', { serverReply: '{"lampu":"ON"}' })],
    [],
    `#include <WiFi.h>
#include <HTTPClient.h>
void setup() {
  Serial.begin(115200);
  WiFi.begin("Lab", "rahasia");
  while (WiFi.status() != WL_CONNECTED) delay(200);
  HTTPClient http;
  http.begin("http://server.lokal/perintah");
  int code = http.GET();
  Serial.print("code="); Serial.println(code);
  Serial.println(http.getString());
  http.end();
}
void loop() {}`,
  );
  const snap = s.runFor(3000);
  check('GET: kode 200', lastNum(snap.serial, 'code'), 200);
  check('GET: getString() = balasan dari Inspector', snap.serial.includes('{"lampu":"ON"}'), true);
}

// ── Misi 42–46: tata letak, kabel, kompilasi, perilaku inti ──
for (const m of MISSIONS_C) {
  let valid = true;
  try { normalizeMission(m); } catch { valid = false; }
  check(`${m.id}: lolos validasi misi`, valid, true);
  const rects = m.parts.map((p) => ({ id: p.id, r: footprint(p.type, { x: p.x, z: p.z, rot: p.rot ?? 0 }, 2) }));
  const ov: string[] = [];
  for (let i = 0; i < rects.length; i++) for (let j = i + 1; j < rects.length; j++) if (overlap(rects[i].r, rects[j].r)) ov.push(`${rects[i].id}/${rects[j].id}`);
  check(`${m.id}: komponen tidak bertumpuk`, ov, []);
  const off = m.parts.filter((p) => { const [cx, cz] = clampToBench(p.x, p.z); return cx !== p.x || cz !== p.z; }).map((p) => p.id);
  check(`${m.id}: semua komponen di atas meja`, off, []);
  const s = createSimulation({ mission: m, autoWire: true });
  check(`${m.id}: rangkai otomatis lengkap`, s.snapshot().stepsDone.every(Boolean), true);
  const pr = s.check();
  check(`${m.id}: tanpa error/warning rangkaian`, [...pr.errors, ...pr.warnings], []);
  check(`${m.id}: sketsa terkompilasi`, s.start().ok, true);
  check(`${m.id}: tanpa peringatan saat berjalan`, s.runFor(1500).warnings, []);
}
const mission = (id: string) => {
  const s = createSimulation({ mission: MISSIONS_C.find((m) => m.id === id)!, autoWire: true, seed: 3 });
  s.start();
  return s;
};
{
  const s = mission('detektor-gas-lpg');
  let snap = s.runFor(12000, { stepMs: 50 });
  check('gas-lpg: udara bersih → kipas diam', Math.abs(snap.parts.kipas?.rpm ?? 0) < 1, true);
  s.setPartProp('gas', 'leak', true);
  snap = s.runFor(6000, { stepMs: 50 });
  check('gas-lpg: bocor → BAHAYA di serial', snap.serial.includes('GAS BOCOR'), true);
  check('gas-lpg: bocor → kipas exhaust berputar', Math.abs(snap.parts.kipas?.rpm ?? 0) > 20, true);
  check('gas-lpg: bocor → sirene berbunyi', (snap.parts.bip?.hz ?? 0) >= 1600, true);
  s.setPartProp('gas', 'leak', false);
  snap = s.runFor(20000, { stepMs: 50 });
  check('gas-lpg: kebocoran berhenti → udara aman lagi', snap.serial.includes('Udara kembali aman'), true);
  check('gas-lpg: kipas berhenti setelah aman', Math.abs(snap.parts.kipas?.rpm ?? 0) < 5, true);
}
{
  const s = mission('jemuran-otomatis');
  let snap = s.runFor(1000);
  check('jemuran: cerah → atap terbuka', (snap.parts.atap?.angle ?? 0) < 20, true);
  s.setPartProp('hujan', 'wet', 60);
  snap = s.runFor(3500);
  check('jemuran: hujan → atap menutup', (snap.parts.atap?.angle ?? 0) > 150, true);
  s.setPartProp('hujan', 'wet', 0);
  snap = s.runFor(3000);
  check('jemuran: baru kering → atap belum dibuka (tunggu 5 dtk)', (snap.parts.atap?.angle ?? 0) > 150, true);
  snap = s.runFor(5000);
  check('jemuran: cerah 5 dtk → atap dibuka', (snap.parts.atap?.angle ?? 180) < 20, true);
  s.setLight(0.1);
  snap = s.runFor(3500);
  check('jemuran: malam → atap menutup', (snap.parts.atap?.angle ?? 0) > 150, true);
}
{
  const s = mission('absensi-rfid');
  s.runFor(500);
  s.setPartProp('rfid', 'card', 'DE AD BE EF');
  let snap = s.runFor(600);
  check('absensi: kartu Ani → LCD menyapa', snap.board.lcd.rows[1].trim(), 'Ani');
  check('absensi: LED hijau menyala', (snap.parts.ok?.b ?? 0) > 0.8, true);
  snap = s.runFor(2000);
  check('absensi: kartu ditahan tidak dihitung ulang', snap.board.lcd.rows[1].trim(), 'Hadir: 1/3');
  s.setPartProp('rfid', 'card', '0F 0E 0D 0C');
  snap = s.runFor(600);
  check('absensi: kartu asing ditolak', snap.board.lcd.rows[1].trim() === 'terdaftar!' && (snap.parts.tolak?.b ?? 0) > 0.8, true);
  check('absensi: UID kartu asing dicatat', snap.serial.includes('DITOLAK: UID 0F 0E 0D 0C'), true);
  s.setPartProp('rfid', 'card', '');
  s.runFor(2200);
  s.setPartProp('rfid', 'card', '12 34 56 78');
  snap = s.runFor(2500);
  check('absensi: kartu Budi → hadir 2/3', snap.board.lcd.rows[1].trim(), 'Hadir: 2/3');
}
{
  const s = mission('dispenser-pakan');
  let snap = s.runFor(2500);
  check('pakan: wadah kosong ≈ 0 g setelah tare', (snap.parts.timbangan?.grams ?? 99) < 1, true);
  s.setPartProp('tombol', 'pressed', true);
  s.runFor(400);
  s.setPartProp('tombol', 'pressed', false);
  snap = s.runFor(8000, { stepMs: 20 });
  const g = snap.parts.timbangan?.grams ?? 0;
  check('pakan: takaran berhenti di 185–215 g', g >= 185 && g <= 215, true);
  check('pakan: pintu kembali tertutup', (snap.parts.pintu?.angle ?? 90) < 5, true);
}
{
  const s = mission('tirai-otomatis');
  let snap = s.runFor(12000, { stepMs: 50 });
  check('tirai: terang → terbuka penuh (4096 langkah)', snap.parts.motor?.steps, 4096);
  s.setLight(0.2);
  snap = s.runFor(12000, { stepMs: 50 });
  check('tirai: gelap → tertutup (0 langkah)', snap.parts.motor?.steps, 0);
  s.setPartProp('buka', 'pressed', true);
  s.runFor(300);
  s.setPartProp('buka', 'pressed', false);
  snap = s.runFor(12000, { stepMs: 50 });
  check('tirai: tombol BUKA menang atas gelap (manual)', snap.parts.motor?.steps, 4096);
}

console.log(`\n${pass} lulus, ${fail} gagal`);
process.exit(fail ? 1 : 0);

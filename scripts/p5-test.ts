// Uji paket sekolah (misi 85–94): fungsi transfer sensor, RTClib, umpan balik fisika, dan semua misi.
// npx tsx scripts/p5-test.ts
import { createSimulation, type SimulationSession } from '../src/core';
import { CATALOG, type PartType } from '../src/lab/catalog';
import { CURRICULUM } from '../src/lab/curriculum';
import { footprint, overlap, BENCH } from '../src/lab/geometry';
import { MISSIONS_P5 } from '../src/lab/missions-p5';
import { compileClock } from '../src/sim/lexer';
import {
  irradiance, nernst, parseLocalIso, fmtLocalIso, phToVolt, ppgShape, recoveryBpm, sampleById, SAMPLES, solarPoint, solutionPh,
  soundAmp, soundDb, tdsFromVolt, tdsToVolt, voltToPh,
} from '../src/sim/sekolah';

let pass = 0;
let fail = 0;
function ok(name: string, cond: boolean, detail?: () => string) {
  if (cond) pass++;
  else fail++;
  console.log(`${cond ? '  ok ' : 'GAGAL'} ${name}${cond || !detail ? '' : `\n      ${detail()}`}`);
}
const near = (a: number, b: number, tol: number) => Math.abs(a - b) <= tol;
const lines = (s: SimulationSession) => s.snapshot().serial.split('\n').map((l) => l.trim()).filter(Boolean);
const lastMatch = (s: SimulationSession, re: RegExp) => {
  const l = lines(s).filter((x) => re.test(x));
  return l[l.length - 1] ?? '';
};
function boot(id: string, seed = 5): SimulationSession {
  const s = createSimulation({ missionId: id, autoWire: true, seed });
  const r = s.start();
  if (!r.ok) throw new Error(`${id}: ${JSON.stringify(r)}`);
  return s;
}
// __DATE__/__TIME__ dipatok agar hasil tetap: Jumat 17 Juli 2026 06:59:50
compileClock.now = () => new Date(2026, 6, 17, 6, 59, 50);

// ───────────── 1. fungsi transfer sensor ─────────────
console.log('— fungsi transfer —');
ok('pH: Nernst 59,16 mV/pH pada 25 °C', near(nernst(25) * 1000, 59.16, 0.01));
ok('pH: Po = 2,5 V di pH 7 (25 °C)', near(phToVolt(7, 25), 2.5, 1e-9));
ok('pH: kemiringan modul ±0,177 V/pH, naik saat asam', near(phToVolt(4, 25) - phToVolt(7, 25), 3 * 0.17748, 0.001));
ok('pH: kemiringan lebih curam di air hangat', phToVolt(4, 40) - phToVolt(7, 40) > phToVolt(4, 10) - phToVolt(7, 10));
ok('pH: voltToPh kebalikan phToVolt (dengan offset)', near(voltToPh(phToVolt(5.3, 31, 0.07), 31, 0.07), 5.3, 1e-9));
const nominal: Record<string, number> = { cuka: 2.88, aquades: 7, ledeng: 7.3, buffer4: 4.01, buffer686: 6.86, buffer918: 9.18, sabun: 9.6, kapur: 12.3 };
ok('larutan: pH contoh sesuai nilai nominal', Object.entries(nominal).every(([id, v]) => near(solutionPh(sampleById(id).make()), v, 0.02)),
  () => Object.keys(nominal).map((id) => `${id}=${solutionPh(sampleById(id).make()).toFixed(2)}`).join(' '));
ok('larutan: semua contoh dalam 0–14', SAMPLES.every((p) => { const v = solutionPh(p.make()); return v >= 0 && v <= 14; }));
{
  const hcl = sampleById('titrasi-hcl').make();
  const cuka = sampleById('titrasi-cuka').make();
  const at = (s: typeof hcl, ml: number) => solutionPh(s, ml * 0.1, ml);
  ok('titrasi HCl: pH awal 1, ekuivalen tepat 7 pada 25 mL', near(at(hcl, 0), 1, 0.01) && near(at(hcl, 25), 7, 0.01));
  ok('titrasi cuka: setengah ekuivalen pH = pKa 4,76', near(at(cuka, 12.5), 4.76, 0.03), () => at(cuka, 12.5).toFixed(3));
  ok('titrasi cuka: ekuivalen basa ±8,7', near(at(cuka, 25), 8.72, 0.1), () => at(cuka, 25).toFixed(2));
  ok('titrasi: lonjakan pH terbesar di 24,8–25,2 mL', at(cuka, 25.2) - at(cuka, 24.8) > 3 && at(cuka, 20) - at(cuka, 19.6) < 0.2);
}
ok('TDS: rumus pabrik bolak-balik (25 °C)', [20, 150, 300, 700, 1000].every((p) => near(tdsFromVolt(tdsToVolt(p, 25)), p, 0.5)));
ok('TDS: tegangan 10 % lebih tinggi di 30 °C (kompensasi 2 %/°C)', near(tdsToVolt(300, 30) / tdsToVolt(300, 25), 1.1, 1e-6));
ok('TDS: keluaran terbatas 2,3 V', tdsToVolt(5000, 25) <= 2.3);
ok('suara: +20 dB = amplitudo ×10', near(soundAmp(70) / soundAmp(50), 10, 1e-9));
ok('suara: soundDb kebalikan soundAmp', near(soundDb(2 * soundAmp(63)), 63, 1e-9));
ok('suara: terpotong di dekat rel (bunyi sangat keras)', soundAmp(120) < 2.5);
{
  const full = solarPoint(irradiance(1, 0), 1e12);
  ok('surya: Voc ±7,2 V pada 1000 W/m²', near(full.voc, 7.24, 0.1), () => full.voc.toFixed(2));
  const sc = solarPoint(1000, 0.5);
  ok('surya: hubung singkat ≈ Isc 190 mA', near(sc.i, 0.19, 0.003));
  const p0 = solarPoint(irradiance(0.8, 0), 47);
  const p60 = solarPoint(irradiance(0.8, 60), 47);
  ok('surya: beban 47 Ω, 800 W/m² → ±6,3 V / 840 mW', near(p0.v, 6.3, 0.1) && near(p0.v * p0.i, 0.843, 0.02), () => `${p0.v.toFixed(2)} V ${(p0.v * p0.i).toFixed(3)} W`);
  ok('surya: sudut 60° menurunkan daya', p60.v * p60.i < 0.5 * p0.v * p0.i);
  ok('surya: iradiasi mengikuti cos θ (+12 % hambur)', near(irradiance(1, 60), 1000 * (0.88 * 0.5 + 0.12), 1e-6));
  ok('surya: gelap = 0 V', solarPoint(irradiance(0, 0), 47).v === 0);
}
ok('PPG: puncak sistolik lebih tinggi dari puncak diastolik', ppgShape(0.14) > 2 * ppgShape(0.42) && ppgShape(0.42) > ppgShape(0.3));
ok('detak: pemulihan 140 → 72 BPM (τ 60 dtk)', recoveryBpm(72, 140, 0) === 140 && near(recoveryBpm(72, 140, 60), 72 + 68 / Math.E, 1e-9) && near(recoveryBpm(72, 140, 600), 72, 0.01));
ok('RTC: format ISO lokal bolak-balik', fmtLocalIso(parseLocalIso('2026-07-17T06:59:50')!) === '2026-07-17T06:59:50' && parseLocalIso('kemarin') === null);

// ───────────── 2. sensor di rangkaian ─────────────
console.log('— sensor di rangkaian —');
const ANALOG_PRINT = (pin: string, ms = 100) => `void setup() { Serial.begin(9600); }
void loop() { Serial.println(analogRead(${pin})); delay(${ms}); }`;
{
  const s = createSimulation({
    parts: [
      { id: 'uno', type: 'uno', x: 0, z: 0 },
      { id: 'ph', type: 'ph', x: 120, z: 0, props: { sample: 'buffer686', temp: 25, offset: 0 } },
    ],
    wires: [{ a: 'uno.5V', b: 'ph.VCC' }, { a: 'uno.GND', b: 'ph.GND' }, { a: 'uno.A0', b: 'ph.PO' }],
    code: ANALOG_PRINT('A0'),
  });
  s.start();
  s.runFor(1500);
  const raw = Number(lines(s).at(-1));
  const want = (phToVolt(6.86, 25) / 5) * 1023;
  ok('pH: analogRead di buffer 6,86 sesuai fungsi transfer', near(raw, want, 2), () => `${raw} vs ${want.toFixed(1)}`);
  ok('pH: modul 5 V tanpa peringatan', s.snapshot().warnings.length === 0, () => s.snapshot().warnings.join(' | '));
  const parts = [{ id: 'uno', type: 'uno' as PartType, x: 0, z: 0 }, { id: 'ph', type: 'ph' as PartType, x: 120, z: 0 }];
  const t = createSimulation({ parts, wires: [{ a: 'uno.3V3', b: 'ph.VCC' }, { a: 'uno.GND', b: 'ph.GND' }, { a: 'uno.A0', b: 'ph.PO' }], code: ANALOG_PRINT('A0') });
  ok('pH: diberi 3,3 V → peringatan', t.check().warnings.some((w) => /harus 5 V/.test(w)));
}
{
  const s = createSimulation({
    parts: [
      { id: 'uno', type: 'uno', x: 0, z: 0 },
      { id: 'tds', type: 'tds', x: 120, z: 0, props: { sample: 'ledeng', temp: 25 } },
    ],
    wires: [{ a: 'uno.5V', b: 'tds.VCC' }, { a: 'uno.GND', b: 'tds.GND' }, { a: 'uno.A1', b: 'tds.A' }],
    code: ANALOG_PRINT('A1'),
  });
  s.start();
  s.runFor(600);
  const v = (Number(lines(s).at(-1)) * 5) / 1023;
  ok('TDS: air ledeng terbaca ±180 ppm', near(tdsFromVolt(v), 180, 5), () => tdsFromVolt(v).toFixed(1));
  s.setPartProp('tds', 'temp', 35);
  s.runFor(400);
  const v2 = (Number(lines(s).at(-1)) * 5) / 1023;
  ok('TDS: tanpa kompensasi, air 35 °C terbaca ±20 % lebih tinggi', near(tdsFromVolt(v2) / tdsFromVolt(v), 1.2, 0.05));
}
{
  const code = `const int AMBANG = 550;
bool puncak = false;
int detak = 0;
void setup() { Serial.begin(9600); }
void loop() {
  int v = analogRead(A0);
  if (v > AMBANG && !puncak) { puncak = true; detak++; }
  if (v < AMBANG - 25) puncak = false;
  static unsigned long t = 0;
  if (millis() - t >= 10000) { t = millis(); Serial.println(detak); detak = 0; }
  delay(10);
}`;
  const s = createSimulation({
    parts: [{ id: 'uno', type: 'uno', x: 0, z: 0 }, { id: 'p', type: 'pulse', x: 100, z: 0, props: { bpm: 72 } }],
    wires: [{ a: 'uno.5V', b: 'p.VCC' }, { a: 'uno.GND', b: 'p.GND' }, { a: 'uno.A0', b: 'p.SIG' }],
    code,
  });
  s.start();
  s.runFor(20050);
  const n = Number(lines(s).at(-1));
  ok('Pulse: 72 BPM → 11–13 puncak per 10 detik', n >= 11 && n <= 13, () => String(n));
  s.setPartProp('p', 'mode', 'lepas');
  s.runFor(10000);
  ok('Pulse: jari dilepas → tidak ada puncak', Number(lines(s).at(-1)) === 0, () => lines(s).at(-1) ?? '');
  s.setPartProp('p', 'mode', 'olahraga');
  s.runFor(10000);
  const ex = Number(lines(s).at(-1));
  ok('Pulse: sesudah olahraga 20–24 puncak per 10 detik (±130 BPM)', ex >= 20 && ex <= 24, () => String(ex));
  ok('Pulse: denyut tampil di keluaran', (s.snapshot().parts.p?.bpm ?? 0) > 110);
}
{
  const code = `void setup() { Serial.begin(9600); pinMode(2, INPUT); }
void loop() {
  int mx = 0, mn = 1023;
  unsigned long t0 = millis();
  while (millis() - t0 < 50) { int v = analogRead(A0); if (v > mx) mx = v; if (v < mn) mn = v; }
  Serial.print(mx - mn); Serial.print(' '); Serial.println(digitalRead(2));
}`;
  const s = createSimulation({
    parts: [{ id: 'uno', type: 'uno', x: 0, z: 0 }, { id: 'mic', type: 'mic', x: 100, z: 0, props: { db: 50, thr: 65 } }],
    wires: [{ a: 'uno.5V', b: 'mic.VCC' }, { a: 'uno.GND', b: 'mic.GND' }, { a: 'uno.A0', b: 'mic.AO' }, { a: 'uno.D2', b: 'mic.DO' }],
    code,
  });
  s.start();
  s.runFor(1000);
  const quiet = lines(s).at(-1)!.split(' ').map(Number);
  s.setPartProp('mic', 'db', 80);
  s.runFor(1000);
  const loud = lines(s).at(-1)!.split(' ').map(Number);
  ok('Suara: 80 dB → amplitudo jauh lebih besar dari 50 dB', loud[0] > 10 * Math.max(1, quiet[0]) / 2 && loud[0] > 60, () => `${quiet} / ${loud}`);
  ok('Suara: DO HIGH saat melewati ambang, LOW saat tenang', quiet[1] === 0 && loud[1] === 1, () => `${quiet} / ${loud}`);
  s.setPartProp('mic', 'db', 45);
  s.runFor(1500);
  s.setPartProp('mic', 'clap', 1);
  s.runFor(60);
  ok('Suara: tepuk tangan memicu lonjakan sesaat', (s.snapshot().parts.mic?.db ?? 0) > 90);
  s.runFor(1500);
  ok('Suara: setelah tepukan kembali tenang', (s.snapshot().parts.mic?.db ?? 99) < 55);
}
{
  const s = createSimulation({
    parts: [{ id: 'uno', type: 'uno', x: 0, z: 0 }, { id: 'pv', type: 'solar', x: 120, z: 0, props: { tilt: 0, load: 47 } }],
    wires: [{ a: 'uno.GND', b: 'pv.GND' }, { a: 'uno.A0', b: 'pv.S' }],
    code: ANALOG_PRINT('A0'),
    light: 0.8,
  });
  s.start();
  s.runFor(400);
  const v = ((Number(lines(s).at(-1)) * 5) / 1023) * 5;
  ok('Surya: pin S = V/5 (V panel ±6,3 V)', near(v, 6.3, 0.05), () => v.toFixed(2));
  s.setLight(0.3);
  s.runFor(300);
  const dim = ((Number(lines(s).at(-1)) * 5) / 1023) * 5;
  ok('Surya: cahaya redup menurunkan tegangan berbeban', dim < 3.2, () => dim.toFixed(2));
  ok('Surya: keluaran mW di Inspector', near(s.snapshot().parts.pv?.mw ?? 0, 153, 5), () => String(s.snapshot().parts.pv?.mw));
  const t = createSimulation({ parts: [{ id: 'uno', type: 'uno', x: 0, z: 0 }, { id: 'pv', type: 'solar', x: 120, z: 0 }], wires: [{ a: 'uno.GND', b: 'pv.GND' }, { a: 'uno.A0', b: 'pv.P' }], code: ANALOG_PRINT('A0') });
  ok('Surya: V+ langsung ke pin papan → peringatan', t.check().warnings.some((w) => /V\+ panel/.test(w)));
}

// ───────────── 3. RTClib ─────────────
console.log('— RTClib —');
const RTC_PARTS = (props: Record<string, any> = {}) => [
  { id: 'uno', type: 'uno' as PartType, x: 0, z: 0 },
  { id: 'rtc', type: 'rtc' as PartType, x: 100, z: 0, props },
];
const RTC_WIRES = [{ a: 'uno.5V', b: 'rtc.VCC' }, { a: 'uno.GND', b: 'rtc.GND' }, { a: 'uno.SDA', b: 'rtc.SDA' }, { a: 'uno.SCL', b: 'rtc.SCL' }];
const RTC_CODE = `#include <Wire.h>
#include <RTClib.h>
RTC_DS3231 rtc;
const char* HARI[] = {"Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"};
void setup() {
  Serial.begin(9600);
  Serial.print("begin "); Serial.println(rtc.begin());
  Serial.print("lost "); Serial.println(rtc.lostPower());
  if (rtc.lostPower()) rtc.adjust(DateTime(F(__DATE__), F(__TIME__)));
  Wire.begin();
  for (byte a = 1; a < 127; a++) {
    Wire.beginTransmission(a);
    if (Wire.endTransmission() == 0) { Serial.print("i2c 0x"); Serial.println(a, HEX); }
  }
}
void loop() {
  DateTime now = rtc.now();
  Serial.print("t "); Serial.print(now.timestamp()); Serial.print(' ');
  Serial.print(HARI[now.dayOfTheWeek()]); Serial.print(' ');
  Serial.print(now.unixtime()); Serial.print(' ');
  Serial.println(rtc.getTemperature());
  delay(1000);
}`;
{
  const s = createSimulation({ parts: RTC_PARTS(), wires: RTC_WIRES, code: RTC_CODE });
  s.start();
  s.runFor(2600);
  ok('RTC: begin() true & lostPower() true pada modul baru', lines(s).includes('begin 1') && lines(s).includes('lost 1'));
  ok('RTC: pemindai I²C menemukan 0x68 (dan EEPROM 0x57)', lines(s).includes('i2c 0x68') && lines(s).includes('i2c 0x57'));
  const t = lines(s).filter((l) => l.startsWith('t '));
  ok('RTC: adjust(DateTime(F(__DATE__), F(__TIME__))) → Jumat 2026-07-17 06:59:50', t[0]?.startsWith('t 2026-07-17T06:59:50 Jumat'), () => t[0] ?? '');
  ok('RTC: unixtime() = 1784271590', t[0]?.split(' ')[3] === '1784271590', () => t[0] ?? '');
  ok('RTC: waktu maju 1 detik per detik', t[2]?.startsWith('t 2026-07-17T06:59:52'), () => t.join(' | '));
  ok('RTC: getTemperature() resolusi 0,25 °C', /\s28\.50$/.test(t[0] ?? ''), () => t[0] ?? '');
  ok('RTC: tanpa peringatan', s.snapshot().warnings.length === 0, () => s.snapshot().warnings.join(' | '));
  s.stop();
  s.runFor(30000);
  s.start();
  s.runFor(300);
  ok('RTC: berbaterai — jam tetap berjalan saat papan mati 30 dtk', lines(s).includes('lost 0') && lastMatch(s, /^t /).startsWith('t 2026-07-17T07:00:2'), () => lastMatch(s, /^t /));
  s.setPartProp('rtc', 'battery', false);
  s.stop();
  s.runFor(1000);
  s.start();
  s.runFor(300);
  ok('RTC: tanpa baterai — daya mati menghapus jam & lostPower() true', lines(s).includes('lost 1'));
}
{
  const code = `#include <RTClib.h>
RTC_DS3231 rtc;
void setup() {
  Serial.begin(9600);
  rtc.begin();
  rtc.adjust(DateTime(2026, 8, 17, 9, 45, 0));
  DateTime now = rtc.now();
  Serial.println(now.timestamp(TIMESTAMP_DATE));
  Serial.println(now.timestamp(TIMESTAMP_TIME));
  Serial.println(now.dayOfTheWeek());
  DateTime u(1784271590UL);
  Serial.println(u.hour());
  Serial.println(u.isValid());
  DateTime iso("2027-01-01T00:00:00");
  Serial.println(iso.year());
  Serial.println(now.twelveHour());
  Serial.println(rtc.lostPower());
}
void loop() {}`;
  const s = createSimulation({ parts: RTC_PARTS(), wires: RTC_WIRES, code });
  s.start();
  s.runFor(300);
  ok('RTC: adjust(DateTime(y,m,d,h,mi,s)), timestamp & dayOfTheWeek', JSON.stringify(lines(s)) === JSON.stringify(['2026-08-17', '09:45:00', '1', '6', '1', '2027', '9', '0']), () => JSON.stringify(lines(s)));
}
{
  const s = createSimulation({ parts: RTC_PARTS(), wires: RTC_WIRES.slice(0, 2), code: RTC_CODE });
  s.start();
  s.runFor(300);
  ok('RTC: SDA/SCL lepas → begin() false + peringatan', lines(s).includes('begin 0') && s.snapshot().warnings.some((w) => /0x68/.test(w)));
}
{
  const s = createSimulation({ parts: RTC_PARTS({ time: '2026-12-31T23:59:58' }), wires: RTC_WIRES, code: RTC_CODE });
  s.runFor(5000);
  ok('RTC: jam yang baru diatur menunggu daya pertama (tidak maju sebelum Jalankan)', s.snapshot().parts.rtc?.time === '2026-12-31T23:59:58');
  s.start();
  s.runFor(3100);
  ok('RTC: jam yang diatur di Inspector berlaku (tanpa lostPower) dan berganti tahun', lines(s).includes('lost 0') && lastMatch(s, /^t /).startsWith('t 2027-01-01T00:00:0'), () => lastMatch(s, /^t /));
}

// ───────────── 4. umpan balik fisika ─────────────
console.log('— umpan balik fisika —');
{
  const s = createSimulation({
    parts: [
      { id: 'uno', type: 'uno', x: 0, z: 0 },
      { id: 'ph', type: 'ph', x: 100, z: 0, props: { sample: 'titrasi-hcl' } },
      { id: 'relay', type: 'relay', x: 0, z: 80 },
      { id: 'pompa', type: 'pump', x: 100, z: 80, props: { dose: 'basa', flow: 0.5 } },
    ],
    wires: [
      { a: 'uno.5V', b: 'ph.VCC' }, { a: 'uno.GND', b: 'ph.GND' }, { a: 'uno.A0', b: 'ph.PO' },
      { a: 'uno.3V3', b: 'relay.VCC' }, { a: 'uno.GND2', b: 'relay.GND' }, { a: 'uno.D7', b: 'relay.IN' },
      { a: 'uno.IOREF', b: 'relay.COM' }, { a: 'relay.NO', b: 'pompa.P' }, { a: 'uno.GND3', b: 'pompa.N' },
    ],
    code: 'void setup() { pinMode(7, OUTPUT); digitalWrite(7, HIGH); delay(20000); digitalWrite(7, LOW); }\nvoid loop() {}',
  });
  s.start();
  s.runFor(5000);
  const p5 = s.snapshot().parts.ph;
  ok('pompa titran NaOH: 5 dtk × 0,5 mL/dtk ≈ 2,5 mL', near(p5?.ml ?? 0, 2.5, 0.1), () => String(p5?.ml));
  s.runFor(20000);
  const p = s.snapshot().parts.ph;
  ok('pompa titran: 10 mL NaOH lalu berhenti, pH naik dari 1', near(p?.ml ?? 0, 10, 0.1) && (p?.ph ?? 0) > 1.3, () => JSON.stringify(p));
  s.setPartProp('ph', 'naoh', 14);
  s.runFor(6000);
  const before = s.snapshot().parts.ph?.ph ?? 0;
  s.setPartProp('ph', 'naoh', 16);
  s.runFor(6000);
  const after = s.snapshot().parts.ph?.ph ?? 0;
  ok('tetes manual Inspector + pompa: 24 mL masih asam, 26 mL sudah basa (lewat ekuivalen 25 mL)', before < 3 && after > 10.5, () => `${before} → ${after}`);
}

// ───────────── 5. misi ─────────────
console.log('— misi 85–94 —');
ok('10 misi bernomor 85–94', MISSIONS_P5.map((m) => m.no).join(',') === '85,86,87,88,89,90,91,92,93,94');
for (const m of MISSIONS_P5) {
  const placed = m.parts.map((p) => footprint(p.type, { x: p.x, z: p.z, rot: p.rot ?? 0 }));
  const clash = placed.some((a, i) => placed.some((b, j) => j > i && overlap(a, b)));
  const inside = placed.every((r) => r.x0 > -BENCH.w / 2 && r.x1 < BENCH.w / 2 && r.z0 > -BENCH.d / 2 && r.z1 < BENCH.d / 2);
  ok(`${m.no}: tata letak komponen tidak bertumpuk & di dalam alas`, !clash && inside, () => m.parts.map((p, i) => `${p.id}:${JSON.stringify(placed[i])}`).join(' '));
  const s = createSimulation({ missionId: m.id, autoWire: true });
  ok(`${m.no}: rangkai otomatis menyelesaikan semua langkah`, s.snapshot().stepsDone.every(Boolean) && s.check().warnings.length === 0, () => s.check().warnings.join(' | '));
  const c = CURRICULUM[m.id];
  ok(`${m.no}: data kurikulum lengkap (tujuan, LKPD, 3–5 kuis valid)`,
    !!c && c.tujuan.length >= 1 && c.tujuan.length <= 3 && !!c.tabel && (c.pertanyaan?.length ?? 0) >= 2 &&
    !!c.kuis && c.kuis.length >= 3 && c.kuis.length <= 5 && c.kuis.every((k) => k.benar >= 0 && k.benar < k.pilihan.length && !!k.alasan));
  ok(`${m.no}: tryIt & learn terisi`, m.tryIt.length >= 2 && m.learn.length >= 2 && m.runHint.length > 20);
}

{ // 85 bel sekolah
  const s = boot('bel-sekolah-rtc');
  s.runFor(10500);
  const bel = s.snapshot().parts.bel;
  ok('85: Jumat 07:00 → bel masuk berdering', lines(s).includes('BEL Jum 7:00 - Masuk') && (bel?.vol ?? 0) > 0, () => lines(s).join(' | '));
  s.runFor(6000);
  ok('85: bel berhenti setelah 3 dering', (s.snapshot().parts.bel?.vol ?? 1) === 0 && s.snapshot().board.lcd.rows[0].startsWith('Jum  07:00:'));
  s.setPartProp('rtc', 'time', '2026-07-16T11:19:55');
  s.runFor(7000);
  ok('85: Kamis 11:20 → "JP 7" (jadwal Senin–Kamis)', lastMatch(s, /^BEL/) === 'BEL Kam 11:20 - JP 7', () => lastMatch(s, /^BEL/));
  s.runFor(3000);
  s.setPartProp('rtc', 'time', '2026-07-17T11:19:55');
  s.runFor(8000);
  ok('85: Jumat 11:20 → "Pulang" (jadwal Jumat lebih pendek)', lastMatch(s, /^BEL/) === 'BEL Jum 11:20 - Pulang', () => lastMatch(s, /^BEL/));
  s.runFor(5000);
  const n = lines(s).filter((l) => l.startsWith('BEL')).length;
  s.setPartProp('rtc', 'time', '2026-07-18T06:59:55');
  s.runFor(8000);
  ok('85: Sabtu → libur, tidak ada bel', lines(s).filter((l) => l.startsWith('BEL')).length === n && s.snapshot().board.lcd.rows[1].startsWith('Hari libur'));
  ok('85: tanpa peringatan', s.snapshot().warnings.length === 0, () => s.snapshot().warnings.join(' | '));
}
{ // 86 hidroponik
  const s = boot('hidroponik-pintar');
  s.runFor(2000);
  ok('86: awal pH 7,2 → LED peringatan menyala', (s.snapshot().parts.led?.b ?? 0) > 0.9);
  let pumped = false;
  for (let i = 0; i < 130; i++) {
    s.runFor(1000);
    if (s.snapshot().parts.pompa?.on) pumped = true;
  }
  const last = lastMatch(s, /^pH = /);
  const m = /pH = ([\d.]+)\s+TDS = (\d+)/.exec(last);
  const ph = Number(m?.[1]);
  const tds = Number(m?.[2]);
  ok('86: pompa nutrisi menyala bertahap', pumped && lines(s).some((l) => l.includes('pompa AB mix')));
  ok('86: TDS naik ke 650–840 ppm (target selada)', tds >= 650 && tds <= 840, () => last);
  ok('86: AB mix menurunkan pH ke 5,5–6,5 → LED padam', ph >= 5.5 && ph <= 6.5 && (s.snapshot().parts.led?.b ?? 1) < 0.1, () => last);
  ok('86: pompa berhenti setelah target tercapai', !s.snapshot().parts.pompa?.on && s.snapshot().board.lcd.rows[1].startsWith('Nutrisi OK'), () => JSON.stringify(s.snapshot().board.lcd.rows));
  ok('86: tanpa peringatan', s.snapshot().warnings.length === 0, () => s.snapshot().warnings.join(' | '));
}
{ // 87 detak jantung
  const s = boot('detak-jantung');
  s.runFor(12000);
  const bpm = (l: string) => Number(/BPM = (\d+)/.exec(l)?.[1]);
  const rest = bpm(lastMatch(s, /BPM =/));
  ok('87: istirahat terukur 68–76 BPM', rest >= 68 && rest <= 76, () => String(rest));
  ok('87: LCD "Normal istirahat"', s.snapshot().board.lcd.rows[1] === 'Normal istirahat');
  s.setPartProp('pulsa', 'mode', 'olahraga');
  s.runFor(8000);
  const ex = bpm(lastMatch(s, /BPM =/));
  ok('87: sesudah olahraga > 115 BPM, LCD "Cepat"', ex > 115 && s.snapshot().board.lcd.rows[1].startsWith('Cepat'), () => String(ex));
  s.runFor(120000);
  const rec = bpm(lastMatch(s, /BPM =/));
  ok('87: pulih mendekati istirahat setelah 2 menit', rec < 85 && rec >= 68, () => String(rec));
  s.setPartProp('pulsa', 'mode', 'lepas');
  s.runFor(4000);
  ok('87: jari dilepas → "Letakkan jari"', s.snapshot().board.lcd.rows[1].startsWith('Letakkan jari'));
  ok('87: tanpa peringatan', s.snapshot().warnings.length === 0, () => s.snapshot().warnings.join(' | '));
}
{ // 88 panel surya
  const s = createSimulation({ missionId: 'panel-surya', autoWire: true, seed: 5, light: 1 });
  s.start();
  s.runFor(3500);
  const p = (l: string) => Number(/P = (\d+) mW/.exec(l)?.[1]);
  const mw = (light: number, tilt: number) => { const q = solarPoint(irradiance(light, tilt), 47); return q.v * q.i * 1000; };
  const p0 = p(lastMatch(s, /^V = /));
  ok('88: 0°, cahaya 100 % → ±950 mW, efisiensi ±14 %', near(p0, mw(1, 0), 12) && /efisiensi = 14\.\d %/.test(lastMatch(s, /^V = /)), () => lastMatch(s, /^V = /));
  s.setPartProp('panel', 'tilt', 60);
  s.runFor(2500);
  const p60 = p(lastMatch(s, /^V = /));
  ok('88: sudut 60° → daya turun sesuai model', near(p60, mw(1, 60), 15) && p60 < 0.7 * p0, () => `${lastMatch(s, /^V = /)} vs ${mw(1, 60).toFixed(0)}`);
  s.setPartProp('panel', 'tilt', 0);
  s.setLight(0.3);
  s.runFor(2500);
  ok('88: cahaya 30 % → daya turun', p(lastMatch(s, /^V = /)) < 200, () => lastMatch(s, /^V = /));
  ok('88: energi (mWh) bertambah', Number(/E = ([\d.]+)/.exec(lastMatch(s, /^V = /))?.[1]) > 1);
  ok('88: tanpa peringatan', s.snapshot().warnings.length === 0, () => s.snapshot().warnings.join(' | '));
}
{ // 89 titrasi
  const s = boot('titrasi-ph');
  s.runFor(260000);
  const eq = Number(/Titik ekuivalen = ([\d.]+)/.exec(lastMatch(s, /Titik ekuivalen/))?.[1]);
  const conc = Number(/= ([\d.]+) M/.exec(lastMatch(s, /Konsentrasi/))?.[1]);
  ok('89: titik ekuivalen 24,8–25,3 mL', eq >= 24.8 && eq <= 25.3, () => lastMatch(s, /Titik/));
  ok('89: konsentrasi cuka 0,099–0,101 M', conc >= 0.099 && conc <= 0.101, () => lastMatch(s, /Konsentrasi/));
  const rows = lines(s).filter((l) => /^\d+\.\d,\d+\.\d+$/.test(l)).map((l) => l.split(',').map(Number));
  ok('89: kurva pH naik monoton dan berakhir basa', rows.length > 20 && rows.every((r, i) => i === 0 || r[1] >= rows[i - 1][1] - 0.03) && rows[rows.length - 1][1] > 11, () => `${rows.length} baris`);
  const half = rows.find((r) => r[0] >= 12.5);
  ok('89: pH di setengah ekuivalen ≈ pKa 4,76', !!half && near(half[1], 4.76, 0.12), () => JSON.stringify(half));
  ok('89: fenolftalein — keluaran pH sensor > 8,2 di akhir', (s.snapshot().parts.ph?.ph ?? 0) > 8.2);
  ok('89: tanpa peringatan', s.snapshot().warnings.length === 0, () => s.snapshot().warnings.join(' | '));
}
{ // 90 kebisingan
  const s = boot('kebisingan-kelas');
  s.runFor(3000);
  const db = () => Number(/([\d.]+) dB/.exec(lastMatch(s, /^Kebisingan/))?.[1]);
  const px = () => (s.snapshot().parts.cincin?.pixels ?? []) as number[];
  const quiet = db();
  ok('90: kelas tenang (50 dB) terukur 45–56 dB', quiet >= 45 && quiet <= 56, () => String(quiet));
  ok('90: hanya LED hijau yang menyala', px().filter(Boolean).length >= 1 && px().filter(Boolean).length <= 5 && px().filter(Boolean).every((c) => ((c >> 16) & 255) === 0));
  s.setPartProp('mic', 'db', 80);
  s.runFor(5000);
  const loud = db();
  ok('90: ramai (80 dB) terukur 76–86 dB', loud >= 76 && loud <= 86, () => String(loud));
  ok('90: LED merah menyala saat bising', px().filter((c) => c && ((c >> 8) & 255) === 0).length >= 1 && px().filter(Boolean).length >= 9);
  ok('90: lebih dari 3 detik bising → buzzer menegur', lines(s).includes('Kelas terlalu bising! Mohon tenang.'));
  ok('90: tanpa peringatan', s.snapshot().warnings.length === 0, () => s.snapshot().warnings.join(' | '));
}
{ // 91 PID
  const s = createSimulation({ missionId: 'line-follower-pid', autoWire: true, seed: 5 });
  s.setWorld('track');
  s.start();
  let onLine = 0;
  let n = 0;
  let maxOff = 0;
  for (let i = 0; i < 300; i++) {
    s.runFor(100);
    const r = s.snapshot().robot!;
    const d = Math.abs(Math.hypot(r.x / 72, r.y / 52) - 1) * 62;
    maxOff = Math.max(maxOff, d);
    if ((r as any).lineL || (r as any).lineR) onLine++;
    n++;
  }
  const r = s.snapshot().robot!;
  ok('91: robot mengikuti lintasan oval ≥ 1 putaran dalam 30 dtk', r.odo > 400, () => r.odo.toFixed(0));
  ok('91: tidak pernah lebih dari 8 cm dari garis', maxOff < 8, () => maxOff.toFixed(1));
  ok('91: sensor di atas garis ≥ 90 % waktu', onLine / n >= 0.9, () => `${onLine}/${n}`);
  ok('91: laporan PID di Serial', /^galat = /.test(lastMatch(s, /^galat/)));
  ok('91: tanpa peringatan', s.snapshot().warnings.length === 0, () => s.snapshot().warnings.join(' | '));
}
{ // 92 kualitas air
  const s = boot('kualitas-air-minum');
  const decide = (sample: string) => {
    for (const id of ['ph', 'tds']) s.setPartProp(id, 'sample', sample);
    s.runFor(9000);
    return lastMatch(s, /->/);
  };
  s.runFor(2000);
  const rgb = () => s.snapshot().parts.rgb;
  ok('92: air mineral → LAYAK MINUM, LED hijau', /LAYAK MINUM\* \(pH & TDS normal\)$/.test(lastMatch(s, /->/)) && (rgb()?.g ?? 0) > 0.9 && (rgb()?.r ?? 1) < 0.1, () => lastMatch(s, /->/));
  ok('92: air sumur bor (420 ppm) → TIDAK LAYAK: TDS tinggi', /TIDAK LAYAK \(TDS tinggi\)$/.test(decide('sumur')));
  ok('92: air rawa gambut → TIDAK LAYAK: terlalu asam', /TIDAK LAYAK \(terlalu asam\)$/.test(decide('gambut')), () => lastMatch(s, /->/));
  ok('92: air kapur sirih → TIDAK LAYAK: TDS tinggi (simpul pertama)', /TIDAK LAYAK \(TDS tinggi\)$/.test(decide('kapur')));
  ok('92: aquades → LAYAK* miskin mineral, LED kuning', /LAYAK\* \(miskin mineral\)$/.test(decide('aquades')) && (rgb()?.r ?? 0) > 0.9 && (rgb()?.g ?? 0) > 0.4, () => lastMatch(s, /->/));
  ok('92: air ledeng → LAYAK MINUM', /LAYAK MINUM/.test(decide('ledeng')));
  ok('92: tanpa peringatan', s.snapshot().warnings.length === 0, () => s.snapshot().warnings.join(' | '));
}
{ // 93 jam meja
  const SEG: Record<number, string> = { 0x3f: '0', 0x06: '1', 0x5b: '2', 0x4f: '3', 0x66: '4', 0x6d: '5', 0x7d: '6', 0x07: '7', 0x7f: '8', 0x6f: '9', 0x63: '°', 0x39: 'C', 0: ' ' };
  const show = (s: SimulationSession) => ((s.snapshot().parts.layar?.digits ?? []) as number[]).map((d) => SEG[d & 0x7f] ?? '?').join('');
  const s = boot('jam-meja-rtc');
  s.runFor(2000);
  ok('93: layar menampilkan 09:59', show(s) === '0959', () => show(s));
  s.runFor(9000);
  ok('93: pergantian menit → 10:00', show(s) === '1000' && lines(s).includes('Sekarang 2026-08-17T10:00:00'), () => show(s));
  s.setPartProp('tombol', 'pressed', true);
  s.runFor(700);
  ok('93: tombol → tanggal 17.08', show(s) === '1708', () => show(s));
  s.runFor(1500);
  ok('93: lalu suhu ruang 29°C', show(s) === '29°C', () => show(s));
  s.setPartProp('tombol', 'pressed', false);
  s.stop();
  s.runFor(20000);
  s.start();
  s.runFor(500);
  ok('93: daya dimatikan 20 dtk, jam tetap tepat', show(s) === '1000' && /T10:00:2[3-4]$/.test(lastMatch(s, /^Sekarang/)), () => lastMatch(s, /^Sekarang/));
  ok('93: tanpa peringatan', s.snapshot().warnings.length === 0, () => s.snapshot().warnings.join(' | '));
}
{ // 94 pengunjung
  const s = boot('pengunjung-perpustakaan');
  s.runFor(1000);
  const lewat = (a: string, b: string) => {
    s.setPartProp(a, 'distance', 40);
    s.runFor(400);
    s.setPartProp(b, 'distance', 40);
    s.runFor(400);
    s.setPartProp(a, 'distance', 150);
    s.runFor(300);
    s.setPartProp(b, 'distance', 150);
    s.runFor(500);
  };
  lewat('luar', 'dalam');
  lewat('luar', 'dalam');
  lewat('luar', 'dalam');
  lewat('dalam', 'luar');
  ok('94: 3 masuk, 1 keluar → di dalam 2', s.snapshot().board.lcd.rows[0].startsWith('Masuk 3 Kel 1') && s.snapshot().board.lcd.rows[1].startsWith('Di dalam: 2'), () => JSON.stringify(s.snapshot().board.lcd.rows));
  ok('94: kejadian dicatat dengan jam RTC', /^07:59:4\d\s+MASUK\s+di dalam: 1$/.test(lines(s).find((l) => l.includes('MASUK')) ?? ''), () => lines(s).join(' | '));
  s.setPartProp('luar', 'distance', 40);
  s.runFor(4000);
  s.setPartProp('luar', 'distance', 150);
  s.runFor(500);
  ok('94: berbalik di pintu (hanya sensor luar) tidak dihitung', s.snapshot().board.lcd.rows[0].startsWith('Masuk 3 Kel 1'));
  s.runFor(15000);
  ok('94: rekap jam 7 saat jam 08.00', lines(s).includes('Rekap jam 7.00: 3 pengunjung'), () => lines(s).slice(-3).join(' | '));
  ok('94: tanpa peringatan', s.snapshot().warnings.length === 0, () => s.snapshot().warnings.join(' | '));
}

// ───────────── 6. katalog ─────────────
console.log('— katalog —');
for (const t of ['pulse', 'ph', 'tds', 'solar', 'rtc', 'mic'] as PartType[]) {
  const def = CATALOG[t];
  const [w, d] = def.size;
  const ox = def.offset?.[0] ?? 0;
  const oz = def.offset?.[1] ?? 0;
  const inside = def.pins.every((p) => Math.abs(p.x - ox) <= w / 2 && Math.abs(p.z - oz) <= d / 2);
  ok(`katalog ${t}: pin di dalam tapak, id unik, ada GND`, inside && new Set(def.pins.map((p) => p.id)).size === def.pins.length && def.pins.some((p) => p.role === 'gnd'));
}

console.log(`\n${pass} lulus, ${fail} gagal`);
if (fail) process.exit(1);

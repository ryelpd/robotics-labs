// Uji Paket 2 ESP32 (ledc, DAC, sentuh, Preferences, deep sleep, NTP): npx tsx scripts/esp32-p2-test.ts
import { createSimulation, type SimulationSession } from '../src/core';
import { parseTz, strftime, TmObj, fillTm } from '../src/sim/esp32x';

let pass = 0;
let fail = 0;
function check(name: string, got: unknown, want: unknown, extra?: () => string) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (ok) pass++;
  else fail++;
  console.log(`${ok ? '  ok ' : 'GAGAL'} ${name}${ok ? '' : `\n      dapat: ${JSON.stringify(got)}\n      harap: ${JSON.stringify(want)}${extra ? `\n      ${extra()}` : ''}`}`);
}

/** 1 Jan 2026 00:00:00 UTC */
const EPOCH = 1767225600;

type P = { id: string; type: any; props?: Record<string, any> };
function make(code: string, parts: P[], wires: { a: string; b: string }[]): SimulationSession {
  const s = createSimulation({ parts: [{ id: 'esp32', type: 'esp32' }, ...parts], wires, code, seed: 3 });
  s.rt.wallClock = () => EPOCH;
  return s;
}
function boot(code: string, parts: P[] = [], wires: { a: string; b: string }[] = []): SimulationSession {
  const s = make(code, parts, wires);
  const r = s.start();
  if (!r.ok) throw new Error(JSON.stringify(r));
  return s;
}
function compileErr(code: string): string {
  const s = make(code, [], []);
  const r = s.start();
  return r.ok ? '' : r.error?.msg ?? JSON.stringify(r);
}
const led = (id: string, pin: string): [P, { a: string; b: string }[]] => [
  { id, type: 'led' },
  [{ a: `esp32.${pin}`, b: `${id}.SIG` }, { a: 'esp32.GND', b: `${id}.GND` }],
];
const lastLine = (s: SimulationSession) => s.snapshot().serial.trim().split('\n').pop() ?? '';

// ── fungsi murni ──
check('TZ WIB-7 = +7 jam', parseTz('WIB-7'), 7 * 3600);
check('TZ UTC0 = 0', parseTz('UTC0'), 0);
check('TZ <+0530>-5:30', parseTz('<+0530>-5:30'), 5.5 * 3600);
{
  const tm = fillTm(new TmObj(), EPOCH + 7 * 3600 + 3723);
  check('strftime %A, %d %B %Y %H:%M:%S', strftime('%A, %d %B %Y %H:%M:%S', tm), 'Thursday, 01 January 2026 08:02:03');
  check('strftime %F %T %j', strftime('%F %T %j', tm), '2026-01-01 08:02:03 001');
}

// ── ledc core 3.x ──
{
  const [p, w] = led('l', 'D18');
  const s = boot(`void setup(){ ledcAttach(18, 5000, 8); ledcWrite(18, 64); }\nvoid loop(){}`, [p], w);
  s.runFor(100);
  const b = s.snapshot().parts.l?.b ?? 0;
  check('ledcAttach+ledcWrite 64/255 → LED ≈25%', Math.abs(b - 0.25) < 0.03, true, () => `b=${b}`);
  check('ledc tanpa peringatan', s.snapshot().warnings, []);
}
// ── ledc core 2.x (kanal) ──
{
  const [p, w] = led('l', 'D19');
  const s = boot(`void setup(){ ledcSetup(0, 5000, 10); ledcAttachPin(19, 0); ledcWrite(0, 767); }\nvoid loop(){}`, [p], w);
  s.runFor(100);
  const b = s.snapshot().parts.l?.b ?? 0;
  check('ledcSetup/AttachPin/Write(kanal) 10-bit 767 → ≈75%', Math.abs(b - 0.75) < 0.03, true, () => `b=${b}`);
}
// frekuensi × resolusi terlalu besar
{
  const s = boot(`void setup(){ Serial.begin(115200); Serial.println(ledcAttach(18, 40000, 12)); }\nvoid loop(){}`);
  s.runFor(50);
  check('ledcAttach 40 kHz 12-bit gagal (0)', lastLine(s), '0');
  check('peringatan batas 80 MHz', s.snapshot().warnings.some((m) => /80 MHz/.test(m)), true);
}
// ledcWrite ke pin yang belum di-attach
{
  const s = boot(`void setup(){ ledcAttach(18, 5000, 8); ledcWrite(19, 100); }\nvoid loop(){}`);
  s.runFor(50);
  check('ledcWrite pin belum attach → peringatan', s.snapshot().warnings.some((m) => /GPIO19 belum disiapkan/.test(m)), true);
}
// servo lewat ledc 50 Hz 16-bit
{
  const s = boot(
    `void setup(){ ledcAttach(13, 50, 16); ledcWrite(13, 1500 * 65535 / 20000); }\nvoid loop(){}`,
    [{ id: 'sv', type: 'servo' }],
    [{ a: 'esp32.D13', b: 'sv.SIG' }, { a: 'esp32.VIN', b: 'sv.VCC' }, { a: 'esp32.GND', b: 'sv.GND' }],
  );
  s.runFor(800);
  const ang = s.snapshot().parts.sv?.angle ?? -1;
  check('servo via ledc 50 Hz: pulsa 1,5 ms → ±90°', Math.abs(ang - 92) < 4, true, () => `angle=${ang}`);
}
// ledcWriteTone → buzzer
{
  const s = boot(
    `void setup(){ ledcAttach(25, 1000, 8); ledcWriteTone(25, 880); }\nvoid loop(){}`,
    [{ id: 'bz', type: 'buzzer' }],
    [{ a: 'esp32.D25', b: 'bz.SIG' }, { a: 'esp32.GND', b: 'bz.GND' }],
  );
  s.runFor(50);
  check('ledcWriteTone 880 Hz → buzzer 880', s.snapshot().parts.bz?.hz, 880);
}
// ledcFade (perangkat keras)
{
  const [p, w] = led('l', 'D18');
  const s = boot(`void setup(){ ledcAttach(18, 5000, 8); ledcFade(18, 0, 255, 1000); }\nvoid loop(){}`, [p], w);
  s.runFor(500);
  const mid = s.snapshot().parts.l?.b ?? 0;
  s.runFor(700);
  const end = s.snapshot().parts.l?.b ?? 0;
  check('ledcFade: tengah ≈ 50%, akhir 100%', [mid > 0.35 && mid < 0.65, end > 0.95], [true, true], () => `mid=${mid} end=${end}`);
}
// API campur
{
  const s = boot(`void setup(){ ledcSetup(0, 5000, 8); ledcAttach(18, 5000, 8); }\nvoid loop(){}`);
  s.runFor(20);
  check('mencampur ledc 2.x dan 3.x → peringatan', s.snapshot().warnings.some((m) => /mencampur API ledc/.test(m)), true);
}

// ── DAC ──
{
  const [p, w] = led('l', 'D25');
  const s = boot(`void setup(){ dacWrite(25, 128); }\nvoid loop(){}`, [p], w);
  s.runFor(50);
  check('dacWrite(25,128) → setengah', Math.abs((s.snapshot().parts.l?.b ?? 0) - 0.5) < 0.03, true);
  check('dacWrite di GPIO18 → galat', /hanya punya DAC di GPIO25/.test(compileOrRun(`void setup(){ dacWrite(18, 1); }\nvoid loop(){}`)), true);
}
function compileOrRun(code: string): string {
  const s = make(code, [], []);
  const r = s.start();
  if (!r.ok) return r.error?.msg ?? '';
  s.runFor(50);
  return s.snapshot().warnings.join(' | ');
}

// ── pin sentuh ──
{
  const s = boot(
    `void setup(){ Serial.begin(115200); }\nvoid loop(){ Serial.println(touchRead(T0)); delay(100); }`,
    [{ id: 'pad', type: 'touchpad' }],
    [{ a: 'esp32.D4', b: 'pad.PAD' }],
  );
  s.runFor(350);
  const free = +lastLine(s);
  s.setPartProp('pad', 'touched', true);
  s.runFor(300);
  const touched = +lastLine(s);
  check('touchRead tanpa sentuhan ≈ 70', free > 60 && free < 80, true, () => `v=${free}`);
  check('touchRead disentuh ≈ 12', touched > 5 && touched < 20, true, () => `v=${touched}`);
  check('touchRead pin bukan sentuh → galat', /bukan pin sentuh/.test(compileOrRun(`void setup(){ touchRead(18); }\nvoid loop(){}`)), true);
  check('rangkaian pelat sentuh: tanpa peringatan', s.snapshot().warnings, []);
}
{
  const s = make(`void setup(){}\nvoid loop(){}`, [{ id: 'pad', type: 'touchpad' }], [{ a: 'esp32.D18', b: 'pad.PAD' }]);
  check('pelat sentuh di GPIO18 → peringatan rangkaian', s.check().warnings.some((m) => /pin sentuh ESP32/.test(m)), true);
}

// ── Preferences ──
{
  const code = `#include <Preferences.h>
Preferences prefs;
void setup(){
  Serial.begin(115200);
  prefs.begin("lampu", false);
  int n = prefs.getInt("nyala", 0);
  n++;
  prefs.putInt("nyala", n);
  prefs.putString("nama", "Teras");
  prefs.putFloat("suhu", 27.5);
  Serial.print("n="); Serial.print(n);
  Serial.print(" nama="); Serial.print(prefs.getString("nama", "?"));
  Serial.print(" suhu="); Serial.print(prefs.getFloat("suhu", 0));
  Serial.print(" ada="); Serial.print(prefs.isKey("nyala"));
  Serial.print(" tipe="); Serial.println(prefs.getUInt("nyala", 99));
  prefs.end();
}
void loop(){}`;
  const s = boot(code);
  s.runFor(100);
  check('NVS boot 1: n=1', lastLine(s), 'n=1 nama=Teras suhu=27.50 ada=1 tipe=99');
  check('NVS: getUInt pada kunci Int → peringatan tipe', s.snapshot().warnings.some((m) => /disimpan dengan tipe lain/.test(m)), true);
  s.stop();
  s.start();
  s.runFor(100);
  check('NVS bertahan setelah daya dimatikan: n=2', lastLine(s).startsWith('n=2 '), true, () => lastLine(s));
  check('NVS isi', [...(s.rt.nvs.get('lampu')?.keys() ?? [])], ['nyala', 'nama', 'suhu']);
}
{
  const s = boot(`#include <Preferences.h>\nPreferences p;\nvoid setup(){ p.begin("x"); }\nvoid loop(){ p.putInt("hitung", millis()); delay(20); }`);
  s.runFor(2000);
  check('NVS ditulis terus di loop → peringatan umur flash', s.snapshot().warnings.some((m) => /umur tulis/.test(m)), true);
}
{
  const s = boot(`#include <Preferences.h>\nPreferences p;\nvoid setup(){ Serial.begin(115200); p.begin("ro-tidak-ada", true); Serial.println(p.putInt("namakuncipanjangsekali", 1)); }\nvoid loop(){}`);
  s.runFor(50);
  check('begin hanya-baca pada namespace kosong → put gagal', lastLine(s), '0');
}
check('Preferences tanpa #include → galat', /Preferences\.h/.test(compileErr(`Preferences p;\nvoid setup(){}\nvoid loop(){}`)), true);

// ── deep sleep ──
{
  const code = `RTC_DATA_ATTR int bootCount = 0;
int biasa = 0;
void setup(){
  Serial.begin(115200);
  bootCount++;
  biasa++;
  Serial.print("boot="); Serial.print(bootCount);
  Serial.print(" biasa="); Serial.print(biasa);
  Serial.print(" sebab="); Serial.print(esp_sleep_get_wakeup_cause());
  Serial.print(" ms="); Serial.println(millis());
  pinMode(2, OUTPUT);
  digitalWrite(2, HIGH);
  esp_sleep_enable_timer_wakeup(2 * 1000000ULL);
  esp_sleep_enable_ext0_wakeup(GPIO_NUM_33, 1);
  delay(100);
  esp_deep_sleep_start();
}
void loop(){}`;
  const s = boot(code, [{ id: 'tb', type: 'button' }], [
    { a: 'esp32.D33', b: 'tb.OUT' }, { a: 'esp32.3V3', b: 'tb.VCC' }, { a: 'esp32.GND', b: 'tb.GND' },
  ]);
  s.runFor(50);
  check('boot 1', lastLine(s), 'boot=1 biasa=1 sebab=0 ms=0');
  s.runFor(500);
  check('tidur: LED bawaan padam, status sleep', [s.snapshot().board.esp32.led, s.rt.sleep.active], [0, true]);
  s.runFor(2000);
  check('bangun oleh timer: bootCount 2, variabel biasa kembali 1', lastLine(s), 'boot=2 biasa=1 sebab=4 ms=0');
  s.runFor(400);
  s.setPartProp('tb', 'pressed', true);
  s.runFor(300);
  s.setPartProp('tb', 'pressed', false);
  check('bangun oleh tombol GPIO33 (ext0)', lastLine(s), 'boot=3 biasa=1 sebab=2 ms=0');
  check('jumlah boot di runtime', s.rt.sleep.boots, 3);
  check('deep sleep tanpa peringatan', s.snapshot().warnings, []);
  s.stop();
  s.start();
  s.runFor(50);
  check('cabut daya: RTC_DATA_ATTR kembali 0', lastLine(s), 'boot=1 biasa=1 sebab=0 ms=0');
}
{
  const s = boot(`void setup(){ Serial.begin(115200); Serial.println("mulai"); esp_deep_sleep_start(); }\nvoid loop(){}`);
  s.runFor(3000);
  check('deep sleep tanpa sumber bangun → peringatan', s.snapshot().warnings.some((m) => /tidur selamanya/.test(m)), true);
  check('… dan tidak pernah bangun', s.snapshot().serial.match(/mulai/g)?.length, 1);
}
{
  const s = boot(`#include <Preferences.h>\nPreferences p;\nvoid setup(){\n  Serial.begin(115200);\n  p.begin("r");\n  int n = p.getInt("n", 0) + 1;\n  p.putInt("n", n);\n  Serial.println(n);\n  if (n < 3) ESP.restart();\n}\nvoid loop(){}`);
  s.runFor(2000);
  check('ESP.restart() menjalankan ulang setup', s.snapshot().serial.trim().split('\n'), ['1', '2', '3']);
}
check('RTC_DATA_ATTR di Uno → galat', (() => {
  const s = createSimulation({ parts: [{ id: 'uno', type: 'uno' }], wires: [], code: `RTC_DATA_ATTR int x;\nvoid setup(){}\nvoid loop(){}` });
  const r = s.start();
  return !r.ok && /hanya ada di ESP32/.test(r.error?.msg ?? '');
})(), true);

// ── light sleep ──
{
  const s = boot(`void setup(){ Serial.begin(115200); }\nvoid loop(){ esp_sleep_enable_timer_wakeup(500000); esp_light_sleep_start(); Serial.println(millis()); }`);
  s.runFor(1300);
  const lines = s.snapshot().serial.trim().split('\n').map(Number);
  check('light sleep: lanjut di tempat tiap ±0,5 dtk', lines.length >= 2 && lines[1] - lines[0] >= 500 && lines[1] - lines[0] < 520, true, () => JSON.stringify(lines));
}

// ── NTP ──
const NTP = `#include <WiFi.h>
#include <time.h>
void setup(){
  Serial.begin(115200);
  struct tm awal;
  Serial.print("sebelum="); Serial.println(getLocalTime(&awal, 100));
  WiFi.begin("Rumah", "rahasia");
  while (WiFi.status() != WL_CONNECTED) delay(200);
  configTime(7 * 3600, 0, "pool.ntp.org");
}
void loop(){
  struct tm t;
  if (getLocalTime(&t)) {
    char buf[24];
    strftime(buf, sizeof(buf), "%H:%M:%S", &t);
    Serial.print(buf);
    Serial.print(" "); Serial.print(t.tm_mday); Serial.print("/"); Serial.print(t.tm_mon + 1); Serial.print("/"); Serial.print(t.tm_year + 1900);
    Serial.print(" "); Serial.println(&t, "%A");
    time_t now;
    time(&now);
    Serial.print("epoch="); Serial.println(now);
  }
  delay(1000);
}`;
{
  const s = boot(NTP);
  s.runFor(3200);
  const lines = s.snapshot().serial.trim().split('\n');
  check('getLocalTime sebelum configTime → 0', lines[0], 'sebelum=0');
  const tl = lines.find((l) => /^\d\d:\d\d:\d\d /.test(l)) ?? '';
  check('jam WIB setelah sinkron NTP (07:00:0x, Kamis 1/1/2026)', /^07:00:0[0-9] 1\/1\/2026 Thursday$/.test(tl), true, () => tl);
  const ep = +(lines.find((l) => l.startsWith('epoch='))?.slice(6) ?? 0);
  check('time(&now) ≈ epoch nyata', Math.abs(ep - EPOCH) < 10, true, () => String(ep));
  check('NTP: peringatan hanya getLocalTime awal', s.snapshot().warnings.filter((w) => !/getLocalTime\(\) gagal: jam belum diatur/.test(w)), []);
}
{
  const s = make(NTP, [], []);
  s.setPartProp('esp32', 'ntpTime', '17:59:58');
  s.start();
  s.runFor(5200);
  const times = s.snapshot().serial.split('\n').filter((l) => /^\d\d:\d\d:\d\d /.test(l)).map((l) => l.slice(0, 8));
  check('jam awal dari Inspector 17:59:58 → melewati 18:00', times.slice(0, 3), ['17:59:58', '17:59:59', '18:00:00'], () => times.join(','));
}
{
  const s = boot(`#include <WiFi.h>\nvoid setup(){ Serial.begin(115200); configTime(0, 0, "pool.ntp.org"); struct tm t; Serial.println(getLocalTime(&t)); }\nvoid loop(){}`);
  s.runFor(6000);
  check('configTime tanpa WiFi → peringatan & gagal', [lastLine(s), s.snapshot().warnings.some((m) => /NTP\) butuh WiFi/.test(m))], ['0', true]);
}
{
  const s = boot(`#include <WiFi.h>\nvoid setup(){ Serial.begin(115200); WiFi.begin("a","b"); configTzTime("WITA-8", "pool.ntp.org"); struct tm t; getLocalTime(&t, 10000); Serial.println(&t, "%H:%M"); }\nvoid loop(){}`);
  s.runFor(3000);
  check('configTzTime WITA-8 → 08:00', lastLine(s), '08:00');
}

console.log(`\n${pass} lulus, ${fail} gagal`);
process.exit(fail ? 1 : 0);

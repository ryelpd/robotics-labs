// Uji Paket 3 engine (interupsi, 74HC595, I2C, daya, WiFi, BT, ESP-NOW, FreeRTOS): npx tsx scripts/engine-p3-test.ts
import { createSimulation, type SimulationSession } from '../src/core';

let pass = 0;
let fail = 0;
function check(name: string, got: unknown, want: unknown, extra?: () => string) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (ok) pass++;
  else fail++;
  console.log(`${ok ? '  ok ' : 'GAGAL'} ${name}${ok ? '' : `\n      dapat: ${JSON.stringify(got)}\n      harap: ${JSON.stringify(want)}${extra ? `\n      ${extra()}` : ''}`}`);
}

type P = { id: string; type: any; props?: Record<string, any> };
type W = { a: string; b: string };
function make(board: 'uno' | 'esp32', code: string, parts: P[] = [], wires: W[] = []): SimulationSession {
  return createSimulation({ parts: [{ id: board, type: board }, ...parts], wires, code, seed: 3 });
}
function boot(board: 'uno' | 'esp32', code: string, parts: P[] = [], wires: W[] = []): SimulationSession {
  const s = make(board, code, parts, wires);
  const r = s.start();
  if (!r.ok) throw new Error(JSON.stringify(r));
  return s;
}
const lines = (s: SimulationSession) => s.snapshot().serial.trim().split('\n').filter(Boolean);
const last = (s: SimulationSession) => lines(s).pop() ?? '';
const warns = (s: SimulationSession) => s.snapshot().warnings;
const tombol = (board: string, pin: string, id = 'tb'): [P, W[]] => [
  { id, type: 'button' },
  [{ a: `${board}.${pin}`, b: `${id}.OUT` }, { a: `${board}.${board === 'uno' ? '5V' : '3V3'}`, b: `${id}.VCC` }, { a: `${board}.GND`, b: `${id}.GND` }],
];
function press(s: SimulationSession, id = 'tb', ms = 60) {
  s.setPartProp(id, 'pressed', true);
  s.runFor(ms);
  s.setPartProp(id, 'pressed', false);
  s.runFor(ms);
}

// ───────── interupsi ─────────
{
  const [p, w] = tombol('uno', 'D2');
  const s = boot('uno', `volatile int jumlah = 0;
void hitung() { jumlah++; }
void setup() {
  Serial.begin(9600);
  pinMode(2, INPUT);
  attachInterrupt(digitalPinToInterrupt(2), hitung, RISING);
}
void loop() {
  Serial.println(jumlah);
  delay(1000);
}`, [p], w);
  s.runFor(100);
  for (let i = 0; i < 3; i++) press(s);
  check('Uno: ISR RISING menghitung 3 tekan walau loop() sedang delay(1000)', s.rt.isrCount, 3);
  s.runFor(1000);
  check('… dan loop() mencetak 3', last(s), '3');
  check('… tanpa peringatan', warns(s), []);
}
{
  const [p, w] = tombol('uno', 'D3');
  const s = boot('uno', `volatile int n = 0;
void isr() { n++; }
void setup() { Serial.begin(9600); attachInterrupt(1, isr, CHANGE); }
void loop() { Serial.println(n); delay(200); }`, [p], w);
  s.runFor(50);
  press(s);
  press(s);
  s.runFor(250);
  check('Uno: interupsi nomor 1 = D3, CHANGE menghitung 2 tepi per tekan', last(s), '4');
}
{
  const [p, w] = tombol('uno', 'D4');
  const s = boot('uno', `void isr() {}
void setup() { attachInterrupt(digitalPinToInterrupt(4), isr, RISING); }
void loop() {}`, [p], w);
  s.runFor(20);
  check('Uno: D4 bukan pin interupsi → peringatan', warns(s).some((m) => /hanya D2 dan D3/.test(m)), true);
}
{
  const [p, w] = tombol('esp32', 'D27');
  const s = boot('esp32', `volatile bool ditekan = false;
volatile unsigned long kapan = 0;
void IRAM_ATTR tekan() { ditekan = true; kapan = millis(); }
void setup() {
  Serial.begin(115200);
  pinMode(27, INPUT_PULLDOWN);
  attachInterrupt(27, tekan, FALLING);
}
void loop() {
  if (ditekan) { ditekan = false; Serial.print("lepas "); Serial.println(kapan); }
  while (!ditekan) { }
}`, [p], w);
  s.runFor(300);
  s.setPartProp('tb', 'pressed', true);
  s.runFor(400);
  check('ESP32: FALLING belum terpicu saat ditekan', s.rt.isrCount, 0);
  s.setPartProp('tb', 'pressed', false);
  s.runFor(100);
  check('ESP32: IRAM_ATTR ISR terpicu saat dilepas, while(!flag) {} keluar', /^lepas (69\d|70\d|71\d)$/.test(last(s)), true, () => last(s));
}
{
  const [p, w] = tombol('uno', 'D2');
  const s = boot('uno', `volatile int n = 0;
void isr() { n++; delay(500); }
void setup() { Serial.begin(9600); attachInterrupt(0, isr, RISING); }
void loop() { noInterrupts(); int salin = n; interrupts(); Serial.println(salin); delay(100); }`, [p], w);
  s.runFor(50);
  press(s);
  s.runFor(150);
  check('delay() di dalam ISR → peringatan', warns(s).some((m) => /delay\(\) di dalam ISR/.test(m)), true);
  check('noInterrupts()/interrupts() untuk menyalin variabel', last(s), '1');
}
{
  const [p, w] = tombol('uno', 'D2');
  const s = boot('uno', `volatile int n = 0;
void isr() { n++; }
void setup() { Serial.begin(9600); attachInterrupt(0, isr, RISING); }
void loop() { if (n >= 2) detachInterrupt(0); Serial.println(n); delay(50); }`, [p], w);
  for (let i = 0; i < 4; i++) press(s);
  s.runFor(100);
  check('detachInterrupt menghentikan ISR', last(s), '2');
}
check('attachInterrupt dengan fungsi bukan callback → galat kompilasi', (() => {
  const s = make('uno', `int x;\nvoid setup(){ attachInterrupt(0, x, RISING); }\nvoid loop(){}`);
  const r = s.start();
  return !r.ok;
})(), true);


// ───────── 74HC595 & shiftOut ─────────
const SR_WIRES = (b: string, id = 'sr'): W[] => [
  { a: `${b}.${b === 'uno' ? '5V' : '3V3'}`, b: `${id}.VCC` }, { a: `${b}.GND`, b: `${id}.GND` },
];
{
  const s = boot('uno', `const int DS = 11, SHCP = 12, STCP = 8;
void tampil(byte v) { digitalWrite(STCP, LOW); shiftOut(DS, SHCP, MSBFIRST, v); digitalWrite(STCP, HIGH); }
void setup() { Serial.begin(9600); pinMode(DS, OUTPUT); pinMode(SHCP, OUTPUT); pinMode(STCP, OUTPUT); tampil(0b10110001); }
void loop() {}`, [{ id: 'sr', type: 'sr595' }], [
    ...SR_WIRES('uno'), { a: 'uno.D11', b: 'sr.DS' }, { a: 'uno.D12', b: 'sr.SHCP' }, { a: 'uno.D8', b: 'sr.STCP' },
  ]);
  s.runFor(50);
  check('74HC595: shiftOut MSBFIRST 0b10110001 → Q7..Q0', s.snapshot().parts.sr?.q, 0b10110001);
  check('74HC595: tanpa peringatan', warns(s), []);
}
{
  const s = boot('uno', `void setup(){ pinMode(2,OUTPUT); pinMode(3,OUTPUT); pinMode(4,OUTPUT);
  digitalWrite(4, LOW); shiftOut(2, 3, LSBFIRST, 0x01); }
void loop(){}`, [{ id: 'sr', type: 'sr595' }], [
    ...SR_WIRES('uno'), { a: 'uno.D2', b: 'sr.DS' }, { a: 'uno.D3', b: 'sr.SHCP' }, { a: 'uno.D4', b: 'sr.STCP' },
  ]);
  s.runFor(50);
  check('74HC595: tanpa tepi naik STCP, LED belum berubah', s.snapshot().parts.sr?.q, 0);
}
{
  // bit-bang manual + dua modul berantai (16 LED)
  const s = boot('uno', `void kirim(int v) {
  digitalWrite(8, LOW);
  for (int i = 15; i >= 0; i--) {
    digitalWrite(11, (v >> i) & 1);
    digitalWrite(12, HIGH);
    digitalWrite(12, LOW);
  }
  digitalWrite(8, HIGH);
}
void setup(){ pinMode(8,OUTPUT); pinMode(11,OUTPUT); pinMode(12,OUTPUT); kirim(0x00F3); }
void loop(){}`, [{ id: 'a', type: 'sr595' }, { id: 'b', type: 'sr595' }, { id: 'bb', type: 'breadboard' }], [
    { a: 'uno.5V', b: 'bb.TP2' }, { a: 'uno.GND', b: 'bb.TN2' },
    { a: 'bb.TP4', b: 'a.VCC' }, { a: 'bb.TN4', b: 'a.GND' }, { a: 'bb.TP8', b: 'b.VCC' }, { a: 'bb.TN8', b: 'b.GND' },
    { a: 'uno.D11', b: 'a.DS' }, { a: 'a.Q7S', b: 'b.DS' },
    { a: 'uno.D12', b: 'bb.10a' }, { a: 'bb.10b', b: 'a.SHCP' }, { a: 'bb.10c', b: 'b.SHCP' },
    { a: 'uno.D8', b: 'bb.14a' }, { a: 'bb.14b', b: 'a.STCP' }, { a: 'bb.14c', b: 'b.STCP' },
  ]);
  s.runFor(50);
  check('74HC595 berantai: modul pertama byte rendah, kedua byte tinggi', [s.snapshot().parts.a?.q, s.snapshot().parts.b?.q], [0xf3, 0x00]);
}
{
  const s = boot('uno', `void setup(){ pinMode(2,OUTPUT); pinMode(3,OUTPUT); pinMode(4,OUTPUT);
  digitalWrite(4, LOW); shiftOut(2, 3, MSBFIRST, 0xFF); digitalWrite(4, HIGH); analogWrite(5, 192); }
void loop(){}`, [{ id: 'sr', type: 'sr595' }], [
    ...SR_WIRES('uno'), { a: 'uno.D2', b: 'sr.DS' }, { a: 'uno.D3', b: 'sr.SHCP' }, { a: 'uno.D4', b: 'sr.STCP' }, { a: 'uno.D5', b: 'sr.OE' },
  ]);
  s.runFor(100);
  const br = s.snapshot().parts.sr?.b ?? 0;
  check('74HC595: PWM 75% di OE → terang ±25%', Math.abs(br - 0.25) < 0.05, true, () => `b=${br}`);
}
{
  const s = boot('uno', `void setup(){ shiftOut(2, 3, MSBFIRST, 1); }\nvoid loop(){}`);
  s.runFor(20);
  check('shiftOut tanpa pinMode OUTPUT → peringatan', warns(s).some((m) => /harus pinMode/.test(m)), true);
}

// ───────── I²C ─────────
const SCAN = `#include <Wire.h>
void setup() {
  Serial.begin(9600);
  Wire.begin();
  int n = 0;
  for (byte a = 1; a < 127; a++) {
    Wire.beginTransmission(a);
    if (Wire.endTransmission() == 0) { Serial.print("Ada perangkat di 0x"); Serial.println(a, HEX); n++; }
  }
  Serial.print("Jumlah: "); Serial.println(n);
}
void loop() {}`;
const LCD_W = (b: 'uno' | 'esp32'): W[] => b === 'uno'
  ? [{ a: 'uno.5V', b: 'lcd.VCC' }, { a: 'uno.GND', b: 'lcd.GND' }, { a: 'uno.A4', b: 'lcd.SDA' }, { a: 'uno.A5', b: 'lcd.SCL' }]
  : [{ a: 'esp32.VIN', b: 'lcd.VCC' }, { a: 'esp32.GND', b: 'lcd.GND' }, { a: 'esp32.D21', b: 'lcd.SDA' }, { a: 'esp32.D22', b: 'lcd.SCL' }];
{
  const s = boot('uno', SCAN, [{ id: 'lcd', type: 'lcd', props: { addr: 0x3f } }], LCD_W('uno'));
  s.runFor(200);
  check('pemindai I²C menemukan LCD di 0x3F', lines(s), ['Ada perangkat di 0x3F', 'Jumlah: 1']);
}
{
  const s = boot('uno', SCAN, [{ id: 'lcd', type: 'lcd' }], [{ a: 'uno.5V', b: 'lcd.VCC' }, { a: 'uno.GND', b: 'lcd.GND' }, { a: 'uno.D4', b: 'lcd.SDA' }, { a: 'uno.A5', b: 'lcd.SCL' }]);
  s.runFor(200);
  check('SDA salah pin → pemindai tidak menemukan apa pun', last(s), 'Jumlah: 0');
}
{
  const code = `#include <Wire.h>
#include <LiquidCrystal_I2C.h>
LiquidCrystal_I2C lcd(0x27, 16, 2);
void setup(){ lcd.init(); lcd.backlight(); lcd.print("Halo"); }
void loop(){}`;
  const bad = boot('uno', code, [{ id: 'lcd', type: 'lcd', props: { addr: 0x3f } }], LCD_W('uno'));
  bad.runFor(100);
  check('LCD alamat salah: layar kosong + peringatan menyebut 0x3F', [bad.snapshot().parts.lcd?.r0 ?? '', warns(bad).some((m) => /alamat 0x27.*0x3F/.test(m))], ['', true]);
  const ok = boot('uno', code, [{ id: 'lcd', type: 'lcd' }], LCD_W('uno'));
  ok.runFor(100);
  check('LCD alamat cocok: tampil "Halo"', (ok.snapshot().parts.lcd?.r0 ?? '').trim(), 'Halo');
}
{
  const s = boot('esp32', `#include <Wire.h>
#include <Adafruit_SSD1306.h>
Adafruit_SSD1306 display(128, 64, &Wire, -1);
void setup(){ Serial.begin(115200); if (!display.begin(SSD1306_SWITCHCAPVCC, 0x3D)) Serial.println("OLED gagal"); }
void loop(){}`, [{ id: 'oled', type: 'oled' }], [{ a: 'esp32.3V3', b: 'oled.VCC' }, { a: 'esp32.GND', b: 'oled.GND' }, { a: 'esp32.D21', b: 'oled.SDA' }, { a: 'esp32.D22', b: 'oled.SCL' }]);
  s.runFor(100);
  check('OLED begin di alamat salah → false', last(s), 'OLED gagal');
}


// ───────── 5 V ke pin ESP32 ─────────
{
  const s = make('esp32', `void setup(){}\nvoid loop(){}`, [{ id: 'tb', type: 'button' }], [
    { a: 'esp32.VIN', b: 'tb.VCC' }, { a: 'esp32.GND', b: 'tb.GND' }, { a: 'esp32.D27', b: 'tb.OUT' },
  ]);
  check('tombol berdaya 5 V ke GPIO27 → peringatan 3,3 V', s.check().warnings.some((m) => /mengirim 5 V ke D27/.test(m)), true);
  const ok = make('esp32', `void setup(){}\nvoid loop(){}`, [{ id: 'tb', type: 'button' }], [
    { a: 'esp32.3V3', b: 'tb.VCC' }, { a: 'esp32.GND', b: 'tb.GND' }, { a: 'esp32.D27', b: 'tb.OUT' },
  ]);
  check('tombol berdaya 3V3 → tanpa peringatan', ok.check().warnings, []);
  const rail = make('esp32', `void setup(){}\nvoid loop(){}`, [], [{ a: 'esp32.VIN', b: 'esp32.D4' }]);
  check('GPIO langsung ke VIN → peringatan', rail.check().warnings.some((m) => /langsung ke 5 V/.test(m)), true);
  const uno = make('uno', `void setup(){}\nvoid loop(){}`, [{ id: 'tb', type: 'button' }], [
    { a: 'uno.5V', b: 'tb.VCC' }, { a: 'uno.GND', b: 'tb.GND' }, { a: 'uno.D2', b: 'tb.OUT' },
  ]);
  check('Uno 5 V → tidak diperingatkan', uno.check().warnings, []);
}

// ───────── pencatat daya ─────────
{
  const [p, w] = [{ id: 'l', type: 'led' }, [{ a: 'uno.D13', b: 'l.SIG' }, { a: 'uno.GND', b: 'l.GND' }]];
  const s = boot('uno', `void setup(){ pinMode(13, OUTPUT); digitalWrite(13, HIGH); }\nvoid loop(){}`, [p], w);
  s.runFor(1000);
  const pw = s.snapshot().power;
  check('Uno + LED menyala ≈ 58 mA', Math.abs(pw.ma - 58) < 2, true, () => JSON.stringify(pw));
  check('muatan 1 detik ≈ 0,016 mAh', Math.abs(pw.mAh - 58 / 3600) < 0.002, true, () => JSON.stringify(pw));
}
{
  const awake = boot('esp32', `#include <WiFi.h>\nvoid setup(){ WiFi.begin("a","b"); }\nvoid loop(){ delay(100); }`);
  awake.runFor(4000);
  const sleepy = boot('esp32', `void setup(){ delay(200); esp_sleep_enable_timer_wakeup(5000000); esp_deep_sleep_start(); }\nvoid loop(){}`);
  sleepy.runFor(4000);
  const a = awake.snapshot().power.avgMa, z = sleepy.snapshot().power.avgMa;
  check('ESP32 WiFi menyala ≈ 120–130 mA rata-rata', a > 110 && a < 140, true, () => `avg=${a}`);
  check('deep sleep menurunkan rata-rata jauh (< 15 mA)', z < 15, true, () => `avg=${z}`);
  check('saat deep sleep arus papan ±6 mA', Math.abs(sleepy.snapshot().power.ma - 6) < 0.5, true, () => String(sleepy.snapshot().power.ma));
}
{
  const s = boot('uno', `void setup(){}\nvoid loop(){}`, [{ id: 'm', type: 'motor' }, { id: 'bat', type: 'battery' }, { id: 'rl', type: 'relay' }], [
    { a: 'bat.P', b: 'rl.VCC' }, { a: 'bat.N', b: 'rl.GND' },
  ]);
  s.runFor(200);
  check('modul berdaya baterai tidak dihitung dari papan', Math.abs(s.snapshot().power.ma - 46) < 0.5, true, () => String(s.snapshot().power.ma));
}


// ───────── WiFi realistis ─────────
const MQTT_RECONNECT = `#include <WiFi.h>
#include <PubSubClient.h>
WiFiClient net;
PubSubClient mqtt(net);
void sambung() {
  while (!mqtt.connected()) {
    if (mqtt.connect("esp32")) Serial.println("MQTT tersambung");
    else delay(1000);
  }
}
void setup() {
  Serial.begin(115200);
  WiFi.begin("Rumah-WiFi", "rahasia");
  while (WiFi.status() != WL_CONNECTED) delay(200);
  Serial.println("WiFi OK");
  mqtt.setServer("broker.lab.local", 1883);
}
void loop() {
  if (!mqtt.connected()) sambung();
  mqtt.loop();
  delay(100);
}`;
{
  const s = boot('esp32', MQTT_RECONNECT);
  s.runFor(3000);
  check('WiFi + MQTT tersambung', lines(s), ['WiFi OK', 'MQTT tersambung']);
  s.rt.routerOutage(4);
  s.runFor(1500);
  check('router mati → status WL_CONNECTION_LOST, MQTT putus', [s.snapshot().board.wifi.status, (s.rt as any).net.mqtt.connected], [5, false]);
  s.runFor(6000);
  check('router menyala → WiFi sambung ulang otomatis, sketsa menyambung MQTT lagi', lines(s).filter((l) => l === 'MQTT tersambung').length, 2, () => lines(s).join(' | '));
  check('WiFi kembali WL_CONNECTED', s.snapshot().board.wifi.status, 3);
}
{
  const s = make('esp32', `#include <WiFi.h>
void setup(){ Serial.begin(115200); WiFi.begin("Rumah-WiFi","x"); unsigned long t = millis();
  while (WiFi.status() != WL_CONNECTED && millis() - t < 8000) delay(100);
  Serial.println(WiFi.status()); }
void loop(){}`);
  s.setPartProp('esp32', 'wifiSignal', 'mati');
  s.start();
  s.runFor(9000);
  check('router mati: WiFi.status() = WL_NO_SSID_AVAIL (1) setelah batas waktu', last(s), '1');
}
{
  const s = make('esp32', `#include <WiFi.h>
#include <HTTPClient.h>
int ok = 0, gagal = 0;
void setup(){ Serial.begin(115200); WiFi.begin("Rumah-WiFi","x"); while (WiFi.status() != WL_CONNECTED) delay(100);
  Serial.print("rssi "); Serial.println(WiFi.RSSI());
  HTTPClient http; http.setTimeout(1000);
  for (int i = 0; i < 20; i++) { http.begin("http://x/"); int k = http.GET(); if (k == 200) ok++; else if (k == HTTPC_ERROR_READ_TIMEOUT) gagal++; http.end(); }
  Serial.print(ok); Serial.print(" "); Serial.println(gagal); }
void loop(){}`);
  s.setPartProp('esp32', 'wifiSignal', 'lemah');
  s.start();
  s.runFor(30000);
  const [rs, res] = lines(s);
  const [ok, bad] = (res ?? '').split(' ').map(Number);
  check('sinyal lemah: RSSI ≈ −82 dBm', /^rssi -8[0-5]$/.test(rs ?? ''), true, () => String(rs));
  check('sinyal lemah: sebagian HTTP habis waktu (-11)', ok + bad === 20 && bad >= 1 && bad <= 9, true, () => String(res));
}
{
  const s = boot('esp32', `#include <WiFi.h>
void setup(){ Serial.begin(115200); int n = WiFi.scanNetworks();
  for (int i = 0; i < n; i++) { Serial.print(WiFi.SSID(i)); Serial.print(" "); Serial.println(WiFi.RSSI(i)); } }
void loop(){}`);
  s.runFor(3000);
  check('scanNetworks: jaringan terdekat, urut sinyal terkuat', lines(s).map((l) => l.replace(/ -\d+$/, '')), ['Rumah-WiFi', 'Sekolah-Lab', 'Warung Kopi Gratis', 'Tetangga_2G']);
}
{
  const s = boot('esp32', `#include <WiFi.h>
void setup(){ Serial.begin(115200); WiFi.begin("R","x"); while (WiFi.status() != WL_CONNECTED) delay(100); WiFi.disconnect(); }
void loop(){ Serial.println(WiFi.status()); delay(1000); }`);
  s.runFor(3000);
  s.rt.routerOutage(1);
  s.runFor(4000);
  check('WiFi.disconnect() manual → tidak tersambung ulang otomatis', last(s), '6');
}


// ───────── Bluetooth Serial ─────────
{
  const s = boot('esp32', `#include <BluetoothSerial.h>
BluetoothSerial SerialBT;
void setup() { Serial.begin(115200); SerialBT.begin("Robot-Ani"); pinMode(2, OUTPUT); }
void loop() {
  if (SerialBT.available()) {
    String cmd = SerialBT.readStringUntil('\\n');
    cmd.trim();
    if (cmd == "ON") { digitalWrite(2, HIGH); SerialBT.println("LED nyala"); }
    else if (cmd == "OFF") { digitalWrite(2, LOW); SerialBT.println("LED mati"); }
    else { SerialBT.print("Perintah? "); SerialBT.println(cmd); }
  }
  delay(20);
}`);
  const R = (s.rt as any).radio;
  s.runFor(500);
  check('BT: perangkat mengiklankan nama', [R.bt.begun, R.bt.name], [true, 'Robot-Ani']);
  check('BT: kirim sebelum tersambung gagal', R.btSend('ON'), false);
  R.btConnect();
  R.btSend('ON');
  s.runFor(200);
  check('BT: perintah ON menyalakan LED & membalas', [s.snapshot().board.esp32.led > 0.9, R.bt.log.at(-1)], [true, { dir: 'in', text: 'LED nyala' }]);
  R.btSend('LOMPAT');
  s.runFor(200);
  check('BT: perintah tak dikenal', R.bt.log.at(-1).text, 'Perintah? LOMPAT');
}
check('BluetoothSerial di Uno → galat', (() => {
  const s = make('uno', `#include <BluetoothSerial.h>\nBluetoothSerial bt;\nvoid setup(){}\nvoid loop(){}`);
  return !s.start().ok;
})(), true);

// ───────── ESP-NOW ─────────
const NOW = `#include <WiFi.h>
#include <esp_now.h>
uint8_t tujuan[] = {0x30, 0xAE, 0xA4, 0x12, 0x34, 0x56};
esp_now_peer_info_t peer = {};
volatile bool terkirim = false;
void saatTerkirim(const uint8_t *mac, esp_now_send_status_t status) {
  Serial.println(status == ESP_NOW_SEND_SUCCESS ? "kirim OK" : "kirim GAGAL");
}
void saatTerima(const uint8_t *mac, const uint8_t *data, int len) {
  char teks[64];
  memcpy(teks, data, len);
  teks[len] = 0;
  Serial.print("terima "); Serial.print(len); Serial.print(" "); Serial.println(teks);
  if (strcmp(teks, "LAMPU") == 0) digitalWrite(2, !digitalRead(2));
}
void setup() {
  Serial.begin(115200);
  pinMode(2, OUTPUT);
  WiFi.mode(WIFI_STA);
  if (esp_now_init() != ESP_OK) { Serial.println("init gagal"); return; }
  esp_now_register_send_cb(saatTerkirim);
  esp_now_register_recv_cb(saatTerima);
  memcpy(peer.peer_addr, tujuan, 6);
  peer.channel = 0;
  peer.encrypt = false;
  Serial.println(esp_now_add_peer(&peer) == ESP_OK ? "peer OK" : "peer gagal");
}
void loop() {
  const char *pesan = "halo";
  esp_now_send(tujuan, (uint8_t *) pesan, strlen(pesan) + 1);
  delay(1000);
}`;
{
  const s = boot('esp32', NOW);
  const R = (s.rt as any).radio;
  s.runFor(500);
  check('ESP-NOW: init, daftar peer, kirim → callback sukses', lines(s).slice(0, 2), ['peer OK', 'kirim OK']);
  check('ESP-NOW: ESP32 kedua menerima "halo"', R.now.log.at(-1), { dir: 'in', text: 'halo' });
  R.remoteSend('LAMPU');
  s.runFor(100);
  check('ESP-NOW: pesan dari ESP32 kedua memicu callback penerima', [last(s), s.snapshot().board.esp32.led > 0.9], ['terima 6 LAMPU', true]);
  R.setRemoteOn(false);
  s.runFor(1000);
  check('ESP-NOW: penerima mati → status GAGAL (unicast tanpa ACK)', last(s), 'kirim GAGAL');
  check('ESP-NOW: tanpa peringatan', warns(s), []);
}
{
  const s = boot('esp32', `#include <esp_now.h>\nvoid setup(){ Serial.begin(115200); Serial.println(esp_now_init()); }\nvoid loop(){}`);
  s.runFor(50);
  check('esp_now_init tanpa WiFi.mode → gagal + peringatan', [last(s) !== '0', warns(s).some((m) => /WiFi.mode\(WIFI_STA\)/.test(m))], [true, true]);
}


// ───────── deep sleep: bangun seketika tidak membekukan simulator ─────────
for (const [lvl, pressed] of [[1, true], [0, false]] as const) {
  const [p, w] = tombol('esp32', 'D33');
  const s = boot('esp32', `RTC_DATA_ATTR int n = 0;
void setup() { n++; esp_sleep_enable_ext0_wakeup(GPIO_NUM_33, ${lvl}); esp_deep_sleep_start(); }
void loop() {}`, [p], w);
  s.setPartProp('tb', 'pressed', pressed);
  const t0 = Date.now();
  s.runFor(1000);
  check(`deep sleep ext0 level ${lvl} sudah aktif → simulasi tetap maju`, Date.now() - t0 < 3000 && s.rt.sleep.boots > 2, true, () => `boots=${s.rt.sleep.boots}`);
}


// ───────── FreeRTOS ─────────
{
  const leds: [P[], W[]] = [[{ id: 'a', type: 'led' }, { id: 'b', type: 'led' }], [
    { a: 'esp32.D18', b: 'a.SIG' }, { a: 'esp32.GND', b: 'a.GND' }, { a: 'esp32.D19', b: 'b.SIG' }, { a: 'esp32.GND2', b: 'b.GND' },
  ]];
  const s = boot('esp32', `TaskHandle_t tugasA = NULL;
int hitungA = 0, hitungB = 0;
void kedipA(void *param) {
  pinMode(18, OUTPUT);
  for (;;) { digitalWrite(18, !digitalRead(18)); hitungA++; vTaskDelay(pdMS_TO_TICKS(250)); }
}
void kedipB(void *param) {
  pinMode(19, OUTPUT);
  for (;;) { digitalWrite(19, !digitalRead(19)); hitungB++; delay(400); }
}
void setup() {
  Serial.begin(115200);
  xTaskCreatePinnedToCore(kedipA, "kedipA", 2048, NULL, 1, &tugasA, 0);
  xTaskCreate(kedipB, "kedipB", 2048, NULL, 1, NULL);
}
void loop() {
  Serial.print(hitungA); Serial.print(" "); Serial.println(hitungB);
  delay(1000);
}`, ...leds);
  s.runFor(2050);
  const [a, b] = last(s).split(' ').map(Number);
  check('FreeRTOS: dua tugas berkedip bersamaan dengan irama masing-masing (250 & 400 ms)', [a >= 8 && a <= 9, b >= 5 && b <= 6], [true, true], () => last(s));
  check('FreeRTOS: loop() tetap berjalan tiap 1 dtk', lines(s).length, 3);
  check('FreeRTOS: tanpa peringatan', warns(s), []);
}
{
  const s = boot('esp32', `SemaphoreHandle_t kunci;
QueueHandle_t antrean;
int total = 0;
void produsen(void *p) {
  for (int i = 1; i <= 5; i++) { xQueueSend(antrean, &i, portMAX_DELAY); vTaskDelay(100); }
  vTaskDelete(NULL);
}
void konsumen(void *p) {
  int v;
  for (;;) {
    if (xQueueReceive(antrean, &v, portMAX_DELAY) == pdTRUE) {
      xSemaphoreTake(kunci, portMAX_DELAY);
      total += v;
      Serial.print("terima "); Serial.println(v);
      xSemaphoreGive(kunci);
    }
  }
}
void setup() {
  Serial.begin(115200);
  kunci = xSemaphoreCreateMutex();
  antrean = xQueueCreate(4, sizeof(int));
  xTaskCreate(konsumen, "konsumen", 4096, NULL, 2, NULL);
  xTaskCreate(produsen, "produsen", 2048, NULL, 1, NULL);
}
void loop() { delay(10); if (millis() > 800 && total == 15) { Serial.println("selesai"); vTaskDelete(NULL); } }`);
  s.runFor(1200);
  check('FreeRTOS: antrean + mutex, produsen vTaskDelete sendiri', lines(s), ['terima 1', 'terima 2', 'terima 3', 'terima 4', 'terima 5', 'selesai']);
  check('… loopTask dihapus, simulasi tetap aman', warns(s), []);
}
{
  const s = boot('esp32', `void tugas(void *p) { Serial.println("sekali"); }
void setup(){ Serial.begin(115200); xTaskCreate(tugas, "t", 512, NULL, 1, NULL); }
void loop(){ delay(100); }`);
  s.runFor(300);
  check('tugas tanpa loop/vTaskDelete & stack kecil → dua peringatan', [warns(s).some((m) => /stack 512/.test(m)), warns(s).some((m) => /tanpa vTaskDelete/.test(m))], [true, true]);
}
{
  const s = boot('esp32', `SemaphoreHandle_t sm;
void setup(){ Serial.begin(115200); sm = xSemaphoreCreateBinary(); Serial.println(xSemaphoreTake(sm, 300)); Serial.println(millis()); }
void loop(){}`);
  s.runFor(500);
  check('xSemaphoreTake habis waktu 300 ms → pdFALSE', lines(s), ['0', '300']);
}
{
  const [p, w] = tombol('esp32', 'D27');
  const s = boot('esp32', `volatile int n = 0;
void IRAM_ATTR isr() { n++; }
void sibuk(void *p) { for (;;) { vTaskDelay(10); } }
void setup(){ Serial.begin(115200); attachInterrupt(27, isr, RISING); xTaskCreate(sibuk, "s", 2048, NULL, 1, NULL); }
void loop(){ Serial.println(n); delay(500); }`, [p], w);
  s.runFor(100);
  press(s);
  press(s);
  s.runFor(600);
  check('interupsi tetap jalan bersama tugas FreeRTOS', last(s), '2');
}


// ───────── bip sangat singkat tetap terdengar ─────────
{
  const s = boot('uno', `void setup(){ pinMode(8, OUTPUT); }
void loop(){ tone(8, 2000, 5); delay(1000); }`, [{ id: 'bz', type: 'buzzer' }], [{ a: 'uno.D8', b: 'bz.SIG' }, { a: 'uno.GND', b: 'bz.GND' }]);
  s.step(0.016);
  check('tone 5 ms (lebih pendek dari 1 frame) terdengar di frame itu', s.snapshot().parts.bz?.hz, 2000);
  s.step(0.016);
  check('… dan berhenti di frame berikutnya', s.snapshot().parts.bz?.hz, 0);
}

// @@LANJUT@@

console.log(`\n${pass} lulus, ${fail} gagal`);
process.exit(fail ? 1 : 0);

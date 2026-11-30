// Uji cepat mesin simulasi (tanpa browser):  npm run test:sim
import { compile, Interp } from '../src/sim/interp';
import { Runtime, WL_CONNECTED, makeHost, type BoardKind, type IO } from '../src/sim/arduino';
import { Circuit, buildNets } from '../src/sim/circuit';
import { RobotSim, TRACK, lineAt } from '../src/sim/robot';
import { MISSIONS, missionById } from '../src/lab/missions';
import { SketchError } from '../src/sim/lexer';

function run(src: string, ms: number, io: Partial<IO> = {}, input = '', kind: BoardKind = 'uno') {
  let out = '';
  const warns: string[] = [];
  const rt = new Runtime(
    { digitalIn: () => 0, analogIn: () => 512, pulse: () => 1166, dht: () => ({ t: 28.5, h: 70 }), ...io },
    (s) => { out += s; },
    (w) => warns.push(w),
  );
  rt.reset(kind);
  const host = makeHost(rt);
  const prog = compile(src, host);
  const it = new Interp(prog, host);
  const gen = it.main();
  if (input) rt.feed(input);
  const end = ms * 1000;
  let target = 0;
  const trace: number[] = [];
  while (target < end) {
    const t0 = target;
    target += 16000;
    it.deadline = target;
    let guard = 0;
    while (it.clock < target) {
      it.budget = 5000;
      if (gen.next().done) break;
      if (++guard > 1e5) throw new Error('macet');
    }
    rt.board.frame(t0, target);
    trace.push(rt.board.avg[13]);
  }
  return { out, warns, rt, it, trace };
}

let pass = 0;
let fail = 0;
function check(name: string, got: unknown, want: unknown) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (ok) pass++;
  else fail++;
  console.log(`${ok ? '  ok ' : 'GAGAL'} ${name}${ok ? '' : `\n      dapat: ${JSON.stringify(got)}\n      harap: ${JSON.stringify(want)}`}`);
}
function expectError(name: string, src: string, re: RegExp, line?: number, kind: BoardKind = 'uno') {
  try {
    run(src, 50, {}, '', kind);
    fail++;
    console.log(`GAGAL ${name}: tidak ada galat`);
  } catch (e) {
    const ok = e instanceof SketchError && re.test(e.message) && (line === undefined || e.line === line);
    if (ok) pass++;
    else fail++;
    console.log(`${ok ? '  ok ' : 'GAGAL'} ${name}${ok ? '' : `: ${(e as Error).message} (baris ${(e as SketchError).line})`}`);
  }
}

// 1. blink
{
  const r = run(
    `void setup() { pinMode(LED_BUILTIN, OUTPUT); Serial.begin(9600); }
     void loop() { digitalWrite(LED_BUILTIN, HIGH); Serial.println("on"); delay(500);
                   digitalWrite(LED_BUILTIN, LOW); Serial.println("off"); delay(500); }`,
    2100,
  );
  check('blink serial', r.out, 'on\noff\non\noff\non\n');
  const highs = r.trace.filter((v) => v > 0.5).length;
  check('blink duty ~50%', Math.abs(highs / r.trace.length - 0.52) < 0.06, true);
}

// 2. tipe & operator
{
  const r = run(
    `#define N 5
     const int data[] = {3, 1, 4, 1, 5};
     int total(const int a[], int n) { int s = 0; for (int i = 0; i < n; i++) s += a[i]; return s; }
     long fakt(int n) { return n <= 1 ? 1 : n * fakt(n - 1); }
     void setup() {
       Serial.begin(115200);
       Serial.println(7 / 2);
       Serial.println(7 / 2.0);
       Serial.println(7 % 3);
       int big = 40000; Serial.println(big);
       byte b = 250; b += 10; Serial.println(b);
       unsigned long u = 0; u--; Serial.println(u);
       Serial.println(total(data, N));
       Serial.println(sizeof(data) / sizeof(data[0]));
       Serial.println(fakt(10));
       float f = 3.14159; Serial.println(f); Serial.println(f, 4);
       String s = "suhu: "; s += 27; s += " C"; Serial.println(s);
       Serial.println(String("a") + 1 + 'b' + 2.5);
       char c = 'A'; c++; Serial.println(c); Serial.println(c + 1);
       Serial.println(255, HEX); Serial.println(5, BIN);
       int x = 10; x <<= 2; x |= 1; Serial.println(x);
       bool ok = x > 40 && !(x == 0); Serial.println(ok);
       int m = map(512, 0, 1023, 0, 255); Serial.println(m);
       Serial.println(constrain(300, 0, 255));
       switch (m) { case 127: Serial.println("tengah"); case 1: Serial.println("jatuh"); break; default: Serial.println("lain"); }
       int i = 0; do { i += 3; } while (i < 10); Serial.println(i);
       while (true) { if (++i > 20) break; if (i % 2) continue; }
       Serial.println(i);
       int grid[2][3] = {{1,2,3},{4,5,6}}; Serial.println(grid[1][2] + grid[0][0]);
       Serial.println((int)3.99); Serial.println(float(1) / 4);
       s.toUpperCase(); Serial.println(s); Serial.println(s.length()); Serial.println(s.substring(0, 4));
       Serial.println(abs(-7)); Serial.println(sqrt(16)); Serial.println(max(3, 9.5));
     }
     void loop() {}`,
    300,
  );
  check(
    'tipe & operator',
    r.out.split('\n'),
    [
      '3', '3.50', '1', '-25536', '4', '4294967295', '14', '5', '3628800', '3.14', '3.1416',
      'suhu: 27 C', 'a1b2.50', 'B', '67', 'FF', '101', '41', '1', '127', '255', 'tengah', 'jatuh',
      '12', '21', '7', '3', '0.25', 'SUHU: 27 C', '10', 'SUHU', '7', '4.00', '9.50', '',
    ],
  );
}

// 3. blink tanpa delay + fungsi + static
{
  const r = run(
    `unsigned long lalu = 0; int n = 0;
     int hitung() { static int c = 0; c++; return c; }
     void setup() { Serial.begin(9600); }
     void loop() {
       unsigned long kini = millis();
       if (kini - lalu >= 100) { lalu = kini; n = hitung(); Serial.print(n); Serial.print(' '); }
     }`,
    550,
  );
  check('millis tanpa delay', r.out, '1 2 3 4 5 ');
}

// 4. servo + analog + pulseIn + dht
{
  const r = run(
    `#include <Servo.h>
     #include <DHT.h>
     Servo s; DHT dht(2, DHT11);
     void setup() { Serial.begin(9600); s.attach(9); dht.begin(); }
     void loop() {
       int v = analogRead(A0); int sudut = map(v, 0, 1023, 0, 180); s.write(sudut);
       digitalWrite(7, LOW); delayMicroseconds(2); digitalWrite(7, HIGH); delayMicroseconds(10); digitalWrite(7, LOW);
       long d = pulseIn(8, HIGH); int cm = d * 0.0343 / 2;
       Serial.print(s.read()); Serial.print(','); Serial.print(cm); Serial.print(','); Serial.println(dht.readTemperature(), 1);
       delay(1000);
     }`,
    1500,
  );
  check('servo/pulseIn/dht', r.out, '90,19,28.5\n90,19,28.5\n');
  check('servo pulsa', Math.round(r.rt.board.servoUs[9]), 1472);
}

// 5. serial input
{
  const r = run(
    `void setup() { Serial.begin(9600); }
     void loop() { if (Serial.available() > 0) { int v = Serial.parseInt(); Serial.println(v * 2); char c = Serial.read(); } }`,
    200,
    {},
    '21\n-4\n',
  );
  check('Serial.parseInt', r.out, '42\n-8\n');
}

// 6. loop rapat tidak macet + PWM perangkat lunak
{
  const r = run(
    `void setup() { pinMode(13, OUTPUT); }
     void loop() { digitalWrite(13, HIGH); delayMicroseconds(250); digitalWrite(13, LOW); delayMicroseconds(750); }`,
    400,
  );
  const avg = r.trace.slice(2).reduce((a, b) => a + b, 0) / (r.trace.length - 2);
  check('PWM perangkat lunak ~25%', Math.abs(avg - 0.25) < 0.03, true);
}

// 7. galat
expectError('titik koma hilang', 'void setup() {\n  int x = 5\n  x++;\n}\nvoid loop() {}', /Titik koma/, 2);
expectError('belum dideklarasikan', 'void setup() { ledPin = 3; }\nvoid loop() {}', /belum dideklarasikan/, 1);
expectError('salah kapital', 'void setup() { pinMode(13, output); }\nvoid loop() {}', /maksudmu 'OUTPUT'/, 1);
expectError('include hilang', 'Servo s;\nvoid setup() {}\nvoid loop() {}', /#include <Servo.h>/, 1);
expectError('loop hilang', 'void setup() {}', /loop\(\) tidak ditemukan/);
expectError('indeks array', 'int a[3];\nvoid setup() {\n  a[3] = 1;\n}\nvoid loop() {}', /di luar batas/, 3);
expectError('kurung kurawal', 'void setup() {\n  if (1) {\n}\nvoid loop() {}', /./);
expectError('fungsi tak dikenal', 'void setup() { digitalwrite(13, 1); }\nvoid loop() {}', /maksudmu 'digitalWrite'/);

// 8. breadboard: kolom a–e & rel daya +/− membentuk satu net listrik
{
  const nets = buildNets(
    [
      { id: 'uno', type: 'uno', props: {} },
      { id: 'bb1', type: 'breadboard', props: {} },
      { id: 'led1', type: 'led', props: { color: 'red' } },
    ],
    [
      { a: 'uno.D13', b: 'bb1.5a' },
      { a: 'bb1.5e', b: 'led1.SIG' },
      { a: 'uno.GND', b: 'bb1.TN2' },
      { a: 'bb1.TN18', b: 'led1.GND' },
    ],
  );
  const sigNet = nets.netOf.get('led1.SIG');
  const gndNet = nets.netOf.get('led1.GND');
  check('breadboard kolom menyambung D13 ke LED', !!sigNet && sigNet.uno.includes(13), true);
  check('breadboard rel − menyambung GND ke LED', !!gndNet && gndNet.gnd, true);
  check('breadboard memisahkan kolom atas dan bawah', nets.netOf.get('bb1.5a') !== nets.netOf.get('bb1.5f'), true);
}

// 9. LCD 16x2 I2C & TM1637 7-Segment
{
  const rt = new Runtime(
    { digitalIn: () => 0, analogIn: () => 0, pulse: () => 0, dht: () => null },
    () => {},
    () => {},
  );
  const host = makeHost(rt);
  const prog = compile(
    `#include <LiquidCrystal_I2C.h>
     #include <TM1637Display.h>
     LiquidCrystal_I2C lcd(0x27, 16, 2);
     TM1637Display disp(2, 3);
     void setup() {
       lcd.init();
       lcd.backlight();
       lcd.setCursor(0, 0);
       lcd.print("Halo");
       lcd.setCursor(2, 1);
       lcd.print(42);
       disp.showNumberDecEx(1234, 0x40, false);
     }
     void loop() {}`,
    host,
  );
  const it = new Interp(prog, host);
  const gen = it.main();
  it.deadline = 1e5;
  gen.next();
  check('LCD baris 0', rt.board.lcd.rows[0].slice(0, 4), 'Halo');
  check('LCD baris 1 dengan setCursor', rt.board.lcd.rows[1].slice(0, 4), '  42');
  const s7 = rt.board.seg7.get('2:3');
  check('TM1637 4 digit & colon', !!s7 && s7.colon && s7.digits[0] === 0x06 && s7.digits[3] === 0x66, true);
}

// 9b. LCD newline tidak menimpa baris sebelumnya
{
  const rt = new Runtime(
    { digitalIn: () => 0, analogIn: () => 0, pulse: () => 0, dht: () => null },
    () => {},
    () => {},
  );
  const host = makeHost(rt);
  const prog = compile(
    `#include <LiquidCrystal_I2C.h>
     LiquidCrystal_I2C lcd(0x27, 16, 2);
     void setup() {
       lcd.init();
       lcd.clear();
       lcd.print("Atas\\nBawah");
     }
     void loop() {}`,
    host,
  );
  const it = new Interp(prog, host);
  const gen = it.main();
  it.deadline = 1e5;
  gen.next();
  check('LCD newline baris 0', rt.board.lcd.rows[0].slice(0, 5), 'Atas ');
  check('LCD newline baris 1', rt.board.lcd.rows[1].slice(0, 5), 'Bawah');
}

// 10. Misi Palang Kereta Api (sketsa kompilasi + breadboard nets)
{
  const m = missionById('palang-kereta');
  const rt = new Runtime({ digitalIn: () => 0, analogIn: () => 0, pulse: () => 0, dht: () => null }, () => {}, () => {});
  const host = makeHost(rt);
  compile(m.code, host);
  const nets = buildNets(
    m.parts.map((p) => ({ id: p.id, type: p.type, props: p.props ?? {} })),
    m.wires.map((w) => ({ a: w.a, b: w.b })),
  );
  check('palang-kereta: sonar VCC dapat 5V lewat breadboard', nets.netOf.get('sonar.VCC')?.v5, true);
  check('palang-kereta: servo palang GND terhubung lewat breadboard', nets.netOf.get('palang.GND')?.gnd, true);
  check('palang-kereta: lampu terhubung ke D6 lewat kolom 14 breadboard', nets.netOf.get('lampu.SIG')?.uno.includes(6), true);
}

// 11. Misi Termometer LCD & Penghitung 7-Segment (kompilasi + nets)
{
  for (const id of ['termometer-lcd', 'penghitung-7seg']) {
    const m = missionById(id);
    const rt = new Runtime({ digitalIn: () => 0, analogIn: () => 0, pulse: () => 0, dht: () => null }, () => {}, () => {});
    compile(m.code, makeHost(rt));
    const nets = buildNets(
      m.parts.map((p) => ({ id: p.id, type: p.type, props: p.props ?? {} })),
      m.wires.map((w) => ({ a: w.a, b: w.b })),
    );
    check(`${id}: semua bagian tersambung ke 5V`, nets.nets.some((n) => n.v5 && n.pins.length >= 3), true);
  }
}

// 12. ESP32 DevKit V1: GPIO2 LED_BUILTIN, PWM tanpa warning, input-only GPIO34, ADC 12-bit, WiFi + HTTPClient
{
  const r = run(
    `void setup() {
       pinMode(LED_BUILTIN, OUTPUT);
       digitalWrite(LED_BUILTIN, HIGH);
       analogWrite(15, 128);
     }
     void loop() {}`,
    50,
    {},
    '',
    'esp32',
  );
  check('ESP32 LED_BUILTIN adalah GPIO2', r.rt.board.out[2], 1);
  check('ESP32 PWM di GPIO15 tanpa warning nopwm', r.warns.length, 0);
  check('ESP32 PWM duty ~50%', Math.abs(r.rt.board.avg[15] - 128 / 255) < 0.02, true);

  expectError(
    'ESP32 GPIO34 input-only ditolak untuk OUTPUT',
    'void setup() { pinMode(34, OUTPUT); }\nvoid loop() {}',
    /INPUT/i,
    1,
    'esp32',
  );

  // 12-bit ADC lewat Circuit (3.3V penuh -> 4095)
  const rtAdc = new Runtime({ digitalIn: () => 0, analogIn: () => 0, pulse: () => 0, dht: () => null }, () => {}, () => {});
  rtAdc.reset('esp32');
  const circAdc = new Circuit(rtAdc.board, () => ({}), () => ({ light: 1 }));
  circAdc.rebuild(
    [{ id: 'esp32', type: 'esp32', props: {} }],
    [{ a: 'esp32.3V3', b: 'esp32.D34' }],
  );
  circAdc.powered = true;
  rtAdc.io = circAdc;
  const hostAdc = makeHost(rtAdc);
  const progAdc = compile(
    `int val = 0;
     void setup() { val = analogRead(34); Serial.begin(115200); Serial.println(val); }
     void loop() {}`,
    hostAdc,
  );
  const itAdc = new Interp(progAdc, hostAdc);
  const genAdc = itAdc.main();
  itAdc.deadline = 50_000;
  genAdc.next();
  const adcVal = circAdc.analogIn(34);
  check('ESP32 ADC 12-bit 3.3V mendekati 4095', adcVal >= 4093 && adcVal <= 4095, true);

  // WiFi + HTTPClient.POST
  const w = run(
    `#include <WiFi.h>
     #include <HTTPClient.h>
     void setup() {
       Serial.begin(115200);
       WiFi.mode(WIFI_STA);
       WiFi.begin("LabIoT", "rahasia");
       while (WiFi.status() != WL_CONNECTED) { delay(200); }
       Serial.println(WiFi.localIP());
       HTTPClient http;
       http.begin("http://api.lab.local/telemetry");
       http.addHeader("Content-Type", "application/json");
       int code = http.POST("{\\"ok\\":true}");
       Serial.println(code);
       http.end();
     }
     void loop() {}`,
    1800,
    {},
    '',
    'esp32',
  );
  check('ESP32 WiFi status WL_CONNECTED', w.rt.board.wifi.status, WL_CONNECTED);
  check('ESP32 WiFi IP & HTTP POST 200', w.out, '192.168.1.42\n200\n');
  check('ESP32 HTTPClient txCount == 1', w.rt.board.wifi.txCount, 1);
  check('ESP32 HTTPClient lastUrl', w.rt.board.wifi.lastUrl, 'http://api.lab.local/telemetry');
}

// 13. Misi Stasiun Cuaca IoT (ESP32): kompilasi, cek rangkaian, LCD + WiFi + DHT
{
  const m = missionById('stasiun-cuaca-esp32');
  const rt = new Runtime({ digitalIn: () => 0, analogIn: () => 0, pulse: () => 0, dht: () => null }, () => {}, () => {});
  rt.reset('esp32');
  const circ = new Circuit(
    rt.board,
    (id) => m.parts.find((p) => p.id === id)?.props ?? {},
    () => ({ light: 1 }),
  );
  circ.rebuild(
    m.parts.map((p) => ({ id: p.id, type: p.type, props: p.props ?? {} })),
    m.wires.map((w) => ({ a: w.a, b: w.b })),
  );
  const probs = circ.check();
  check('stasiun-cuaca-esp32: tanpa error rangkaian', probs.errors.length, 0);
  check('stasiun-cuaca-esp32: tanpa warning rangkaian', probs.warnings.length, 0);
  circ.powered = true;
  rt.io = circ;
  const host = makeHost(rt);
  const prog = compile(m.code, host);
  const it = new Interp(prog, host);
  const gen = it.main();
  let target = 0;
  while (target < 2_500_000) {
    const t0 = target;
    target += 16_000;
    it.deadline = target;
    let guard = 0;
    while (it.clock < target) {
      it.budget = 5000;
      if (gen.next().done) break;
      if (++guard > 1e5) throw new Error('macet');
    }
    rt.board.frame(t0, target);
  }
  const lcdOut: Record<string, Record<string, any>> = {};
  circ.update(0.016, lcdOut);
  check('stasiun-cuaca-esp32: WiFi tersambung', rt.board.wifi.status, WL_CONNECTED);
  check('stasiun-cuaca-esp32: HTTP POST terkirim', rt.board.wifi.txCount >= 1, true);
  check('stasiun-cuaca-esp32: LCD aktif via D21/D22', lcdOut.lcd?.init, 1);
  check('stasiun-cuaca-esp32: LCD menampilkan Suhu', String(lcdOut.lcd?.r0 ?? '').includes('Suhu :'), true);
}

// 14. Wokwi modules: OLED SSD1306 (&Wire), NeoPixel WS2812B, Keypad 4x4, PIR, Relay
{
  // OLED SSD1306
  const o = run(
    `#include <Adafruit_SSD1306.h>
     Adafruit_SSD1306 display(128, 64, &Wire, -1);
     void setup() {
       display.begin(SSD1306_SWITCHCAPVCC, 0x3C);
       display.clearDisplay();
       display.setTextSize(1);
       display.setTextColor(WHITE);
       display.setCursor(0, 0);
       display.print("OK");
       display.drawPixel(100, 50, WHITE);
       display.display();
       display.invertDisplay(1);
     }
     void loop() {}`,
    50,
  );
  check('OLED begin mengaktifkan oled.on', o.rt.board.oled.on, true);
  check('OLED invertDisplay(1)', o.rt.board.oled.invert, true);
  check('OLED drawPixel(100, 50)', o.rt.board.oled.buf[50 * 128 + 100], 1);
  let lit = 0;
  for (let i = 0; i < o.rt.board.oled.buf.length; i++) if (o.rt.board.oled.buf[i]) lit++;
  check('OLED print("OK") menggambar piksel', lit > 10, true);

  // NeoPixel WS2812B
  const np = run(
    `#include <Adafruit_NeoPixel.h>
     Adafruit_NeoPixel strip(12, 6, NEO_GRB + NEO_KHZ800);
     void setup() {
       strip.begin();
       strip.setBrightness(120);
       strip.setPixelColor(0, strip.Color(255, 0, 128));
       strip.setPixelColor(1, 10, 20, 30);
       strip.fill(strip.Color(0, 255, 0), 2, 2);
       strip.show();
     }
     void loop() {}`,
    50,
  );
  const npState = np.rt.board.neopixels.get(6);
  check('NeoPixel count == 12', npState?.count, 12);
  check('NeoPixel brightness == 120', npState?.bright, 120);
  check('NeoPixel pixel 0 Color(255,0,128)', npState?.pixels[0], 0xff0080);
  check('NeoPixel pixel 1 (10,20,30)', npState?.pixels[1], (10 << 16) | (20 << 8) | 30);
  check('NeoPixel pixel 2 fill green', npState?.pixels[2], 0x00ff00);

  // Keypad 4x4 (edge-triggered)
  let activeKey = '5';
  const kp = run(
    `#include <Keypad.h>
     const byte ROWS = 4;
     const byte COLS = 4;
     char keys[4][4] = { {'1','2','3','A'}, {'4','5','6','B'}, {'7','8','9','C'}, {'*','0','#','D'} };
     byte rowPins[4] = {9, 8, 7, 6};
     byte colPins[4] = {5, 4, 3, 2};
     Keypad keypad = Keypad(makeKeymap(keys), rowPins, colPins, ROWS, COLS);
     void setup() { Serial.begin(9600); }
     void loop() {
       char k = keypad.getKey();
       if (k) Serial.print(k);
       delay(20);
     }`,
    100,
    { keypadKey: () => activeKey },
  );
  check('Keypad getKey edge-triggered hanya 1x saat ditahan', kp.out, '5');

  // PIR & Relay via Circuit
  const rtPR = new Runtime({ digitalIn: () => 0, analogIn: () => 0, pulse: () => 0, dht: () => null }, () => {}, () => {});
  const propsPR: Record<string, Record<string, any>> = {
    pir1: { motion: false },
    rel1: {},
  };
  const circPR = new Circuit(rtPR.board, (id) => propsPR[id] ?? {}, () => ({ light: 1 }));
  circPR.rebuild(
    [
      { id: 'uno', type: 'uno', props: {} },
      { id: 'pir1', type: 'pir', props: { motion: false } },
      { id: 'rel1', type: 'relay', props: {} },
    ],
    [
      { a: 'uno.5V', b: 'pir1.VCC' },
      { a: 'uno.GND', b: 'pir1.GND' },
      { a: 'uno.D2', b: 'pir1.OUT' },
      { a: 'uno.5V', b: 'rel1.VCC' },
      { a: 'uno.GND', b: 'rel1.GND' },
      { a: 'uno.D7', b: 'rel1.IN' },
    ],
  );
  circPR.powered = true;
  check('PIR diam -> digitalIn 0', circPR.digitalIn(2), 0);
  propsPR.pir1.motion = true;
  check('PIR gerak -> digitalIn 1', circPR.digitalIn(2), 1);
  rtPR.board.setMode(7, 1, 0);
  rtPR.board.dWrite(7, 1, 0);
  const outPR: Record<string, Record<string, any>> = {};
  circPR.update(0.016, outPR);
  check('Relay pwr == 1 & on == 1 saat IN HIGH', outPR.rel1?.pwr === 1 && outPR.rel1?.on === 1, true);
}

// 15. Misi 15–17 (kunci-brankas, dashboard-oled, lampu-pintar-pir)
{
  for (const id of ['kunci-brankas', 'dashboard-oled', 'lampu-pintar-pir']) {
    const m = missionById(id);
    const kind = m.parts.some((p) => p.type === 'esp32') ? 'esp32' : 'uno';
    const rt = new Runtime({ digitalIn: () => 0, analogIn: () => 0, pulse: () => 0, dht: () => null }, () => {}, () => {});
    rt.reset(kind);
    const circ = new Circuit(
      rt.board,
      (pid) => m.parts.find((p) => p.id === pid)?.props ?? {},
      () => ({ light: 1 }),
    );
    circ.rebuild(
      m.parts.map((p) => ({ id: p.id, type: p.type, props: p.props ?? {} })),
      m.wires.map((w) => ({ a: w.a, b: w.b })),
    );
    const probs = circ.check();
    check(`${id}: tanpa error rangkaian`, probs.errors.length, 0);
    check(`${id}: tanpa warning rangkaian`, probs.warnings.length, 0);
    circ.powered = true;
    rt.io = circ;
    const host = makeHost(rt);
    const prog = compile(m.code, host);
    const it = new Interp(prog, host);
    const gen = it.main();
    let target = 0;
    while (target < 400_000) {
      const t0 = target;
      target += 16_000;
      it.deadline = target;
      let guard = 0;
      while (it.clock < target) {
        it.budget = 5000;
        if (gen.next().done) break;
        if (++guard > 1e5) throw new Error('macet');
      }
      rt.board.frame(t0, target);
    }
    check(`${id}: kompilasi & jalan 400ms`, it.clock >= 400_000, true);
  }
}

// 16. IR Line Sensor, Joystick 2-Sumbu, & RobotSim Oval Track
{
  const rtIJ = new Runtime({ digitalIn: () => 0, analogIn: () => 0, pulse: () => 0, dht: () => null }, () => {}, () => {});
  const propsIJ: Record<string, Record<string, any>> = {
    ir1: { onLine: false },
    joy1: { x: 0, y: 0, sw: false },
  };
  const circIJ = new Circuit(rtIJ.board, (id) => propsIJ[id] ?? {}, () => ({ light: 1 }));
  circIJ.rebuild(
    [
      { id: 'uno', type: 'uno', props: {} },
      { id: 'ir1', type: 'ir', props: { onLine: false } },
      { id: 'joy1', type: 'joystick', props: { x: 0, y: 0, sw: false } },
    ],
    [
      { a: 'uno.5V', b: 'ir1.VCC' },
      { a: 'uno.GND', b: 'ir1.GND' },
      { a: 'uno.D2', b: 'ir1.OUT' },
      { a: 'uno.5V', b: 'joy1.VCC' },
      { a: 'uno.GND', b: 'joy1.GND' },
      { a: 'uno.A0', b: 'joy1.VRX' },
      { a: 'uno.A1', b: 'joy1.VRY' },
      { a: 'uno.D3', b: 'joy1.SW' },
    ],
  );
  circIJ.powered = true;

  // IR
  check('IR di luar garis -> digitalIn 0', circIJ.digitalIn(2), 0);
  propsIJ.ir1.onLine = true;
  check('IR di atas garis -> digitalIn 1', circIJ.digitalIn(2), 1);
  const outIJ: Record<string, Record<string, any>> = {};
  circIJ.update(0.016, outIJ);
  check('IR update on==1 & line==1', outIJ.ir1?.on === 1 && outIJ.ir1?.line === 1, true);

  // Joystick analog + SW INPUT_PULLUP
  const vxMid = circIJ.analogIn(14);
  check('Joystick VRx tengah ~512', Math.abs(vxMid - 512) <= 3, true);
  propsIJ.joy1.x = -1;
  propsIJ.joy1.y = 1;
  check('Joystick VRx kiri (-1) ~0', circIJ.analogIn(14) <= 2, true);
  check('Joystick VRY atas (+1) ~1023', circIJ.analogIn(15) >= 1021, true);
  rtIJ.board.setMode(3, 2, 0); // INPUT_PULLUP
  check('Joystick SW lepas (INPUT_PULLUP) -> 1', circIJ.digitalIn(3), 1);
  propsIJ.joy1.sw = true;
  check('Joystick SW tekan -> 0', circIJ.digitalIn(3), 0);

  // RobotSim oval track
  check('lineAt tepat di atas lintasan oval', lineAt(0, -TRACK.ry), true);
  check('lineAt di pusat oval -> false', lineAt(0, 0), false);
  const r = new RobotSim();
  r.track = true;
  r.reset();
  check('RobotSim track reset posisi di (0, -TRACK.ry)', r.x === 0 && r.y === -TRACK.ry, true);
  r.step(0.1, 60, 60);
  check('RobotSim track maju & hitung sensor garis', r.odo > 0 && (r.lineL || r.lineR), true);
}

// 17. Misi 18–22 (halo-esp32, stopwatch-7seg, vumeter-neopixel, robot-line-follower, kendali-joystick)
{
  for (const id of ['halo-esp32', 'stopwatch-7seg', 'vumeter-neopixel', 'robot-line-follower', 'kendali-joystick']) {
    const m = missionById(id);
    const kind = m.parts.some((p) => p.type === 'esp32') ? 'esp32' : 'uno';
    const rt = new Runtime({ digitalIn: () => 0, analogIn: () => 0, pulse: () => 0, dht: () => null }, () => {}, () => {});
    rt.reset(kind);
    const circ = new Circuit(
      rt.board,
      (pid) => m.parts.find((p) => p.id === pid)?.props ?? {},
      () => ({ light: 1 }),
    );
    circ.rebuild(
      m.parts.map((p) => ({ id: p.id, type: p.type, props: p.props ?? {} })),
      m.wires.map((w) => ({ a: w.a, b: w.b })),
    );
    const probs = circ.check();
    check(`${id}: tanpa error rangkaian`, probs.errors.length, 0);
    check(`${id}: tanpa warning rangkaian`, probs.warnings.length, 0);
    circ.powered = true;
    rt.io = circ;
    const host = makeHost(rt);
    const prog = compile(m.code, host);
    const it = new Interp(prog, host);
    const gen = it.main();
    let target = 0;
    while (target < 400_000) {
      const t0 = target;
      target += 16_000;
      it.deadline = target;
      let guard = 0;
      while (it.clock < target) {
        it.budget = 5000;
        if (gen.next().done) break;
        if (++guard > 1e5) throw new Error('macet');
      }
      rt.board.frame(t0, target);
    }
    check(`${id}: kompilasi & jalan 400ms`, it.clock >= 400_000, true);
  }
}

// 18. Relay NO/NC, Soil Moisture, Mini Pump, & Misi 23 (penyiram-tanaman)
{
  const rtSP = new Runtime({ digitalIn: () => 0, analogIn: () => 0, pulse: () => 0, dht: () => null }, () => {}, () => {});
  const propsSP: Record<string, Record<string, any>> = {
    pot: { moisture: 0 },
    rel: {},
    pompa: {},
  };
  const circSP = new Circuit(rtSP.board, (id) => propsSP[id] ?? {}, () => ({ light: 1 }));
  circSP.rebuild(
    [
      { id: 'uno', type: 'uno', props: {} },
      { id: 'pot', type: 'soil', props: { moisture: 0 } },
      { id: 'rel', type: 'relay', props: {} },
      { id: 'pompa', type: 'pump', props: {} },
    ],
    [
      { a: 'uno.5V', b: 'pot.VCC' },
      { a: 'uno.GND', b: 'pot.GND' },
      { a: 'uno.A0', b: 'pot.AO' },
      { a: 'uno.5V', b: 'rel.VCC' },
      { a: 'uno.GND', b: 'rel.GND' },
      { a: 'uno.D7', b: 'rel.IN' },
      { a: 'uno.5V', b: 'rel.COM' },
      { a: 'rel.NO', b: 'pompa.P' },
      { a: 'uno.GND', b: 'pompa.N' },
      { a: 'rel.NC', b: 'uno.D4' },
    ],
  );
  circSP.powered = true;

  // Soil dry vs wet
  const dryAdc = circSP.analogIn(14);
  check('Soil kering (0%) -> analogRead ~941', Math.abs(dryAdc - 941) <= 5, true);
  propsSP.pot.moisture = 100;
  const wetAdc = circSP.analogIn(14);
  check('Soil basah (100%) -> analogRead ~123', Math.abs(wetAdc - 123) <= 5, true);
  propsSP.pot.moisture = 25;

  // Relay NO/NC & Pump
  rtSP.board.setMode(7, 1, 0);
  rtSP.board.dWrite(7, 0, 0);
  const outSP: Record<string, Record<string, any>> = {};
  circSP.update(0.016, outSP);
  check('Relay IN LOW -> NC 5V (D4 HIGH), pompa OFF', circSP.digitalIn(4) === 1 && outSP.pompa?.on === 0, true);

  rtSP.board.dWrite(7, 1, 0);
  circSP.update(0.016, outSP);
  check('Relay IN HIGH -> NC lepas, pompa ON', circSP.digitalIn(4) === 0 && outSP.pompa?.on === 1, true);

  // Dynamic watering physics
  const mBefore = outSP.pot?.moisture ?? 25;
  circSP.update(0.5, outSP);
  check('Pompa ON menaikkan kelembapan tanah', (outSP.pot?.moisture ?? 0) > mBefore, true);

  // Misi 23: penyiram-tanaman
  const m = missionById('penyiram-tanaman');
  const rt = new Runtime({ digitalIn: () => 0, analogIn: () => 0, pulse: () => 0, dht: () => null }, () => {}, () => {});
  const circ = new Circuit(
    rt.board,
    (pid) => m.parts.find((p) => p.id === pid)?.props ?? {},
    () => ({ light: 1 }),
  );
  circ.rebuild(
    m.parts.map((p) => ({ id: p.id, type: p.type, props: p.props ?? {} })),
    m.wires.map((w) => ({ a: w.a, b: w.b })),
  );
  const probs = circ.check();
  check('penyiram-tanaman: tanpa error rangkaian', probs.errors.length, 0);
  check('penyiram-tanaman: tanpa warning rangkaian', probs.warnings.length, 0);
  circ.powered = true;
  rt.io = circ;
  const host = makeHost(rt);
  const prog = compile(m.code, host);
  const it = new Interp(prog, host);
  const gen = it.main();
  let target = 0;
  const simOut: Record<string, Record<string, any>> = {};
  let sawPumpOn = false;
  let maxMoisture = 0;
  while (target < 4_000_000) {
    const t0 = target;
    target += 16_000;
    it.deadline = target;
    let guard = 0;
    while (it.clock < target) {
      it.budget = 5000;
      if (gen.next().done) break;
      if (++guard > 1e5) throw new Error('macet');
    }
    rt.board.frame(t0, target);
    circ.update(0.016, simOut);
    if (simOut.pompa?.on === 1) sawPumpOn = true;
    maxMoisture = Math.max(maxMoisture, simOut.pot?.moisture ?? 0);
  }
  check('penyiram-tanaman: pompa sempat menyala menyiram', sawPumpOn, true);
  check('penyiram-tanaman: kelembapan naik >= 67% (terbaca >= 70%)', maxMoisture >= 67, true);
  check('penyiram-tanaman: pompa mati otomatis setelah >= 70%', simOut.pompa?.on, 0);
}

// 19. Misi 24–27 (piano-mini, smart-greenhouse, robot-remote-serial, tempat-sampah-pintar)
{
  const setupMission = (id: string, overrides: Record<string, Record<string, any>> = {}) => {
    const m = missionById(id);
    const kind = m.parts.some((p) => p.type === 'esp32') ? 'esp32' : 'uno';
    let serial = '';
    const rt = new Runtime(
      { digitalIn: () => 0, analogIn: () => 0, pulse: () => 0, dht: () => null },
      (s) => { serial += s; },
      () => {},
    );
    rt.reset(kind);
    const propsMap: Record<string, Record<string, any>> = {};
    for (const p of m.parts) propsMap[p.id] = { ...(p.props ?? {}), ...(overrides[p.id] ?? {}) };
    const circ = new Circuit(rt.board, (pid) => propsMap[pid] ?? {}, () => ({ light: 0.8 }));
    circ.rebuild(
      m.parts.map((p) => ({ id: p.id, type: p.type, props: propsMap[p.id] })),
      m.wires.map((w) => ({ a: w.a, b: w.b })),
    );
    const probs = circ.check();
    check(`${id}: tanpa error rangkaian`, probs.errors.length, 0);
    check(`${id}: tanpa warning rangkaian`, probs.warnings.length, 0);
    circ.powered = true;
    rt.io = circ;
    const host = makeHost(rt);
    const prog = compile(m.code, host);
    const it = new Interp(prog, host);
    const gen = it.main();
    const out: Record<string, Record<string, any>> = {};
    const stepMs = (ms: number, onFrame?: () => void) => {
      const end = it.clock + ms * 1000;
      let target = it.clock;
      while (target < end) {
        const t0 = target;
        target += 16_000;
        it.deadline = target;
        let guard = 0;
        while (it.clock < target) {
          it.budget = 5000;
          if (gen.next().done) break;
          if (++guard > 1e5) throw new Error('macet');
        }
        rt.board.frame(t0, target);
        circ.update(0.016, out);
        onFrame?.();
      }
    };
    return { rt, circ, out, propsMap, stepMs, getSerial: () => serial };
  };

  // 24. piano-mini
  {
    const sim = setupMission('piano-mini', { re_btn: { pressed: true } });
    sim.stepMs(150);
    check('piano-mini: tombol Re bunyikan 294 Hz', sim.out.bip?.hz, 294);
    check('piano-mini: LED Re menyala', (sim.out.led_re?.b ?? 0) > 0.8, true);
  }

  // 25. smart-greenhouse
  {
    const sim = setupMission('smart-greenhouse');
    let sawPumpOn = false;
    sim.stepMs(2500, () => {
      if (sim.out.pompa?.on === 1) sawPumpOn = true;
    });
    check('smart-greenhouse: WiFi tersambung', sim.rt.board.wifi.status, WL_CONNECTED);
    check('smart-greenhouse: OLED aktif', sim.rt.board.oled.on, true);
    check('smart-greenhouse: HTTP POST terkirim', sim.rt.board.wifi.txCount >= 1, true);
    check('smart-greenhouse: pompa menyiram & kelembapan naik', sawPumpOn && (sim.out.pot?.moisture ?? 0) > 35, true);
  }

  // 26. robot-remote-serial
  {
    const sim = setupMission('robot-remote-serial');
    sim.stepMs(50);
    sim.rt.feed('w');
    sim.stepMs(250);
    const moving = Math.abs(sim.out.kiri?.rpm ?? 0) > 10 && Math.abs(sim.out.kanan?.rpm ?? 0) > 10;
    check('robot-remote-serial: perintah w menggerakkan kedua motor', moving, true);
    sim.rt.feed('b');
    let sawHorn = false;
    sim.stepMs(100, () => {
      if (sim.out.bip?.hz === 880) sawHorn = true;
    });
    check('robot-remote-serial: perintah b membunyikan klakson 880 Hz', sawHorn, true);
  }

  // 27. tempat-sampah-pintar
  {
    const sim = setupMission('tempat-sampah-pintar', { sonar: { distance: 15 } });
    sim.stepMs(500);
    check('tempat-sampah-pintar: tutup servo membuka > 80° saat jarak 15 cm', (sim.out.tutup?.angle ?? 0) > 80, true);
    check('tempat-sampah-pintar: LED hijau menyala', (sim.out.led1?.b ?? 0) > 0.8, true);
  }

  // 28. radar-sonar-oled
  {
    const sim = setupMission('radar-sonar-oled', { sonar: { distance: 18 } });
    let sawSweep = false;
    let sawBeep = false;
    let minAngle = 180;
    let maxAngle = 0;
    sim.stepMs(800, () => {
      const a = sim.out.radar?.angle ?? 90;
      if (a < minAngle) minAngle = a;
      if (a > maxAngle) maxAngle = a;
      if (maxAngle - minAngle > 15) sawSweep = true;
      if (sim.out.bip?.hz === 1200) sawBeep = true;
    });
    check('radar-sonar-oled: OLED aktif', sim.rt.board.oled.on, true);
    check('radar-sonar-oled: piksel radar tergambar di OLED', sim.rt.board.oled.buf.some((v) => v > 0), true);
    check('radar-sonar-oled: servo menyapu sudut', sawSweep, true);
    check('radar-sonar-oled: buzzer berbunyi saat jarak 18 cm (< 25 cm)', sawBeep, true);
  }

  // 29. game-pong-oled
  {
    const sim = setupMission('game-pong-oled');
    sim.stepMs(150);
    const frame1 = Buffer.from(sim.rt.board.oled.buf);
    sim.propsMap.joystick.y = 1;
    sim.stepMs(200);
    const changed = sim.rt.board.oled.buf.some((v, i) => v !== frame1[i]);
    check('game-pong-oled: OLED aktif', sim.rt.board.oled.on, true);
    check('game-pong-oled: animasi bola & pemukul memperbarui frame OLED', changed, true);
  }

  // 30. penghitung-pengunjung
  {
    const sim = setupMission('penghitung-pengunjung');
    sim.stepMs(80);
    check('penghitung-pengunjung: awal jumlah 0, relay OFF', sim.out.relay?.on, 0);
    sim.propsMap.masuk.pressed = true;
    sim.stepMs(100);
    sim.propsMap.masuk.pressed = false;
    sim.stepMs(80);
    check('penghitung-pengunjung: 1 orang masuk -> relay ON & lampu menyala', sim.out.relay?.on === 1 && (sim.out.lampu?.b ?? 0) > 0.8, true);
    sim.propsMap.keluar.pressed = true;
    sim.stepMs(100);
    sim.propsMap.keluar.pressed = false;
    sim.stepMs(80);
    check('penghitung-pengunjung: 1 orang keluar -> jumlah 0, relay OFF', sim.out.relay?.on === 0 && (sim.out.lampu?.b ?? 0) < 0.1, true);
  }
}

// ───────── Regresi mesin simulasi (perbaikan tinjauan) ─────────

// helper: rangkaian nyata (Circuit) + sketsa
function runCircuit(
  parts: { id: string; type: any; props?: Record<string, any> }[],
  wires: { a: string; b: string }[],
  src: string,
  ms: number,
  kind: BoardKind = 'uno',
) {
  let out = '';
  const warns: string[] = [];
  const rt = new Runtime({ digitalIn: () => 0, analogIn: () => 0, pulse: () => 0, dht: () => null }, (s) => { out += s; }, (w) => warns.push(w));
  rt.reset(kind);
  const props: Record<string, Record<string, any>> = {};
  for (const p of parts) props[p.id] = { ...(p.props ?? {}) };
  const circ = new Circuit(rt.board, (id) => props[id] ?? {}, () => ({ light: 0.5 }));
  circ.rebuild(parts.map((p) => ({ id: p.id, type: p.type, props: props[p.id] })), wires);
  circ.powered = true;
  rt.io = circ;
  const host = makeHost(rt);
  const it = new Interp(compile(src, host), host);
  const gen = it.main();
  const step = (dur: number) => {
    const end = it.clock + dur * 1000;
    let target = it.clock;
    while (target < end) {
      const t0 = target;
      target += 16000;
      it.deadline = target;
      let guard = 0;
      while (it.clock < target) {
        it.budget = 5000;
        if (gen.next().done) break;
        if (++guard > 1e5) throw new Error('macet');
      }
      rt.board.frame(t0, target);
    }
  };
  step(ms);
  return { rt, circ, warns, step, getOut: () => out };
}
const lines = (r: { out: string }) => r.out.split('\n').filter((l) => l !== '');

// R1. lebar int bergantung papan
{
  const src = `void setup() { Serial.begin(9600);
    int x = 40000; Serial.println(x);
    unsigned int u = 0; u--; Serial.println(u);
    Serial.println(sizeof(int));
    int big = 2147483647; big++; Serial.println(big);
  } void loop() {}`;
  check('R1 Uno: int 16-bit', lines(run(src, 50)), ['-25536', '65535', '2', '0']);
  check('R1 ESP32: int 32-bit', lines(run(src, 50, {}, '', 'esp32')), ['40000', '4294967295', '4', '-2147483648']);
}

// R2. konversi aritmetika C (hasil antara dipotong ke lebar int)
{
  const src = `void setup() { Serial.begin(9600);
    long ms = 60 * 1000; Serial.println(ms);
    int a = 300; long b = a * 300; Serial.println(b);
    Serial.println(60000L * 1);
    long c = 1000L * 1000; Serial.println(c);
    unsigned long h = 123456789UL; h = h * 1103515245UL + 12345; Serial.println(h);
    long d = (long)a * 300; Serial.println(d);
    int e = 32767; e = e + 1; Serial.println(e);
    Serial.println(40000);
    Serial.println(-32768 / -1);
  } void loop() {}`;
  check('R2 Uno: aritmetika int 16-bit', lines(run(src, 50)),
    ['-5536', '24464', '60000', '1000000', '231794730', '90000', '-32768', '40000', '32768']);
  check('R2 ESP32: aritmetika int 32-bit', lines(run(src, 50, {}, '', 'esp32')),
    ['60000', '90000', '60000', '1000000', '231794730', '90000', '32768', '40000', '32768']);
}

// R3. semantik unsigned
{
  const src = `void setup() { Serial.begin(9600);
    unsigned long y = 0x80000000UL;
    Serial.println((y & 0x80000000UL) == 0x80000000UL);
    unsigned int a = 5;
    Serial.println(a - 10 > 0);
    Serial.println(a - 10);
    unsigned long z = 0xF0000000UL; Serial.println(z >> 28);
    int s = -16; Serial.println(s >> 2);
    Serial.println(-1 < 0u);
    Serial.println(~0u);
    unsigned long t0 = 4294967000UL; unsigned long t1 = 200; Serial.println(t1 - t0);
  } void loop() {}`;
  check('R3 Uno: unsigned', lines(run(src, 50)), ['1', '1', '65531', '15', '-4', '0', '65535', '496']);
  check('R3 ESP32: unsigned', lines(run(src, 50, {}, '', 'esp32')), ['1', '1', '4294967291', '15', '-4', '0', '4294967295', '496']);
}

// R4. LCD & OLED print sesuai tipe
{
  const r = run(
    `#include <LiquidCrystal_I2C.h>
     LiquidCrystal_I2C lcd(0x27, 16, 2);
     void setup() { lcd.init();
       char k = 'A'; float t = 25.0;
       lcd.setCursor(0, 0); lcd.print(k); lcd.print(' '); lcd.print(t);
       lcd.setCursor(0, 1); lcd.print(3.14159, 3); lcd.print(' '); lcd.print(255, HEX);
     } void loop() {}`,
    50,
  );
  check('R4 LCD char/float/digits/HEX', r.rt.board.lcd.rows, ['A 25.00         ', '3.142 FF        ']);
  const oled = (body: string) => run(
    `#include <Adafruit_SSD1306.h>
     Adafruit_SSD1306 d(128, 64, &Wire, -1);
     void setup() { d.begin(SSD1306_SWITCHCAPVCC, 0x3C); d.clearDisplay(); d.setCursor(0, 0); ${body} d.display(); } void loop() {}`,
    50, {}, '', 'esp32',
  ).rt.board.oled.buf.join('');
  check('R4 OLED print(char) == print("A")', oled(`char k = 'A'; d.print(k);`), oled(`d.print("A");`));
  check('R4 OLED print(float) == "25.00"', oled(`float t = 25.0; d.println(t);`), oled(`d.println("25.00");`));
  check('R4 OLED print(255, HEX) == "FF"', oled(`d.print(255, HEX);`), oled(`d.print("FF");`));
}

// R5. larik char berakhiran NUL
{
  const r = run(
    `char buf[10]; char s[] = "abc"; char t[8] = "hi";
     int n = 0;
     void setup() { Serial.begin(9600);
       buf[0] = 'H'; buf[1] = 'i'; buf[2] = 0; Serial.println(buf);
       Serial.println(sizeof(buf)); Serial.println(sizeof(s));
       s[1] = 'X'; Serial.println(s);
       t[2] = '!'; Serial.println(t);
       String w = String(buf) + "/" + t; Serial.println(w);
     }
     void loop() {
       while (Serial.available() > 0 && n < 9) { buf[n++] = Serial.read(); buf[n] = '\\0'; }
       if (n >= 3) { Serial.println(buf); n = 0; while (true) { delay(1000); } }
     }`,
    200, {}, 'xyz',
  );
  check('R5 char buf[N] berakhiran NUL', lines(r), ['Hi', '10', '4', 'aXc', 'hi!', 'Hi/hi!', 'xyz']);
  expectError('R5 tulis di luar larik char', 'char b[4];\nvoid setup() {\n  b[4] = 1;\n}\nvoid loop() {}', /di luar batas/, 3);
  expectError('R5 teks tidak muat di larik char', 'char b[3] = "abc";\nvoid setup() {}\nvoid loop() {}', /tidak|hanya/);
}

// R6. pin analog ESP32 + peringatan ADC2/WiFi
{
  const r = run(
    `#include <WiFi.h>
     void setup() { Serial.begin(115200);
       Serial.println(A0); Serial.println(A3); Serial.println(A4); Serial.println(A5); Serial.println(A6); Serial.println(A7);
       analogRead(4);
       WiFi.begin("Lab", "rahasia");
       while (WiFi.status() != WL_CONNECTED) delay(100);
       analogRead(A0); analogRead(4); analogRead(4);
     } void loop() {}`,
    1600, {}, '', 'esp32',
  );
  check('R6 ESP32 A0/A3/A4/A5/A6/A7 = GPIO36/39/32/33/34/35', lines(r), ['36', '39', '32', '33', '34', '35']);
  const adc2 = r.warns.filter((w) => /ADC2/.test(w) && /WiFi/.test(w));
  check('R6 ESP32 analogRead ADC2 saat WiFi aktif → 1 peringatan', adc2.length, 1);
  expectError('R6 ESP32 A1 tidak ada', 'void setup() { analogRead(A1); }\nvoid loop() {}', /A1 tidak tersedia di ESP32/, 1, 'esp32');
  check('R6 Uno A0 tetap 14', lines(run('void setup() { Serial.begin(9600); Serial.println(A0); } void loop() {}', 20)), ['14']);
}

// R7. bawaan yang bisa membekukan tab dibatasi
{
  const t0 = Date.now();
  const r = run(
    `#include <Adafruit_SSD1306.h>
     Adafruit_SSD1306 d(128, 64, &Wire, -1);
     void setup() { d.begin(SSD1306_SWITCHCAPVCC, 0x3C);
       d.fillRect(0, 0, 30000, 30000, 1);
       d.drawCircle(64, 32, 1e8, 1); d.fillCircle(64, 32, 30000, 1);
       d.drawLine(-30000, -30000, 30000, 30000, 1); d.drawLine(1e9, 0, -1e9, 63, 1);
       d.drawRect(-20000, -20000, 30000, 30000, 1);
       d.display(); } void loop() {}`,
    50,
  );
  check('R7 OLED bentuk raksasa selesai cepat', Date.now() - t0 < 1500, true);
  check('R7 OLED fillRect raksasa memenuhi layar', r.rt.board.oled.buf.every((v) => v === 1), true);
  expectError('R7 array raksasa ditolak', 'int a[200][200];\nvoid setup() {}\nvoid loop() {}', /terlalu besar/, 1);
  expectError('R7 larik char raksasa ditolak', 'char b[100000];\nvoid setup() {}\nvoid loop() {}', /terlalu besar/, 1);
  const ram = run('int a[2000];\nvoid setup() {}\nvoid loop() {}', 20);
  check('R7 Uno: array > 2 KB RAM diperingatkan', ram.warns.some((w) => /RAM Arduino Uno/.test(w)), true);
  const g = run(
    `void setup() { Serial.begin(9600); String s = "x"; for (int i = 0; i < 20; i++) s += s; Serial.println(s.length());
       String c = "y"; for (int i = 0; i < 20; i++) c.concat(c); Serial.println(c.length()); } void loop() {}`,
    50,
  );
  check('R7 String dibatasi 8192 karakter', lines(g), ['8192', '8192']);
  check('R7 String terlalu panjang diperingatkan sekali', g.warns.filter((w) => /String terlalu panjang/.test(w)).length, 1);
}

// R8. korsleting saat berjalan (pin OUTPUT vs rel / pin lain)
{
  const sim = runCircuit(
    [{ id: 'uno', type: 'uno' }],
    [{ a: 'uno.D13', b: 'uno.GND' }, { a: 'uno.D2', b: 'uno.D3' }, { a: 'uno.D7', b: 'uno.5V' }],
    `void setup() { pinMode(13, OUTPUT); pinMode(2, OUTPUT); pinMode(3, OUTPUT); pinMode(7, INPUT); }
     void loop() { digitalWrite(13, HIGH); digitalWrite(2, HIGH); delay(100); digitalWrite(13, LOW); digitalWrite(2, LOW); delay(100); }`,
    450,
  );
  const gnd = sim.warns.filter((w) => /Korsleting/.test(w) && /13/.test(w) && /GND/.test(w));
  check('R8 pin OUTPUT HIGH ke GND diperingatkan (sekali per kejadian)', gnd.length >= 2 && gnd.length <= 3, true);
  check('R8 dua pin OUTPUT beda level diperingatkan', sim.warns.some((w) => /Korsleting/.test(w) && /D2|2 dan 3/.test(w)), true);
  check('R8 pin INPUT di 5V tidak diperingatkan', sim.warns.some((w) => /\b7\b/.test(w)), false);
  const p1 = JSON.stringify(sim.circ.check());
  const p2 = JSON.stringify(sim.circ.check());
  check('R8 check() idempoten', p1, p2);
  check('R8 contention() murni & berulang sama', JSON.stringify(sim.circ.contention()), JSON.stringify(sim.circ.contention()));
  const before = sim.warns.length;
  check('R8 checkShorts() tidak mengulang kondisi aktif', (sim.rt.checkShorts(), sim.rt.checkShorts(), sim.warns.length), before);
}

// R9. konversi String pada parameter & nilai balik fungsi
{
  const r = run(
    `void show(String s) { Serial.println(s); }
     String f() { return 2.5; }
     String g(char c) { return c; }
     void setup() { Serial.begin(9600); show('A'); show(3.14159); show(42); Serial.println(f()); Serial.println(g('Z')); }
     void loop() {}`,
    50,
  );
  check('R9 String param/return sesuai tipe', lines(r), ['A', '3.14', '42', '2.50', 'Z']);
  expectError('R9 teks ke parameter int', 'void g(int x) {}\nvoid setup() {\n  g("abc");\n}\nvoid loop() {}', /harus berupa angka/, 3);
  expectError('R9 fungsi int mengembalikan teks', 'int g() {\n  return "abc";\n}\nvoid setup() {}\nvoid loop() {}', /tidak bisa mengembalikan teks/, 2);
}

// R10. "teks" + angka = aritmetika pointer → peringatan
{
  const r = run('void setup() { Serial.begin(9600); int n = 5; Serial.println("abc" + n); Serial.println(String("abc") + n); } void loop() {}', 20);
  check('R10 peringatan aritmetika pointer', r.warns.filter((w) => /aritmetika pointer/.test(w) && /baris 1/.test(w)).length, 1);
  check('R10 perilaku penggabungan tetap', lines(r), ['abc5', 'abc5']);
  const hits: string[] = [];
  for (const m of MISSIONS) {
    const kind: BoardKind = m.parts.some((p) => p.type === 'esp32') ? 'esp32' : 'uno';
    const rt = new Runtime({ digitalIn: () => 0, analogIn: () => 0, pulse: () => 0, dht: () => null }, () => {}, () => {});
    rt.reset(kind);
    const prog = compile(m.code, makeHost(rt));
    if (prog.warnings.length) hits.push(`${m.id}: ${prog.warnings.join(' | ')}`);
  }
  check('R10 semua misi bawaan tanpa peringatan kompilasi', hits, []);
}

// R11. praprosesor & literal
{
  const src = `#define LED 13
    #if defined(ESP32) && ARDUINO >= 10800
    #define PAPAN "esp32"
    #elif defined(__AVR__) || defined(ARDUINO_AVR_UNO)
    #define PAPAN "uno"
    #else
    #define PAPAN "lain"
    #endif
    #ifndef LED
    #error LED harus didefinisikan
    #endif
    #ifdef TIDAK_ADA
    int x = ;  // bagian mati, tidak dikompilasi
    #if 1
    #error tidak boleh
    #endif
    #endif
    #if 0
    #elif (LED * 2 == 26) && !defined(TIDAK_ADA)
    #define OK 1
    #endif
    void setup() { Serial.begin(9600); Serial.println(PAPAN); Serial.println(OK);
      Serial.println(010); Serial.println('\\101'); Serial.println("\\101\\x42"); char c = '\\x41'; Serial.println(c);
      Serial.println(ARDUINO); }
    void loop() {}`;
  check('R11 Uno: #if/#elif/#ifdef + oktal', lines(run(src, 20)), ['uno', '1', '8', 'A', 'AB', 'A', '10819']);
  check('R11 ESP32: makro papan', lines(run(src, 20, {}, '', 'esp32')), ['esp32', '1', '8', 'A', 'AB', 'A', '10819']);
  expectError('R11 #if tanpa #endif', '#ifdef X\nvoid setup() {}\nvoid loop() {}', /#endif/, 1);
  expectError('R11 #error aktif', '#ifndef ESP32\n#error butuh ESP32\n#endif\nvoid setup() {}\nvoid loop() {}', /butuh ESP32/, 2);
  expectError('R11 oktal tidak valid', 'void setup() { int x = 09; }\nvoid loop() {}', /oktal/, 1);
}

// R12. Servo.write(µs), lastIndexOf(.., from), pulseIn(level)
{
  const sv = (v: string) => Math.round(run(`#include <Servo.h>\nServo s; void setup() { s.attach(9); s.write(${v}); } void loop() {}`, 20).rt.board.servoUs[9]);
  check('R12 Servo.write(1500) = µs', sv('1500'), 1500);
  check('R12 Servo.write(90) = sudut', sv('90'), 1472);
  check('R12 Servo.write(300) dibatasi 180°', sv('300'), 2400);
  const r = run(
    `void setup() { Serial.begin(9600); String s = "banana";
       Serial.println(s.lastIndexOf('a')); Serial.println(s.lastIndexOf('a', 4)); Serial.println(s.lastIndexOf('a', 2));
       Serial.println(s.lastIndexOf("an")); Serial.println(s.lastIndexOf("an", 2)); Serial.println(s.lastIndexOf('a', 9));
       Serial.println(s.indexOf('a', 2)); } void loop() {}`,
    20,
  );
  check('R12 lastIndexOf dengan from', lines(r), ['5', '3', '1', '3', '1', '-1', '3']);
  const parts = [{ id: 'uno', type: 'uno' }, { id: 'sonar', type: 'ultrasonic', props: { distance: 20 } }];
  const wires = [
    { a: 'uno.5V', b: 'sonar.VCC' }, { a: 'uno.GND', b: 'sonar.GND' },
    { a: 'uno.D9', b: 'sonar.TRIG' }, { a: 'uno.D10', b: 'sonar.ECHO' },
  ];
  const sketch = (lvl: string) => `void setup() { Serial.begin(9600); pinMode(9, OUTPUT); pinMode(10, INPUT);
      digitalWrite(9, HIGH); delayMicroseconds(10); digitalWrite(9, LOW);
      long d = pulseIn(10, ${lvl}, 30000); Serial.println(d > 0 ? "ada" : "nol"); } void loop() {}`;
  check('R12 pulseIn(HIGH) mengukur gema', runCircuit(parts, wires, sketch('HIGH'), 100).getOut(), 'ada\n');
  check('R12 pulseIn(LOW) tidak mengukur pulsa HIGH', runCircuit(parts, wires, sketch('LOW'), 100).getOut(), 'nol\n');
}

console.log(`\n${pass} lulus, ${fail} gagal`);
process.exit(fail ? 1 : 0);

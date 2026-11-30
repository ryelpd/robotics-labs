// Uji mesin IoT ESP32 (WebServer, PubSubClient, ArduinoJson, callback fungsi):  npx tsx scripts/iot-engine-test.ts
import { createSimulation, type SimulationSession } from '../src/core';
import type { HttpResponse, NetSim } from '../src/sim/net';

let pass = 0;
let fail = 0;
function check(name: string, got: unknown, want: unknown) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (ok) pass++;
  else fail++;
  console.log(`${ok ? '  ok ' : 'GAGAL'} ${name}${ok ? '' : `\n      dapat: ${JSON.stringify(got)}\n      harap: ${JSON.stringify(want)}`}`);
}

const net = (s: SimulationSession) => (s.rt as unknown as { net: NetSim }).net;
const tick = () => new Promise<void>((r) => setTimeout(r, 0));

interface Booted {
  s: SimulationSession;
  out: () => string;
  warns: string[];
}

function boot(code: string, kind: 'esp32' | 'uno' = 'esp32', parts: any[] = []): Booted {
  let serial = '';
  const warns: string[] = [];
  const s = createSimulation({
    parts: [{ id: 'mcu', type: kind, x: 0, z: 0 }, ...parts],
    wires: [],
    code,
    seed: 3,
    onSerial: (c) => { serial += c; },
    onWarn: (w) => warns.push(w),
  });
  const r = s.start();
  if (!r.ok) throw new Error(`gagal mulai: ${JSON.stringify(r)}`);
  return { s, out: () => serial, warns };
}

/** galat kompilasi (pesan) atau null */
function compileError(code: string, kind: 'esp32' | 'uno' = 'esp32'): { line: number; msg: string } | null {
  const s = createSimulation({ parts: [{ id: 'mcu', type: kind, x: 0, z: 0 }], wires: [], code });
  const r = s.start();
  return r.ok ? null : r.error ?? { line: 0, msg: JSON.stringify(r) };
}

async function runUntil(s: SimulationSession, cond: () => boolean, maxMs: number): Promise<boolean> {
  for (let t = 0; t < maxMs; t += 20) {
    if (cond()) return true;
    s.step(0.02);
    if (t % 200 === 0) await tick();
  }
  return cond();
}

async function http(s: SimulationSession, method: 'GET' | 'POST', url: string, body = '', maxMs = 3000): Promise<HttpResponse | null> {
  let res: HttpResponse | null = null;
  const { done } = net(s).request(method, url, body);
  done.then((r) => { res = r; });
  for (let t = 0; t < maxMs && !res; t += 20) {
    s.step(0.02);
    await tick();
  }
  return res;
}

const WIFI = `
  WiFi.begin("Lab", "rahasia");
  while (WiFi.status() != WL_CONNECTED) delay(100);`;

async function main() {
  // ── A. WebServer ──
  {
    const b = boot(`#include <WiFi.h>
#include <WebServer.h>
WebServer server(80);
int hit = 0;
void handleRoot() { server.send(200, "text/plain", "halo"); }
void handleOn() {
  hit++;
  digitalWrite(2, server.arg("x") == "1" ? HIGH : LOW);
  String s = "x=" + server.arg("x") + " n=" + String(server.args()) + " ada=" + String(server.hasArg("y"));
  s += " uri=" + server.uri();
  server.send(200, "text/plain", s);
}
void handleSlow() { delay(300); server.send(200, "text/plain", "lambat"); }
void handleLupa() { hit++; }
void handlePost() { server.send(201, "application/json", server.arg("plain")); }
void handle404() { server.send(404, "text/plain", "hilang: " + server.uri()); }
void setup() {
  Serial.begin(115200);
  pinMode(2, OUTPUT);${WIFI}
  server.on("/", handleRoot);
  server.on("/on", handleOn);
  server.on("/slow", handleSlow);
  server.on("/lupa", handleLupa);
  server.on("/data", HTTP_POST, handlePost);
  server.onNotFound(handle404);
  server.begin();
}
void loop() { server.handleClient(); }`);
    const s = b.s;
    const n = net(s);
    check('WebServer: belum begin → 503', (await n.request('GET', '/').done).status, 503);
    check('WebServer: aktif setelah WiFi', await runUntil(s, () => n.server.listening, 4000), true);
    check('WebServer: rute terdaftar', [...n.server.routes].sort(), ['/', '/data', '/lupa', '/on', '/slow']);
    const r1 = await http(s, 'GET', '/');
    check('WebServer: GET / → 200 halo', [r1?.status, r1?.body, r1?.contentType], [200, 'halo', 'text/plain']);
    const r2 = await http(s, 'GET', '/on?x=1&z=2');
    check('WebServer: arg/args/hasArg/uri', r2?.body, 'x=1 n=2 ada=0 uri=/on');
    s.runFor(60);
    check('WebServer: handler mengubah pin', (s.rt.board.out[2]), 1);
    const r3 = await http(s, 'GET', '/slow');
    check('WebServer: handler dengan delay() tetap menjawab', [r3?.status, r3?.body], [200, 'lambat']);
    const r4 = await http(s, 'GET', '/lupa');
    check('WebServer: handler tanpa send → 500', [r4?.status, r4?.body], [500, 'Handler tidak memanggil server.send()']);
    check('WebServer: peringatan handler tanpa send', b.warns.some((w) => /tanpa server\.send\(\)/.test(w)), true);
    const r5 = await http(s, 'GET', '/tidak/ada');
    check('WebServer: onNotFound', [r5?.status, r5?.body], [404, 'hilang: /tidak/ada']);
    const r6 = await http(s, 'POST', '/data', '{"a":1}');
    check('WebServer: POST + arg("plain")', [r6?.status, r6?.body, r6?.contentType], [201, '{"a":1}', 'application/json']);
    const r7 = await http(s, 'GET', '/data');
    check('WebServer: metode salah → onNotFound', r7?.status, 404);
    check('WebServer: jumlah dilayani', n.server.served, 7);
  }
  {
    // 404 bawaan tanpa onNotFound
    const b = boot(`#include <WiFi.h>
#include <WebServer.h>
WebServer server(80);
void root() { server.send(200, "text/html", "<b>ok</b>"); }
void setup() {${WIFI}
  server.on("/", root); server.begin(); }
void loop() { server.handleClient(); }`);
    await runUntil(b.s, () => net(b.s).server.listening, 4000);
    const r = await http(b.s, 'GET', '/x');
    check('WebServer: 404 bawaan', [r?.status, r?.body], [404, 'Not found: /x']);
  }
  {
    const e = compileError(`#include <WiFi.h>
#include <WebServer.h>
WebServer server(80);
void h(int x) { }
void setup() { server.on("/", h); }
void loop() {}`);
    check('WebServer: handler salah bentuk → galat kompilasi', [e?.line, /void h\(\)/.test(e?.msg ?? '')], [5, true]);
    const e2 = compileError(`#include <WiFi.h>
#include <WebServer.h>
WebServer server(80);
void setup() { server.on("/", 5); }
void loop() {}`);
    check('WebServer: handler bukan fungsi → galat', /harus nama fungsi/.test(e2?.msg ?? ''), true);
    const e3 = compileError(`#include <WiFi.h>
#include <WebServer.h>
WebServer server(80);
void setup() { server.on("/", [](){ server.send(200); }); }
void loop() {}`);
    check('WebServer: lambda → galat yang jelas', /lambda/.test(e3?.msg ?? ''), true);
  }

  // ── B. PubSubClient ──
  {
    const b = boot(`#include <WiFi.h>
#include <PubSubClient.h>
WiFiClient espClient;
PubSubClient client(espClient);
int pesan = 0;
void callback(char* topic, byte* payload, unsigned int length) {
  String msg;
  for (unsigned int i = 0; i < length; i++) msg += (char)payload[i];
  pesan++;
  if (strcmp(topic, "rumah/lampu") == 0) digitalWrite(2, payload[0] == '1' ? HIGH : LOW);
  if (String(topic).startsWith("sensor/")) {
    delay(50);
    Serial.println("[" + String(topic) + "] " + msg + " len=" + String(strlen(topic)));
  }
  payload[length] = '\\0';
  String salin = String((char*)payload);
  if (salin != msg) Serial.println("salah");
}
void setup() {
  Serial.begin(115200);
  pinMode(2, OUTPUT);
  client.setServer("broker.lab", 1883);
  client.setCallback(callback);
  Serial.println(client.connect("dini") ? "awal-ok" : "awal-gagal");
  Serial.println(client.state());${WIFI}
  while (!client.connect("esp-uji", "user", "pw")) delay(500);
  client.subscribe("rumah/lampu");
  client.subscribe("sensor/+/suhu");
  client.publish("perangkat/status", "online");
  client.publish("perangkat/retain", "x", true);
  Serial.println(client.state());
}
void loop() { client.loop(); }`);
    const s = b.s;
    const n = net(s);
    check('MQTT: tersambung', await runUntil(s, () => n.mqtt.connected && n.topics.has('perangkat/retain'), 5000), true);
    check('MQTT: connect sebelum WiFi gagal (-2) + peringatan', [b.out().startsWith('awal-gagal\n-2\n'), b.warns.some((w) => /WiFi belum tersambung/.test(w))], [true, true]);
    check('MQTT: clientId & langganan', [n.mqtt.clientId, n.mqtt.subs], ['esp-uji', ['rumah/lampu', 'sensor/+/suhu']]);
    check('MQTT: publish dari papan', [n.topics.get('perangkat/status')?.payload, n.topics.get('perangkat/status')?.fromDevice], ['online', true]);
    n.publish('rumah/lampu', '1');
    s.runFor(100);
    check('MQTT: callback menyalakan pin', s.rt.board.out[2], 1);
    n.publish('rumah/lampu', '0');
    s.runFor(100);
    check('MQTT: callback mematikan pin', s.rt.board.out[2], 0);
    n.publish('sensor/dapur/suhu', '27.5');
    n.publish('sensor/dapur/lembap', '60');
    s.runFor(200);
    check('MQTT: wildcard + callback dengan delay()', b.out().includes('[sensor/dapur/suhu] 27.5 len=17\n'), true);
    check('MQTT: topik tak dilanggan tidak dikirim', b.out().includes('lembap'), false);
    check('MQTT: payload[length] = NUL & String((char*)payload)', b.out().includes('salah'), false);
    check('MQTT: tanpa galat runtime', b.warns.filter((w) => /Baris/.test(w)), []);
  }
  {
    const e = compileError(`#include <WiFi.h>
#include <PubSubClient.h>
WiFiClient c;
PubSubClient client(c);
void cb(String t) {}
void setup() { client.setCallback(cb); }
void loop() {}`);
    check('MQTT: callback salah bentuk → galat', /char\* topic, byte\* payload, unsigned int length/.test(e?.msg ?? ''), true);
    const b = boot(`#include <WiFi.h>
#include <PubSubClient.h>
WiFiClient c;
PubSubClient client(c);
void setup() { Serial.begin(9600); client.setServer("b", 1883); Serial.println(client.publish("a", "b")); }
void loop() {}`);
    b.s.runFor(50);
    check('MQTT: publish tanpa koneksi → false + peringatan', [b.out(), b.warns.some((w) => /belum tersambung ke broker/.test(w))], ['0\n', true]);
  }

  // ── C. ArduinoJson (Uno & ESP32) ──
  const JSON_SKETCH = `#include <ArduinoJson.h>
void setup() {
  Serial.begin(9600);
  JsonDocument doc;
  doc["suhu"] = 29.5;
  doc["bulat"] = 30.0;
  doc["n"] = 7;
  doc["ok"] = true;
  doc["nama"] = "ESP";
  String kota = "Bandung";
  doc["kota"] = kota;
  doc["sensor"]["id"] = 3;
  JsonArray arr = doc["list"].to<JsonArray>();
  arr.add(1); arr.add(2.25); arr.add("tiga");
  JsonObject o = doc["obj"].to<JsonObject>();
  o["k"] = 'A';
  doc["nested"][0] = 5;
  String out;
  serializeJson(doc, out);
  Serial.println(out);
  Serial.println(measureJson(doc) == out.length());
  float t = doc["suhu"];
  int n = doc["n"];
  bool b = doc["ok"];
  const char* s = doc["nama"];
  String s2 = doc["kota"].as<String>();
  Serial.println(t, 1); Serial.println(n + 1); Serial.println(b); Serial.println(s); Serial.println(s2);
  Serial.println(doc["list"][1].as<float>(), 2);
  Serial.println(doc["list"].size());
  Serial.println(doc["sensor"]["id"].as<int>() * 2);
  Serial.println(doc["suhu"].is<float>()); Serial.println(doc["suhu"].is<int>()); Serial.println(doc["nama"].is<const char*>());
  Serial.println(doc["hilang"] | 42); Serial.println(doc["suhu"] | 0); Serial.println(doc["suhu"] | 1.5);
  String d = doc["hilang"] | "bawaan"; Serial.println(d);
  Serial.println(doc.containsKey("n")); Serial.println(doc.containsKey("x")); Serial.println(doc["x"].isNull());
  if (doc["ok"]) Serial.println("ok-benar");
  if (doc["n"] > 5) Serial.println("n>5");
  if (doc["nama"] == "ESP") Serial.println("nama-sama");
  serializeJson(doc["sensor"], Serial); Serial.println();
  StaticJsonDocument<128> d2;
  d2["a"] = 1;
  d2["b"] = doc["list"];
  serializeJsonPretty(d2, Serial); Serial.println();
  DeserializationError err = deserializeJson(d2, "{\\"x\\": [1, 2, {\\"y\\": \\"z\\"}], 'q': null}");
  Serial.println(err.c_str());
  if (!err) Serial.println(d2["x"][2]["y"].as<String>());
  Serial.println(d2["q"].isNull());
  err = deserializeJson(d2, "{\\"x\\": ");
  Serial.println(err.c_str()); Serial.println(err ? "gagal" : "aman");
  err = deserializeJson(d2, "");
  Serial.println(err.c_str());
  err = deserializeJson(d2, "[1,}");
  Serial.println(err.c_str());
  Serial.println(err == DeserializationError::InvalidInput);
  Serial.println(err.code() == DeserializationError::Ok);
  char buf[16];
  DynamicJsonDocument d3(256);
  d3["v"] = 12;
  serializeJson(d3, buf, sizeof(buf));
  Serial.println(buf);
  doc.clear();
  Serial.println(doc.size());
  serializeJson(doc, Serial); Serial.println();
}
void loop() {}`;
  const JSON_WANT = [
    '{"suhu":29.5,"bulat":30,"n":7,"ok":true,"nama":"ESP","kota":"Bandung","sensor":{"id":3},"list":[1,2.25,"tiga"],"obj":{"k":65},"nested":[5]}',
    '1', '29.5', '8', '1', 'ESP', 'Bandung', '2.25', '3', '6', '1', '0', '1', '42', '0', '29.50', 'bawaan', '1', '0', '1',
    'ok-benar', 'n>5', 'nama-sama', '{"id":3}',
    '{\r', '  "a": 1,\r', '  "b": [\r', '    1,\r', '    2.25,\r', '    "tiga"\r', '  ]\r', '}',
    'Ok', 'z', '1', 'IncompleteInput', 'gagal', 'EmptyInput', 'InvalidInput', '1', '0', '{"v":12}', '0', 'null',
  ];
  for (const kind of ['uno', 'esp32'] as const) {
    const b = boot(JSON_SKETCH, kind);
    b.s.runFor(100);
    check(`ArduinoJson (${kind}): bangun/serialisasi/baca/urai`, b.out().split('\n').slice(0, -1), JSON_WANT);
    check(`ArduinoJson (${kind}): tanpa peringatan`, b.warns, []);
  }
  {
    const e = compileError(`#include <ArduinoJson.h>
JsonDocument doc;
void setup() { doc["a"] += 1; }
void loop() {}`);
    check('ArduinoJson: += pada nilai JSON → galat jelas', /belum didukung pada nilai JSON/.test(e?.msg ?? ''), true);
    const e2 = compileError('JsonDocument doc;\nvoid setup() {}\nvoid loop() {}');
    check('ArduinoJson: tanpa #include → galat', /ArduinoJson\.h/.test(e2?.msg ?? ''), true);
  }

  // ── D. String C & snprintf ──
  for (const kind of ['uno', 'esp32'] as const) {
    const b = boot(`void setup() {
  Serial.begin(9600);
  char buf[20];
  snprintf(buf, sizeof(buf), "T=%d|%5s|%03d|%x", 42, "ab", 7, 255);
  Serial.println(buf);
  char f[10];
  dtostrf(3.14159, 6, 2, f);
  Serial.println(f);
  Serial.println(strlen(buf));
  Serial.println(strcmp("abc", "abd") < 0);
  Serial.println(strncmp("abcdef", "abcxyz", 3));
  Serial.println(atoi("123x") + 1);
  Serial.println(atof("2.5") * 2, 1);
  snprintf(buf, sizeof(buf), "%.1f", 2.5);
  Serial.println(buf);
}
void loop() {}`, kind);
    b.s.runFor(50);
    const want = ['T=42|   ab|007|ff', '  3.14', '17', '1', '0', '124', '5.0', kind === 'esp32' ? '2.5' : '?'];
    check(`String C & snprintf (${kind})`, b.out().split('\n').slice(0, -1), want);
    check(`snprintf %f di ${kind}: peringatan hanya di Uno`, b.warns.some((w) => /tidak mendukung %f/.test(w)), kind === 'uno');
  }

  // ── E. jaringan butuh ESP32 ──
  {
    const e = createSimulation({
      parts: [{ id: 'mcu', type: 'uno', x: 0, z: 0 }], wires: [],
      code: '#include <WebServer.h>\nWebServer server(80);\nvoid setup() {}\nvoid loop() {}',
    });
    const warns: string[] = [];
    const r = e.start();
    e.runFor(30);
    const snapW = e.snapshot().warnings;
    warns.push(...snapW);
    check('WebServer di Uno → galat runtime yang jelas', r.ok && warns.some((w) => /hanya tersedia pada papan ESP32/.test(w)), true);
  }

  console.log(`\n${pass} lulus, ${fail} gagal`);
  process.exit(fail ? 1 : 0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});

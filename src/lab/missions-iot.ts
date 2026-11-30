// Misi 47–49: ESP32 IoT sungguhan — web server, MQTT, dan JSON (ArduinoJson).
import type { Mission } from './missions';

export const MISSIONS_IOT: Mission[] = [
  {
    id: 'saklar-web-esp32',
    no: '47',
    level: 'Menengah',
    minutes: 10,
    title: 'Saklar lampu lewat web',
    tagline: 'ESP32 menjadi web server: buka halamannya di ponsel lalu nyalakan lampu rumah.',
    intro:
      'ESP32 bisa menyajikan halaman web sendiri. Setelah tersambung ke WiFi rumah, ponsel yang berada di jaringan yang sama membuka alamat IP ESP32 dan langsung mendapat tombol untuk menyalakan lampu teras dan lampu kamar — tanpa aplikasi tambahan.',
    parts: [
      { id: 'esp32', type: 'esp32', x: -70, z: -10 },
      { id: 'teras', type: 'led', x: 50, z: -34, props: { color: 'yellow' } },
      { id: 'kamar', type: 'led', x: 50, z: 14, props: { color: 'white' } },
    ],
    wires: [
      { a: 'esp32.D18', b: 'teras.SIG', note: 'GPIO18 menyalakan lampu teras.' },
      { a: 'esp32.GND', b: 'teras.GND', note: 'Ground lampu teras.' },
      { a: 'esp32.D19', b: 'kamar.SIG', note: 'GPIO19 menyalakan lampu kamar.' },
      { a: 'esp32.GND2', b: 'kamar.GND', note: 'Ground lampu kamar.' },
    ],
    code: `// Saklar lampu lewat web — ESP32 sebagai web server.
#include <WiFi.h>
#include <WebServer.h>

const char* SSID = "Rumah-WiFi";
const char* PASS = "rahasia123";
const int LAMPU_TERAS = 18;
const int LAMPU_KAMAR = 19;

WebServer server(80);
bool teras = false;
bool kamar = false;

String tombol(String nama, String alamat, bool nyala) {
  String warna = nyala ? "#ffc93c" : "#e5e7f1";
  return "<p><a href=\\"" + alamat + "?nyala=" + String(nyala ? 0 : 1) + "\\">"
       + "<button style=\\"background:" + warna + ";width:90%\\">" + nama + ": "
       + String(nyala ? "NYALA" : "MATI") + "</button></a></p>";
}

String halaman() {
  String h = "<html><body><h1>Rumah Pintar</h1>";
  h += "<p>Ketuk tombol untuk menyalakan atau mematikan lampu.</p>";
  h += tombol("Lampu teras", "/teras", teras);
  h += tombol("Lampu kamar", "/kamar", kamar);
  h += "<small>Dilayani ESP32 di " + WiFi.localIP().toString() + "</small>";
  h += "</body></html>";
  return h;
}

void handleRoot() {
  server.send(200, "text/html", halaman());
}

void handleTeras() {
  teras = server.arg("nyala") == "1";
  digitalWrite(LAMPU_TERAS, teras ? HIGH : LOW);
  Serial.println(teras ? "Lampu teras NYALA" : "Lampu teras MATI");
  server.send(200, "text/html", halaman());
}

void handleKamar() {
  kamar = server.arg("nyala") == "1";
  digitalWrite(LAMPU_KAMAR, kamar ? HIGH : LOW);
  Serial.println(kamar ? "Lampu kamar NYALA" : "Lampu kamar MATI");
  server.send(200, "text/html", halaman());
}

void setup() {
  Serial.begin(115200);
  pinMode(LAMPU_TERAS, OUTPUT);
  pinMode(LAMPU_KAMAR, OUTPUT);

  WiFi.begin(SSID, PASS);
  Serial.print("Menyambung WiFi");
  while (WiFi.status() != WL_CONNECTED) {
    delay(300);
    Serial.print(".");
  }
  Serial.println();
  Serial.print("Buka di ponsel: http://");
  Serial.println(WiFi.localIP());

  server.on("/", handleRoot);
  server.on("/teras", handleTeras);
  server.on("/kamar", handleKamar);
  server.begin();
}

void loop() {
  server.handleClient();   // layani ponsel yang membuka halaman
}
`,
    runHint: 'Klik tombol "Ponsel" di bilah atas → tab Browser. Halaman Rumah Pintar terbuka; ketuk tombol untuk menyalakan lampu.',
    tryIt: [
      'Tambahkan tombol "Semua mati" dengan rute baru /semua.',
      'Ganti warna tombol saat menyala agar mudah dilihat.',
      'Hapus server.handleClient() dari loop() — ponsel tidak mendapat jawaban (batas waktu).',
    ],
    learn: [
      'Web server menunggu permintaan HTTP; tiap alamat (rute) ditangani fungsi tersendiri lewat server.on().',
      'server.arg("nyala") membaca parameter dari alamat seperti /teras?nyala=1.',
      'loop() wajib sering memanggil server.handleClient(); delay panjang membuat halaman lambat terbuka.',
    ],
  },
  {
    id: 'dashboard-mqtt',
    no: '48',
    level: 'Lanjut',
    minutes: 12,
    title: 'Dashboard MQTT rumah',
    tagline: 'Kirim suhu & kelembapan ke broker MQTT, kendalikan kipas dari ponsel.',
    intro:
      'MQTT adalah bahasa obrolan perangkat IoT: perangkat menerbitkan (publish) data ke topik, aplikasi berlangganan (subscribe) topik yang diinginkan lewat sebuah broker. ESP32 menerbitkan suhu & kelembapan tiap 5 detik — juga dalam satu pesan JSON — dan berlangganan topik perintah untuk menyalakan kipas.',
    parts: [
      { id: 'esp32', type: 'esp32', x: -70, z: -20 },
      { id: 'dht', type: 'dht', x: 50, z: -36, props: { temp: 30, hum: 66 } },
      { id: 'kipas', type: 'led', x: 50, z: 16, props: { color: 'blue' } },
    ],
    wires: [
      { a: 'esp32.3V3', b: 'dht.VCC', note: 'DHT11 diberi daya 3,3 V dari ESP32.' },
      { a: 'esp32.GND', b: 'dht.GND', note: 'Ground DHT11.' },
      { a: 'esp32.D4', b: 'dht.DATA', note: 'Data DHT11 ke GPIO4.' },
      { a: 'esp32.D18', b: 'kipas.SIG', note: 'GPIO18 menyalakan indikator kipas.' },
      { a: 'esp32.GND2', b: 'kipas.GND', note: 'Ground indikator kipas.' },
    ],
    code: `// Dashboard MQTT rumah — ESP32 + DHT11 + PubSubClient + ArduinoJson.
#include <WiFi.h>
#include <PubSubClient.h>
#include <ArduinoJson.h>
#include <DHT.h>

const char* SSID = "Rumah-WiFi";
const char* PASS = "rahasia123";
const char* BROKER = "broker.lab.local";
const int KIPAS = 18;

WiFiClient espClient;
PubSubClient client(espClient);
DHT dht(4, DHT11);
unsigned long terakhir = 0;
bool kipas = false;

// dipanggil PubSubClient setiap ada pesan pada topik yang dilanggan
void callback(char* topic, byte* payload, unsigned int length) {
  String pesan;
  for (unsigned int i = 0; i < length; i++) pesan += (char)payload[i];
  Serial.print("Pesan [");
  Serial.print(topic);
  Serial.print("] ");
  Serial.println(pesan);
  if (String(topic) == "rumah/kipas") {
    kipas = pesan == "ON";
    digitalWrite(KIPAS, kipas ? HIGH : LOW);
  }
}

void sambungBroker() {
  while (!client.connected()) {
    Serial.print("Menyambung ke broker MQTT...");
    if (client.connect("esp32-rumah")) {
      Serial.println(" berhasil");
      client.subscribe("rumah/kipas");
    } else {
      Serial.println(" gagal, coba lagi");
      delay(2000);
    }
  }
}

void setup() {
  Serial.begin(115200);
  pinMode(KIPAS, OUTPUT);
  dht.begin();
  WiFi.begin(SSID, PASS);
  while (WiFi.status() != WL_CONNECTED) delay(300);
  client.setServer(BROKER, 1883);
  client.setCallback(callback);
}

void loop() {
  if (!client.connected()) sambungBroker();
  client.loop();

  if (millis() - terakhir >= 5000) {
    terakhir = millis();
    float suhu = dht.readTemperature();
    float lembap = dht.readHumidity();
    client.publish("rumah/suhu", String(suhu, 1).c_str());
    client.publish("rumah/kelembapan", String(lembap, 0).c_str());

    JsonDocument doc;
    doc["suhu"] = suhu;
    doc["kelembapan"] = lembap;
    doc["kipas"] = kipas ? "ON" : "OFF";
    String json;
    serializeJson(doc, json);
    client.publish("rumah/status", json.c_str());
    Serial.println(json);
  }
}
`,
    runHint: 'Buka "Ponsel" → tab MQTT: grafik suhu muncul tiap 5 detik. Ketuk ON pada rumah/kipas untuk menyalakan kipas.',
    tryIt: [
      'Klik DHT11 dan naikkan suhunya — grafik rumah/suhu ikut naik.',
      'Buat kipas menyala otomatis bila suhu > 32 °C, tetapi tetap bisa dimatikan dari ponsel.',
      'Berlangganan "rumah/#" agar ESP32 menerima semua perintah di bawah topik rumah.',
    ],
    learn: [
      'Broker MQTT meneruskan pesan dari penerbit ke semua pelanggan topik yang sama.',
      'client.loop() wajib dipanggil terus agar pesan masuk diproses dan koneksi tetap hidup.',
      'ArduinoJson menyusun data menjadi teks JSON yang rapi tanpa menggabungkan String secara manual.',
    ],
  },
  {
    id: 'papan-info-cuaca',
    no: '49',
    level: 'Menengah',
    minutes: 10,
    title: 'Papan info cuaca (JSON)',
    tagline: 'Ambil data cuaca berformat JSON dari internet lalu tampilkan di layar OLED.',
    intro:
      'Layanan cuaca di internet menjawab dalam format JSON. ESP32 mengambil data lewat HTTP GET, membacanya dengan ArduinoJson (deserializeJson), lalu menampilkan kota, suhu, dan kondisi di OLED. Bila jawaban rusak, papan menampilkan pesan galat alih-alih angka asal.',
    parts: [
      {
        id: 'esp32',
        type: 'esp32',
        x: -70,
        z: -10,
        props: { serverReply: '{"kota":"Bandung","suhu":24.5,"kondisi":"Hujan ringan","angin":12}' },
      },
      { id: 'oled', type: 'oled', x: 56, z: -10 },
    ],
    wires: [
      { a: 'esp32.3V3', b: 'oled.VCC', note: 'OLED diberi daya 3,3 V.' },
      { a: 'esp32.GND', b: 'oled.GND', note: 'Ground OLED.' },
      { a: 'esp32.D21', b: 'oled.SDA', note: 'Data I²C ke GPIO21.' },
      { a: 'esp32.D22', b: 'oled.SCL', note: 'Clock I²C ke GPIO22.' },
    ],
    code: `// Papan info cuaca — HTTP GET + ArduinoJson + OLED SSD1306.
#include <WiFi.h>
#include <HTTPClient.h>
#include <ArduinoJson.h>
#include <Adafruit_SSD1306.h>

const char* SSID = "Rumah-WiFi";
const char* PASS = "rahasia123";
Adafruit_SSD1306 display(128, 64, &Wire, -1);
unsigned long terakhir = 0;

void tampilGalat(String pesan) {
  display.clearDisplay();
  display.setTextSize(1);
  display.setCursor(0, 0);
  display.println("Gagal ambil cuaca:");
  display.println(pesan);
  display.display();
}

void ambilCuaca() {
  HTTPClient http;
  http.begin("http://api.cuaca.lab/sekarang?kota=bandung");
  int kode = http.GET();
  if (kode != 200) {
    tampilGalat("HTTP " + String(kode));
    http.end();
    return;
  }
  String isi = http.getString();
  http.end();

  JsonDocument doc;
  DeserializationError err = deserializeJson(doc, isi);
  if (err) {
    tampilGalat(err.c_str());
    Serial.print("JSON rusak: ");
    Serial.println(err.c_str());
    return;
  }

  String kota = doc["kota"] | "?";
  float suhu = doc["suhu"] | 0.0;
  String kondisi = doc["kondisi"] | "-";
  int angin = doc["angin"] | 0;

  display.clearDisplay();
  display.setTextSize(1);
  display.setCursor(0, 0);
  display.println(kota);
  display.setTextSize(2);
  display.setCursor(0, 16);
  display.print(suhu, 1);
  display.println(" C");
  display.setTextSize(1);
  display.setCursor(0, 40);
  display.println(kondisi);
  display.print("Angin ");
  display.print(angin);
  display.println(" km/j");
  display.display();

  Serial.println(kota + ": " + String(suhu, 1) + " C, " + kondisi);
}

void setup() {
  Serial.begin(115200);
  display.begin(SSD1306_SWITCHCAPVCC, 0x3C);
  display.clearDisplay();
  display.setTextColor(SSD1306_WHITE);
  display.setCursor(0, 0);
  display.println("Menyambung WiFi...");
  display.display();
  WiFi.begin(SSID, PASS);
  while (WiFi.status() != WL_CONNECTED) delay(300);
  ambilCuaca();
}

void loop() {
  if (millis() - terakhir >= 15000) {   // perbarui tiap 15 detik
    terakhir = millis();
    ambilCuaca();
  }
}
`,
    runHint: 'OLED menampilkan cuaca Bandung. Klik ESP32 dan ubah "Balasan server" (mis. suhu 31) — papan ikut berubah di pembaruan berikutnya.',
    tryIt: [
      'Rusak JSON di "Balasan server" (hapus kurung tutup) — OLED menampilkan pesan galat, bukan angka asal.',
      'Hapus kolom "angin" dari balasan — nilai bawaan | 0 dipakai.',
      'Tambahkan kolom "lembap" ke balasan dan tampilkan di OLED.',
    ],
    learn: [
      'JSON adalah format pertukaran data paling umum antara perangkat IoT dan server.',
      'deserializeJson() memeriksa teks; selalu cek kesalahannya sebelum memakai nilainya.',
      'Operator | memberi nilai bawaan bila kolom tidak ada di JSON.',
    ],
  },
];

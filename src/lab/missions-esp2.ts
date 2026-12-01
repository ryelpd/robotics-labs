// Misi 50–52: ESP32 Paket 2 — pin sentuh + PWM ledc + Preferences, deep sleep, dan jam internet (NTP).
import type { Mission } from './missions';

export const MISSIONS_ESP2: Mission[] = [
  {
    id: 'lampu-sentuh',
    no: '50',
    level: 'Menengah',
    minutes: 8,
    title: 'Lampu tidur sentuh',
    tagline: 'Sentuh pelat logam untuk mengganti terang lampu — dan ESP32 tetap ingat setelah listrik padam.',
    intro:
      'ESP32 punya pin sentuh kapasitif: jari yang menyentuh pelat logam mengubah kapasitansi, sehingga touchRead() turun drastis — tanpa tombol mekanis sama sekali. Tiap sentuhan mengganti tingkat terang (mati → redup → sedang → terang) lewat PWM ledc yang memudar halus. Tingkat terakhir disimpan di flash dengan Preferences, jadi saat daya dinyalakan lagi lampu kembali ke terang yang sama.',
    parts: [
      { id: 'esp32', type: 'esp32', x: -70, z: -10 },
      { id: 'pad', type: 'touchpad', x: 54, z: -34 },
      { id: 'lampu', type: 'led', x: 54, z: 22, props: { color: 'yellow' } },
    ],
    wires: [
      { a: 'esp32.D4', b: 'pad.PAD', note: 'Pelat sentuh ke GPIO4 — pin sentuh T0.' },
      { a: 'esp32.D18', b: 'lampu.SIG', note: 'GPIO18 mengeluarkan PWM ke lampu.' },
      { a: 'esp32.GND', b: 'lampu.GND', note: 'Ground lampu.' },
    ],
    code: `// Lampu tidur sentuh — pin sentuh ESP32 + PWM ledc + Preferences (flash).
#include <Preferences.h>

const int LAMPU = 18;        // LED lampu tidur (PWM)
const int AMBANG = 30;       // touchRead() di bawah ini = pelat disentuh

const int TERANG[] = {0, 20, 90, 255};             // duty 8-bit tiap tingkat
const char* NAMA[] = {"mati", "redup", "sedang", "terang"};

Preferences prefs;
int tingkat = 0;
bool tadiDisentuh = false;

void terapkan() {
  // memudar halus 300 ms ke tingkat baru — dikerjakan perangkat keras LEDC
  ledcFade(LAMPU, ledcRead(LAMPU), TERANG[tingkat], 300);
  Serial.print("Lampu: ");
  Serial.println(NAMA[tingkat]);
}

void setup() {
  Serial.begin(115200);
  ledcAttach(LAMPU, 5000, 8);              // PWM 5 kHz, resolusi 8-bit (0–255)

  prefs.begin("lampu", false);             // buka "laci" bernama lampu di flash
  tingkat = prefs.getInt("tingkat", 0);    // 0 bila belum pernah disimpan
  Serial.print("Tingkat tersimpan: ");
  Serial.println(tingkat);
  terapkan();
}

void loop() {
  int nilai = touchRead(T0);               // ±70 dibiarkan, ±12 disentuh
  bool disentuh = nilai < AMBANG;

  if (disentuh && !tadiDisentuh) {         // tepi: baru saja disentuh
    tingkat = (tingkat + 1) % 4;
    terapkan();
    prefs.putInt("tingkat", tingkat);      // simpan hanya saat berubah
  }
  tadiDisentuh = disentuh;
  delay(50);
}
`,
    runHint: 'Tekan dan tahan pelat sentuh di meja (atau tombol "Tahan untuk menyentuh" di Inspector). Lalu matikan & nyalakan lagi simulasi: lampu kembali ke tingkat terakhir.',
    tryIt: [
      'Cetak touchRead(T0) ke Serial Plotter untuk melihat nilai saat disentuh dan dilepas.',
      'Pindahkan prefs.putInt() ke luar if — Inspector memperingatkan flash ditulis terlalu sering.',
      'Ganti ledcFade(...) dengan ledcWrite(LAMPU, TERANG[tingkat]) dan bandingkan perubahannya.',
    ],
    learn: [
      'touchRead() mengukur kapasitansi pin sentuh (T0–T9); nilainya turun saat disentuh, jadi pakai ambang.',
      'ledcAttach(pin, frekuensi, resolusi) menyiapkan PWM ESP32; ledcWrite/ledcFade mengatur duty-nya.',
      'Preferences menyimpan data di flash NVS yang bertahan walau daya dicabut; tulis hanya saat nilainya berubah.',
    ],
  },
  {
    id: 'sensor-hemat-baterai',
    no: '51',
    level: 'Lanjut',
    minutes: 10,
    title: 'Sensor suhu hemat baterai',
    tagline: 'Bangun, ukur, kirim, lalu tidur lagi — deep sleep membuat baterai tahan berbulan-bulan.',
    intro:
      'Sensor di kebun atau gudang biasanya memakai baterai. ESP32 yang terus menyala menghabiskan ±80 mA, sedangkan saat deep sleep hanya ±10 µA. Polanya: bangun, baca DHT11, kirim lewat WiFi, lalu tidur 10 detik. Saat bangun ESP32 mulai lagi dari setup() — hanya variabel RTC_DATA_ATTR yang selamat. Tombol di GPIO33 bisa membangunkan lebih cepat.',
    parts: [
      { id: 'esp32', type: 'esp32', x: -104, z: -22 },
      { id: 'dht', type: 'dht', x: 96, z: -30, props: { temp: 29, hum: 70 } },
      { id: 'bb', type: 'breadboard', x: -4, z: 54 },
      { id: 'tombol', type: 'button', x: -104, z: 58 },
    ],
    wires: [
      { a: 'esp32.3V3', b: 'bb.TP2', note: 'Salurkan 3,3 V dari ESP32 ke rel (+) atas breadboard.' },
      { a: 'esp32.GND', b: 'bb.TN2', note: 'Salurkan GND dari ESP32 ke rel (−) atas breadboard.' },
      { a: 'bb.TP8', b: 'dht.VCC', note: 'Daya 3,3 V untuk DHT11.' },
      { a: 'bb.TN8', b: 'dht.GND', note: 'Ground DHT11.' },
      { a: 'esp32.D4', b: 'dht.DATA', note: 'Data DHT11 ke GPIO4.' },
      { a: 'bb.TP4', b: 'tombol.VCC', note: 'Daya 3,3 V untuk tombol.' },
      { a: 'bb.TN4', b: 'tombol.GND', note: 'Ground tombol.' },
      { a: 'esp32.D33', b: 'tombol.OUT', note: 'Tombol ke GPIO33 — pin RTC yang bisa membangunkan ESP32.' },
    ],
    code: `// Sensor suhu hemat baterai — ESP32 deep sleep + DHT11 + WiFi.
#include <WiFi.h>
#include <HTTPClient.h>
#include <DHT.h>

#define DETIK_TIDUR 10
const int TOMBOL = 33;               // tombol "ukur sekarang" (GPIO RTC)

DHT dht(4, DHT11);
RTC_DATA_ATTR int bootKe = 0;        // memori RTC: bertahan saat deep sleep

String sebabBangun() {
  switch (esp_sleep_get_wakeup_cause()) {
    case ESP_SLEEP_WAKEUP_TIMER: return "timer";
    case ESP_SLEEP_WAKEUP_EXT0: return "tombol";
    default: return "daya dinyalakan";
  }
}

void setup() {
  Serial.begin(115200);
  pinMode(LED_BUILTIN, OUTPUT);
  digitalWrite(LED_BUILTIN, HIGH);   // LED biru menyala = sedang bangun

  bootKe++;
  Serial.println("Bangun ke-" + String(bootKe) + " (" + sebabBangun() + ")");

  dht.begin();
  delay(1000);                       // DHT11 butuh waktu setelah dinyalakan
  float suhu = dht.readTemperature();

  WiFi.begin("Rumah-WiFi", "rahasia123");
  unsigned long mulai = millis();
  while (WiFi.status() != WL_CONNECTED && millis() - mulai < 10000) {
    delay(100);
  }
  if (WiFi.status() == WL_CONNECTED) {
    HTTPClient http;
    http.begin("http://data.lab.local/suhu");
    http.addHeader("Content-Type", "application/json");
    int kode = http.POST("{\\"suhu\\":" + String(suhu, 1) + ",\\"boot\\":" + String(bootKe) + "}");
    Serial.println("Terkirim " + String(suhu, 1) + " C (kode " + String(kode) + ")");
    http.end();
  }

  esp_sleep_enable_timer_wakeup(DETIK_TIDUR * 1000000ULL);  // mikrodetik
  esp_sleep_enable_ext0_wakeup(GPIO_NUM_33, 1);            // atau saat tombol HIGH
  Serial.println("Tidur " + String(DETIK_TIDUR) + " detik...");
  esp_deep_sleep_start();
}

void loop() {
  // tidak pernah dijalankan: setelah bangun ESP32 mulai lagi dari setup()
}
`,
    runHint: 'Lihat Serial Monitor: ESP32 bangun, mengirim suhu, lalu tidur 10 detik (Inspector ESP32 menampilkan hitung mundurnya). Tekan tombol saat tidur untuk membangunkannya lebih cepat.',
    tryIt: [
      'Hapus RTC_DATA_ATTR — bootKe selalu kembali ke 1 karena RAM biasa terhapus saat deep sleep.',
      'Ubah DETIK_TIDUR menjadi 30 dan hitung berapa lama ESP32 sebenarnya menyala dalam satu siklus.',
      'Kirim data hanya bila suhu berubah lebih dari 0,5 °C (simpan suhu terakhir di variabel RTC_DATA_ATTR).',
    ],
    learn: [
      'esp_deep_sleep_start() mematikan hampir seluruh chip; bangun berarti mulai lagi dari setup(), bukan melanjutkan loop().',
      'Sumber bangun diatur lebih dulu: timer (mikrodetik) dan/atau ext0 (satu GPIO RTC dengan level tertentu).',
      'Variabel RTC_DATA_ATTR disimpan di memori RTC sehingga bertahan saat tidur, tetapi hilang bila daya dicabut.',
    ],
  },
  {
    id: 'jam-alarm-ntp',
    no: '52',
    level: 'Lanjut',
    minutes: 10,
    title: 'Jam alarm internet',
    tagline: 'Ambil jam tepat dari internet (NTP), tampilkan di LCD, dan bunyikan alarm pagi.',
    intro:
      'ESP32 tidak punya baterai jam (RTC) — setiap dinyalakan ia tidak tahu jam berapa. Lewat WiFi ia bertanya ke server waktu NTP, lalu menjaga jamnya sendiri. configTime() mengatur zona waktu (WIB = UTC+7), getLocalTime() mengisi struct tm berisi jam, menit, hari, dan tanggal. Alarm berbunyi pukul 06:30 sampai tombol ditekan. Agar cepat dicoba, jam awal diatur 06:29:50 di Inspector ESP32.',
    parts: [
      { id: 'esp32', type: 'esp32', x: -104, z: -22, props: { ntpTime: '06:29:50' } },
      { id: 'lcd', type: 'lcd', x: 70, z: -40 },
      { id: 'bb', type: 'breadboard', x: -4, z: 54 },
      { id: 'tombol', type: 'button', x: -104, z: 58 },
      { id: 'buzzer', type: 'buzzer', x: 96, z: 46 },
    ],
    wires: [
      { a: 'esp32.VIN', b: 'lcd.VCC', note: 'LCD 16×2 butuh 5 V: ambil dari pin VIN ESP32.' },
      { a: 'esp32.GND2', b: 'lcd.GND', note: 'Ground LCD.' },
      { a: 'esp32.D21', b: 'lcd.SDA', note: 'Data I²C ke GPIO21 (SDA).' },
      { a: 'esp32.D22', b: 'lcd.SCL', note: 'Clock I²C ke GPIO22 (SCL).' },
      { a: 'esp32.3V3', b: 'bb.TP2', note: 'Salurkan 3,3 V ke rel (+) atas breadboard.' },
      { a: 'esp32.GND', b: 'bb.TN2', note: 'Salurkan GND ke rel (−) atas breadboard.' },
      { a: 'bb.TP4', b: 'tombol.VCC', note: 'Daya 3,3 V untuk tombol.' },
      { a: 'bb.TN4', b: 'tombol.GND', note: 'Ground tombol.' },
      { a: 'esp32.D27', b: 'tombol.OUT', note: 'Tombol "matikan alarm" ke GPIO27.' },
      { a: 'esp32.D25', b: 'buzzer.SIG', note: 'GPIO25 membunyikan buzzer lewat ledcWriteTone().' },
      { a: 'bb.TN10', b: 'buzzer.GND', note: 'Ground buzzer.' },
    ],
    code: `// Jam alarm internet — ESP32 + NTP + LCD 16x2 + buzzer.
#include <WiFi.h>
#include <Wire.h>
#include <LiquidCrystal_I2C.h>
#include <time.h>

const char* SSID = "Rumah-WiFi";
const char* PASS = "rahasia123";
const long WIB = 7 * 3600;           // zona waktu WIB = UTC+7 (detik)
const int ALARM_JAM = 6;
const int ALARM_MENIT = 30;
const int BUZZER = 25;
const int TOMBOL = 27;

LiquidCrystal_I2C lcd(0x27, 16, 2);
const char* HARI[] = {"Min", "Sen", "Sel", "Rab", "Kam", "Jum", "Sab"};
bool berbunyi = false;
int tanggalDimatikan = 0;            // alarm hari ini sudah dimatikan?

void setup() {
  Serial.begin(115200);
  pinMode(TOMBOL, INPUT);
  ledcAttach(BUZZER, 2000, 8);
  lcd.init();
  lcd.backlight();
  lcd.print("Menyambung WiFi");

  WiFi.begin(SSID, PASS);
  while (WiFi.status() != WL_CONNECTED) delay(250);
  configTime(WIB, 0, "pool.ntp.org", "time.google.com");
  lcd.clear();
  lcd.print("Sinkron NTP...");
}

void loop() {
  struct tm t;
  if (!getLocalTime(&t)) {           // menunggu jawaban server NTP
    Serial.println("Gagal mengambil waktu");
    return;
  }

  char baris1[17];
  char baris2[17];
  snprintf(baris1, sizeof(baris1), "%s %02d-%02d-%04d", HARI[t.tm_wday], t.tm_mday, t.tm_mon + 1, t.tm_year + 1900);
  strftime(baris2, sizeof(baris2), "%H:%M:%S", &t);

  bool waktunya = t.tm_hour == ALARM_JAM && t.tm_min == ALARM_MENIT;
  if (waktunya && !berbunyi && tanggalDimatikan != t.tm_mday) {
    berbunyi = true;
    Serial.println("ALARM! Waktunya bangun.");
  }
  if (berbunyi) {
    if (digitalRead(TOMBOL) == HIGH) {         // tombol ditekan: matikan
      berbunyi = false;
      tanggalDimatikan = t.tm_mday;
      Serial.println("Alarm dimatikan.");
    } else if (!waktunya) {                    // menit alarm sudah lewat
      berbunyi = false;
    }
  }
  // bip-bip: nada 2 kHz menyala-mati tiap 250 ms
  ledcWriteTone(BUZZER, berbunyi && (millis() / 250) % 2 == 0 ? 2000 : 0);

  lcd.setCursor(0, 0);
  lcd.print(baris1);
  lcd.setCursor(0, 1);
  lcd.print(baris2);
  lcd.print(berbunyi ? "   ALARM" : "        ");
  delay(50);                         // cek tombol 20× per detik
}
`,
    runHint: 'Tunggu WiFi & sinkron NTP; jam mulai 06:29:50 sehingga alarm berbunyi 10 detik kemudian. Tekan tombol untuk mematikannya. Kosongkan "Jam awal internet" di Inspector ESP32 untuk memakai jam nyata.',
    tryIt: [
      'Ganti zona waktu ke WITA (8 * 3600) atau WIT (9 * 3600).',
      'Tambahkan alarm kedua pukul 06:35 untuk "tunda" (snooze) 5 menit.',
      'Tampilkan nama bulan dengan strftime "%d %b %Y".',
    ],
    learn: [
      'NTP memberi jam tepat lewat internet; configTime(offsetDetik, dstDetik, server) memulai sinkronisasi.',
      'getLocalTime(&t) mengisi struct tm: tm_hour, tm_min, tm_sec, tm_mday, tm_mon (0–11), tm_year (+1900), tm_wday (0 = Minggu).',
      'strftime() dan snprintf() menyusun teks rapi berukuran tetap untuk layar 16 kolom.',
    ],
  },
];

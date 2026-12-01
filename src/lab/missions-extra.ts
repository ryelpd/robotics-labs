// Misi terpandu tambahan 31–41 (digabung ke MISSIONS oleh pemelihara utama).
import type { Mission } from './missions';

// salinan UKUR_JARAK di missions.ts (tidak diekspor dari sana)
const UKUR_JARAK = `long ukurJarak() {
  digitalWrite(TRIG, LOW);
  delayMicroseconds(2);
  digitalWrite(TRIG, HIGH);            // pulsa pemicu 10 mikrodetik
  delayMicroseconds(10);
  digitalWrite(TRIG, LOW);

  long durasi = pulseIn(ECHO, HIGH);   // lama gema pergi-pulang (µs)
  return durasi * 0.0343 / 2;          // kecepatan suara -> cm
}`;

// keypad 4x4 dengan pustaka Keypad.h sungguhan (pin baris & kolom diisi per misi)
const KEYPAD_MAP = `const byte BARIS = 4;
const byte KOLOM = 4;
char peta[BARIS][KOLOM] = {
  {'1', '2', '3', 'A'},
  {'4', '5', '6', 'B'},
  {'7', '8', '9', 'C'},
  {'*', '0', '#', 'D'}
};`;

export const EXTRA_MISSIONS: Mission[] = [
  {
    id: 'tandon-air',
    no: '31',
    level: 'Menengah',
    minutes: 8,
    title: 'Tandon air otomatis',
    tagline: 'Ukur tinggi air tandon dengan HC-SR04, isi otomatis lewat Relay + pompa, dan tampilkan level di LCD.',
    intro:
      'Sensor ultrasonik dipasang di tutup tandon dan mengukur jarak ke permukaan air. Makin penuh tandon, makin pendek jaraknya. Arduino mengubah jarak itu menjadi persen, menyalakan pompa saat air < 20%, dan baru mematikannya setelah tandon ≥ 95% (histeresis).',
    parts: [
      { id: 'uno', type: 'uno', x: -110, z: -40 },
      { id: 'lcd', type: 'lcd', x: 0, z: -50 },
      { id: 'sonar', type: 'ultrasonic', x: 112, z: -40, props: { distance: 85, tank: true, tankHeight: 100 } },
      { id: 'bb', type: 'breadboard', x: -4, z: 54 },
      { id: 'relay', type: 'relay', x: -108, z: 58 },
      { id: 'pompa', type: 'pump', x: 112, z: 48 },
    ],
    wires: [
      { a: 'uno.5V', b: 'bb.TP2', note: 'Salurkan 5 V dari Uno ke rel (+) atas breadboard.' },
      { a: 'uno.GND', b: 'bb.TN2', note: 'Salurkan GND dari Uno ke rel (−) atas breadboard.' },
      { a: 'bb.TP4', b: 'sonar.VCC', note: 'HC-SR04 di tutup tandon wajib diberi 5 V.' },
      { a: 'bb.TN4', b: 'sonar.GND', note: 'Ground sensor ultrasonik ke rel (−) breadboard.' },
      { a: 'uno.D9', b: 'sonar.TRIG', note: 'Pin D9 mengirim pulsa pemicu ke arah permukaan air.' },
      { a: 'uno.D10', b: 'sonar.ECHO', note: 'Pin D10 mengukur lama gema yang memantul dari air.' },
      { a: 'bb.TP7', b: 'relay.VCC', note: 'Daya 5 V untuk koil modul Relay.' },
      { a: 'bb.TN7', b: 'relay.GND', note: 'Ground modul Relay ke rel (−) breadboard.' },
      { a: 'uno.D7', b: 'relay.IN', note: 'Pin D7 menyalakan Relay pompa.' },
      { a: 'bb.TP10', b: 'relay.COM', note: 'Sumber 5 V masuk ke terminal COM Relay.' },
      { a: 'relay.NO', b: 'pompa.P', note: 'Terminal NO mengalirkan 5 V ke (+) pompa saat Relay aktif.' },
      { a: 'bb.TN12', b: 'pompa.N', note: 'Negatif (−) pompa kembali ke rel (−) breadboard.' },
      { a: 'bb.TP15', b: 'lcd.VCC', note: 'Daya 5 V untuk layar LCD 16×2.' },
      { a: 'bb.TN15', b: 'lcd.GND', note: 'Ground layar LCD ke rel (−) breadboard.' },
      { a: 'uno.A4', b: 'lcd.SDA', note: 'Jalur data I²C LCD ke pin A4.' },
      { a: 'uno.A5', b: 'lcd.SCL', note: 'Jalur clock I²C LCD ke pin A5.' },
    ],
    code: `// Tandon air otomatis — HC-SR04 di tutup tandon + Relay + Pompa + LCD 16x2.
#include <LiquidCrystal_I2C.h>

LiquidCrystal_I2C lcd(0x27, 16, 2);
const int TRIG = 9, ECHO = 10;
const int RELAY = 7;
const int TINGGI_TANDON = 100;   // cm: jarak sensor ke dasar tandon
const int BATAS_ISI = 20;        // % : di bawah ini pompa mulai mengisi
const int BATAS_PENUH = 95;      // % : pada/di atas ini pompa berhenti

bool mengisi = false;

${UKUR_JARAK}

void setup() {
  pinMode(TRIG, OUTPUT);
  pinMode(ECHO, INPUT);
  pinMode(RELAY, OUTPUT);
  digitalWrite(RELAY, LOW);
  lcd.init();
  lcd.backlight();
  Serial.begin(9600);
}

void loop() {
  long jarak = ukurJarak();                    // sensor -> permukaan air
  long tinggiAir = TINGGI_TANDON - jarak;      // dasar tandon -> permukaan air
  int level = constrain(map(tinggiAir, 0, TINGGI_TANDON, 0, 100), 0, 100);

  // histeresis: mulai mengisi di bawah 20 %, berhenti pada 95 %
  if (!mengisi && level < BATAS_ISI) {
    mengisi = true;
    digitalWrite(RELAY, HIGH);
    Serial.println("Air hampir habis -> pompa NYALA");
  } else if (mengisi && level >= BATAS_PENUH) {
    mengisi = false;
    digitalWrite(RELAY, LOW);
    Serial.println("Tandon penuh -> pompa MATI");
  }

  lcd.clear();
  lcd.setCursor(0, 0);
  lcd.print("Level air: ");
  lcd.print(level);
  lcd.print(" %");
  lcd.setCursor(0, 1);
  lcd.print(mengisi ? "Pompa: MENGISI" : "Pompa: MATI");

  Serial.print("jarak = ");
  Serial.print(jarak);
  Serial.print(" cm, level = ");
  Serial.print(level);
  Serial.println(" %");
  delay(300);
}
`,
    runHint: 'Tandon mulai di 15% — pompa langsung mengisi sampai 95%, lalu berhenti dan air perlahan terpakai.',
    tryIt: [
      'Amati LCD: level naik selama pompa mengisi dan pompa berhenti tepat di 95%.',
      'Klik sensor ultrasonik dan geser jarak ke 50 cm (level 50%) — pompa tidak menyala karena belum di bawah 20%.',
      'Ubah BATAS_ISI menjadi 40 agar tandon tidak pernah terlalu kosong.',
    ],
    learn: [
      'Tinggi air = tinggi tandon − jarak sensor ke permukaan air; map() mengubahnya menjadi persen.',
      'Histeresis (nyala < 20%, mati ≥ 95%) mencegah pompa hidup-mati berulang kali di sekitar satu ambang.',
      'Bila sensor gagal membaca (jarak 0), level terbaca 100% sehingga pompa justru berhenti — gagal dengan aman.',
    ],
  },
  {
    id: 'inkubator-telur',
    no: '32',
    level: 'Menengah',
    minutes: 9,
    title: 'Inkubator telur',
    tagline: 'Jaga suhu 37,5–38 °C dengan lampu pemanas lewat Relay, pantau kelembapan, dan bunyikan alarm bila suhu menyimpang.',
    intro:
      'Telur ayam menetas setelah 21 hari pada suhu sekitar 37,5 °C. DHT11 mengukur suhu di dalam kotak, Arduino menyalakan lampu pemanas lewat Relay di bawah 37,5 °C dan mematikannya pada 38 °C. Bila suhu melewati 39 °C — atau turun di bawah 35 °C setelah kotak sempat hangat — buzzer berbunyi.',
    parts: [
      { id: 'uno', type: 'uno', x: -110, z: -40 },
      { id: 'lcd', type: 'lcd', x: 0, z: -50 },
      { id: 'relay', type: 'relay', x: 100, z: -44 },
      { id: 'lampu', type: 'led', x: 152, z: -44, props: { color: 'yellow', heat: true } },
      { id: 'bb', type: 'breadboard', x: -4, z: 54 },
      { id: 'dht', type: 'dht', x: -108, z: 56, props: { temp: 30, hum: 60, thermal: true } },
      { id: 'buzzer', type: 'buzzer', x: 100, z: 46 },
    ],
    wires: [
      { a: 'uno.5V', b: 'bb.TP2', note: 'Salurkan 5 V dari Uno ke rel (+) atas breadboard.' },
      { a: 'uno.GND', b: 'bb.TN2', note: 'Salurkan GND dari Uno ke rel (−) atas breadboard.' },
      { a: 'bb.TP4', b: 'dht.VCC', note: 'Daya 5 V untuk sensor DHT11 di dalam kotak inkubator.' },
      { a: 'bb.TN4', b: 'dht.GND', note: 'Ground DHT11 ke rel (−) breadboard.' },
      { a: 'uno.D2', b: 'dht.DATA', note: 'Pin D2 membaca suhu & kelembapan dari DHT11.' },
      { a: 'bb.TP7', b: 'relay.VCC', note: 'Daya 5 V untuk modul Relay.' },
      { a: 'bb.TN7', b: 'relay.GND', note: 'Ground modul Relay.' },
      { a: 'uno.D7', b: 'relay.IN', note: 'Pin D7 menyalakan Relay lampu pemanas.' },
      { a: 'bb.TP9', b: 'relay.COM', note: 'Sumber daya lampu masuk ke terminal COM Relay.' },
      { a: 'relay.NO', b: 'lampu.SIG', note: 'Terminal NO menyalurkan daya ke lampu pemanas saat Relay aktif.' },
      { a: 'bb.TN10', b: 'lampu.GND', note: 'Ground lampu pemanas ke rel (−) breadboard.' },
      { a: 'uno.D8', b: 'buzzer.SIG', note: 'Pin D8 membunyikan alarm suhu.' },
      { a: 'bb.TN13', b: 'buzzer.GND', note: 'Ground buzzer.' },
      { a: 'bb.TP16', b: 'lcd.VCC', note: 'Daya 5 V untuk layar LCD 16×2.' },
      { a: 'bb.TN16', b: 'lcd.GND', note: 'Ground layar LCD.' },
      { a: 'uno.A4', b: 'lcd.SDA', note: 'Jalur data I²C LCD ke pin A4.' },
      { a: 'uno.A5', b: 'lcd.SCL', note: 'Jalur clock I²C LCD ke pin A5.' },
    ],
    code: `// Inkubator telur — DHT11 + Relay lampu pemanas + LCD 16x2 + Buzzer alarm.
#include <DHT.h>
#include <LiquidCrystal_I2C.h>

DHT dht(2, DHT11);
LiquidCrystal_I2C lcd(0x27, 16, 2);
const int RELAY = 7;       // lampu pemanas lewat Relay
const int BUZZER = 8;

const float SUHU_NYALA = 37.5;    // di bawah ini lampu pemanas menyala
const float SUHU_MATI = 38.0;     // pada/di atas ini lampu pemanas mati
const float ALARM_PANAS = 39.0;
const float ALARM_DINGIN = 35.0;

bool pemanas = false;
bool sudahHangat = false;   // alarm dingin baru aktif setelah suhu target pernah tercapai

void setup() {
  pinMode(RELAY, OUTPUT);
  digitalWrite(RELAY, LOW);
  dht.begin();
  lcd.init();
  lcd.backlight();
  lcd.setCursor(0, 0);
  lcd.print("Inkubator telur");
  Serial.begin(9600);
}

void loop() {
  float t = dht.readTemperature();
  float h = dht.readHumidity();

  if (isnan(t)) {
    digitalWrite(RELAY, LOW);          // gagal baca: matikan pemanas demi aman
    lcd.clear();
    lcd.print("Sensor error!");
    Serial.println("DHT11 tidak terbaca - cek kabel!");
    delay(1000);
    return;
  }

  // histeresis 37,5 - 38,0 C
  if (!pemanas && t < SUHU_NYALA) {
    pemanas = true;
    Serial.println("Lampu pemanas NYALA");
  } else if (pemanas && t >= SUHU_MATI) {
    pemanas = false;
    Serial.println("Lampu pemanas MATI");
  }
  digitalWrite(RELAY, pemanas ? HIGH : LOW);
  if (t >= SUHU_NYALA) sudahHangat = true;

  bool terlaluPanas = t > ALARM_PANAS;
  bool terlaluDingin = sudahHangat && t < ALARM_DINGIN;
  if (terlaluPanas || terlaluDingin) {
    tone(BUZZER, 2200, 300);         // bip alarm setiap putaran
  }

  lcd.clear();
  lcd.setCursor(0, 0);
  lcd.print("T:");
  lcd.print(String(t, 1));
  lcd.print("C  RH:");
  lcd.print(String(h, 0));
  lcd.print("%");
  lcd.setCursor(0, 1);
  if (terlaluPanas) lcd.print("ALARM: PANAS!");
  else if (terlaluDingin) lcd.print("ALARM: DINGIN!");
  else lcd.print(pemanas ? "Pemanas: NYALA" : "Pemanas: MATI");

  Serial.print("suhu = ");
  Serial.print(t, 1);
  Serial.print(" C, lembap = ");
  Serial.print(h, 0);
  Serial.println(" %");
  delay(500);
}
`,
    runHint: 'Lampu pemanas menyala dan kotak menghangat dari 30 °C. Pantau LCD: lampu hidup-mati sendiri di sekitar 37,5–38 °C.',
    tryIt: [
      'Tunggu sampai suhu mencapai 38 °C — lampu pemanas padam, lalu menyala lagi saat suhu turun di bawah 37,5 °C.',
      'Klik DHT11 dan naikkan suhu ruang ke 40 °C — alarm PANAS berbunyi dan lampu tetap padam.',
      'Tambahkan peringatan di LCD bila kelembapan di bawah 50% (telur butuh 55–65%).',
    ],
    learn: [
      'Pengendali on-off dengan histeresis menjaga suhu di pita sempit tanpa membuat relay bergetar.',
      'Panas tidak langsung berhenti saat lampu dimatikan — karena itu suhu berayun sedikit di atas dan di bawah target.',
      'Bendera sudahHangat mencegah alarm dingin berbunyi selama pemanasan awal.',
      'Saat sensor gagal (isnan), sistem yang aman mematikan pemanas, bukan membiarkannya menyala.',
    ],
  },
  {
    id: 'lampu-koridor',
    no: '33',
    level: 'Menengah',
    minutes: 7,
    title: 'Lampu koridor hemat energi',
    tagline: 'Lampu menyala hanya saat gelap dan ada orang lewat, lalu padam sendiri 30 detik setelah gerakan terakhir.',
    intro:
      'Koridor gedung tidak perlu terang sepanjang malam. Sensor cahaya (LDR) memastikan hari sudah gelap, sensor PIR mendeteksi orang lewat, dan millis() menghitung 30 detik sejak gerakan terakhir — tanpa delay() yang membuat Arduino “tuli”.',
    parts: [
      { id: 'uno', type: 'uno', x: -104, z: -18 },
      { id: 'relay', type: 'relay', x: 96, z: -24 },
      { id: 'lampu', type: 'led', x: 148, z: -24, props: { color: 'white' } },
      { id: 'bb', type: 'breadboard', x: -4, z: 54 },
      { id: 'pir', type: 'pir', x: -104, z: 58 },
      { id: 'ldr', type: 'ldr', x: -104, z: 96 },
    ],
    wires: [
      { a: 'uno.5V', b: 'bb.TP2', note: 'Salurkan 5 V dari Uno ke rel (+) atas breadboard.' },
      { a: 'uno.GND', b: 'bb.TN2', note: 'Salurkan GND dari Uno ke rel (−) atas breadboard.' },
      { a: 'bb.TP4', b: 'pir.VCC', note: 'Daya 5 V untuk sensor gerak PIR.' },
      { a: 'bb.TN4', b: 'pir.GND', note: 'Ground PIR ke rel (−) breadboard.' },
      { a: 'uno.D2', b: 'pir.OUT', note: 'Pin D2 membaca keluaran PIR (HIGH saat ada gerakan).' },
      { a: 'bb.TP7', b: 'ldr.VCC', note: 'Daya 5 V untuk modul sensor cahaya.' },
      { a: 'bb.TN7', b: 'ldr.GND', note: 'Ground modul LDR.' },
      { a: 'uno.A0', b: 'ldr.AO', note: 'Pin A0 membaca terang-gelap koridor.' },
      { a: 'bb.TP10', b: 'relay.VCC', note: 'Daya 5 V untuk modul Relay.' },
      { a: 'bb.TN10', b: 'relay.GND', note: 'Ground modul Relay.' },
      { a: 'uno.D7', b: 'relay.IN', note: 'Pin D7 menyalakan Relay lampu koridor.' },
      { a: 'bb.TP13', b: 'relay.COM', note: 'Sumber daya lampu masuk ke terminal COM Relay.' },
      { a: 'relay.NO', b: 'lampu.SIG', note: 'Terminal NO mengalirkan daya ke lampu saat Relay aktif.' },
      { a: 'bb.TN15', b: 'lampu.GND', note: 'Ground lampu koridor.' },
    ],
    code: `// Lampu koridor hemat energi — PIR + LDR + Relay, padam 30 detik setelah gerakan terakhir.
const int PIR = 2;
const int LDR = A0;
const int RELAY = 7;
const int BATAS_GELAP = 400;      // di bawah ini koridor dianggap gelap
const int BATAS_TERANG = 600;     // di atas ini dianggap sudah terang (histeresis)
const unsigned long LAMA_NYALA = 30000;   // ms setelah gerakan terakhir

bool lampu = false;
bool gelap = false;
unsigned long gerakTerakhir = 0;
unsigned long logTerakhir = 0;

void aturLampu(bool nyala, String alasan) {
  lampu = nyala;
  digitalWrite(RELAY, nyala ? HIGH : LOW);
  Serial.print(nyala ? "Lampu NYALA - " : "Lampu PADAM - ");
  Serial.println(alasan);
}

void setup() {
  pinMode(PIR, INPUT);
  pinMode(RELAY, OUTPUT);
  digitalWrite(RELAY, LOW);
  Serial.begin(9600);
  Serial.println("Lampu koridor siap.");
}

void loop() {
  unsigned long kini = millis();

  int cahaya = analogRead(LDR);
  if (cahaya < BATAS_GELAP) gelap = true;
  else if (cahaya > BATAS_TERANG) gelap = false;

  bool gerak = digitalRead(PIR) == HIGH;

  if (gerak && gelap) {
    gerakTerakhir = kini;               // setiap gerakan memperpanjang waktu nyala
    if (!lampu) aturLampu(true, "ada gerakan di koridor gelap");
  }

  if (lampu && !gelap) {
    aturLampu(false, "koridor sudah terang");
  } else if (lampu && kini - gerakTerakhir >= LAMA_NYALA) {
    aturLampu(false, "30 detik tanpa gerakan");
  }

  if (kini - logTerakhir >= 1000) {     // laporan tiap detik tanpa menghentikan loop
    logTerakhir = kini;
    Serial.print("cahaya = ");
    Serial.print(cahaya);
    if (lampu) {
      Serial.print("  sisa nyala = ");
      Serial.print((LAMA_NYALA - (kini - gerakTerakhir)) / 1000);
      Serial.print(" dtk");
    }
    Serial.println();
  }
  delay(50);
}
`,
    runHint: 'Geser “Lampu ruang” ke arah gelap, lalu klik kubah PIR untuk memicu gerakan — lampu menyala dan padam 30 detik setelah gerakan terakhir.',
    tryIt: [
      'Saat ruangan terang, picu PIR — lampu tetap padam karena siang hari tidak butuh lampu.',
      'Gelapkan ruangan dan picu PIR berulang kali — hitungan sisa nyala di Serial kembali ke 30 detik.',
      'Ubah LAMA_NYALA menjadi 10000 untuk koridor yang jarang dilewati.',
    ],
    learn: [
      'Syarat ganda (gelap DAN ada gerakan) digabung dengan operator &&.',
      'millis() menyimpan waktu gerakan terakhir; selisih kini − gerakTerakhir menjadi penghitung waktu tanpa delay().',
      'Dua ambang cahaya (400 dan 600) mencegah lampu berkedip saat cahaya berada di sekitar satu batas.',
      'Pasang LDR jauh dari lampu sendiri; kalau tidak, cahaya lampu membuat sensor mengira hari sudah terang.',
    ],
  },
  {
    id: 'alarm-rumah-pin',
    no: '34',
    level: 'Lanjut',
    minutes: 12,
    title: 'Alarm rumah dengan PIN',
    tagline: 'Aktifkan alarm dengan A + PIN, keluar dalam 10 detik, lalu sirene meraung bila PIR menangkap gerakan.',
    intro:
      'Sistem keamanan rumah adalah mesin keadaan (state machine): SIAGA (nonaktif) → jeda keluar 10 detik → AKTIF → ALARM. Tekan A, ketik PIN 1234, lalu # untuk mengaktifkan. Ketik PIN benar + # untuk mematikan; tiga kali PIN salah langsung memicu ALARM.',
    parts: [
      { id: 'uno', type: 'uno', x: -110, z: -48 },
      { id: 'lcd', type: 'lcd', x: 98, z: -44 },
      { id: 'bb', type: 'breadboard', x: 0, z: 54 },
      { id: 'keypad', type: 'keypad', x: -102, z: 52 },
      { id: 'pir', type: 'pir', x: 96, z: 10 },
      { id: 'rgb', type: 'rgb', x: 96, z: 46 },
      { id: 'buzzer', type: 'buzzer', x: 96, z: 80 },
    ],
    wires: [
      { a: 'uno.5V', b: 'bb.TP2', note: 'Salurkan 5 V dari Uno ke rel (+) atas breadboard.' },
      { a: 'uno.GND', b: 'bb.TN2', note: 'Salurkan GND dari Uno ke rel (−) atas breadboard.' },
      { a: 'bb.TP4', b: 'lcd.VCC', note: 'Daya 5 V untuk layar LCD 16×2.' },
      { a: 'bb.TN4', b: 'lcd.GND', note: 'Ground layar LCD.' },
      { a: 'uno.A4', b: 'lcd.SDA', note: 'Jalur data I²C LCD ke pin A4.' },
      { a: 'uno.A5', b: 'lcd.SCL', note: 'Jalur clock I²C LCD ke pin A5.' },
      { a: 'bb.TP7', b: 'pir.VCC', note: 'Daya 5 V untuk sensor gerak PIR.' },
      { a: 'bb.TN7', b: 'pir.GND', note: 'Ground PIR.' },
      { a: 'uno.A0', b: 'pir.OUT', note: 'Pin A0 dipakai sebagai masukan digital untuk PIR.' },
      { a: 'uno.D9', b: 'rgb.R', note: 'Merah (PWM D9): alarm berbunyi.' },
      { a: 'uno.D10', b: 'rgb.G', note: 'Hijau (PWM D10): sistem nonaktif.' },
      { a: 'uno.D11', b: 'rgb.B', note: 'Biru (PWM D11): alarm aktif berjaga.' },
      { a: 'bb.TN10', b: 'rgb.GND', note: 'Kaki bersama LED RGB ke ground.' },
      { a: 'uno.D13', b: 'buzzer.SIG', note: 'Pin D13 membunyikan bip dan sirene.' },
      { a: 'bb.TN13', b: 'buzzer.GND', note: 'Ground buzzer.' },
      { a: 'uno.D2', b: 'keypad.R1', note: 'Baris 1 keypad ke pin D2.' },
      { a: 'uno.D3', b: 'keypad.R2', note: 'Baris 2 keypad ke pin D3.' },
      { a: 'uno.D4', b: 'keypad.R3', note: 'Baris 3 keypad ke pin D4.' },
      { a: 'uno.D5', b: 'keypad.R4', note: 'Baris 4 keypad ke pin D5.' },
      { a: 'uno.D6', b: 'keypad.C1', note: 'Kolom 1 keypad ke pin D6.' },
      { a: 'uno.D7', b: 'keypad.C2', note: 'Kolom 2 keypad ke pin D7.' },
      { a: 'uno.D8', b: 'keypad.C3', note: 'Kolom 3 keypad ke pin D8.' },
      { a: 'uno.D12', b: 'keypad.C4', note: 'Kolom 4 keypad ke pin D12.' },
    ],
    code: `// Alarm rumah dengan PIN — Keypad 4x4 + PIR + LCD 16x2 + LED RGB + Buzzer.
#include <Keypad.h>
#include <LiquidCrystal_I2C.h>

${KEYPAD_MAP}
byte pinBaris[BARIS] = {2, 3, 4, 5};
byte pinKolom[KOLOM] = {6, 7, 8, 12};
Keypad keypad = Keypad(makeKeymap(peta), pinBaris, pinKolom, BARIS, KOLOM);
LiquidCrystal_I2C lcd(0x27, 16, 2);

const int PIR = A0;
const int BUZZER = 13;
const int LED_R = 9, LED_G = 10, LED_B = 11;
const String PIN_RAHASIA = "1234";
const unsigned long JEDA_KELUAR = 10000;   // 10 detik untuk keluar rumah

// keadaan sistem
const int SIAGA = 0;    // nonaktif
const int KELUAR = 1;   // hitung mundur keluar rumah
const int AKTIF = 2;    // berjaga
const int ALARM = 3;    // sirene berbunyi

int mode = SIAGA;
String masukan = "";
bool mintaAktif = false;   // sudah menekan A, menunggu PIN
int salah = 0;
int sisaLalu = -1;
unsigned long mulaiMode = 0;
int nada = 600;
int arahNada = 1;

void warna(int r, int g, int b) {
  analogWrite(LED_R, r);
  analogWrite(LED_G, g);
  analogWrite(LED_B, b);
}

String namaMode(int m) {
  if (m == SIAGA) return "SIAGA";
  if (m == KELUAR) return "JEDA KELUAR";
  if (m == AKTIF) return "AKTIF";
  return "ALARM";
}

int sisaKeluar() {
  unsigned long lewat = millis() - mulaiMode;
  if (lewat >= JEDA_KELUAR) return 0;
  return (JEDA_KELUAR - lewat + 999) / 1000;
}

void tampil() {
  lcd.clear();
  lcd.setCursor(0, 0);
  if (mode == SIAGA) lcd.print("SIAGA - nonaktif");
  else if (mode == KELUAR) {
    lcd.print("Keluar: ");
    lcd.print(sisaKeluar());
    lcd.print(" dtk");
  } else if (mode == AKTIF) lcd.print("ALARM AKTIF");
  else lcd.print("!! ADA MALING !!");

  lcd.setCursor(0, 1);
  if (mode == SIAGA && !mintaAktif) {
    lcd.print("A = aktifkan");
  } else {
    lcd.print("PIN: ");
    for (int i = 0; i < masukan.length(); i++) lcd.print("*");
  }
}

void gantiMode(int m) {
  mode = m;
  mulaiMode = millis();
  masukan = "";
  mintaAktif = false;
  sisaLalu = -1;
  if (m == SIAGA) salah = 0;
  if (m != ALARM) noTone(BUZZER);
  Serial.print("Mode -> ");
  Serial.println(namaMode(m));
  tampil();
}

void pesan(String teks) {
  lcd.setCursor(0, 1);
  lcd.print("                ");
  lcd.setCursor(0, 1);
  lcd.print(teks);
  tone(BUZZER, 300, 300);
  delay(700);
  tampil();
}

void periksaPin() {
  bool benar = masukan == PIN_RAHASIA;
  masukan = "";
  if (mode == SIAGA) {
    if (!mintaAktif) {
      tampil();
      return;
    }
    if (benar) gantiMode(KELUAR);
    else {
      mintaAktif = false;
      pesan("PIN salah!");
    }
    return;
  }

  if (benar) {
    Serial.println("PIN benar - alarm dimatikan");
    gantiMode(SIAGA);
    return;
  }
  salah++;
  Serial.print("PIN salah ke-");
  Serial.println(salah);
  if (salah >= 3 && mode != ALARM) gantiMode(ALARM);
  else pesan(String("PIN salah ") + salah + "/3");
}

void prosesTombol(char k) {
  if (mode != ALARM) tone(BUZZER, 1400, 30);   // bunyi klik tombol
  if (k == '*') {                             // hapus ketikan
    masukan = "";
    mintaAktif = false;
    tampil();
  } else if (mode == SIAGA && k == 'A') {     // mulai mengaktifkan
    mintaAktif = true;
    masukan = "";
    tampil();
  } else if (k == '#') {
    periksaPin();
  } else if (k >= '0' && k <= '9' && masukan.length() < 6) {
    if (mode == SIAGA && !mintaAktif) return;
    masukan += k;
    tampil();
  }
}

void setup() {
  pinMode(PIR, INPUT);
  pinMode(BUZZER, OUTPUT);
  lcd.init();
  lcd.backlight();
  Serial.begin(9600);
  gantiMode(SIAGA);
}

void loop() {
  char k = keypad.getKey();
  if (k) prosesTombol(k);

  unsigned long kini = millis();
  if (mode == SIAGA) {
    warna(0, 90, 0);                          // hijau: nonaktif
  } else if (mode == KELUAR) {
    unsigned long lewat = kini - mulaiMode;
    bool kedip = (lewat / 500) % 2 == 0;
    warna(kedip ? 255 : 0, kedip ? 120 : 0, 0);   // kuning berkedip
    int sisa = sisaKeluar();
    if (sisa != sisaLalu) {                   // bip & perbarui LCD tiap detik
      sisaLalu = sisa;
      tone(BUZZER, 1000, 60);
      tampil();
    }
    if (lewat >= JEDA_KELUAR) gantiMode(AKTIF);
  } else if (mode == AKTIF) {
    warna(0, 0, 120);                         // biru: berjaga
    if (digitalRead(PIR) == HIGH) {
      Serial.println("Gerakan terdeteksi!");
      gantiMode(ALARM);
    }
  } else {
    // sirene: frekuensi naik-turun 600..1800 Hz tanpa delay panjang
    nada += arahNada * 30;
    if (nada >= 1800) arahNada = -1;
    if (nada <= 600) arahNada = 1;
    tone(BUZZER, nada);
    bool kedip = (kini / 150) % 2 == 0;
    warna(kedip ? 255 : 30, 0, 0);            // merah berkedip
  }
  delay(20);
}
`,
    runHint: 'Ketik A, 1, 2, 3, 4, # di Keypad untuk mengaktifkan. Setelah 10 detik, klik kubah PIR — sirene meraung. Ketik 1 2 3 4 # untuk mematikan.',
    tryIt: [
      'Aktifkan alarm (A 1 2 3 4 #) dan picu PIR selama jeda keluar — tidak terjadi apa-apa karena kamu masih boleh keluar rumah.',
      'Saat AKTIF, ketik PIN salah tiga kali (mis. 9 9 9 9 #) — alarm langsung berbunyi.',
      'Tambahkan jeda masuk 10 detik: saat PIR terpicu, beri waktu memasukkan PIN sebelum sirene berbunyi.',
    ],
    learn: [
      'Mesin keadaan (state machine) memecah perilaku rumit menjadi beberapa mode dengan aturan perpindahan yang jelas.',
      'Hitung mundur jeda keluar memakai millis() sehingga keypad tetap bisa dibaca setiap saat.',
      'Sirene dibuat dengan menaikkan-turunkan frekuensi tone() sedikit demi sedikit di setiap putaran loop.',
      'Membatasi percobaan PIN salah adalah teknik keamanan dasar melawan tebakan acak.',
    ],
  },
  {
    id: 'penyeberangan-tunanetra',
    no: '35',
    level: 'Menengah',
    minutes: 9,
    title: 'Penyeberangan ramah tunanetra',
    tagline: 'Tombol penyeberangan dengan lampu mobil, lampu pejalan kaki, dan bunyi tik untuk penyandang tunanetra.',
    intro:
      'Penyeberangan pelikan menghentikan mobil hanya saat ada yang menekan tombol. Bunyi tik pelan membantu tunanetra menemukan tiang tombol; tik cepat menandakan aman menyeberang. Program memakai fase dan millis() sehingga tombol tetap tercatat walau lampu sedang berganti.',
    parts: [
      { id: 'uno', type: 'uno', x: -104, z: -18 },
      { id: 'mobilMerah', type: 'led', x: 92, z: -48, props: { color: 'red' } },
      { id: 'mobilKuning', type: 'led', x: 92, z: -26, props: { color: 'yellow' } },
      { id: 'mobilHijau', type: 'led', x: 92, z: -4, props: { color: 'green' } },
      { id: 'jalanMerah', type: 'led', x: 144, z: -48, props: { color: 'red' } },
      { id: 'jalanHijau', type: 'led', x: 144, z: -26, props: { color: 'green' } },
      { id: 'bb', type: 'breadboard', x: -4, z: 54 },
      { id: 'tombol', type: 'button', x: -104, z: 58 },
      { id: 'buzzer', type: 'buzzer', x: 96, z: 40 },
    ],
    wires: [
      { a: 'uno.5V', b: 'bb.TP2', note: 'Salurkan 5 V dari Uno ke rel (+) atas breadboard.' },
      { a: 'uno.GND', b: 'bb.TN2', note: 'Salurkan GND dari Uno ke rel (−) atas breadboard.' },
      { a: 'bb.TP4', b: 'tombol.VCC', note: 'Daya 5 V untuk tombol penyeberangan.' },
      { a: 'bb.TN4', b: 'tombol.GND', note: 'Ground tombol.' },
      { a: 'uno.D2', b: 'tombol.OUT', note: 'Pin D2 membaca tombol permintaan menyeberang.' },
      { a: 'uno.D12', b: 'mobilMerah.SIG', note: 'Lampu merah kendaraan di pin D12.' },
      { a: 'bb.TN7', b: 'mobilMerah.GND', note: 'Ground lampu merah kendaraan.' },
      { a: 'uno.D11', b: 'mobilKuning.SIG', note: 'Lampu kuning kendaraan di pin D11.' },
      { a: 'bb.TN9', b: 'mobilKuning.GND', note: 'Ground lampu kuning kendaraan.' },
      { a: 'uno.D10', b: 'mobilHijau.SIG', note: 'Lampu hijau kendaraan di pin D10.' },
      { a: 'bb.TN11', b: 'mobilHijau.GND', note: 'Ground lampu hijau kendaraan.' },
      { a: 'uno.D9', b: 'jalanMerah.SIG', note: 'Lampu merah pejalan kaki di pin D9.' },
      { a: 'bb.TN13', b: 'jalanMerah.GND', note: 'Ground lampu merah pejalan kaki.' },
      { a: 'uno.D8', b: 'jalanHijau.SIG', note: 'Lampu hijau pejalan kaki di pin D8.' },
      { a: 'bb.TN15', b: 'jalanHijau.GND', note: 'Ground lampu hijau pejalan kaki.' },
      { a: 'uno.D6', b: 'buzzer.SIG', note: 'Pin D6 membunyikan tik penanda untuk tunanetra.' },
      { a: 'bb.TN18', b: 'buzzer.GND', note: 'Ground buzzer.' },
    ],
    code: `// Penyeberangan ramah tunanetra — lampu mobil, lampu pejalan kaki, tombol & bunyi tik.
const int MOBIL_MERAH = 12, MOBIL_KUNING = 11, MOBIL_HIJAU = 10;
const int JALAN_MERAH = 9, JALAN_HIJAU = 8;
const int TOMBOL = 2;
const int BUZZER = 6;

// fase lampu
const int HIJAU_MOBIL = 0;
const int KUNING_MOBIL = 1;
const int MERAH_SEMUA = 2;
const int JALAN = 3;
const int JALAN_KEDIP = 4;
const int MERAH_AKHIR = 5;
const char* NAMA_FASE[] = {"mobil jalan", "mobil kuning", "semua merah", "silakan menyeberang", "cepat, lampu akan merah", "semua merah"};

const unsigned long HIJAU_MIN = 5000;   // kendaraan minimal 5 dtk hijau
const unsigned long TUNGGU = 3000;      // jeda setelah tombol ditekan
const unsigned long LAMA_KUNING = 2000;
const unsigned long LAMA_AMAN = 1000;   // semua merah sebentar
const unsigned long LAMA_JALAN = 6000;
const unsigned long LAMA_KEDIP = 4000;

int fase = HIJAU_MOBIL;
unsigned long mulaiFase = 0;
unsigned long waktuMinta = 0;
unsigned long tikTerakhir = 0;
bool permintaan = false;
int tombolLalu = LOW;

void lampu(int mMerah, int mKuning, int mHijau, int jMerah, int jHijau) {
  digitalWrite(MOBIL_MERAH, mMerah);
  digitalWrite(MOBIL_KUNING, mKuning);
  digitalWrite(MOBIL_HIJAU, mHijau);
  digitalWrite(JALAN_MERAH, jMerah);
  digitalWrite(JALAN_HIJAU, jHijau);
}

void gantiFase(int f) {
  fase = f;
  mulaiFase = millis();
  Serial.print("Fase: ");
  Serial.println(NAMA_FASE[f]);
}

void setup() {
  pinMode(MOBIL_MERAH, OUTPUT);
  pinMode(MOBIL_KUNING, OUTPUT);
  pinMode(MOBIL_HIJAU, OUTPUT);
  pinMode(JALAN_MERAH, OUTPUT);
  pinMode(JALAN_HIJAU, OUTPUT);
  pinMode(TOMBOL, INPUT);
  Serial.begin(9600);
  gantiFase(HIJAU_MOBIL);
}

void loop() {
  unsigned long kini = millis();

  // 1. tombol: tepi naik dicatat (latch) walau lampu sedang berganti
  int t = digitalRead(TOMBOL);
  if (t == HIGH && tombolLalu == LOW && !permintaan) {
    permintaan = true;
    waktuMinta = kini;
    tone(BUZZER, 880, 120);             // konfirmasi: permintaan diterima
    Serial.println("Permintaan menyeberang diterima - mohon tunggu");
  }
  tombolLalu = t;

  // 2. fase lampu
  unsigned long lama = kini - mulaiFase;
  switch (fase) {
    case HIJAU_MOBIL:
      lampu(LOW, LOW, HIGH, HIGH, LOW);
      if (permintaan && lama >= HIJAU_MIN && kini - waktuMinta >= TUNGGU) gantiFase(KUNING_MOBIL);
      break;
    case KUNING_MOBIL:
      lampu(LOW, HIGH, LOW, HIGH, LOW);
      if (lama >= LAMA_KUNING) gantiFase(MERAH_SEMUA);
      break;
    case MERAH_SEMUA:
      lampu(HIGH, LOW, LOW, HIGH, LOW);
      if (lama >= LAMA_AMAN) {
        permintaan = false;             // permintaan dilayani; tombol berikutnya untuk siklus baru
        gantiFase(JALAN);
      }
      break;
    case JALAN:
      lampu(HIGH, LOW, LOW, LOW, HIGH);
      if (lama >= LAMA_JALAN) gantiFase(JALAN_KEDIP);
      break;
    case JALAN_KEDIP:
      lampu(HIGH, LOW, LOW, LOW, (lama / 250) % 2 == 0 ? HIGH : LOW);
      if (lama >= LAMA_KEDIP) gantiFase(MERAH_AKHIR);
      break;
    default:
      lampu(HIGH, LOW, LOW, HIGH, LOW);
      if (lama >= LAMA_AMAN) gantiFase(HIJAU_MOBIL);
      break;
  }

  // 3. bunyi untuk tunanetra: tik cepat = boleh menyeberang, tik pelan = penanda lokasi tombol
  bool bolehJalan = fase == JALAN || fase == JALAN_KEDIP;
  unsigned long jedaTik = bolehJalan ? 100 : 1000;
  if (kini - tikTerakhir >= jedaTik) {
    tikTerakhir = kini;
    if (bolehJalan) tone(BUZZER, 1600, 25);
    else tone(BUZZER, 500, 15);
  }
  delay(10);
}
`,
    runHint: 'Klik tombol penyeberangan — tunggu lampu kendaraan kuning lalu merah, dengarkan tik cepat saat lampu pejalan kaki hijau.',
    tryIt: [
      'Tekan tombol saat lampu pejalan kaki masih hijau — permintaan dicatat dan siklus berikutnya berjalan setelah kendaraan mendapat 5 detik hijau.',
      'Perpanjang LAMA_JALAN untuk penyeberangan jalan yang lebar.',
      'Ganti nada tik agar lebih mudah dibedakan, mis. 2000 Hz untuk “boleh menyeberang”.',
    ],
    learn: [
      'Fase lampu disimpan dalam satu variabel; switch memilih aturan setiap fase.',
      'Permintaan yang “dikunci” (latch) tidak hilang walau tombol ditekan saat lampu sedang berganti.',
      'Desain inklusif: bunyi tik cepat dan lambat memberi informasi yang sama dengan lampu bagi penyandang tunanetra.',
      'Fase semua-merah memberi jeda aman agar kendaraan yang terlambat sempat berhenti.',
    ],
  },
  {
    id: 'kipas-termostat',
    no: '36',
    level: 'Menengah',
    minutes: 8,
    title: 'Kipas termostat pintar',
    tagline: 'Kecepatan kipas DC lewat L298N mengikuti suhu DHT11: makin panas makin kencang, mati di bawah 27 °C.',
    intro:
      'Kipas angin pintar tidak hanya hidup-mati. Arduino membaca suhu, lalu mengatur kecepatan kipas dengan PWM: mulai berputar pelan pada 28 °C dan penuh pada 40 °C. Di bawah 27 °C kipas berhenti; di antara 27–28 °C (dead band) kipas mempertahankan keadaannya.',
    parts: [
      { id: 'uno', type: 'uno', x: -110, z: -40 },
      { id: 'driver', type: 'l298n', x: 0, z: -40, rot: -90 },
      { id: 'kipas', type: 'motor', x: 120, z: -40, rot: 180, props: { fan: true } },
      { id: 'bb', type: 'breadboard', x: -110, z: 60 },
      { id: 'dht', type: 'dht', x: -110, z: 110, props: { temp: 34, hum: 55, thermal: true } },
      { id: 'baterai', type: 'battery', x: -20, z: 96, rot: -90 },
      { id: 'lcd', type: 'lcd', x: 110, z: 70 },
    ],
    wires: [
      { a: 'uno.5V', b: 'bb.TP2', note: 'Salurkan 5 V dari Uno ke rel (+) atas breadboard.' },
      { a: 'uno.GND', b: 'bb.TN2', note: 'Salurkan GND dari Uno ke rel (−) atas breadboard.' },
      { a: 'bb.TP4', b: 'dht.VCC', note: 'Daya 5 V untuk sensor DHT11.' },
      { a: 'bb.TN4', b: 'dht.GND', note: 'Ground DHT11.' },
      { a: 'uno.D2', b: 'dht.DATA', note: 'Pin D2 membaca suhu dari DHT11.' },
      { a: 'bb.TP8', b: 'lcd.VCC', note: 'Daya 5 V untuk layar LCD 16×2.' },
      { a: 'bb.TN8', b: 'lcd.GND', note: 'Ground layar LCD.' },
      { a: 'uno.A4', b: 'lcd.SDA', note: 'Jalur data I²C LCD ke pin A4.' },
      { a: 'uno.A5', b: 'lcd.SCL', note: 'Jalur clock I²C LCD ke pin A5.' },
      { a: 'baterai.P', b: 'driver.VS', note: 'Baterai 6 V memberi tenaga motor kipas lewat terminal 12V driver.' },
      { a: 'baterai.N', b: 'driver.GND', note: 'Kutub negatif baterai ke GND driver.' },
      { a: 'uno.GND', b: 'driver.GND', note: 'PENTING: satukan GND Arduino dan GND driver agar sinyal terbaca.' },
      { a: 'uno.D9', b: 'driver.ENA', note: 'ENA (PWM D9) mengatur kecepatan kipas.' },
      { a: 'uno.D7', b: 'driver.IN1', note: 'IN1 HIGH + IN2 LOW = kipas berputar ke depan.' },
      { a: 'uno.D6', b: 'driver.IN2', note: 'IN2 menentukan arah putaran kipas.' },
      { a: 'driver.OUT1', b: 'kipas.A', note: 'Keluaran A driver ke terminal motor kipas.' },
      { a: 'driver.OUT2', b: 'kipas.B', note: 'Tukar dua kabel ini bila kipas berputar terbalik.' },
    ],
    code: `// Kipas termostat pintar — DHT11 + L298N + kipas DC (PWM) + LCD 16x2.
#include <DHT.h>
#include <LiquidCrystal_I2C.h>

DHT dht(2, DHT11);
LiquidCrystal_I2C lcd(0x27, 16, 2);
const int ENA = 9;     // kecepatan kipas (PWM)
const int IN1 = 7;     // arah putar kipas
const int IN2 = 6;

const float SUHU_NYALA = 28.0;   // kipas mulai berputar
const float SUHU_MATI = 27.0;    // di bawah ini kipas berhenti (dead band 27-28 C)
const float SUHU_MAKS = 40.0;    // kecepatan penuh
const int PERSEN_MIN = 30;       // putaran minimum agar motor tidak macet

bool kipasNyala = false;

void setup() {
  pinMode(IN1, OUTPUT);
  pinMode(IN2, OUTPUT);
  digitalWrite(IN1, HIGH);       // arah tetap: meniup ke depan
  digitalWrite(IN2, LOW);
  dht.begin();
  lcd.init();
  lcd.backlight();
  Serial.begin(9600);
}

void loop() {
  float t = dht.readTemperature();
  if (isnan(t)) {
    analogWrite(ENA, 0);
    lcd.clear();
    lcd.print("Sensor error!");
    delay(1000);
    return;
  }

  // dead band: nyala pada 28 C, baru mati di bawah 27 C
  if (!kipasNyala && t >= SUHU_NYALA) kipasNyala = true;
  else if (kipasNyala && t < SUHU_MATI) kipasNyala = false;

  int persen = 0;
  if (kipasNyala) {
    persen = map(t * 10, SUHU_NYALA * 10, SUHU_MAKS * 10, PERSEN_MIN, 100);
    persen = constrain(persen, PERSEN_MIN, 100);
  }
  analogWrite(ENA, map(persen, 0, 100, 0, 255));

  lcd.clear();
  lcd.setCursor(0, 0);
  lcd.print("Suhu : ");
  lcd.print(String(t, 1));
  lcd.print(" C");
  lcd.setCursor(0, 1);
  lcd.print("Kipas: ");
  if (kipasNyala) {
    lcd.print(persen);
    lcd.print(" %");
  } else {
    lcd.print("MATI");
  }

  Serial.print("suhu = ");
  Serial.print(t, 1);
  Serial.print(" C -> kipas ");
  Serial.print(persen);
  Serial.println(" %");
  delay(500);
}
`,
    runHint: 'Kipas berputar sekitar 65% pada 34 °C. Klik DHT11 dan geser suhu — kecepatan kipas dan LCD ikut berubah.',
    tryIt: [
      'Naikkan suhu ke 40 °C — kipas berputar penuh (100%).',
      'Turunkan suhu ke 27,5 °C — kipas tetap berputar pelan karena berada di dead band; di 26 °C kipas berhenti.',
      'Ubah PERSEN_MIN menjadi 20 dan amati apakah motor masih sanggup berputar.',
    ],
    learn: [
      'PWM pada pin ENA mengatur tegangan rata-rata ke motor sehingga kecepatannya bisa diatur halus.',
      'map() mengubah rentang suhu 28–40 °C menjadi kecepatan 30–100%.',
      'Dead band (27–28 °C) mencegah kipas hidup-mati terus-menerus saat suhu berada di sekitar ambang.',
      'Motor DC butuh tegangan minimum untuk mulai berputar; di bawahnya motor hanya berdengung.',
    ],
  },
  {
    id: 'timer-dapur',
    no: '37',
    level: 'Menengah',
    minutes: 9,
    title: 'Timer dapur digital',
    tagline: 'Ketik menit:detik di Keypad, hitung mundur di 7-Segment, dan bunyikan alarm saat waktu habis.',
    intro:
      'Ketik waktu dalam format MMSS (mis. 0 1 3 0 = 1 menit 30 detik), tekan A untuk mulai, B untuk jeda/lanjut, dan C untuk menghapus. Hitung mundur memakai millis() sehingga keypad tetap responsif, dan titik dua berkedip setiap setengah detik.',
    parts: [
      { id: 'uno', type: 'uno', x: -110, z: -48 },
      { id: 'disp', type: 'seg7', x: 98, z: -40 },
      { id: 'bb', type: 'breadboard', x: 0, z: 54 },
      { id: 'keypad', type: 'keypad', x: -102, z: 52 },
      { id: 'bip', type: 'buzzer', x: 98, z: 20 },
    ],
    wires: [
      { a: 'uno.5V', b: 'bb.TP2', note: 'Salurkan 5 V dari Uno ke rel (+) atas breadboard.' },
      { a: 'uno.GND', b: 'bb.TN2', note: 'Salurkan GND dari Uno ke rel (−) atas breadboard.' },
      { a: 'bb.TP5', b: 'disp.VCC', note: 'Daya 5 V untuk modul 7-Segment.' },
      { a: 'bb.TN5', b: 'disp.GND', note: 'Ground modul 7-Segment.' },
      { a: 'uno.D10', b: 'disp.CLK', note: 'Pin D10 sebagai clock (CLK) TM1637.' },
      { a: 'uno.D11', b: 'disp.DIO', note: 'Pin D11 sebagai data (DIO) TM1637.' },
      { a: 'uno.D12', b: 'bip.SIG', note: 'Pin D12 membunyikan klik tombol dan alarm.' },
      { a: 'bb.TN10', b: 'bip.GND', note: 'Ground buzzer.' },
      { a: 'uno.D2', b: 'keypad.R1', note: 'Baris 1 keypad ke pin D2.' },
      { a: 'uno.D3', b: 'keypad.R2', note: 'Baris 2 keypad ke pin D3.' },
      { a: 'uno.D4', b: 'keypad.R3', note: 'Baris 3 keypad ke pin D4.' },
      { a: 'uno.D5', b: 'keypad.R4', note: 'Baris 4 keypad ke pin D5.' },
      { a: 'uno.D6', b: 'keypad.C1', note: 'Kolom 1 keypad ke pin D6.' },
      { a: 'uno.D7', b: 'keypad.C2', note: 'Kolom 2 keypad ke pin D7.' },
      { a: 'uno.D8', b: 'keypad.C3', note: 'Kolom 3 keypad ke pin D8.' },
      { a: 'uno.D9', b: 'keypad.C4', note: 'Kolom 4 keypad ke pin D9.' },
    ],
    code: `// Timer dapur digital — Keypad 4x4 + 7-Segment TM1637 + Buzzer, hitung mundur tanpa delay panjang.
#include <Keypad.h>
#include <TM1637Display.h>

${KEYPAD_MAP}
byte pinBaris[BARIS] = {2, 3, 4, 5};
byte pinKolom[KOLOM] = {6, 7, 8, 9};
Keypad keypad = Keypad(makeKeymap(peta), pinBaris, pinKolom, BARIS, KOLOM);
TM1637Display display(10, 11);
const int BUZZER = 12;

// keadaan timer
const int SETEL = 0;
const int JALAN = 1;
const int JEDA = 2;
const int SELESAI = 3;

int status = SETEL;
int masukan = 0;                // angka MMSS yang diketik
unsigned long sisaMs = 0;
unsigned long tickLalu = 0;
unsigned long bipLalu = 0;

void tampilSisa(bool titikDua) {
  unsigned long detik = (sisaMs + 999) / 1000;     // bulatkan ke atas
  int tampil = (detik / 60) * 100 + detik % 60;    // MMSS
  display.showNumberDecEx(tampil, titikDua ? 0x40 : 0, true);
}

void prosesTombol(char k) {
  tone(BUZZER, 1500, 25);                          // klik
  if (k >= '0' && k <= '9' && status == SETEL) {
    masukan = (masukan % 1000) * 10 + (k - '0');   // geser digit ke kiri
    display.showNumberDecEx(masukan, 0x40, true);
  } else if (k == 'A' && status == SETEL) {
    long menit = masukan / 100;
    long detik = masukan % 100;
    sisaMs = (menit * 60 + detik) * 1000;
    if (sisaMs > 0) {
      status = JALAN;
      tickLalu = millis();
      Serial.print("Mulai hitung mundur ");
      Serial.print(menit * 60 + detik);
      Serial.println(" detik");
    }
  } else if (k == 'B') {
    if (status == JALAN) {
      status = JEDA;
      tampilSisa(true);
      Serial.println("Jeda");
    } else if (status == JEDA) {
      status = JALAN;
      tickLalu = millis();
      Serial.println("Lanjut");
    }
  } else if (k == 'C') {
    status = SETEL;
    masukan = 0;
    sisaMs = 0;
    noTone(BUZZER);
    display.showNumberDecEx(0, 0x40, true);
    Serial.println("Hapus");
  }
}

void setup() {
  display.setBrightness(7);
  display.showNumberDecEx(0, 0x40, true);
  Serial.begin(9600);
  Serial.println("Ketik MMSS, A = mulai, B = jeda/lanjut, C = hapus");
}

void loop() {
  char k = keypad.getKey();
  if (k) prosesTombol(k);

  unsigned long kini = millis();
  if (status == JALAN) {
    unsigned long lewat = kini - tickLalu;
    tickLalu = kini;
    if (lewat >= sisaMs) {
      sisaMs = 0;
      status = SELESAI;
      Serial.println("Waktu habis!");
    } else {
      sisaMs -= lewat;
    }
    tampilSisa((sisaMs / 500) % 2 == 0);           // titik dua berkedip
  } else if (status == SELESAI) {
    if (kini - bipLalu >= 400) {                   // bip-bip sampai C ditekan
      bipLalu = kini;
      tone(BUZZER, 2000, 200);
    }
    if ((kini / 400) % 2 == 0) display.showNumberDecEx(0, 0x40, true);
    else display.clear();
  }
  delay(20);
}
`,
    runHint: 'Ketik 0 0 1 0 lalu A di Keypad — 7-Segment menghitung mundur 10 detik dan alarm berbunyi sampai C ditekan.',
    tryIt: [
      'Ketik 0 1 3 0 lalu A untuk 1 menit 30 detik; tekan B untuk jeda, B lagi untuk lanjut.',
      'Tekan C saat alarm berbunyi untuk mematikannya dan mengulang dari 00:00.',
      'Tambahkan tombol D untuk menambah 1 menit saat timer berjalan.',
    ],
    learn: [
      'Waktu tersisa dikurangi selisih millis() setiap putaran, sehingga jeda (B) cukup berhenti mengurangi.',
      'Format MMSS diubah ke detik dengan menit × 60 + detik sebelum dihitung mundur.',
      'Pembagian bulat (sisaMs + 999) / 1000 membulatkan ke atas agar 00:00 baru tampil saat waktu benar-benar habis.',
    ],
  },
  {
    id: 'lengan-pan-tilt',
    no: '38',
    level: 'Menengah',
    minutes: 7,
    title: 'Lengan pan-tilt presisi',
    tagline: 'Gerakkan dua servo sedikit demi sedikit dengan joystick: makin jauh tuas, makin cepat lengan bergerak.',
    intro:
      'Berbeda dari misi kendali joystick biasa, di sini joystick mengatur KECEPATAN, bukan sudut. Lepas tuas dan lengan diam di posisinya — cocok untuk mengarahkan kamera atau lampu sorot dengan presisi. Zona mati mengabaikan goyangan kecil, sudut dibatasi 10–170°, dan tombol tuas mengembalikan lengan ke tengah.',
    parts: [
      { id: 'uno', type: 'uno', x: -102, z: -16 },
      { id: 'pan', type: 'servo', x: 102, z: -38, props: { kind: 'arm' } },
      { id: 'tilt', type: 'servo', x: 102, z: 16, props: { kind: 'cross' } },
      { id: 'bb', type: 'breadboard', x: -4, z: 58 },
      { id: 'joystick', type: 'joystick', x: -102, z: 58 },
    ],
    wires: [
      { a: 'uno.5V', b: 'bb.TP2', note: 'Salurkan 5 V ke rel (+) breadboard.' },
      { a: 'uno.GND', b: 'bb.TN2', note: 'Salurkan GND ke rel (−) breadboard.' },
      { a: 'bb.TP4', b: 'joystick.VCC', note: 'Daya 5 V untuk joystick.' },
      { a: 'bb.TN4', b: 'joystick.GND', note: 'Ground joystick.' },
      { a: 'uno.A0', b: 'joystick.VRX', note: 'A0 membaca sumbu X (menggerakkan Pan).' },
      { a: 'uno.A1', b: 'joystick.VRY', note: 'A1 membaca sumbu Y (menggerakkan Tilt).' },
      { a: 'uno.D2', b: 'joystick.SW', note: 'D2 membaca tombol tuas (aktif LOW) untuk kembali ke tengah.' },
      { a: 'bb.TP8', b: 'pan.VCC', note: 'Daya 5 V servo Pan.' },
      { a: 'bb.TN8', b: 'pan.GND', note: 'Ground servo Pan.' },
      { a: 'uno.D9', b: 'pan.SIG', note: 'Pin D9 menggerakkan servo Pan (kiri-kanan).' },
      { a: 'bb.TP12', b: 'tilt.VCC', note: 'Daya 5 V servo Tilt.' },
      { a: 'bb.TN12', b: 'tilt.GND', note: 'Ground servo Tilt.' },
      { a: 'uno.D10', b: 'tilt.SIG', note: 'Pin D10 menggerakkan servo Tilt (atas-bawah).' },
    ],
    code: `// Lengan pan-tilt presisi — joystick mengatur kecepatan gerak dua servo.
#include <Servo.h>

Servo pan;
Servo tilt;
const int JOY_X = A0;
const int JOY_Y = A1;
const int JOY_SW = 2;

const int TENGAH = 512;
const int ZONA_MATI = 60;          // abaikan goyangan kecil di sekitar tengah
const float LAJU_MAKS = 3.0;       // derajat per putaran loop (20 ms) saat tuas penuh
const int SUDUT_MIN = 10;
const int SUDUT_MAKS = 170;

float sudutPan = 90;
float sudutTilt = 90;
int swLalu = HIGH;
unsigned long logLalu = 0;

float geser(int nilai) {
  int d = nilai - TENGAH;
  if (abs(d) < ZONA_MATI) return 0;      // di zona mati: lengan diam
  return d / 512.0 * LAJU_MAKS;          // makin jauh tuas, makin cepat
}

void setup() {
  pan.attach(9);
  tilt.attach(10);
  pan.write(90);
  tilt.write(90);
  pinMode(JOY_SW, INPUT_PULLUP);
  Serial.begin(9600);
}

void loop() {
  sudutPan = constrain(sudutPan + geser(analogRead(JOY_X)), SUDUT_MIN, SUDUT_MAKS);
  sudutTilt = constrain(sudutTilt + geser(analogRead(JOY_Y)), SUDUT_MIN, SUDUT_MAKS);

  int sw = digitalRead(JOY_SW);
  if (sw == LOW) {                       // tombol tuas ditekan: kembali ke tengah
    sudutPan = 90;
    sudutTilt = 90;
    if (swLalu == HIGH) Serial.println("Kembali ke tengah (90, 90)");
  }
  swLalu = sw;

  pan.write(round(sudutPan));
  tilt.write(round(sudutTilt));

  if (millis() - logLalu >= 250) {
    logLalu = millis();
    Serial.print("pan = ");
    Serial.print(round(sudutPan));
    Serial.print("  tilt = ");
    Serial.println(round(sudutTilt));
  }
  delay(20);
}
`,
    runHint: 'Seret tuas joystick sedikit lalu jauh — lengan bergerak pelan lalu cepat, dan tetap di tempat saat tuas dilepas.',
    tryIt: [
      'Dorong tuas penuh ke kanan dan tahan — servo Pan berhenti di 170°, tidak pernah menabrak ujung 180°.',
      'Klik tombol tuas (SW) untuk mengembalikan kedua servo ke 90°.',
      'Perbesar ZONA_MATI menjadi 120 bila joystick-mu sering bergeser sendiri.',
    ],
    learn: [
      'Kendali kecepatan (incremental) menambahkan sedikit sudut setiap putaran loop, bukan memetakan posisi tuas langsung ke sudut.',
      'Zona mati di sekitar titik tengah membuat lengan benar-benar diam walau joystick tidak tepat di 512.',
      'constrain() menjaga sudut di 10–170° agar servo dan mekanismenya tidak terbentur batas.',
    ],
  },
  {
    id: 'ews-banjir',
    no: '39',
    level: 'Lanjut',
    minutes: 12,
    title: 'Peringatan dini banjir IoT (ESP32)',
    tagline: 'Pantau tinggi air sungai dari jembatan, tampilkan status Siaga di cincin NeoPixel, bunyikan sirene, dan lapor ke server.',
    intro:
      'Sistem peringatan dini (EWS) dipasang di bawah jembatan: HC-SR04 mengukur jarak ke permukaan sungai, ESP32 menghitung tinggi air dan menetapkan status Normal, Siaga 3, Siaga 2, atau Siaga 1. Cincin NeoPixel menunjukkan status, buzzer meraung pada Siaga 1, dan data dikirim ke posko lewat WiFi — makin bahaya, makin sering.',
    parts: [
      { id: 'esp32', type: 'esp32', x: -104, z: -22 },
      { id: 'sonar', type: 'ultrasonic', x: 96, z: -30, rot: 90, props: { distance: 180 } },
      { id: 'bb', type: 'breadboard', x: -4, z: 54 },
      { id: 'neopixel', type: 'neopixel', x: -104, z: 58 },
      { id: 'buzzer', type: 'buzzer', x: 96, z: 40 },
    ],
    wires: [
      { a: 'esp32.VIN', b: 'bb.TP1', note: 'Salurkan 5 V (VIN) ke rel (+) atas breadboard untuk HC-SR04 dan NeoPixel.' },
      { a: 'esp32.GND', b: 'bb.TN1', note: 'Salurkan GND ESP32 ke rel (−) atas breadboard.' },
      { a: 'bb.TP4', b: 'sonar.VCC', note: 'HC-SR04 di jembatan wajib diberi 5 V.' },
      { a: 'bb.TN4', b: 'sonar.GND', note: 'Ground HC-SR04.' },
      { a: 'esp32.D12', b: 'sonar.TRIG', note: 'Pin D12 mengirim pulsa pemicu ke permukaan sungai.' },
      { a: 'esp32.D14', b: 'sonar.ECHO', note: 'Pin D14 mengukur gema dari permukaan air.' },
      { a: 'bb.TP8', b: 'neopixel.VCC', note: 'Daya 5 V cincin NeoPixel.' },
      { a: 'bb.TN8', b: 'neopixel.GND', note: 'Ground NeoPixel.' },
      { a: 'esp32.D4', b: 'neopixel.DIN', note: 'Pin D4 mengirim warna status ke 12 LED.' },
      { a: 'esp32.D27', b: 'buzzer.SIG', note: 'Pin D27 membunyikan sirene Siaga 1.' },
      { a: 'bb.TN12', b: 'buzzer.GND', note: 'Ground buzzer.' },
    ],
    code: `// Peringatan dini banjir — ESP32 + HC-SR04 di jembatan + NeoPixel + buzzer + laporan WiFi.
#include <WiFi.h>
#include <HTTPClient.h>
#include <Adafruit_NeoPixel.h>

const char* SSID = "Posko-Banjir";
const char* PASS = "siaga-2026";

const int TRIG = 12, ECHO = 14;
const int NEO_PIN = 4;
const int BUZZER = 27;
const int TINGGI_SENSOR = 300;   // cm: sensor ke dasar sungai

Adafruit_NeoPixel ring(12, NEO_PIN, NEO_GRB + NEO_KHZ800);

// status peringatan
const int NORMAL = 0;
const int SIAGA3 = 1;   // waspada
const int SIAGA2 = 2;   // kritis
const int SIAGA1 = 3;   // bahaya: evakuasi
const char* NAMA_STATUS[] = {"NORMAL", "SIAGA 3", "SIAGA 2", "SIAGA 1"};
const unsigned long JEDA_KIRIM[] = {10000, 5000, 3000, 1000};   // makin bahaya makin sering

int status = -1;
long tinggiAir = 0;
unsigned long ukurLalu = 0;
unsigned long kirimLalu = 0;

${UKUR_JARAK}

int hitungStatus(long tinggi) {
  if (tinggi >= 250) return SIAGA1;
  if (tinggi >= 200) return SIAGA2;
  if (tinggi >= 150) return SIAGA3;
  return NORMAL;
}

void kirimData() {
  if (WiFi.status() != WL_CONNECTED) {
    Serial.println("WiFi terputus - data tidak terkirim");
    return;
  }
  HTTPClient http;
  http.begin("https://iot.labrobotika.id/api/ews-banjir");
  http.addHeader("Content-Type", "application/json");
  String data = String("{\\"pos\\":\\"Jembatan-1\\",\\"tinggi_cm\\":") + tinggiAir +
                ",\\"status\\":\\"" + NAMA_STATUS[status] + "\\"}";
  int kode = http.POST(data);
  Serial.print("POST ");
  Serial.print(kode);
  Serial.print(" -> ");
  Serial.println(data);
  http.end();
}

void tampilRing(unsigned long kini) {
  int jumlah = 0;
  uint32_t warna = 0;
  if (status == NORMAL) { jumlah = 3; warna = ring.Color(0, 200, 60); }
  else if (status == SIAGA3) { jumlah = 6; warna = ring.Color(255, 200, 0); }
  else if (status == SIAGA2) { jumlah = 9; warna = ring.Color(255, 90, 0); }
  else if (status == SIAGA1) { jumlah = 12; warna = ring.Color(255, 0, 0); }

  bool padam = status == SIAGA1 && (kini / 250) % 2 == 1;   // Siaga 1 berkedip
  ring.clear();
  if (!padam) {
    for (int i = 0; i < jumlah; i++) ring.setPixelColor(i, warna);
  }
  ring.show();
}

void setup() {
  pinMode(TRIG, OUTPUT);
  pinMode(ECHO, INPUT);
  pinMode(BUZZER, OUTPUT);
  Serial.begin(115200);
  ring.begin();
  ring.setBrightness(180);

  WiFi.mode(WIFI_STA);
  WiFi.begin(SSID, PASS);
  int i = 0;
  while (WiFi.status() != WL_CONNECTED) {     // titik biru berputar selama menghubungkan
    ring.clear();
    ring.setPixelColor(i % 12, ring.Color(0, 60, 255));
    ring.show();
    i++;
    delay(100);
  }
  Serial.println("WiFi terhubung - EWS banjir aktif");
}

void loop() {
  unsigned long kini = millis();

  if (kini - ukurLalu >= 200) {
    ukurLalu = kini;
    long jarak = ukurJarak();
    if (jarak > 0) {
      tinggiAir = constrain(TINGGI_SENSOR - jarak, 0, TINGGI_SENSOR);
      int baru = hitungStatus(tinggiAir);
      if (baru != status) {                  // status berubah: langsung lapor
        status = baru;
        Serial.print("Status: ");
        Serial.print(NAMA_STATUS[status]);
        Serial.print(" (tinggi air ");
        Serial.print(tinggiAir);
        Serial.println(" cm)");
        kirimData();
        kirimLalu = kini;
      }
    }
  }

  if (status >= 0 && kini - kirimLalu >= JEDA_KIRIM[status]) {
    kirimLalu = kini;
    kirimData();
  }

  tampilRing(kini);

  if (status == SIAGA1 && (kini / 200) % 2 == 0) tone(BUZZER, 2500);   // sirene putus-putus
  else noTone(BUZZER);
  delay(20);
}
`,
    runHint: 'Klik sensor ultrasonik dan perkecil jarak ke permukaan air (180 → 120 → 80 → 30 cm) — cincin NeoPixel berubah warna dan sirene berbunyi di Siaga 1.',
    tryIt: [
      'Geser jarak ke 30 cm (tinggi air 270 cm) — Siaga 1: 12 LED merah berkedip, sirene berbunyi, dan laporan terkirim tiap detik.',
      'Klik ESP32 di Inspektor untuk melihat jumlah kiriman HTTP dan payload JSON terakhir.',
      'Ubah TINGGI_SENSOR sesuai tinggi jembatan di dekat rumahmu.',
    ],
    learn: [
      'Tinggi air = tinggi sensor dari dasar sungai − jarak sensor ke permukaan air.',
      'Status bertingkat (Normal → Siaga 3 → 2 → 1) membuat informasi mudah dipahami warga.',
      'Laporan dikirim segera saat status berubah dan makin sering saat bahaya — hemat data ketika aman.',
      'ECHO HC-SR04 bertegangan 5 V; pada ESP32 sungguhan pasang pembagi tegangan (mis. 1 kΩ + 2 kΩ) agar pin 3,3 V aman.',
    ],
  },
  {
    id: 'bel-pintu-pintar',
    no: '40',
    level: 'Menengah',
    minutes: 8,
    title: 'Bel pintu pintar (ESP32)',
    tagline: 'Tekan bel: ding-dong berbunyi, OLED menyapa tamu, dan notifikasi terkirim lewat WiFi — dengan jeda anti-iseng 5 detik.',
    intro:
      'Bel pintu pintar mengirim kabar ke ponsel pemilik rumah. Tombol dibaca dengan debounce agar satu tekan dihitung sekali, buzzer memainkan nada ding-dong, layar OLED menampilkan jumlah tamu, lalu ESP32 mengirim JSON lewat HTTP POST. Tekanan beruntun dalam 5 detik diabaikan.',
    parts: [
      { id: 'esp32', type: 'esp32', x: -104, z: -22 },
      { id: 'oled', type: 'oled', x: 96, z: -18 },
      { id: 'bb', type: 'breadboard', x: -4, z: 54 },
      { id: 'tombol', type: 'button', x: -104, z: 58 },
      { id: 'buzzer', type: 'buzzer', x: 96, z: 46 },
    ],
    wires: [
      { a: 'esp32.3V3', b: 'bb.TP2', note: 'Salurkan 3,3 V dari ESP32 ke rel (+) atas breadboard.' },
      { a: 'esp32.GND', b: 'bb.TN2', note: 'Salurkan GND dari ESP32 ke rel (−) atas breadboard.' },
      { a: 'bb.TP4', b: 'tombol.VCC', note: 'Daya 3,3 V untuk tombol bel.' },
      { a: 'bb.TN4', b: 'tombol.GND', note: 'Ground tombol bel.' },
      { a: 'esp32.D15', b: 'tombol.OUT', note: 'Pin D15 membaca tombol bel.' },
      { a: 'bb.TP8', b: 'oled.VCC', note: 'Daya 3,3 V untuk layar OLED.' },
      { a: 'bb.TN8', b: 'oled.GND', note: 'Ground layar OLED.' },
      { a: 'esp32.D21', b: 'oled.SDA', note: 'Data I²C OLED ke pin D21 (SDA).' },
      { a: 'esp32.D22', b: 'oled.SCL', note: 'Clock I²C OLED ke pin D22 (SCL).' },
      { a: 'esp32.D25', b: 'buzzer.SIG', note: 'Pin D25 memainkan nada ding-dong.' },
      { a: 'bb.TN12', b: 'buzzer.GND', note: 'Ground buzzer.' },
    ],
    code: `// Bel pintu pintar — ESP32 + tombol + buzzer + OLED, kirim notifikasi lewat WiFi.
#include <WiFi.h>
#include <HTTPClient.h>
#include <Wire.h>
#include <Adafruit_SSD1306.h>

const char* SSID = "Rumah-WiFi";
const char* PASS = "bel-2026";

const int TOMBOL = 15;
const int BUZZER = 25;
const unsigned long DEBOUNCE = 30;     // ms: abaikan getaran kontak tombol
const unsigned long JEDA_BEL = 5000;   // ms: cegah bel dipencet beruntun

Adafruit_SSD1306 display(128, 64, &Wire, -1);

int bacaLalu = LOW;
int tombolStabil = LOW;
unsigned long ubahLalu = 0;
unsigned long belLalu = 0;
bool pernahBunyi = false;
int jumlahTamu = 0;
bool layarTamu = false;
unsigned long layarLalu = 0;

void layar(String judul, String baris2, String baris3) {
  display.clearDisplay();
  display.setTextSize(2);
  display.setCursor(0, 0);
  display.println(judul);
  display.setTextSize(1);
  display.setCursor(0, 28);
  display.println(baris2);
  display.setCursor(0, 44);
  display.println(baris3);
  display.display();
}

void layarSiaga() {
  layar("Halo!", "Silakan tekan bel", String("Tamu hari ini: ") + jumlahTamu);
}

void dingDong() {
  tone(BUZZER, 1319, 300);   // "ding" (E6)
  delay(350);
  tone(BUZZER, 1047, 500);   // "dong" (C6)
  delay(550);
}

bool kirimNotifikasi() {
  if (WiFi.status() != WL_CONNECTED) return false;
  HTTPClient http;
  http.begin("https://iot.labrobotika.id/api/bel-pintu");
  http.addHeader("Content-Type", "application/json");
  String data = String("{\\"event\\":\\"bel\\",\\"tamu\\":") + jumlahTamu + "}";
  int kode = http.POST(data);
  Serial.print("POST ");
  Serial.print(kode);
  Serial.print(" -> ");
  Serial.println(data);
  http.end();
  return kode == 200;
}

void bunyikanBel() {
  unsigned long kini = millis();
  if (pernahBunyi && kini - belLalu < JEDA_BEL) {
    Serial.println("Bel diabaikan - tunggu jeda 5 detik");
    return;
  }
  pernahBunyi = true;
  belLalu = kini;
  jumlahTamu++;
  Serial.print("Ada tamu ke-");
  Serial.println(jumlahTamu);

  layar("Ada tamu!", String("Tamu ke-") + jumlahTamu, "Mengirim...");
  dingDong();
  bool ok = kirimNotifikasi();
  layar("Ada tamu!", String("Tamu ke-") + jumlahTamu, ok ? "Notifikasi terkirim" : "Gagal kirim notif");
  layarTamu = true;
  layarLalu = millis();
}

void setup() {
  pinMode(TOMBOL, INPUT);
  Serial.begin(115200);
  display.begin(SSD1306_SWITCHCAPVCC, 0x3C);
  display.setTextColor(WHITE);
  layar("Bel", "Menghubungkan WiFi", "");

  WiFi.mode(WIFI_STA);
  WiFi.begin(SSID, PASS);
  while (WiFi.status() != WL_CONNECTED) delay(200);
  Serial.println("WiFi terhubung - bel siap");
  layarSiaga();
}

void loop() {
  // debounce: keadaan tombol baru dipercaya setelah stabil 30 ms
  int baca = digitalRead(TOMBOL);
  if (baca != bacaLalu) {
    ubahLalu = millis();
    bacaLalu = baca;
  }
  if (millis() - ubahLalu >= DEBOUNCE && baca != tombolStabil) {
    tombolStabil = baca;
    if (tombolStabil == HIGH) bunyikanBel();   // hanya saat mulai ditekan
  }

  if (layarTamu && millis() - layarLalu >= 10000) {   // kembali ke layar siaga
    layarTamu = false;
    layarSiaga();
  }
  delay(5);
}
`,
    runHint: 'Tunggu WiFi terhubung, lalu klik tombol bel — dengar ding-dong, lihat OLED, dan pantau jumlah kiriman HTTP di Inspektor ESP32.',
    tryIt: [
      'Klik tombol bel dua kali dengan cepat — tekanan kedua diabaikan karena jeda anti-iseng 5 detik.',
      'Tahan tombol lama — bel hanya berbunyi sekali karena yang dihitung adalah saat tombol mulai ditekan.',
      'Ganti nada ding-dong menjadi tiga nada (mis. 1568, 1319, 1047 Hz).',
    ],
    learn: [
      'Debounce memastikan getaran kontak mekanis tidak terhitung sebagai beberapa tekanan.',
      'Jeda (cooldown) dengan millis() melindungi pemilik rumah dari banjir notifikasi.',
      'HTTP POST berisi JSON adalah cara umum perangkat IoT melapor ke server atau aplikasi ponsel.',
    ],
  },
  {
    id: 'saklar-jarak-jauh',
    no: '41',
    level: 'Lanjut',
    minutes: 10,
    title: 'Saklar lampu jarak jauh (ESP32)',
    tagline: 'ESP32 menanyakan perintah ke server setiap 3 detik lalu menyalakan atau mematikan lampu lewat Relay.',
    intro:
      'Lampu teras bisa dikendalikan dari mana saja. ESP32 rutin mengirim HTTP GET ke server (polling) dan membaca balasannya: teks polos "ON"/"OFF" atau JSON seperti {"lampu":"ON"}. Relay mengikuti perintah itu, dan LED biru di D2 menandakan WiFi tersambung.',
    parts: [
      { id: 'esp32', type: 'esp32', x: -104, z: -22, props: { serverReply: 'OFF' } },
      { id: 'relay', type: 'relay', x: 96, z: -24 },
      { id: 'lampu', type: 'led', x: 148, z: -24, props: { color: 'yellow' } },
      { id: 'bb', type: 'breadboard', x: -4, z: 54 },
      { id: 'ledWifi', type: 'led', x: -104, z: 58, props: { color: 'blue' } },
    ],
    wires: [
      { a: 'esp32.VIN', b: 'bb.TP1', note: 'Salurkan 5 V (VIN) ke rel (+) atas breadboard untuk Relay dan lampu.' },
      { a: 'esp32.GND', b: 'bb.TN1', note: 'Salurkan GND ESP32 ke rel (−) atas breadboard.' },
      { a: 'bb.TP4', b: 'relay.VCC', note: 'Daya 5 V untuk koil modul Relay.' },
      { a: 'bb.TN4', b: 'relay.GND', note: 'Ground modul Relay.' },
      { a: 'esp32.D26', b: 'relay.IN', note: 'Pin D26 menyalakan Relay sesuai perintah server.' },
      { a: 'bb.TP7', b: 'relay.COM', note: 'Sumber daya lampu masuk ke terminal COM Relay.' },
      { a: 'relay.NO', b: 'lampu.SIG', note: 'Terminal NO menyalurkan daya ke lampu teras saat Relay aktif.' },
      { a: 'bb.TN9', b: 'lampu.GND', note: 'Ground lampu teras.' },
      { a: 'esp32.D2', b: 'ledWifi.SIG', note: 'Pin D2 menyalakan LED biru penanda WiFi tersambung.' },
      { a: 'bb.TN13', b: 'ledWifi.GND', note: 'Ground LED penanda WiFi.' },
    ],
    code: `// Saklar lampu jarak jauh — ESP32 polling perintah server tiap 3 detik, lampu lewat Relay.
#include <WiFi.h>
#include <HTTPClient.h>

const char* SSID = "Rumah-WiFi";
const char* PASS = "saklar-2026";
const char* URL_PERINTAH = "https://iot.labrobotika.id/api/saklar/lampu-teras";

const int RELAY = 26;
const int LED_WIFI = 2;                  // LED biru: menyala = WiFi tersambung
const unsigned long JEDA_TANYA = 3000;   // tanya server tiap 3 detik

bool lampu = false;
bool pertama = true;
unsigned long tanyaLalu = 0;

void sambungWiFi() {
  Serial.print("Menghubungkan WiFi");
  WiFi.mode(WIFI_STA);
  WiFi.begin(SSID, PASS);
  while (WiFi.status() != WL_CONNECTED) {
    digitalWrite(LED_WIFI, !digitalRead(LED_WIFI));   // berkedip selama menunggu
    Serial.print(".");
    delay(250);
  }
  digitalWrite(LED_WIFI, HIGH);
  Serial.println(" terhubung!");
}

void aturLampu(bool nyala) {
  if (nyala == lampu) return;
  lampu = nyala;
  digitalWrite(RELAY, nyala ? HIGH : LOW);
  Serial.println(nyala ? "Lampu teras NYALA" : "Lampu teras PADAM");
}

void tanyaServer() {
  HTTPClient http;
  http.begin(URL_PERINTAH);
  int kode = http.GET();
  if (kode == 200) {
    String balasan = http.getString();
    Serial.print("Balasan server: ");
    Serial.println(balasan);
    balasan.toUpperCase();
    // teks polos "ON"/"OFF" atau JSON {"lampu":"ON"} — periksa OFF lebih dulu
    if (balasan.indexOf("OFF") >= 0) aturLampu(false);
    else if (balasan.indexOf("ON") >= 0) aturLampu(true);
  } else {
    Serial.print("GET gagal, kode ");
    Serial.println(kode);
  }
  http.end();
}

void setup() {
  pinMode(RELAY, OUTPUT);
  pinMode(LED_WIFI, OUTPUT);
  digitalWrite(RELAY, LOW);
  Serial.begin(115200);
  sambungWiFi();
}

void loop() {
  if (WiFi.status() != WL_CONNECTED) {   // sambung ulang bila WiFi putus
    digitalWrite(LED_WIFI, LOW);
    sambungWiFi();
  }

  unsigned long kini = millis();
  if (pertama || kini - tanyaLalu >= JEDA_TANYA) {
    pertama = false;
    tanyaLalu = kini;
    tanyaServer();
  }
  delay(20);
}
`,
    runHint: 'Tunggu LED biru WiFi menyala. Klik ESP32 dan ubah balasan server menjadi ON — dalam 3 detik Relay dan lampu teras menyala.',
    tryIt: [
      'Ubah balasan server di Inspektor ESP32 menjadi {"lampu":"ON"} — format JSON juga dikenali.',
      'Perhatikan Serial: setiap 3 detik ESP32 mengirim GET dan mencetak balasan server.',
      'Ubah JEDA_TANYA menjadi 10000 dan bandingkan seberapa cepat lampu merespons perintah.',
    ],
    learn: [
      'Polling: perangkat bertanya ke server secara berkala karena server tidak bisa “menghubungi” ESP32 di balik router rumah.',
      'indexOf() mencari potongan teks di mana saja dalam balasan; bila balasan bisa memuat kedua kata (mis. "ON->OFF"), urutan pemeriksaan menentukan hasilnya — periksa "OFF" lebih dulu agar lampu memilih keadaan aman.',
      'Jeda polling adalah tawar-menawar antara kecepatan respons dan hemat kuota/daya.',
      'Untuk JSON yang rumit gunakan pustaka ArduinoJson; indexOf() cukup untuk perintah sederhana.',
    ],
  },
];

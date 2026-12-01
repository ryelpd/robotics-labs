// Misi 85–94 paket sekolah (P5 & IPA): bel sekolah RTC, hidroponik, detak jantung, panel surya, titrasi,
// kebisingan kelas, line follower PID, kualitas air minum, jam meja, dan penghitung pengunjung perpustakaan.
import type { Mission } from './missions';

/** kalibrasi 2 titik sensor pH (dipakai beberapa misi) */
const BACA_PH = `// hasil kalibrasi 2 titik sensor pH ini: celupkan probe ke larutan buffer, catat tegangannya
const float V_PH686 = 2.575;   // tegangan Po di buffer pH 6,86
const float V_PH401 = 3.084;   // tegangan Po di buffer pH 4,01

float bacaTegangan(int pin) {          // rata-rata 20 sampel agar bacaan stabil
  long total = 0;
  for (int i = 0; i < 20; i++) {
    total += analogRead(pin);
    delay(2);
  }
  return total / 20.0 * 5.0 / 1023.0;
}

float bacaPH() {
  float v = bacaTegangan(PIN_PH);
  float kemiringan = (V_PH401 - V_PH686) / (6.86 - 4.01);   // volt per satuan pH (±0,18 V)
  return 6.86 + (V_PH686 - v) / kemiringan;                 // makin asam, tegangan makin tinggi
}`;

const BACA_TDS = `float bacaTDS() {
  float v = bacaTegangan(PIN_TDS);
  float v25 = v / (1.0 + 0.02 * (SUHU_AIR - 25.0));   // kompensasi suhu: daya hantar naik 2 %/°C
  return (133.42 * v25 * v25 * v25 - 255.86 * v25 * v25 + 857.39 * v25) * 0.5;  // rumus pabrik (ppm)
}`;

export const MISSIONS_P5: Mission[] = [
  // ───────────────────────── 85 ─────────────────────────
  {
    id: 'bel-sekolah-rtc',
    no: '85',
    level: 'Menengah',
    minutes: 15,
    title: 'Bel sekolah otomatis',
    tagline: 'Jam RTC DS3231 membunyikan bel sesuai jadwal pelajaran — hari Jumat pulang lebih awal.',
    intro:
      'Di banyak sekolah, petugas TU masih memencet bel setiap pergantian jam pelajaran. Kita otomatiskan! Modul RTC DS3231 menyimpan tanggal dan jam (tetap berjalan walau listrik padam berkat baterai CR2032). Arduino membaca jam lewat I²C, mencocokkannya dengan jadwal Senin–Kamis atau jadwal Jumat yang lebih pendek, lalu menyalakan relay bel listrik. LCD menampilkan jam dan bel berikutnya.',
    parts: [
      { id: 'uno', type: 'uno', x: -112, z: -50 },
      { id: 'lcd', type: 'lcd', x: 20, z: -72 },
      { id: 'rtc', type: 'rtc', x: 120, z: -72, props: { time: '2026-07-17T06:59:50' } },
      { id: 'bb', type: 'breadboard', x: -4, z: 40 },
      { id: 'relay', type: 'relay', x: -122, z: 50 },
      { id: 'bel', type: 'buzzer', x: 100, z: 40 },
    ],
    wires: [
      { a: 'uno.5V', b: 'bb.TP2', note: 'Salurkan 5 V dari Uno ke rel (+) breadboard.' },
      { a: 'uno.GND', b: 'bb.TN2', note: 'Salurkan GND dari Uno ke rel (−) breadboard.' },
      { a: 'bb.TP5', b: 'lcd.VCC', note: 'Daya 5 V untuk LCD 16×2.' },
      { a: 'bb.TN5', b: 'lcd.GND', note: 'Ground LCD.' },
      { a: 'uno.A4', b: 'lcd.SDA', note: 'Data I²C LCD ke A4.' },
      { a: 'uno.A5', b: 'lcd.SCL', note: 'Clock I²C LCD ke A5.' },
      { a: 'bb.TP8', b: 'rtc.VCC', note: 'Daya 5 V untuk modul RTC DS3231.' },
      { a: 'bb.TN8', b: 'rtc.GND', note: 'Ground modul RTC.' },
      { a: 'uno.SDA', b: 'rtc.SDA', note: 'SDA RTC ke pin SDA — satu bus I²C dengan LCD (alamat berbeda: 0x68 dan 0x27).' },
      { a: 'uno.SCL', b: 'rtc.SCL', note: 'SCL RTC ke pin SCL.' },
      { a: 'bb.TP11', b: 'relay.VCC', note: 'Daya koil relay.' },
      { a: 'bb.TN11', b: 'relay.GND', note: 'Ground relay.' },
      { a: 'uno.D7', b: 'relay.IN', note: 'D7 menyalakan relay bel.' },
      { a: 'bb.TP14', b: 'relay.COM', note: 'Sumber daya bel masuk ke COM relay.' },
      { a: 'relay.NO', b: 'bel.SIG', note: 'NO → bel listrik: berbunyi selama relay aktif.' },
      { a: 'bb.TN14', b: 'bel.GND', note: 'Ground bel.' },
    ],
    code: `// Bel sekolah otomatis — RTC DS3231 + LCD 16x2 + relay bel listrik.
#include <Wire.h>
#include <RTClib.h>
#include <LiquidCrystal_I2C.h>

RTC_DS3231 rtc;                       // jam waktu nyata, alamat I2C 0x68
LiquidCrystal_I2C lcd(0x27, 16, 2);   // layar di bus I2C yang sama, alamat 0x27
const int RELAY_BEL = 7;

const char* HARI[] = {"Min", "Sen", "Sel", "Rab", "Kam", "Jum", "Sab"};

// Jadwal Senin–Kamis, ditulis jam x 100 + menit (07:40 -> 740). 1 JP = 40 menit.
const int JADWAL_SK[] = {700, 740, 820, 900, 940, 1000, 1040, 1120, 1200, 1230, 1310, 1350};
const char* KET_SK[] = {"Masuk", "JP 2", "JP 3", "JP 4", "Istirahat", "JP 5",
                        "JP 6", "JP 7", "Ishoma", "JP 8", "JP 9", "Pulang"};
const byte BUNYI_SK[] = {3, 1, 1, 1, 3, 1, 1, 1, 3, 1, 1, 3};   // 3x = masuk/istirahat/pulang
const int N_SK = 12;

// Jadwal Jumat lebih pendek: pulang 11:20 agar siswa bisa sholat Jumat.
const int JADWAL_JUM[] = {700, 740, 820, 900, 920, 1000, 1040, 1120};
const char* KET_JUM[] = {"Masuk", "JP 2", "JP 3", "Istirahat", "JP 4", "JP 5", "JP 6", "Pulang"};
const byte BUNYI_JUM[] = {3, 1, 1, 3, 1, 1, 1, 3};
const int N_JUM = 8;

long sudahBunyi = -1;  // hari x 10000 + HHMM bel terakhir, agar tidak berulang dalam 1 menit

void cetak2(int v) {   // angka 2 digit: 7 -> "07"
  if (v < 10) lcd.print('0');
  lcd.print(v);
}

void bunyikan(int kali) {
  for (int i = 0; i < kali; i++) {
    digitalWrite(RELAY_BEL, HIGH);    // relay ON -> bel berdering
    delay(kali == 1 ? 3000 : 1200);
    digitalWrite(RELAY_BEL, LOW);
    delay(600);
  }
}

void setup() {
  Serial.begin(9600);
  pinMode(RELAY_BEL, OUTPUT);
  lcd.init();
  lcd.backlight();
  if (!rtc.begin()) {
    Serial.println("RTC tidak ditemukan - periksa kabel SDA/SCL");
    while (1);
  }
  if (rtc.lostPower()) {                              // baterai baru / jam belum pernah diatur
    rtc.adjust(DateTime(F(__DATE__), F(__TIME__)));   // atur ke jam saat sketsa diunggah
    Serial.println("Jam RTC diatur ke waktu unggah sketsa");
  }
}

void loop() {
  DateTime now = rtc.now();
  int hari = now.dayOfTheWeek();                // 0 = Minggu, 5 = Jumat, 6 = Sabtu
  int hhmm = now.hour() * 100 + now.minute();
  bool jumat = (hari == 5);
  bool libur = (hari == 0 || hari == 6);
  int n = jumat ? N_JUM : N_SK;

  // baris 1: hari & jam
  lcd.setCursor(0, 0);
  lcd.print(HARI[hari]);
  lcd.print("  ");
  cetak2(now.hour());
  lcd.print(':');
  cetak2(now.minute());
  lcd.print(':');
  cetak2(now.second());
  lcd.print("   ");

  // baris 2: bel berikutnya hari ini
  int berikut = -1;
  for (int i = 0; i < n && !libur; i++) {
    int j = jumat ? JADWAL_JUM[i] : JADWAL_SK[i];
    if (j > hhmm) {
      berikut = i;
      break;
    }
  }
  lcd.setCursor(0, 1);
  if (libur) {
    lcd.print("Hari libur      ");
  } else if (berikut < 0) {
    lcd.print("Sekolah selesai ");
  } else {
    int j = jumat ? JADWAL_JUM[berikut] : JADWAL_SK[berikut];
    cetak2(j / 100);
    lcd.print(':');
    cetak2(j % 100);
    lcd.print(' ');
    lcd.print(jumat ? KET_JUM[berikut] : KET_SK[berikut]);
    lcd.print("          ");
  }

  // sudah waktunya bel?
  for (int i = 0; i < n && !libur; i++) {
    int j = jumat ? JADWAL_JUM[i] : JADWAL_SK[i];
    if (j == hhmm && sudahBunyi != hari * 10000L + hhmm) {
      sudahBunyi = hari * 10000L + hhmm;
      Serial.print("BEL ");
      Serial.print(HARI[hari]);
      Serial.print(' ');
      Serial.print(j / 100);
      Serial.print(':');
      if (j % 100 < 10) Serial.print('0');
      Serial.print(j % 100);
      Serial.print(" - ");
      Serial.println(jumat ? KET_JUM[i] : KET_SK[i]);
      bunyikan(jumat ? BUNYI_JUM[i] : BUNYI_SK[i]);
    }
  }
  delay(200);
}
`,
    runHint: 'RTC diatur ke Jumat 06:59:50 — tunggu 10 detik: bel masuk berdering 3 kali. Klik modul RTC untuk mencoba jam lain, mis. Kamis vs Jumat pukul 11:19:50.',
    tryIt: [
      'Klik RTC, atur ke Kamis 11:19:50 lalu Jumat 11:19:50. Bandingkan: Kamis "JP 7" (1 kali), Jumat "Pulang" (3 kali).',
      'Matikan daya 1 menit lalu nyalakan lagi — jam tetap benar karena baterai CR2032. Lepas centang baterai dan ulangi.',
      'Tambahkan jadwal upacara Senin pukul 06:45 (hari == 1) dengan bel 5 kali.',
    ],
    learn: [
      'RTC DS3231 menyimpan detik, menit, jam, tanggal di register dan terus menghitung memakai baterai cadangan.',
      'Banyak modul bisa berbagi satu bus I²C (SDA/SCL) selama alamatnya berbeda: LCD 0x27, RTC 0x68.',
      'rtc.lostPower() bernilai true bila jam pernah kehilangan daya total — saat itu jam perlu diatur ulang dengan rtc.adjust().',
      'Jadwal disimpan dalam larik (array) jam×100+menit sehingga mudah dibandingkan dengan satu bilangan.',
    ],
  },

  // ───────────────────────── 86 ─────────────────────────
  {
    id: 'hidroponik-pintar',
    no: '86',
    level: 'Lanjut',
    minutes: 15,
    title: 'Hidroponik pintar',
    tagline: 'Sensor pH dan TDS menjaga larutan nutrisi selada; pompa dosis menambah AB mix secara otomatis.',
    intro:
      'Tanaman hidroponik mengambil unsur hara dari larutan nutrisi AB mix. Kepekatannya diukur dengan TDS (ppm): selada tumbuh baik pada 560–840 ppm, dengan pH 5,5–6,5 agar unsur hara mudah diserap akar. Bak nutrisi 5 L ini baru diisi air baku (±150 ppm). Arduino mengukur TDS dengan kompensasi suhu, menyalakan pompa dosis 3 detik bila nutrisi kurang, lalu menunggu larutan teraduk sebelum mengukur lagi. LED merah menyala bila pH di luar rentang ideal.',
    parts: [
      { id: 'uno', type: 'uno', x: -118, z: -60 },
      { id: 'lcd', type: 'lcd', x: 10, z: -84 },
      { id: 'ph', type: 'ph', x: 104, z: -66, props: { sample: 'hidroponik', temp: 27 } },
      { id: 'tds', type: 'tds', x: 104, z: 2, props: { sample: 'hidroponik', temp: 27 } },
      { id: 'bb', type: 'breadboard', x: -12, z: 18 },
      { id: 'relay', type: 'relay', x: -126, z: 46 },
      { id: 'pompa', type: 'pump', x: 110, z: 78, props: { dose: 'nutrisi', flow: 1.5 } },
      { id: 'led', type: 'led', x: -40, z: 88, props: { color: 'red' } },
    ],
    wires: [
      { a: 'uno.5V', b: 'bb.TP2', note: 'Salurkan 5 V ke rel (+) breadboard.' },
      { a: 'uno.GND', b: 'bb.TN2', note: 'Salurkan GND ke rel (−) breadboard.' },
      { a: 'bb.TP4', b: 'lcd.VCC', note: 'Daya LCD.' },
      { a: 'bb.TN4', b: 'lcd.GND', note: 'Ground LCD.' },
      { a: 'uno.A4', b: 'lcd.SDA', note: 'Data I²C LCD.' },
      { a: 'uno.A5', b: 'lcd.SCL', note: 'Clock I²C LCD.' },
      { a: 'bb.TP7', b: 'ph.VCC', note: 'Modul pH PH-4502C wajib 5 V.' },
      { a: 'bb.TN7', b: 'ph.GND', note: 'Ground modul pH.' },
      { a: 'uno.A0', b: 'ph.PO', note: 'Keluaran Po (tegangan pH) ke A0.' },
      { a: 'bb.TP10', b: 'tds.VCC', note: 'Daya sensor TDS.' },
      { a: 'bb.TN10', b: 'tds.GND', note: 'Ground sensor TDS.' },
      { a: 'uno.A1', b: 'tds.A', note: 'Keluaran analog TDS ke A1.' },
      { a: 'bb.TP13', b: 'relay.VCC', note: 'Daya relay pompa.' },
      { a: 'bb.TN13', b: 'relay.GND', note: 'Ground relay.' },
      { a: 'uno.D7', b: 'relay.IN', note: 'D7 menyalakan pompa dosis lewat relay.' },
      { a: 'bb.TP16', b: 'relay.COM', note: 'Sumber 5 V ke COM relay.' },
      { a: 'relay.NO', b: 'pompa.P', note: 'NO → (+) pompa dosis nutrisi.' },
      { a: 'bb.TN16', b: 'pompa.N', note: '(−) pompa ke ground.' },
      { a: 'uno.D8', b: 'led.SIG', note: 'LED peringatan pH di D8.' },
      { a: 'bb.TN19', b: 'led.GND', note: 'Ground LED.' },
    ],
    code: `// Hidroponik pintar — sensor pH + TDS, pompa dosis nutrisi AB mix, LCD 16x2.
#include <LiquidCrystal_I2C.h>

LiquidCrystal_I2C lcd(0x27, 16, 2);
const int PIN_PH = A0;
const int PIN_TDS = A1;
const int RELAY_POMPA = 7;    // pompa dosis larutan AB mix pekat
const int LED_PH = 8;         // menyala bila pH di luar 5,5–6,5

const float SUHU_AIR = 27.0;  // °C, ukur dengan termometer
const int TDS_MIN = 650;      // ppm: di bawah ini nutrisi ditambah (selada 560–840 ppm)

${BACA_PH}

${BACA_TDS}

void setup() {
  Serial.begin(9600);
  pinMode(RELAY_POMPA, OUTPUT);
  pinMode(LED_PH, OUTPUT);
  lcd.init();
  lcd.backlight();
}

void loop() {
  float ph = bacaPH();
  float tds = bacaTDS();

  lcd.setCursor(0, 0);
  lcd.print("pH ");
  lcd.print(ph, 2);
  lcd.print("  ");
  lcd.print((int)tds);
  lcd.print("ppm   ");

  Serial.print("pH = ");
  Serial.print(ph, 2);
  Serial.print("  TDS = ");
  Serial.print(tds, 0);
  Serial.println(" ppm");

  bool phBaik = (ph >= 5.5 && ph <= 6.5);
  digitalWrite(LED_PH, phBaik ? LOW : HIGH);

  lcd.setCursor(0, 1);
  if (tds < TDS_MIN) {
    lcd.print("Tambah nutrisi  ");
    Serial.println("Nutrisi kurang -> pompa AB mix 3 detik");
    digitalWrite(RELAY_POMPA, HIGH);
    delay(3000);
    digitalWrite(RELAY_POMPA, LOW);
    lcd.setCursor(0, 1);
    lcd.print("Mengaduk...     ");
    delay(8000);                       // tunggu larutan tercampur sebelum mengukur lagi
  } else {
    lcd.print(phBaik ? "Nutrisi OK      " : "Cek pH!         ");
    delay(1000);
  }
}
`,
    runHint: 'Bak berisi air baku ±150 ppm, pH 7,2 (LED merah menyala). Pompa menambah AB mix bertahap; amati TDS naik dan pH turun ke rentang ideal.',
    tryIt: [
      'Klik sensor pH dan ubah larutan ke "Air sumur bor" — apa yang terjadi pada TDS dan pompa?',
      'Ubah suhu air di Inspector TDS menjadi 35 °C tetapi biarkan SUHU_AIR = 27 di kode. Mengapa bacaan TDS jadi terlalu tinggi?',
      'Tambahkan relay kedua untuk pompa pH-down (pilih cairan "pH-down" di Inspector pompa) bila pH > 6,5.',
    ],
    learn: [
      'TDS (Total Dissolved Solids) dihitung dari daya hantar listrik larutan: makin banyak ion terlarut, makin tinggi.',
      'Daya hantar naik ±2 % per °C, jadi bacaan TDS harus dikompensasi ke suhu acuan 25 °C.',
      'Sensor pH perlu kalibrasi 2 titik dengan larutan buffer; kemiringannya ±59 mV/pH di probe × penguatan modul.',
      'Kendali dosis + jeda pengadukan mencegah dosis berlebih karena larutan belum tercampur rata.',
    ],
  },

  // ───────────────────────── 87 ─────────────────────────
  {
    id: 'detak-jantung',
    no: '87',
    level: 'Menengah',
    minutes: 12,
    title: 'Detak jantung sebelum & sesudah olahraga',
    tagline: 'Pulse Sensor membaca denyut nadi di ujung jari; Arduino menghitung BPM dari jarak antardetak.',
    intro:
      'Setiap kali jantung memompa, pembuluh darah di ujung jari sedikit mengembang sehingga lebih banyak cahaya hijau yang diserap. Pulse Sensor mengubahnya menjadi gelombang (fotopletismografi, PPG). Arduino mendeteksi setiap puncak, mengukur jarak antardetak (IBI, milidetik), lalu menghitung BPM = 60000 ÷ IBI. Ukur denyutmu saat istirahat, lalu sesudah lari di tempat, dan amati pemulihannya.',
    parts: [
      { id: 'uno', type: 'uno', x: -104, z: -40 },
      { id: 'lcd', type: 'lcd', x: 30, z: -66 },
      { id: 'bb', type: 'breadboard', x: -4, z: 46 },
      { id: 'pulsa', type: 'pulse', x: 100, z: 20 },
      { id: 'led', type: 'led', x: 96, z: 70, props: { color: 'red' } },
    ],
    wires: [
      { a: 'uno.5V', b: 'bb.TP2', note: 'Salurkan 5 V ke rel (+) breadboard.' },
      { a: 'uno.GND', b: 'bb.TN2', note: 'Salurkan GND ke rel (−) breadboard.' },
      { a: 'bb.TP6', b: 'pulsa.VCC', note: 'Kabel merah (+) Pulse Sensor ke 5 V.' },
      { a: 'bb.TN6', b: 'pulsa.GND', note: 'Kabel hitam (−) ke GND.' },
      { a: 'uno.A0', b: 'pulsa.SIG', note: 'Kabel ungu (S) — sinyal denyut — ke A0.' },
      { a: 'uno.D13', b: 'led.SIG', note: 'LED berkedip setiap detak (D13).' },
      { a: 'bb.TN10', b: 'led.GND', note: 'Ground LED.' },
      { a: 'bb.TP14', b: 'lcd.VCC', note: 'Daya 5 V LCD.' },
      { a: 'bb.TN14', b: 'lcd.GND', note: 'Ground LCD.' },
      { a: 'uno.A4', b: 'lcd.SDA', note: 'Data I²C LCD.' },
      { a: 'uno.A5', b: 'lcd.SCL', note: 'Clock I²C LCD.' },
    ],
    code: `// Detak jantung — Pulse Sensor + LCD: bandingkan BPM sebelum & sesudah olahraga.
#include <LiquidCrystal_I2C.h>

LiquidCrystal_I2C lcd(0x27, 16, 2);
const int PIN_PULSA = A0;
const int LED_DETAK = 13;
const int AMBANG = 550;            // sinyal di atas ini = puncak gelombang (1 detak)

unsigned long detakTerakhir = 0;   // waktu detak sebelumnya (ms)
bool diPuncak = false;
int ibi[5];                        // 5 jarak antardetak terakhir
int jumlahIbi = 0;
int bpm = 0;

void tampil() {
  lcd.setCursor(0, 0);
  lcd.print("Detak: ");
  if (bpm > 0) lcd.print(bpm); else lcd.print("--");
  lcd.print(" BPM   ");
  lcd.setCursor(0, 1);
  if (bpm == 0) lcd.print("Letakkan jari   ");
  else if (bpm < 60) lcd.print("Lambat (<60)    ");
  else if (bpm <= 100) lcd.print("Normal istirahat");
  else lcd.print("Cepat (>100)    ");
}

void setup() {
  Serial.begin(9600);
  pinMode(LED_DETAK, OUTPUT);
  lcd.init();
  lcd.backlight();
  tampil();
}

void loop() {
  int sinyal = analogRead(PIN_PULSA);
  unsigned long kini = millis();

  // tepi naik melewati ambang = satu detak (abaikan < 300 ms: maksimal 200 BPM)
  if (sinyal > AMBANG && !diPuncak && kini - detakTerakhir > 300) {
    diPuncak = true;
    digitalWrite(LED_DETAK, HIGH);
    if (detakTerakhir > 0 && kini - detakTerakhir < 2000) {
      for (int i = 4; i > 0; i--) ibi[i] = ibi[i - 1];   // geser riwayat
      ibi[0] = kini - detakTerakhir;
      if (jumlahIbi < 5) jumlahIbi++;
      long total = 0;
      for (int i = 0; i < jumlahIbi; i++) total += ibi[i];
      bpm = 60000UL / (total / jumlahIbi);              // 60000 ms per menit
      Serial.print("IBI = ");
      Serial.print(ibi[0]);
      Serial.print(" ms   BPM = ");
      Serial.println(bpm);
      tampil();
    }
    detakTerakhir = kini;
  }
  if (sinyal < AMBANG - 25 && diPuncak) {
    diPuncak = false;
    digitalWrite(LED_DETAK, LOW);
  }
  if (bpm > 0 && kini - detakTerakhir > 3000) {   // 3 detik tanpa detak: jari dilepas
    bpm = 0;
    jumlahIbi = 0;
    Serial.println("Tidak ada denyut - letakkan jari di sensor");
    tampil();
  }
  delay(10);                        // ±100 sampel per detik
}
`,
    runHint: 'Lihat LED berkedip tiap detak dan BPM di LCD (±72). Klik Pulse Sensor, pilih "Sesudah olahraga", lalu amati BPM turun perlahan selama ±2 menit.',
    tryIt: [
      'Catat BPM tiap 15 detik setelah memilih "Sesudah olahraga" — buat grafik pemulihan denyut di LKPD.',
      'Naikkan derau sampai 100 % — apakah deteksi masih tepat? Coba naikkan AMBANG menjadi 580.',
      'Ganti rumus menjadi 60000 / ibi tanpa UL. Mengapa hasilnya salah di Arduino Uno?',
    ],
    learn: [
      'Pulse Sensor memakai fotopletismografi (PPG): volume darah di jari berubah setiap jantung memompa.',
      'BPM = 60000 ÷ IBI (ms); rata-rata beberapa IBI membuat angka lebih stabil.',
      'Denyut istirahat remaja 60–100 BPM; setelah olahraga naik lalu pulih — makin bugar, makin cepat pulih.',
      'int di Uno hanya 16 bit (maks 32767), jadi 60000 harus ditulis 60000UL (unsigned long).',
    ],
  },

  // ───────────────────────── 88 ─────────────────────────
  {
    id: 'panel-surya',
    no: '88',
    level: 'Menengah',
    minutes: 12,
    title: 'Panel surya & efisiensi energi',
    tagline: 'Ukur tegangan, arus, dan daya panel surya 6 V pada berbagai sudut cahaya; hitung energi dan efisiensinya.',
    intro:
      'Panel surya mengubah energi cahaya menjadi energi listrik. Arduino tidak boleh menerima 7 V langsung, jadi tegangan panel diukur lewat modul sensor tegangan (pembagi 1:5). Karena resistor beban diketahui (47 Ω), arus dihitung dengan hukum Ohm (I = V/R), daya P = V × I, dan energi E = P × t dijumlahkan setiap detik. Ubah sudut panel dan terang lampu ruang untuk menyelidiki faktor yang memengaruhi daya.',
    parts: [
      { id: 'uno', type: 'uno', x: -110, z: -40 },
      { id: 'lcd', type: 'lcd', x: 20, z: -72 },
      { id: 'panel', type: 'solar', x: 80, z: 40, props: { tilt: 0, load: 47 } },
    ],
    wires: [
      { a: 'uno.GND', b: 'panel.GND', note: 'Kutub (−) panel disatukan dengan GND Arduino.' },
      { a: 'uno.A0', b: 'panel.S', note: 'Pin S sensor tegangan (V panel ÷ 5) ke A0.' },
      { a: 'uno.5V', b: 'lcd.VCC', note: 'Daya LCD.' },
      { a: 'uno.GND2', b: 'lcd.GND', note: 'Ground LCD.' },
      { a: 'uno.A4', b: 'lcd.SDA', note: 'Data I²C LCD.' },
      { a: 'uno.A5', b: 'lcd.SCL', note: 'Clock I²C LCD.' },
    ],
    code: `// Panel surya & efisiensi energi — ukur V, I, P, dan energi panel 6 V.
#include <LiquidCrystal_I2C.h>

LiquidCrystal_I2C lcd(0x27, 16, 2);
const int PIN_SENSOR = A0;        // pin S modul sensor tegangan = V panel / 5
const float R_BEBAN = 47.0;       // ohm, resistor beban di papan panel
const float LUAS_PANEL = 0.0066;  // m2 (110 mm x 60 mm)
const float IRADIASI = 1000.0;    // W/m2 cahaya tegak lurus (matahari siang; ukur dengan solar power meter)

float energi_mWh = 0;
float dayaMaks = 0;
unsigned long tadi = 0;

void setup() {
  Serial.begin(9600);
  lcd.init();
  lcd.backlight();
  tadi = millis();
}

void loop() {
  long total = 0;
  for (int i = 0; i < 16; i++) total += analogRead(PIN_SENSOR);
  float vSensor = total / 16.0 * 5.0 / 1023.0;
  float v = vSensor * 5.0;               // kembalikan pembagi tegangan 1:5
  float i_mA = v / R_BEBAN * 1000.0;     // hukum Ohm: I = V / R
  float p_mW = v * i_mA;                 // daya: P = V x I
  unsigned long kini = millis();
  energi_mWh += p_mW * (kini - tadi) / 3600000.0;   // energi: E = P x t (1 jam = 3.600.000 ms)
  tadi = kini;
  if (p_mW > dayaMaks) dayaMaks = p_mW;
  float efisiensi = p_mW / 1000.0 / (IRADIASI * LUAS_PANEL) * 100.0;

  lcd.setCursor(0, 0);
  lcd.print(v, 2);
  lcd.print("V ");
  lcd.print(i_mA, 1);
  lcd.print("mA   ");
  lcd.setCursor(0, 1);
  lcd.print("P=");
  lcd.print(p_mW, 0);
  lcd.print("mW ");
  lcd.print(efisiensi, 1);
  lcd.print("%   ");

  Serial.print("V = ");
  Serial.print(v, 2);
  Serial.print(" V  I = ");
  Serial.print(i_mA, 1);
  Serial.print(" mA  P = ");
  Serial.print(p_mW, 0);
  Serial.print(" mW  efisiensi = ");
  Serial.print(efisiensi, 1);
  Serial.print(" %  E = ");
  Serial.print(energi_mWh, 3);
  Serial.println(" mWh");
  delay(1000);
}
`,
    runHint: 'Lampu ruang 100 % ≈ 1000 W/m² (matahari siang). Klik panel surya: ubah sudut datang cahaya (0°, 30°, 60°, 90°) dan resistor beban, lalu catat daya di LCD.',
    tryIt: [
      'Isi tabel LKPD: daya pada sudut 0°, 15°, 30°, 45°, 60°, 75°, 90°. Bandingkan dengan P₀ × cos θ.',
      'Coba resistor beban 10, 22, 47, 100, 220 Ω. Beban mana yang menghasilkan daya terbesar?',
      'Geser penggeser Lampu ruang ke 30 % (mendung). Berapa persen daya turun?',
    ],
    learn: [
      'Daya listrik P = V × I; arus dihitung dari tegangan di resistor yang diketahui (hukum Ohm).',
      'Energi = daya × waktu: 1 mWh = daya 1 mW selama 1 jam.',
      'Efisiensi panel = daya listrik ÷ (iradiasi × luas). Panel polikristal sekitar 14–17 %.',
      'Daya terbesar dicapai saat cahaya tegak lurus panel dan beban cocok dengan titik daya maksimum (MPP).',
    ],
  },

  // ───────────────────────── 89 ─────────────────────────
  {
    id: 'titrasi-ph',
    no: '89',
    level: 'Lanjut',
    minutes: 15,
    title: 'Titrasi asam-basa otomatis',
    tagline: 'Pompa peristaltik meneteskan NaOH 0,1 M ke cuka; sensor pH merekam kurva titrasi dan menemukan titik ekuivalen.',
    intro:
      'Titrasi dipakai untuk mencari konsentrasi asam. Di laboratorium, NaOH diteteskan dari buret sambil mengamati perubahan warna indikator. Kita membuat titrator otomatis: pompa peristaltik (0,5 mL/detik) menambah NaOH sedikit demi sedikit ke 25 mL cuka (asam asetat), sensor pH mencatat setiap langkah, dan Arduino mencari lonjakan pH terbesar — titik ekuivalen. Dari situ konsentrasi asam dihitung: M_asam × V_asam = M_basa × V_basa. Indikator fenolftalein di gelas berubah merah muda setelah pH > 8,2.',
    parts: [
      { id: 'uno', type: 'uno', x: -110, z: -40 },
      { id: 'ph', type: 'ph', x: 84, z: -50, props: { sample: 'titrasi-cuka', temp: 27 } },
      { id: 'bb', type: 'breadboard', x: -10, z: 50 },
      { id: 'relay', type: 'relay', x: -120, z: 60 },
      { id: 'pompa', type: 'pump', x: 100, z: 50, props: { dose: 'basa', flow: 0.5 } },
    ],
    wires: [
      { a: 'uno.5V', b: 'bb.TP2', note: 'Salurkan 5 V ke rel (+) breadboard.' },
      { a: 'uno.GND', b: 'bb.TN2', note: 'Salurkan GND ke rel (−) breadboard.' },
      { a: 'bb.TP5', b: 'ph.VCC', note: 'Daya 5 V modul pH.' },
      { a: 'bb.TN5', b: 'ph.GND', note: 'Ground modul pH.' },
      { a: 'uno.A0', b: 'ph.PO', note: 'Tegangan pH (Po) ke A0.' },
      { a: 'bb.TP9', b: 'relay.VCC', note: 'Daya relay.' },
      { a: 'bb.TN9', b: 'relay.GND', note: 'Ground relay.' },
      { a: 'uno.D7', b: 'relay.IN', note: 'D7 menyalakan pompa titran.' },
      { a: 'bb.TP13', b: 'relay.COM', note: 'Sumber 5 V ke COM relay.' },
      { a: 'relay.NO', b: 'pompa.P', note: 'NO → (+) pompa peristaltik berisi NaOH 0,1 M.' },
      { a: 'bb.TN13', b: 'pompa.N', note: '(−) pompa ke ground.' },
    ],
    code: `// Titrasi asam-basa otomatis — NaOH 0,1 M ke 25 mL cuka, kurva pH lewat Serial.
const int PIN_PH = A0;
const int RELAY_POMPA = 7;
const float LAJU = 0.5;        // mL per detik (kalibrasi pompa dengan gelas ukur)
const float V_ASAM = 25.0;     // mL cuka di gelas kimia
const float M_NAOH = 0.1;      // mol/L larutan titran

// hasil kalibrasi 2 titik sensor pH ini (buffer 6,86 dan 4,01)
const float V_PH686 = 2.575;   // tegangan Po di buffer pH 6,86
const float V_PH401 = 3.084;   // tegangan Po di buffer pH 4,01

float volume = 0;              // mL NaOH yang sudah ditambahkan
float phTadi = 0;
float lonjakanMaks = 0;        // kemiringan kurva terbesar (pH per mL)
float vEkuivalen = 0;
bool selesai = false;

float bacaPH() {
  long total = 0;
  for (int i = 0; i < 20; i++) {
    total += analogRead(PIN_PH);
    delay(2);
  }
  float v = total / 20.0 * 5.0 / 1023.0;
  float kemiringan = (V_PH401 - V_PH686) / (6.86 - 4.01);
  return 6.86 + (V_PH686 - v) / kemiringan;
}

void tambahNaOH(float mL) {
  digitalWrite(RELAY_POMPA, HIGH);
  delay((unsigned long)(mL / LAJU * 1000));   // lama pompa = volume / laju
  digitalWrite(RELAY_POMPA, LOW);
  volume += mL;
}

void setup() {
  Serial.begin(9600);
  pinMode(RELAY_POMPA, OUTPUT);
  delay(1000);
  phTadi = bacaPH();
  Serial.println("volume_mL,pH");
  Serial.print(volume, 1);
  Serial.print(',');
  Serial.println(phTadi, 2);
}

void loop() {
  if (selesai) return;
  // dekat titik ekuivalen (pH 5,5–10,5): langkah kecil 0,2 mL agar lonjakan pH tidak terlewat
  float langkah = (phTadi > 5.5 && phTadi < 10.5) ? 0.2 : 1.0;
  tambahNaOH(langkah);
  delay(3000);                              // tunggu teraduk & elektrode stabil
  float ph = bacaPH();
  float lonjakan = (ph - phTadi) / langkah; // kemiringan kurva (pH per mL)
  if (lonjakan > lonjakanMaks) {
    lonjakanMaks = lonjakan;
    vEkuivalen = volume - langkah / 2;
  }
  Serial.print(volume, 1);
  Serial.print(',');
  Serial.println(ph, 2);
  phTadi = ph;

  if (ph > 11.5 || volume >= 40) {
    selesai = true;
    float mAsam = M_NAOH * vEkuivalen / V_ASAM;   // M_asam x V_asam = M_basa x V_basa
    Serial.print("Titik ekuivalen = ");
    Serial.print(vEkuivalen, 1);
    Serial.println(" mL NaOH");
    Serial.print("Konsentrasi asam asetat = ");
    Serial.print(mAsam, 3);
    Serial.println(" M");
  }
}
`,
    runHint: 'Titrasi berjalan ±3 menit. Pantau kolom volume_mL,pH di Serial Monitor; cairan berubah merah muda setelah titik ekuivalen (±25 mL).',
    tryIt: [
      'Salin data volume_mL,pH ke lembar kerja dan gambar kurva titrasi. Tandai daerah penyangga dan titik ekuivalen.',
      'Klik sensor pH, ganti larutan ke "Titrasi: HCl 0,1 M 25 mL" lalu jalankan ulang. Bandingkan pH di titik ekuivalen (7 vs ±8,7).',
      'Pada setengah titik ekuivalen (±12,5 mL), pH = pKa asam asetat. Berapa pKa yang kamu dapat?',
    ],
    learn: [
      'Pada titik ekuivalen mol basa = mol asam, sehingga M_asam = M_basa × V_basa ÷ V_asam.',
      'Asam lemah + basa kuat menghasilkan garam basa: pH di titik ekuivalen > 7 (±8,7 untuk asam asetat).',
      'Titik ekuivalen = kemiringan kurva (ΔpH/ΔV) terbesar; langkah kecil di dekatnya membuat hasil lebih teliti.',
      'Campuran asam lemah dan garamnya (sebelum ekuivalen) adalah larutan penyangga: pH berubah lambat.',
    ],
  },

  // ───────────────────────── 90 ─────────────────────────
  {
    id: 'kebisingan-kelas',
    no: '90',
    level: 'Menengah',
    minutes: 10,
    title: 'Pengukur kebisingan kelas',
    tagline: 'Sensor suara mengukur desibel; cincin NeoPixel jadi lampu lalu lintas kebisingan, buzzer menegur bila terlalu ramai.',
    intro:
      'Kebisingan di atas 70 dB mengganggu konsentrasi belajar. Mikrofon KY-038 mengeluarkan sinyal bunyi di sekitar 2,5 V; makin keras bunyi, makin besar ayunannya. Arduino mengukur amplitudo puncak-ke-puncak selama 50 ms, mengubahnya ke desibel (skala logaritma), lalu menyalakan 12 LED NeoPixel: hijau (tenang), kuning (sedang), merah (bising). Bila kelas bising lebih dari 3 detik, buzzer berbunyi.',
    parts: [
      { id: 'uno', type: 'uno', x: -104, z: -40 },
      { id: 'mic', type: 'mic', x: 60, z: -66, props: { db: 50 } },
      { id: 'bb', type: 'breadboard', x: -4, z: 46 },
      { id: 'cincin', type: 'neopixel', x: 96, z: 10 },
      { id: 'buzzer', type: 'buzzer', x: 96, z: 70 },
    ],
    wires: [
      { a: 'uno.5V', b: 'bb.TP2', note: 'Salurkan 5 V ke rel (+) breadboard.' },
      { a: 'uno.GND', b: 'bb.TN2', note: 'Salurkan GND ke rel (−) breadboard.' },
      { a: 'bb.TP5', b: 'mic.VCC', note: 'Daya sensor suara.' },
      { a: 'bb.TN5', b: 'mic.GND', note: 'Ground sensor suara.' },
      { a: 'uno.A0', b: 'mic.AO', note: 'Sinyal bunyi analog (AO) ke A0.' },
      { a: 'bb.TP9', b: 'cincin.VCC', note: 'Daya 5 V cincin NeoPixel.' },
      { a: 'bb.TN9', b: 'cincin.GND', note: 'Ground NeoPixel.' },
      { a: 'uno.D6', b: 'cincin.DIN', note: 'Data warna NeoPixel di D6.' },
      { a: 'uno.D8', b: 'buzzer.SIG', note: 'Buzzer peringatan di D8.' },
      { a: 'bb.TN13', b: 'buzzer.GND', note: 'Ground buzzer.' },
    ],
    code: `// Pengukur kebisingan kelas — sensor suara KY-038 + NeoPixel 12 LED + buzzer.
#include <Adafruit_NeoPixel.h>

const int PIN_MIC = A0;
const int PIN_NEO = 6;
const int BUZZER = 8;
Adafruit_NeoPixel cincin(12, PIN_NEO, NEO_GRB + NEO_KHZ800);

const float BATAS_DB = 70.0;      // di atas ini kelas terlalu bising
unsigned long mulaiBising = 0;    // kapan kebisingan mulai melewati batas
int hitung = 0;

float ukurDesibel() {
  unsigned long mulai = millis();
  int maks = 0, mins = 1023;
  while (millis() - mulai < 50) {           // cuplik selama 50 ms
    int s = analogRead(PIN_MIC);
    if (s > maks) maks = s;
    if (s < mins) mins = s;
  }
  float p2p = (maks - mins) * 5.0 / 1023.0; // amplitudo puncak-ke-puncak (volt)
  if (p2p < 0.005) p2p = 0.005;
  return 94.0 + 20.0 * log10(p2p / 4.8);    // kalibrasi: 4,8 Vpp = 94 dB (tekanan bunyi 1 Pa)
}

void setup() {
  Serial.begin(9600);
  pinMode(BUZZER, OUTPUT);
  cincin.begin();
  cincin.setBrightness(80);
}

void loop() {
  float db = ukurDesibel();
  int nyala = constrain(map((int)db, 40, 85, 0, 12), 0, 12);   // 40–85 dB -> 0–12 LED

  for (int i = 0; i < 12; i++) {
    if (i >= nyala) cincin.setPixelColor(i, 0);
    else if (i < 6) cincin.setPixelColor(i, cincin.Color(0, 200, 0));     // hijau: tenang
    else if (i < 9) cincin.setPixelColor(i, cincin.Color(230, 160, 0));   // kuning: sedang
    else cincin.setPixelColor(i, cincin.Color(230, 0, 0));                // merah: bising
  }
  cincin.show();

  if (db > BATAS_DB) {
    if (mulaiBising == 0) mulaiBising = millis();
    if (millis() - mulaiBising > 3000) {    // bising terus lebih dari 3 detik
      tone(BUZZER, 1800, 300);
      Serial.println("Kelas terlalu bising! Mohon tenang.");
      mulaiBising = millis();
    }
  } else {
    mulaiBising = 0;
  }

  if (++hitung % 10 == 0) {                 // laporan tiap ±0,5 detik
    Serial.print("Kebisingan: ");
    Serial.print(db, 1);
    Serial.println(" dB");
  }
}
`,
    runHint: 'Kelas tenang (±50 dB): beberapa LED hijau. Klik sensor suara, pilih "Ramai" atau tekan "Tepuk tangan" dan amati LED kuning-merah serta buzzer.',
    tryIt: [
      'Catat dB untuk tiap contoh suasana (perpustakaan, kelas tenang, diskusi, ramai) dan bandingkan dengan aplikasi sound meter di ponsel.',
      'Kenaikan 20 dB berarti amplitudo naik berapa kali? Buktikan dengan rumus 20 log₁₀(A₂/A₁).',
      'Ubah BATAS_DB menjadi 65 untuk ruang ujian.',
    ],
    learn: [
      'Desibel adalah skala logaritma: setiap +20 dB amplitudo tekanan bunyi naik 10 kali (+6 dB = 2 kali).',
      'Amplitudo puncak-ke-puncak diambil dari nilai maksimum − minimum dalam satu jendela waktu.',
      'Rekomendasi kebisingan ruang kelas ±55 dB; di atas 70 dB konsentrasi dan komunikasi terganggu.',
      'map() dan constrain() mengubah besaran fisika menjadi jumlah LED yang menyala.',
    ],
  },

  // ───────────────────────── 91 ─────────────────────────
  {
    id: 'line-follower-pid',
    no: '91',
    level: 'Lanjut',
    minutes: 15,
    title: 'Robot pengikut garis PID',
    tagline: 'Kendali PID (Proporsional–Integral–Derivatif) membuat robot mengikuti garis lebih mulus dan cepat.',
    intro:
      'Pada misi pengikut garis biasa, robot hanya belok kiri atau kanan (kendali bang-bang) sehingga jalannya zig-zag. Kendali PID menghitung galat posisi robot terhadap garis, lalu memberi koreksi sebanding galat (P), jumlah galat yang menumpuk (I), dan laju perubahan galat (D). Dengan dua sensor, galat bernilai −1, 0, +1, atau ±2 saat garis hilang (robot mengingat arah terakhir). Atur Kp dan Kd untuk menemukan gerak paling mulus — inilah dasar Koding & Kecerdasan Artifisial pada sistem kendali.',
    parts: [
      { id: 'uno', type: 'uno', x: -104, z: -20 },
      { id: 'driver', type: 'l298n', x: -4, z: -20, rot: -90 },
      { id: 'kanan', type: 'motor', x: 100, z: -60, rot: 180 },
      { id: 'kiri', type: 'motor', x: 100, z: 40, rot: 180, props: { flip: true } },
      { id: 'baterai', type: 'battery', x: -36, z: 96, rot: -90 },
      { id: 'ir_kiri', type: 'ir', x: -124, z: 54 },
      { id: 'ir_kanan', type: 'ir', x: -124, z: 88 },
      { id: 'bb', type: 'breadboard', x: 48, z: 112 },
    ],
    wires: [
      { a: 'uno.5V', b: 'bb.TP2', note: 'Salurkan 5 V dari Uno ke rel (+) breadboard.' },
      { a: 'uno.GND', b: 'bb.TN2', note: 'Salurkan GND dari Uno ke rel (−) breadboard.' },
      { a: 'bb.TP4', b: 'ir_kiri.VCC', note: 'Daya 5 V untuk sensor IR kiri.' },
      { a: 'bb.TN4', b: 'ir_kiri.GND', note: 'Ground sensor IR kiri.' },
      { a: 'uno.D2', b: 'ir_kiri.OUT', note: 'Pin D2 membaca sensor IR kiri.' },
      { a: 'bb.TP8', b: 'ir_kanan.VCC', note: 'Daya 5 V untuk sensor IR kanan.' },
      { a: 'bb.TN8', b: 'ir_kanan.GND', note: 'Ground sensor IR kanan.' },
      { a: 'uno.D3', b: 'ir_kanan.OUT', note: 'Pin D3 membaca sensor IR kanan.' },
      { a: 'baterai.P', b: 'driver.VS', note: 'Tenaga motor 6 V dari baterai.' },
      { a: 'baterai.N', b: 'driver.GND', note: 'Negatif baterai ke GND driver.' },
      { a: 'uno.GND2', b: 'driver.GND', note: 'Satukan GND Arduino dan driver L298N.' },
      { a: 'uno.D9', b: 'driver.ENA', note: 'ENA (PWM) mengatur laju motor kanan.' },
      { a: 'uno.D7', b: 'driver.IN1', note: 'Arah motor kanan.' },
      { a: 'uno.D6', b: 'driver.IN2', note: 'Arah motor kanan.' },
      { a: 'uno.D5', b: 'driver.IN3', note: 'Arah motor kiri.' },
      { a: 'uno.D4', b: 'driver.IN4', note: 'Arah motor kiri.' },
      { a: 'uno.D10', b: 'driver.ENB', note: 'ENB (PWM) mengatur laju motor kiri.' },
      { a: 'driver.OUT1', b: 'kanan.A', note: 'Motor kanan.' },
      { a: 'driver.OUT2', b: 'kanan.B', note: 'Motor kanan.' },
      { a: 'driver.OUT3', b: 'kiri.A', note: 'Motor kiri.' },
      { a: 'driver.OUT4', b: 'kiri.B', note: 'Motor kiri.' },
    ],
    code: `// Robot pengikut garis PID — 2 sensor IR + driver L298N.
const int IR_KIRI = 2;
const int IR_KANAN = 3;
const int ENA = 9, IN1 = 7, IN2 = 6;     // motor kanan
const int ENB = 10, IN3 = 5, IN4 = 4;    // motor kiri

// konstanta PID — coba ubah dan amati jejak robot di peta lintasan
float Kp = 45;     // proporsional: seberapa kuat membelok terhadap galat sekarang
float Ki = 0.2;    // integral: menghapus galat kecil yang menetap
float Kd = 90;     // derivatif: meredam ayunan (menahan belokan berlebih)
const int DASAR = 170;   // kecepatan dasar (PWM 0–255)

float galatTadi = 0;
float integral = 0;
unsigned long laporTadi = 0;

void roda(int kiri, int kanan) {
  digitalWrite(IN1, kanan > 0);
  digitalWrite(IN2, kanan < 0);
  digitalWrite(IN3, kiri > 0);
  digitalWrite(IN4, kiri < 0);
  analogWrite(ENA, abs(kanan));
  analogWrite(ENB, abs(kiri));
}

float bacaGalat() {
  int ki = digitalRead(IR_KIRI);    // HIGH = sensor di atas garis hitam
  int ka = digitalRead(IR_KANAN);
  if (ki && ka) return 0;           // garis tepat di tengah
  if (ki && !ka) return -1;         // garis di kiri: robot melenceng ke kanan
  if (!ki && ka) return 1;          // garis di kanan: robot melenceng ke kiri
  return galatTadi < 0 ? -2 : 2;    // garis hilang: ingat arah terakhir, belok lebih tajam
}

void setup() {
  pinMode(IR_KIRI, INPUT);
  pinMode(IR_KANAN, INPUT);
  pinMode(IN1, OUTPUT);
  pinMode(IN2, OUTPUT);
  pinMode(IN3, OUTPUT);
  pinMode(IN4, OUTPUT);
  Serial.begin(9600);
}

void loop() {
  float galat = bacaGalat();
  integral = constrain(integral + galat, -40, 40);   // batasi agar tidak "menumpuk" berlebihan
  float turunan = galat - galatTadi;
  float koreksi = Kp * galat + Ki * integral + Kd * turunan;
  galatTadi = galat;

  int kiri = constrain(DASAR + koreksi, -255, 255);
  int kanan = constrain(DASAR - koreksi, -255, 255);
  roda(kiri, kanan);

  if (millis() - laporTadi > 1000) {
    laporTadi = millis();
    Serial.print("galat = ");
    Serial.print(galat, 0);
    Serial.print("  koreksi = ");
    Serial.print(koreksi, 1);
    Serial.print("  roda kiri/kanan = ");
    Serial.print(kiri);
    Serial.print(" / ");
    Serial.println(kanan);
  }
  delay(10);
}
`,
    runHint: 'Lihat peta lintasan di kanan bawah: robot mengikuti garis oval. Bandingkan jejaknya dengan misi 21 (kendali bang-bang).',
    tryIt: [
      'Set Kd = 0 (kendali P saja). Apakah robot lebih berayun? Lalu naikkan Kp menjadi 120.',
      'Naikkan DASAR ke 220. Berapa Kp dan Kd yang masih membuat robot tetap di garis?',
      'Catat waktu satu putaran untuk beberapa pasangan Kp–Kd di tabel LKPD dan cari yang tercepat.',
    ],
    learn: [
      'Galat (error) = selisih posisi robot dari garis. PID: koreksi = Kp·galat + Ki·Σgalat + Kd·Δgalat.',
      'P bereaksi pada galat sekarang, I pada galat yang menumpuk, D pada laju perubahan galat (meredam ayunan).',
      'Tuning PID adalah proses coba-ukur-perbaiki — dasar sistem kendali drone, pendingin ruangan, hingga mobil otonom.',
    ],
  },

  // ───────────────────────── 92 ─────────────────────────
  {
    id: 'kualitas-air-minum',
    no: '92',
    level: 'Lanjut',
    minutes: 12,
    title: 'Klasifikasi air layak minum',
    tagline: 'Pohon keputusan sederhana (AI berbasis aturan) memutuskan layak tidaknya air dari pH dan TDS.',
    intro:
      'Kecerdasan Artifisial tidak selalu rumit. Pohon keputusan (decision tree) adalah model AI yang mudah dipahami: setiap simpul menanyakan satu fitur ("TDS ≥ 300?", "pH < 6,5?"), dan daun pohon berisi keputusan. Ambangnya diambil dari standar air minum Permenkes No. 2 Tahun 2023: pH 6,5–8,5 dan TDS < 300 mg/L. Sensor pH dan TDS menjadi "mata" sistem; LED RGB dan LCD menampilkan keputusan beserta alasannya. Ingat: uji ini belum mencakup bakteri dan logam berat.',
    parts: [
      { id: 'uno', type: 'uno', x: -118, z: -60 },
      { id: 'lcd', type: 'lcd', x: 10, z: -84 },
      { id: 'ph', type: 'ph', x: 104, z: -66, props: { sample: 'mineral', temp: 27 } },
      { id: 'tds', type: 'tds', x: 104, z: 4, props: { sample: 'mineral', temp: 27 } },
      { id: 'bb', type: 'breadboard', x: -12, z: 20 },
      { id: 'rgb', type: 'rgb', x: -120, z: 60 },
    ],
    wires: [
      { a: 'uno.5V', b: 'bb.TP2', note: 'Salurkan 5 V ke rel (+) breadboard.' },
      { a: 'uno.GND', b: 'bb.TN2', note: 'Salurkan GND ke rel (−) breadboard.' },
      { a: 'bb.TP4', b: 'lcd.VCC', note: 'Daya LCD.' },
      { a: 'bb.TN4', b: 'lcd.GND', note: 'Ground LCD.' },
      { a: 'uno.A4', b: 'lcd.SDA', note: 'Data I²C LCD.' },
      { a: 'uno.A5', b: 'lcd.SCL', note: 'Clock I²C LCD.' },
      { a: 'bb.TP8', b: 'ph.VCC', note: 'Daya 5 V modul pH.' },
      { a: 'bb.TN8', b: 'ph.GND', note: 'Ground modul pH.' },
      { a: 'uno.A0', b: 'ph.PO', note: 'Tegangan pH ke A0.' },
      { a: 'bb.TP12', b: 'tds.VCC', note: 'Daya sensor TDS.' },
      { a: 'bb.TN12', b: 'tds.GND', note: 'Ground sensor TDS.' },
      { a: 'uno.A1', b: 'tds.A', note: 'Tegangan TDS ke A1.' },
      { a: 'uno.D9', b: 'rgb.R', note: 'Merah RGB (PWM D9).' },
      { a: 'uno.D10', b: 'rgb.G', note: 'Hijau RGB (PWM D10).' },
      { a: 'uno.D11', b: 'rgb.B', note: 'Biru RGB (PWM D11).' },
      { a: 'bb.TN16', b: 'rgb.GND', note: 'Ground RGB.' },
    ],
    code: `// Klasifikasi air layak minum — pohon keputusan (AI berbasis aturan) dari pH & TDS.
#include <LiquidCrystal_I2C.h>

LiquidCrystal_I2C lcd(0x27, 16, 2);
const int PIN_PH = A0;
const int PIN_TDS = A1;
const int LED_R = 9, LED_G = 10, LED_B = 11;
const float SUHU_AIR = 27.0;

// ambang Permenkes No. 2 Tahun 2023 (air minum)
const float PH_MIN = 6.5;
const float PH_MAKS = 8.5;
const float TDS_MAKS = 300.0;   // mg/L (= ppm)

${BACA_PH}

${BACA_TDS}

void warna(int r, int g, int b) {
  analogWrite(LED_R, r);
  analogWrite(LED_G, g);
  analogWrite(LED_B, b);
}

void setup() {
  Serial.begin(9600);
  lcd.init();
  lcd.backlight();
}

void loop() {
  float ph = bacaPH();
  float tds = bacaTDS();

  // ── pohon keputusan: tiap simpul menanyakan satu fitur ──
  String hasil;
  String alasan;
  if (tds >= TDS_MAKS) {               // simpul 1: zat terlarut terlalu banyak?
    hasil = "TIDAK LAYAK";
    alasan = "TDS tinggi";
    warna(255, 0, 0);
  } else if (ph < PH_MIN) {            // simpul 2: terlalu asam?
    hasil = "TIDAK LAYAK";
    alasan = "terlalu asam";
    warna(255, 0, 0);
  } else if (ph > PH_MAKS) {           // simpul 3: terlalu basa?
    hasil = "TIDAK LAYAK";
    alasan = "terlalu basa";
    warna(255, 0, 0);
  } else if (tds < 10) {               // simpul 4: hampir tanpa mineral?
    hasil = "LAYAK*";
    alasan = "miskin mineral";
    warna(255, 140, 0);
  } else {
    hasil = "LAYAK MINUM*";
    alasan = "pH & TDS normal";
    warna(0, 255, 0);
  }

  lcd.setCursor(0, 0);
  lcd.print("pH");
  lcd.print(ph, 1);
  lcd.print(" TDS");
  lcd.print((int)tds);
  lcd.print("     ");
  lcd.setCursor(0, 1);
  lcd.print(hasil);
  lcd.print("                ");

  Serial.print("pH = ");
  Serial.print(ph, 2);
  Serial.print("  TDS = ");
  Serial.print(tds, 0);
  Serial.print(" ppm  ->  ");
  Serial.print(hasil);
  Serial.print(" (");
  Serial.print(alasan);
  Serial.println(")");
  delay(1500);
}
`,
    runHint: 'Air mineral kemasan → LED hijau "LAYAK MINUM*". Klik sensor pH, ganti larutan (air sumur bor, air rawa gambut, air sabun, aquades) dan lihat keputusan berubah.',
    tryIt: [
      'Uji semua contoh larutan dan isi tabel LKPD: pH, TDS, keputusan, simpul pohon yang menentukan.',
      'Gambar pohon keputusan ini di kertas. Simpul mana yang paling sering memutuskan "TIDAK LAYAK"?',
      'Tambahkan fitur ketiga: kekeruhan (turbidity) atau suhu, lalu letakkan simpul baru di pohon.',
    ],
    learn: [
      'Pohon keputusan memecah masalah menjadi pertanyaan ya/tidak tentang fitur (pH, TDS) sampai ke keputusan.',
      'Ambang diambil dari pengetahuan pakar (standar Permenkes) — inilah sistem pakar/AI berbasis aturan.',
      'Model hanya sebaik datanya: tanpa sensor bakteri, air "layak" secara kimia belum tentu aman diminum.',
    ],
  },

  // ───────────────────────── 93 ─────────────────────────
  {
    id: 'jam-meja-rtc',
    no: '93',
    level: 'Pemula',
    minutes: 8,
    title: 'Jam meja digital RTC',
    tagline: 'Jam 7-segment yang tetap tepat walau dicabut listriknya; tombol menampilkan tanggal dan suhu ruang.',
    intro:
      'Arduino sendiri tidak tahu jam berapa sekarang — millis() mulai dari nol setiap kali dinyalakan. Modul RTC DS3231 punya kristal presisi dan baterai sendiri, jadi jam terus berjalan. Jam meja ini menampilkan jam:menit di layar 7-segment TM1637 dengan titik dua berkedip setiap detik. Tekan tombol untuk melihat tanggal dan suhu dari sensor suhu di dalam chip DS3231.',
    parts: [
      { id: 'uno', type: 'uno', x: -100, z: -30 },
      { id: 'bb', type: 'breadboard', x: -4, z: 52 },
      { id: 'layar', type: 'seg7', x: 90, z: -40 },
      { id: 'rtc', type: 'rtc', x: 30, z: -60, props: { time: '2026-08-17T09:59:50' } },
      { id: 'tombol', type: 'button', x: 96, z: 40 },
    ],
    wires: [
      { a: 'uno.5V', b: 'bb.TP2', note: 'Salurkan 5 V ke rel (+) breadboard.' },
      { a: 'uno.GND', b: 'bb.TN2', note: 'Salurkan GND ke rel (−) breadboard.' },
      { a: 'bb.TP5', b: 'layar.VCC', note: 'Daya 7-segment.' },
      { a: 'bb.TN5', b: 'layar.GND', note: 'Ground 7-segment.' },
      { a: 'uno.D2', b: 'layar.CLK', note: 'CLK TM1637 ke D2.' },
      { a: 'uno.D3', b: 'layar.DIO', note: 'DIO TM1637 ke D3.' },
      { a: 'bb.TP9', b: 'rtc.VCC', note: 'Daya RTC.' },
      { a: 'bb.TN9', b: 'rtc.GND', note: 'Ground RTC.' },
      { a: 'uno.A4', b: 'rtc.SDA', note: 'SDA RTC ke A4.' },
      { a: 'uno.A5', b: 'rtc.SCL', note: 'SCL RTC ke A5.' },
      { a: 'bb.TP13', b: 'tombol.VCC', note: 'Daya tombol.' },
      { a: 'bb.TN13', b: 'tombol.GND', note: 'Ground tombol.' },
      { a: 'uno.D4', b: 'tombol.OUT', note: 'Tombol tanggal & suhu ke D4.' },
    ],
    code: `// Jam meja digital — RTC DS3231 + 7-segment TM1637; tombol menampilkan tanggal & suhu.
#include <Wire.h>
#include <RTClib.h>
#include <TM1637Display.h>

RTC_DS3231 rtc;
TM1637Display layar(2, 3);              // CLK = D2, DIO = D3
const int TOMBOL = 4;
const uint8_t TITIK_DUA = 0b01000000;   // menyalakan titik dua di tengah
const uint8_t DERAJAT_C[] = {0b01100011, 0b00111001};   // segmen simbol derajat dan huruf C

int menitTadi = -1;

void setup() {
  Serial.begin(9600);
  pinMode(TOMBOL, INPUT);
  layar.setBrightness(5);
  rtc.begin();
  if (rtc.lostPower()) {
    rtc.adjust(DateTime(F(__DATE__), F(__TIME__)));
  }
}

void loop() {
  DateTime now = rtc.now();

  if (digitalRead(TOMBOL) == HIGH) {
    // tanggal (hari.bulan), lalu suhu ruang dari sensor di dalam DS3231
    layar.showNumberDecEx(now.day() * 100 + now.month(), TITIK_DUA, true);
    delay(1500);
    int suhu = round(rtc.getTemperature());
    layar.showNumberDec(suhu, false, 2, 0);
    layar.setSegments(DERAJAT_C, 2, 2);
    delay(1500);
  } else {
    bool kedip = (now.second() % 2 == 0);   // titik dua berkedip tiap detik
    layar.showNumberDecEx(now.hour() * 100 + now.minute(), kedip ? TITIK_DUA : 0, true);
  }

  if (now.minute() != menitTadi) {          // laporan tiap pergantian menit
    menitTadi = now.minute();
    Serial.print("Sekarang ");
    Serial.println(now.timestamp());
  }
  delay(100);
}
`,
    runHint: 'Jam diatur ke 17-08-2026 09:59:50 — sebentar lagi layar berganti ke 10:00. Tahan tombol untuk melihat tanggal 17.08 dan suhu ruang.',
    tryIt: [
      'Matikan daya, tunggu 20 detik, nyalakan lagi: jam tetap tepat. Bandingkan dengan jam yang hanya memakai millis().',
      'Ubah suhu ruang di Inspector RTC lalu tekan tombol.',
      'Tampilkan jam dalam format 12 jam memakai now.twelveHour() dan nyalakan titik saat sore (now.isPM()).',
    ],
    learn: [
      'millis() hanya menghitung sejak papan menyala; RTC menyimpan tanggal dan jam sebenarnya.',
      'DS3231 memakai kristal 32 kHz terkompensasi suhu (galat ±2 ppm ≈ 1 menit per tahun).',
      'showNumberDecEx() dengan bit titik dua menampilkan HH:MM; setSegments() menyalakan segmen bebas.',
    ],
  },

  // ───────────────────────── 94 ─────────────────────────
  {
    id: 'pengunjung-perpustakaan',
    no: '94',
    level: 'Menengah',
    minutes: 15,
    title: 'Penghitung pengunjung perpustakaan',
    tagline: 'Dua sensor ultrasonik di pintu mengenali arah masuk/keluar; RTC mencatat jam kunjungan.',
    intro:
      'Pustakawan ingin tahu berapa siswa yang datang dan jam berapa perpustakaan paling ramai. Dua sensor HC-SR04 dipasang berurutan di kusen pintu: sensor LUAR lalu sensor DALAM. Bila sensor luar terhalang lebih dulu, berarti orang masuk; bila sensor dalam lebih dulu, orang keluar. Setiap kejadian dicatat dengan jam dari RTC, jumlah orang di dalam ditampilkan di LCD, dan jumlah pengunjung per jam disimpan untuk rekap.',
    parts: [
      { id: 'uno', type: 'uno', x: -112, z: -54 },
      { id: 'lcd', type: 'lcd', x: 20, z: -80 },
      { id: 'rtc', type: 'rtc', x: 124, z: -80, props: { time: '2026-07-20T07:59:40' } },
      { id: 'bb', type: 'breadboard', x: -10, z: 30 },
      { id: 'luar', type: 'ultrasonic', x: 100, z: -4, props: { distance: 150 } },
      { id: 'dalam', type: 'ultrasonic', x: 100, z: 66, props: { distance: 150 } },
    ],
    wires: [
      { a: 'uno.5V', b: 'bb.TP2', note: 'Salurkan 5 V ke rel (+) breadboard.' },
      { a: 'uno.GND', b: 'bb.TN2', note: 'Salurkan GND ke rel (−) breadboard.' },
      { a: 'bb.TP4', b: 'lcd.VCC', note: 'Daya LCD.' },
      { a: 'bb.TN4', b: 'lcd.GND', note: 'Ground LCD.' },
      { a: 'uno.A4', b: 'lcd.SDA', note: 'Data I²C LCD.' },
      { a: 'uno.A5', b: 'lcd.SCL', note: 'Clock I²C LCD.' },
      { a: 'bb.TP7', b: 'rtc.VCC', note: 'Daya RTC.' },
      { a: 'bb.TN7', b: 'rtc.GND', note: 'Ground RTC.' },
      { a: 'uno.SDA', b: 'rtc.SDA', note: 'SDA RTC — satu bus I²C dengan LCD.' },
      { a: 'uno.SCL', b: 'rtc.SCL', note: 'SCL RTC.' },
      { a: 'bb.TP11', b: 'luar.VCC', note: 'Sensor LUAR wajib 5 V.' },
      { a: 'bb.TN11', b: 'luar.GND', note: 'Ground sensor luar.' },
      { a: 'uno.D9', b: 'luar.TRIG', note: 'TRIG sensor luar ke D9.' },
      { a: 'uno.D10', b: 'luar.ECHO', note: 'ECHO sensor luar ke D10.' },
      { a: 'bb.TP15', b: 'dalam.VCC', note: 'Sensor DALAM wajib 5 V.' },
      { a: 'bb.TN15', b: 'dalam.GND', note: 'Ground sensor dalam.' },
      { a: 'uno.D11', b: 'dalam.TRIG', note: 'TRIG sensor dalam ke D11.' },
      { a: 'uno.D12', b: 'dalam.ECHO', note: 'ECHO sensor dalam ke D12.' },
    ],
    code: `// Penghitung pengunjung perpustakaan — 2 HC-SR04 (arah masuk/keluar) + RTC DS3231 + LCD.
#include <Wire.h>
#include <RTClib.h>
#include <LiquidCrystal_I2C.h>

RTC_DS3231 rtc;
LiquidCrystal_I2C lcd(0x27, 16, 2);
const int TRIG_LUAR = 9, ECHO_LUAR = 10;
const int TRIG_DALAM = 11, ECHO_DALAM = 12;
const int JARAK_ORANG = 60;   // cm: lebih dekat dari ini = ada orang di depan sensor (pintu 90 cm)

int masuk = 0;
int keluar = 0;
int perJam[24];               // jumlah pengunjung masuk pada tiap jam
int jamTadi = -1;
char urutan = ' ';            // sensor yang terhalang lebih dulu: 'L' luar, 'D' dalam, 'T' tunggu lewat
unsigned long waktuUrutan = 0;

long ukurJarak(int trig, int echo) {
  digitalWrite(trig, LOW);
  delayMicroseconds(2);
  digitalWrite(trig, HIGH);
  delayMicroseconds(10);
  digitalWrite(trig, LOW);
  long durasi = pulseIn(echo, HIGH, 30000);   // batas 30 ms (±5 m)
  if (durasi == 0) return 999;               // tidak ada gema: pintu kosong
  return durasi * 0.0343 / 2;
}

void cetak2(int v) {
  if (v < 10) Serial.print('0');
  Serial.print(v);
}

void catat(const char* arah, DateTime now) {
  cetak2(now.hour());
  Serial.print(':');
  cetak2(now.minute());
  Serial.print(':');
  cetak2(now.second());
  Serial.print("  ");
  Serial.print(arah);
  Serial.print("   di dalam: ");
  Serial.println(masuk - keluar);
}

void setup() {
  Serial.begin(9600);
  pinMode(TRIG_LUAR, OUTPUT);
  pinMode(ECHO_LUAR, INPUT);
  pinMode(TRIG_DALAM, OUTPUT);
  pinMode(ECHO_DALAM, INPUT);
  lcd.init();
  lcd.backlight();
  rtc.begin();
  if (rtc.lostPower()) rtc.adjust(DateTime(F(__DATE__), F(__TIME__)));
}

void loop() {
  DateTime now = rtc.now();
  bool luar = ukurJarak(TRIG_LUAR, ECHO_LUAR) < JARAK_ORANG;
  delay(20);                                  // jeda agar gema sensor pertama tidak tertangkap sensor kedua
  bool dalam = ukurJarak(TRIG_DALAM, ECHO_DALAM) < JARAK_ORANG;

  if (urutan == ' ') {
    if (luar && !dalam) { urutan = 'L'; waktuUrutan = millis(); }
    else if (dalam && !luar) { urutan = 'D'; waktuUrutan = millis(); }
  } else if (urutan == 'L' && dalam) {        // luar lalu dalam = MASUK
    masuk++;
    perJam[now.hour()]++;
    catat("MASUK ", now);
    urutan = 'T';
  } else if (urutan == 'D' && luar) {         // dalam lalu luar = KELUAR
    keluar++;
    catat("KELUAR", now);
    urutan = 'T';
  }
  if (urutan == 'T' && !luar && !dalam) urutan = ' ';   // orang sudah lewat
  if ((urutan == 'L' || urutan == 'D') && millis() - waktuUrutan > 3000) urutan = ' ';  // berbalik arah

  if (now.hour() != jamTadi) {                // rekap tiap pergantian jam
    if (jamTadi >= 0) {
      Serial.print("Rekap jam ");
      Serial.print(jamTadi);
      Serial.print(".00: ");
      Serial.print(perJam[jamTadi]);
      Serial.println(" pengunjung");
    }
    jamTadi = now.hour();
  }

  lcd.setCursor(0, 0);
  lcd.print("Masuk ");
  lcd.print(masuk);
  lcd.print(" Kel ");
  lcd.print(keluar);
  lcd.print("    ");
  lcd.setCursor(0, 1);
  lcd.print("Di dalam: ");
  lcd.print(masuk - keluar);
  lcd.print("     ");
  delay(50);
}
`,
    runHint: 'Simulasikan siswa masuk: klik sensor LUAR, geser jarak ke 40 cm, lalu sensor DALAM ke 40 cm, lalu kembalikan keduanya ke 150 cm. Urutan terbalik = keluar.',
    tryIt: [
      'Buat 3 siswa masuk dan 1 keluar. Apakah "Di dalam" bernilai 2?',
      'Tunggu sampai jam 08.00 — rekap jam 7 muncul di Serial Monitor.',
      'Tambahkan buzzer "ding" setiap ada pengunjung masuk.',
    ],
    learn: [
      'Arah gerak dikenali dari urutan dua sensor (mesin keadaan sederhana: kosong → L/D → tunggu lewat).',
      'RTC memberi cap waktu (timestamp) pada setiap kejadian sehingga data bisa direkap per jam.',
      'Dua sensor ultrasonik dipicu bergantian dengan jeda agar gema yang satu tidak terbaca yang lain.',
    ],
  },
];

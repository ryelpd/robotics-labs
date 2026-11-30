// Misi 42–46: skenario nyata dengan komponen tambahan (MQ-2, sensor hujan, RC522, HX711, stepper).
import type { Mission } from './missions';

export const MISSIONS_C: Mission[] = [
  {
    id: 'detektor-gas-lpg',
    no: '42',
    level: 'Lanjut',
    minutes: 9,
    title: 'Detektor kebocoran gas LPG',
    tagline: 'Sensor MQ-2 mencium kebocoran gas, membunyikan sirene, dan menyalakan kipas exhaust otomatis.',
    intro:
      'Kebocoran tabung LPG di dapur bisa memicu ledakan. Sensor MQ-2 mendeteksi gas sebelum hidung kita menyadarinya. Saat kadar gas berbahaya, Arduino membunyikan sirene dua nada, menyalakan LED merah, dan memutar kipas exhaust lewat driver L298N untuk membuang gas keluar ruangan.',
    parts: [
      { id: 'uno', type: 'uno', x: -116, z: -28 },
      { id: 'gas', type: 'mq2', x: 0, z: -98 },
      { id: 'bip', type: 'buzzer', x: 64, z: -98 },
      { id: 'bahaya', type: 'led', x: 118, z: -98, props: { color: 'red' } },
      { id: 'driver', type: 'l298n', x: -4, z: 40, rot: -90 },
      { id: 'kipas', type: 'motor', x: 118, z: 30, rot: 180, props: { fan: true } },
      { id: 'baterai', type: 'battery', x: -120, z: 110, rot: -90 },
    ],
    wires: [
      { a: 'uno.5V', b: 'gas.VCC', note: 'Elemen pemanas MQ-2 butuh 5 V (±150 mA).' },
      { a: 'uno.GND', b: 'gas.GND', note: 'Ground sensor gas.' },
      { a: 'gas.AO', b: 'uno.A0', note: 'A0 membaca kadar gas sebagai tegangan analog — makin pekat makin tinggi.' },
      { a: 'uno.D8', b: 'bip.SIG', note: 'Pin 8 membunyikan sirene lewat tone().' },
      { a: 'uno.GND2', b: 'bip.GND', note: 'Ground buzzer.' },
      { a: 'uno.D4', b: 'bahaya.SIG', note: 'Pin 4 menyalakan LED tanda bahaya.' },
      { a: 'uno.GND3', b: 'bahaya.GND', note: 'Ground LED.' },
      { a: 'baterai.P', b: 'driver.VS', note: 'Baterai memberi daya motor kipas lewat VS driver.' },
      { a: 'baterai.N', b: 'driver.GND', note: 'Negatif baterai ke GND driver.' },
      { a: 'uno.GND', b: 'driver.GND', note: 'Satukan ground Arduino dengan driver agar sinyal terbaca.' },
      { a: 'uno.D9', b: 'driver.ENA', note: 'Pin 9 (PWM) mengatur kecepatan kipas.' },
      { a: 'uno.D7', b: 'driver.IN1', note: 'IN1 menentukan arah putar kipas.' },
      { a: 'uno.D6', b: 'driver.IN2', note: 'IN2 berpasangan dengan IN1.' },
      { a: 'driver.OUT1', b: 'kipas.A', note: 'Keluaran motor A ke kutub kipas.' },
      { a: 'driver.OUT2', b: 'kipas.B', note: 'Kutub kipas yang lain.' },
    ],
    code: `// Detektor kebocoran gas LPG — MQ-2 + sirene + LED + kipas exhaust (L298N).
const int SENSOR_GAS = A0;
const int BUZZER = 8;
const int LED_BAHAYA = 4;
const int KIPAS_EN = 9;
const int KIPAS_IN1 = 7;
const int KIPAS_IN2 = 6;

const int BATAS_BAHAYA = 400;   // nilai ADC ≈ 480 ppm LPG
const int BATAS_AMAN = 300;     // histeresis: kipas baru berhenti di bawah nilai ini

bool bahaya = false;

int bacaGas() {
  long total = 0;
  for (int i = 0; i < 10; i++) {   // rata-rata 10 sampel agar tidak mudah terpicu derau
    total += analogRead(SENSOR_GAS);
    delay(5);
  }
  return total / 10;
}

void kipas(bool nyala) {
  digitalWrite(KIPAS_IN1, nyala ? HIGH : LOW);
  digitalWrite(KIPAS_IN2, LOW);
  analogWrite(KIPAS_EN, nyala ? 255 : 0);
}

void setup() {
  Serial.begin(9600);
  pinMode(BUZZER, OUTPUT);
  pinMode(LED_BAHAYA, OUTPUT);
  pinMode(KIPAS_EN, OUTPUT);
  pinMode(KIPAS_IN1, OUTPUT);
  pinMode(KIPAS_IN2, OUTPUT);
  kipas(false);

  // elemen MQ-2 harus panas dulu; bacaan awal masih terlalu tinggi
  Serial.println("Memanaskan sensor MQ-2 (10 detik)...");
  for (int i = 0; i < 10; i++) {
    digitalWrite(LED_BAHAYA, HIGH);
    delay(100);
    digitalWrite(LED_BAHAYA, LOW);
    delay(900);
  }
  Serial.println("Sensor siap memantau.");
}

void loop() {
  int gas = bacaGas();

  if (!bahaya && gas >= BATAS_BAHAYA) {
    bahaya = true;
    Serial.println("!!! GAS BOCOR — tutup regulator, buka jendela, kipas exhaust menyala");
  } else if (bahaya && gas < BATAS_AMAN) {
    bahaya = false;
    noTone(BUZZER);
    Serial.println("Udara kembali aman.");
  }

  kipas(bahaya);
  if (bahaya) {
    unsigned long t = millis();
    digitalWrite(LED_BAHAYA, (t / 250) % 2 ? HIGH : LOW);   // LED berkedip
    tone(BUZZER, (t / 400) % 2 ? 2200 : 1600);             // sirene dua nada
  } else {
    digitalWrite(LED_BAHAYA, LOW);
  }

  Serial.print("Gas (ADC) = ");
  Serial.print(gas);
  Serial.println(bahaya ? "  -> BAHAYA" : "  -> aman");
  delay(200);
}
`,
    runHint: 'Tunggu pemanasan 10 detik, lalu klik sensor MQ-2 dan centang "Kebocoran gas LPG" — sirene berbunyi dan kipas exhaust berputar.',
    tryIt: [
      'Hilangkan centang kebocoran: kipas terus berputar sampai gas turun di bawah batas aman, baru berhenti.',
      'Turunkan BATAS_BAHAYA menjadi 300 — detektor makin peka, tetapi lebih mudah terpicu asap masakan.',
      'Tambahkan relay untuk mematikan katup gas (solenoid) saat bahaya.',
    ],
    learn: [
      'MQ-2 memakai elemen SnO₂ yang dipanaskan; hambatannya turun saat ada gas mudah terbakar, sehingga tegangan AO naik.',
      'Sensor gas perlu waktu pemanasan sebelum bacaannya bisa dipercaya.',
      'Histeresis (nyala ≥ 400, mati < 300) mencegah kipas dan sirene hidup-mati cepat di sekitar ambang.',
    ],
  },
  {
    id: 'jemuran-otomatis',
    no: '43',
    level: 'Menengah',
    minutes: 7,
    title: 'Atap jemuran otomatis',
    tagline: 'Atap jemuran menutup sendiri saat hujan atau malam, dan terbuka kembali saat cuaca cerah.',
    intro:
      'Jemuran sering basah karena hujan datang tiba-tiba saat rumah kosong. Sensor hujan mendeteksi tetesan air di pelatnya, sedangkan LDR mendeteksi malam. Servo menggerakkan atap penutup, dan buzzer berbunyi singkat setiap kali atap bergerak.',
    parts: [
      { id: 'uno', type: 'uno', x: -110, z: -20 },
      { id: 'hujan', type: 'rain', x: 40, z: -92 },
      { id: 'cahaya', type: 'ldr', x: 40, z: -40 },
      { id: 'atap', type: 'servo', x: 76, z: 24, rot: 180 },
      { id: 'bip', type: 'buzzer', x: -110, z: 80 },
    ],
    wires: [
      { a: 'uno.5V', b: 'hujan.VCC', note: 'Daya modul sensor hujan.' },
      { a: 'uno.GND', b: 'hujan.GND', note: 'Ground sensor hujan.' },
      { a: 'hujan.AO', b: 'uno.A0', note: 'A0 membaca seberapa basah pelat (rendah = basah).' },
      { a: 'hujan.DO', b: 'uno.D2', note: 'D2 membaca tanda hujan digital (LOW = hujan).' },
      { a: 'uno.5V', b: 'cahaya.VCC', note: 'Daya sensor cahaya.' },
      { a: 'cahaya.AO', b: 'uno.A1', note: 'A1 membaca terang-gelap.' },
      { a: 'uno.GND2', b: 'cahaya.GND', note: 'Ground sensor cahaya.' },
      { a: 'uno.D9', b: 'atap.SIG', note: 'Pin 9 mengirim sinyal sudut ke servo atap.' },
      { a: 'uno.5V', b: 'atap.VCC', note: 'Daya servo 5 V.' },
      { a: 'uno.GND3', b: 'atap.GND', note: 'Ground servo.' },
      { a: 'uno.D8', b: 'bip.SIG', note: 'Pin 8 membunyikan tanda atap bergerak.' },
      { a: 'uno.GND3', b: 'bip.GND', note: 'Ground buzzer.' },
    ],
    code: `// Atap jemuran otomatis — sensor hujan + LDR + servo + buzzer.
#include <Servo.h>

Servo atap;
const int HUJAN_AO = A0;
const int HUJAN_DO = 2;
const int CAHAYA = A1;
const int BUZZER = 8;

const int SUDUT_BUKA = 10;
const int SUDUT_TUTUP = 160;
const int BATAS_GELAP = 300;
const unsigned long TUNGGU_CERAH = 5000;   // cerah 5 detik berturut-turut baru dibuka

bool tertutup = false;
unsigned long mulaiCerah = 0;

void gerakAtap(int dari, int ke) {
  tone(BUZZER, 1500, 150);
  int langkah = dari < ke ? 2 : -2;
  for (int a = dari; a != ke; a += langkah) {   // pelan agar jemuran tidak tersangkut
    atap.write(a);
    delay(15);
  }
  atap.write(ke);
}

void setup() {
  Serial.begin(9600);
  pinMode(HUJAN_DO, INPUT);
  pinMode(BUZZER, OUTPUT);
  atap.attach(9);
  atap.write(SUDUT_BUKA);
}

void loop() {
  bool hujan = digitalRead(HUJAN_DO) == LOW;
  int basah = constrain(map(analogRead(HUJAN_AO), 970, 100, 0, 100), 0, 100);
  bool gelap = analogRead(CAHAYA) < BATAS_GELAP;

  if ((hujan || gelap) && !tertutup) {
    Serial.println(hujan ? "Hujan turun — atap ditutup" : "Hari gelap — atap ditutup");
    gerakAtap(SUDUT_BUKA, SUDUT_TUTUP);
    tertutup = true;
    mulaiCerah = 0;
  } else if (!hujan && !gelap && tertutup) {
    if (mulaiCerah == 0) mulaiCerah = millis();
    if (millis() - mulaiCerah >= TUNGGU_CERAH) {
      Serial.println("Cuaca cerah — atap dibuka");
      gerakAtap(SUDUT_TUTUP, SUDUT_BUKA);
      tertutup = false;
      mulaiCerah = 0;
    }
  } else {
    mulaiCerah = 0;
  }

  Serial.print("Basah ");
  Serial.print(basah);
  Serial.print("% | ");
  Serial.print(gelap ? "gelap" : "terang");
  Serial.print(" | atap ");
  Serial.println(tertutup ? "TERTUTUP" : "TERBUKA");
  delay(250);
}
`,
    runHint: 'Klik sensor hujan dan geser "Intensitas hujan" ke 60% — atap menutup. Keringkan lagi dan tunggu 5 detik.',
    tryIt: [
      'Geser "Lampu ruang" di bilah atas ke gelap untuk meniru malam hari.',
      'Ubah TUNGGU_CERAH menjadi 30000 agar atap tidak buka-tutup saat gerimis putus-sambung.',
    ],
    learn: [
      'Pelat sensor hujan berisi jalur sisir; air menjembatani jalur sehingga hambatannya turun.',
      'Komparator LM393 di modul mengubah nilai analog menjadi sinyal digital DO dengan ambang dari trimpot.',
      'Menunggu kondisi stabil beberapa detik (debounce waktu) menghindari gerakan bolak-balik.',
    ],
  },
  {
    id: 'absensi-rfid',
    no: '44',
    level: 'Lanjut',
    minutes: 10,
    title: 'Absensi kelas dengan kartu RFID',
    tagline: 'Siswa menempelkan kartu RFID, nama tampil di LCD, dan kartu asing ditolak.',
    intro:
      'Banyak sekolah memakai kartu RFID untuk absensi. Pembaca RC522 membaca nomor unik (UID) tiap kartu lewat SPI. Arduino mencocokkan UID dengan daftar siswa, menampilkan nama di LCD, menyalakan LED hijau dan bunyi pendek, atau LED merah dan bunyi panjang bila kartu tidak terdaftar.',
    parts: [
      { id: 'uno', type: 'uno', x: -110, z: -28 },
      { id: 'rfid', type: 'rfid', x: 56, z: -84 },
      { id: 'lcd', type: 'lcd', x: 62, z: 6 },
      { id: 'bip', type: 'buzzer', x: -110, z: 74 },
      { id: 'ok', type: 'led', x: 30, z: 74, props: { color: 'green' } },
      { id: 'tolak', type: 'led', x: 76, z: 74, props: { color: 'red' } },
    ],
    wires: [
      { a: 'uno.3V3', b: 'rfid.3V3', note: 'RC522 hanya boleh diberi 3,3 V.' },
      { a: 'uno.GND', b: 'rfid.GND', note: 'Ground pembaca RFID.' },
      { a: 'uno.D10', b: 'rfid.SDA', note: 'D10 = SS (chip select) SPI.' },
      { a: 'uno.D13', b: 'rfid.SCK', note: 'D13 = jam SPI.' },
      { a: 'uno.D11', b: 'rfid.MOSI', note: 'D11 = data dari Arduino ke modul.' },
      { a: 'uno.D12', b: 'rfid.MISO', note: 'D12 = data dari modul ke Arduino.' },
      { a: 'uno.D9', b: 'rfid.RST', note: 'D9 me-reset modul saat mulai.' },
      { a: 'uno.5V', b: 'lcd.VCC', note: 'Daya LCD 5 V.' },
      { a: 'uno.GND2', b: 'lcd.GND', note: 'Ground LCD.' },
      { a: 'uno.A4', b: 'lcd.SDA', note: 'Data I²C LCD.' },
      { a: 'uno.A5', b: 'lcd.SCL', note: 'Clock I²C LCD.' },
      { a: 'uno.D8', b: 'bip.SIG', note: 'Pin 8 untuk bunyi konfirmasi.' },
      { a: 'uno.GND3', b: 'bip.GND', note: 'Ground buzzer.' },
      { a: 'uno.D4', b: 'ok.SIG', note: 'LED hijau: kartu diterima.' },
      { a: 'uno.GND3', b: 'ok.GND', note: 'Ground LED hijau.' },
      { a: 'uno.D5', b: 'tolak.SIG', note: 'LED merah: kartu ditolak.' },
      { a: 'uno.GND3', b: 'tolak.GND', note: 'Ground LED merah.' },
    ],
    code: `// Absensi kelas — RFID RC522 + LCD 16x2 + buzzer + LED.
#include <SPI.h>
#include <MFRC522.h>
#include <LiquidCrystal_I2C.h>

MFRC522 rfid(10, 9);                 // SS = D10, RST = D9
LiquidCrystal_I2C lcd(0x27, 16, 2);
const int BUZZER = 8;
const int LED_OK = 4;
const int LED_TOLAK = 5;

const int JUMLAH = 3;
byte daftarUid[JUMLAH][4] = {
  {0xDE, 0xAD, 0xBE, 0xEF},
  {0x12, 0x34, 0x56, 0x78},
  {0xA1, 0xB2, 0xC3, 0xD4},
};
String nama[JUMLAH] = {"Ani", "Budi", "Citra"};
bool hadir[JUMLAH] = {false, false, false};
int totalHadir = 0;

int cariSiswa() {
  for (int i = 0; i < JUMLAH; i++) {
    bool sama = rfid.uid.size == 4;
    for (int j = 0; j < 4 && sama; j++) {
      if (rfid.uid.uidByte[j] != daftarUid[i][j]) sama = false;
    }
    if (sama) return i;
  }
  return -1;
}

void cetakUid() {
  for (byte i = 0; i < rfid.uid.size; i++) {
    Serial.print(rfid.uid.uidByte[i] < 0x10 ? " 0" : " ");
    Serial.print(rfid.uid.uidByte[i], HEX);
  }
  Serial.println();
}

void layarSiap() {
  lcd.clear();
  lcd.print("Tempel kartu...");
  lcd.setCursor(0, 1);
  lcd.print("Hadir: ");
  lcd.print(totalHadir);
  lcd.print("/");
  lcd.print(JUMLAH);
}

void setup() {
  Serial.begin(9600);
  SPI.begin();
  rfid.PCD_Init();
  lcd.init();
  lcd.backlight();
  pinMode(LED_OK, OUTPUT);
  pinMode(LED_TOLAK, OUTPUT);
  pinMode(BUZZER, OUTPUT);
  layarSiap();
}

void loop() {
  if (!rfid.PICC_IsNewCardPresent()) return;   // belum ada kartu baru
  if (!rfid.PICC_ReadCardSerial()) return;     // gagal membaca UID

  int i = cariSiswa();
  lcd.clear();
  if (i >= 0) {
    if (!hadir[i]) {
      hadir[i] = true;
      totalHadir++;
    }
    lcd.print("Selamat datang,");
    lcd.setCursor(0, 1);
    lcd.print(nama[i]);
    digitalWrite(LED_OK, HIGH);
    tone(BUZZER, 2000, 120);
    Serial.println("HADIR: " + nama[i]);
  } else {
    lcd.print("Kartu tidak");
    lcd.setCursor(0, 1);
    lcd.print("terdaftar!");
    digitalWrite(LED_TOLAK, HIGH);
    tone(BUZZER, 400, 600);
    Serial.print("DITOLAK: UID");
    cetakUid();
  }

  rfid.PICC_HaltA();        // kartu diam sampai diangkat — tidak terbaca berulang
  rfid.PCD_StopCrypto1();
  delay(1500);
  digitalWrite(LED_OK, LOW);
  digitalWrite(LED_TOLAK, LOW);
  layarSiap();
}
`,
    runHint: 'Klik pembaca RFID lalu "Tempel" kartu Ani — LCD menyapa dan LED hijau menyala. Coba juga "Kartu tidak terdaftar".',
    tryIt: [
      'Tempelkan kartu yang sama dua kali — jumlah hadir tidak bertambah dua kali.',
      'Tambahkan siswa ke-4: catat UID dari Serial Monitor lalu tambahkan ke daftarUid dan nama.',
    ],
    learn: [
      'Setiap kartu RFID punya UID unik yang dibaca tanpa sentuhan pada frekuensi 13,56 MHz.',
      'RC522 berkomunikasi lewat SPI (SCK, MOSI, MISO, SS) dan bekerja di 3,3 V.',
      'PICC_HaltA() membuat kartu "diam" agar tidak terbaca berkali-kali selama masih ditempel.',
    ],
  },
  {
    id: 'dispenser-pakan',
    no: '45',
    level: 'Menengah',
    minutes: 8,
    title: 'Dispenser pakan hewan otomatis',
    tagline: 'Timbangan load cell menakar pakan tepat 200 gram, lalu servo menutup pintu pakan.',
    intro:
      'Dispenser pakan otomatis membantu pemilik kucing atau peternak ikan memberi makan teratur. Load cell dan HX711 menimbang wadah, servo membuka pintu corong sampai berat mencapai target, lalu menutup. Pemberian pakan bisa terjadwal atau dipicu tombol.',
    parts: [
      { id: 'uno', type: 'uno', x: -114, z: -30 },
      { id: 'timbangan', type: 'hx711', x: 42, z: -84 },
      { id: 'pintu', type: 'servo', x: 76, z: -4, rot: 180, props: { feeder: true } },
      { id: 'tombol', type: 'button', x: -114, z: 66 },
      { id: 'lcd', type: 'lcd', x: 30, z: 76 },
    ],
    wires: [
      { a: 'uno.5V', b: 'timbangan.VCC', note: 'Daya modul HX711.' },
      { a: 'uno.GND', b: 'timbangan.GND', note: 'Ground HX711.' },
      { a: 'uno.D3', b: 'timbangan.DT', note: 'D3 menerima data berat (DT).' },
      { a: 'uno.D2', b: 'timbangan.SCK', note: 'D2 memberi detak baca (SCK).' },
      { a: 'uno.D9', b: 'pintu.SIG', note: 'Pin 9 membuka-menutup pintu pakan.' },
      { a: 'uno.5V', b: 'pintu.VCC', note: 'Daya servo.' },
      { a: 'uno.GND2', b: 'pintu.GND', note: 'Ground servo.' },
      { a: 'uno.5V', b: 'tombol.VCC', note: 'Daya modul tombol.' },
      { a: 'tombol.OUT', b: 'uno.D7', note: 'D7 membaca tombol "beri makan sekarang".' },
      { a: 'uno.GND3', b: 'tombol.GND', note: 'Ground tombol.' },
      { a: 'uno.5V', b: 'lcd.VCC', note: 'Daya LCD.' },
      { a: 'uno.GND3', b: 'lcd.GND', note: 'Ground LCD.' },
      { a: 'uno.A4', b: 'lcd.SDA', note: 'Data I²C LCD.' },
      { a: 'uno.A5', b: 'lcd.SCL', note: 'Clock I²C LCD.' },
    ],
    code: `// Dispenser pakan otomatis — load cell HX711 + servo pintu + tombol + LCD.
#include <HX711.h>
#include <Servo.h>
#include <LiquidCrystal_I2C.h>

HX711 timbangan;
Servo pintu;
LiquidCrystal_I2C lcd(0x27, 16, 2);

const int TOMBOL = 7;
const float FAKTOR_KALIBRASI = 420.0;   // hitungan HX711 per gram (hasil kalibrasi)
const float TARGET_GRAM = 200.0;
const float TUTUP_LEBIH_AWAL = 15.0;    // pakan yang masih jatuh setelah pintu ditutup
const int PINTU_TUTUP = 0;
const int PINTU_BUKA = 90;
const unsigned long JADWAL = 60000;     // demo: tiap 60 detik (aslinya mis. tiap 8 jam)

unsigned long terakhirIsi = 0;
bool mengisi = false;

void setup() {
  Serial.begin(9600);
  pinMode(TOMBOL, INPUT);
  pintu.attach(9);
  pintu.write(PINTU_TUTUP);
  lcd.init();
  lcd.backlight();
  lcd.print("Kalibrasi...");

  timbangan.begin(3, 2);                // DT = D3, SCK = D2
  timbangan.set_scale(FAKTOR_KALIBRASI);
  timbangan.tare();                     // wadah kosong = 0 gram
  terakhirIsi = millis();
}

void loop() {
  float gram = timbangan.get_units(3);
  if (gram < 0) gram = 0;

  bool waktunya = millis() - terakhirIsi >= JADWAL;
  bool diminta = digitalRead(TOMBOL) == HIGH;

  if (!mengisi && (diminta || waktunya) && gram < TARGET_GRAM - TUTUP_LEBIH_AWAL) {
    mengisi = true;
    pintu.write(PINTU_BUKA);
    terakhirIsi = millis();
    Serial.println(diminta ? "Tombol ditekan — pintu pakan dibuka" : "Jadwal makan — pintu pakan dibuka");
  }
  if (mengisi && gram >= TARGET_GRAM - TUTUP_LEBIH_AWAL) {
    pintu.write(PINTU_TUTUP);
    mengisi = false;
    Serial.println("Takaran tercapai — pintu ditutup");
  }

  lcd.clear();
  lcd.print("Pakan: ");
  lcd.print(gram, 1);
  lcd.print(" g");
  lcd.setCursor(0, 1);
  lcd.print(mengisi ? "MENGISI..." : "Target 200 g");

  Serial.print("Berat = ");
  Serial.print(gram, 1);
  Serial.println(" g");
}
`,
    runHint: 'Klik modul tombol untuk menekannya — pintu servo terbuka, pakan mengalir ke wadah, dan pintu menutup di ±200 gram.',
    tryIt: [
      'Klik timbangan dan atur "Beban awal" ke 0 g untuk meniru hewan yang sudah menghabiskan pakannya.',
      'Ubah TARGET_GRAM menjadi 80 untuk porsi kucing kecil.',
      'Hapus TUTUP_LEBIH_AWAL (isi 0) dan lihat takaran jadi berlebih.',
    ],
    learn: [
      'Load cell berubah bentuk sangat sedikit saat diberi beban; HX711 menguatkan sinyal mikrovolt itu menjadi angka 24-bit.',
      'tare() menyimpan bacaan wadah kosong sebagai nol, set_scale() mengubah hitungan mentah menjadi gram.',
      'Sistem nyata punya jeda (pakan masih jatuh), jadi aktuator dihentikan sedikit sebelum target.',
    ],
  },
  {
    id: 'tirai-otomatis',
    no: '46',
    level: 'Menengah',
    minutes: 8,
    title: 'Tirai jendela otomatis',
    tagline: 'Motor stepper menggulung tirai: terbuka saat pagi terang, tertutup saat gelap, bisa dikendalikan tombol.',
    intro:
      'Tirai otomatis membuat rumah lebih hemat energi: cahaya pagi masuk tanpa menyalakan lampu, dan tirai menutup saat malam demi privasi. Motor stepper 28BYJ-48 bergerak tepat sejumlah langkah, sehingga posisi tirai bisa dihitung tanpa sensor tambahan.',
    parts: [
      { id: 'uno', type: 'uno', x: -116, z: -34 },
      { id: 'motor', type: 'stepper', x: 50, z: -82 },
      { id: 'baterai', type: 'battery', x: 60, z: 40, rot: -90 },
      { id: 'cahaya', type: 'ldr', x: -116, z: 52 },
      { id: 'buka', type: 'button', x: -116, z: 84 },
      { id: 'tutup', type: 'button', x: -116, z: 114 },
    ],
    wires: [
      { a: 'uno.D8', b: 'motor.IN1', note: 'IN1 ke pin 8.' },
      { a: 'uno.D9', b: 'motor.IN2', note: 'IN2 ke pin 9.' },
      { a: 'uno.D10', b: 'motor.IN3', note: 'IN3 ke pin 10.' },
      { a: 'uno.D11', b: 'motor.IN4', note: 'IN4 ke pin 11.' },
      { a: 'baterai.P', b: 'motor.VCC', note: 'Motor stepper diberi daya dari baterai, bukan dari pin Arduino.' },
      { a: 'baterai.N', b: 'motor.GND', note: 'Negatif baterai ke GND driver.' },
      { a: 'uno.GND', b: 'baterai.N', note: 'Satukan ground Arduino dan baterai.' },
      { a: 'uno.5V', b: 'cahaya.VCC', note: 'Daya sensor cahaya.' },
      { a: 'cahaya.AO', b: 'uno.A0', note: 'A0 membaca terang-gelap.' },
      { a: 'uno.GND2', b: 'cahaya.GND', note: 'Ground sensor cahaya.' },
      { a: 'uno.5V', b: 'buka.VCC', note: 'Daya tombol buka.' },
      { a: 'buka.OUT', b: 'uno.D2', note: 'D2 membaca tombol BUKA.' },
      { a: 'uno.GND3', b: 'buka.GND', note: 'Ground tombol buka.' },
      { a: 'uno.5V', b: 'tutup.VCC', note: 'Daya tombol tutup.' },
      { a: 'tutup.OUT', b: 'uno.D3', note: 'D3 membaca tombol TUTUP.' },
      { a: 'uno.GND3', b: 'tutup.GND', note: 'Ground tombol tutup.' },
    ],
    code: `// Tirai jendela otomatis — stepper 28BYJ-48 + ULN2003 + LDR + 2 tombol.
#include <Stepper.h>

const int LANGKAH_PER_PUTARAN = 2048;
// 28BYJ-48 + ULN2003: urutan argumen IN1, IN3, IN2, IN4 (bukan 1-2-3-4!)
Stepper motor(LANGKAH_PER_PUTARAN, 8, 10, 9, 11);

const long POSISI_TERBUKA = 4096;   // 2 putaran gulungan = tirai terbuka penuh
const int CAHAYA = A0;
const int TOMBOL_BUKA = 2;
const int TOMBOL_TUTUP = 3;
const int BATAS_TERANG = 600;
const int BATAS_GELAP = 400;
const unsigned long LAMA_MANUAL = 30000;   // kendali tombol berlaku 30 detik

long posisi = 0;      // 0 = tertutup
long target = 0;
bool manual = false;
unsigned long mulaiManual = 0;
unsigned long terakhirCetak = 0;

void lepasKumparan() {   // hemat daya & motor tidak panas saat diam
  digitalWrite(8, LOW);
  digitalWrite(9, LOW);
  digitalWrite(10, LOW);
  digitalWrite(11, LOW);
}

void setup() {
  Serial.begin(9600);
  pinMode(TOMBOL_BUKA, INPUT);
  pinMode(TOMBOL_TUTUP, INPUT);
  motor.setSpeed(12);   // 28BYJ-48 kuat sampai ±15 rpm
}

void loop() {
  int cahaya = analogRead(CAHAYA);

  if (digitalRead(TOMBOL_BUKA) == HIGH) {
    target = POSISI_TERBUKA;
    manual = true;
    mulaiManual = millis();
  }
  if (digitalRead(TOMBOL_TUTUP) == HIGH) {
    target = 0;
    manual = true;
    mulaiManual = millis();
  }
  if (manual && millis() - mulaiManual > LAMA_MANUAL) manual = false;

  if (!manual) {
    if (cahaya > BATAS_TERANG) target = POSISI_TERBUKA;
    else if (cahaya < BATAS_GELAP) target = 0;
  }

  if (posisi != target) {
    int arah = target > posisi ? 1 : -1;
    long sisa = abs(target - posisi);
    int n = sisa > 64 ? 64 : sisa;      // sedikit-sedikit agar tombol tetap responsif
    motor.step(arah * n);
    posisi += arah * n;
  } else {
    lepasKumparan();
  }

  if (millis() - terakhirCetak >= 500) {
    terakhirCetak = millis();
    Serial.print("Cahaya ");
    Serial.print(cahaya);
    Serial.print(" | tirai ");
    Serial.print(posisi * 100 / POSISI_TERBUKA);
    Serial.print("% terbuka");
    Serial.println(manual ? " (manual)" : "");
  }
}
`,
    runHint: 'Ruangan terang: tirai menggulung terbuka dua putaran. Geser "Lampu ruang" ke gelap — tirai menutup kembali.',
    tryIt: [
      'Klik tombol TUTUP saat siang — tirai menutup dan mengabaikan cahaya selama 30 detik.',
      'Ganti urutan pin menjadi Stepper(2048, 8, 9, 10, 11) dan lihat motor hanya bergetar.',
      'Naikkan setSpeed ke 25 — motor 28BYJ-48 tidak kuat dan tergelincir.',
    ],
    learn: [
      'Motor stepper bergerak per langkah tetap, sehingga posisi bisa dihitung dari jumlah langkah (kendali loop terbuka).',
      '28BYJ-48 memakai gir reduksi: 2048 langkah untuk satu putaran poros pada mode full-step.',
      'Driver ULN2003 memberi arus ke 4 kumparan; Arduino hanya mengirim sinyal logika.',
    ],
  },
];

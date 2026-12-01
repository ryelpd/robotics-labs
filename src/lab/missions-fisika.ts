// Misi 65–72 (paket sekolah — fisika & matematika): praktikum dengan alat ukur dan tab "Data".
// Alur siswa: Rekam di tab Data → jalankan → pilih kolom X/Y → regresi / statistik → tafsirkan.
import type { Mission } from './missions';

export const MISSIONS_FISIKA: Mission[] = [
  {
    id: 'jatuh-bebas-g',
    no: '65',
    level: 'Menengah',
    minutes: 15,
    title: 'Mengukur g dengan jatuh bebas',
    tagline: 'Lepaskan bola baja dari elektromagnet, ukur kecepatannya di dua gerbang cahaya, dan hitung percepatan gravitasi.',
    intro:
      'Elektromagnet menahan bola baja Ø1,6 cm di puncak tabung 1 m. Saat Arduino memutus arus magnet, bola jatuh dan memotong berkas inframerah gerbang G1 lalu G2. Lama berkas terhalang (mikrodetik) memberi kecepatan sesaat v = d/Δt, dan selisih waktu kedua gerbang memberi percepatan g = (v₂ − v₁)/Δt. Cara dua gerbang ini kebal terhadap jeda magnet sisa saat melepas bola.',
    parts: [
      { id: 'uno', type: 'uno', x: -90, z: 10 },
      { id: 'tabung', type: 'freefall', x: 70, z: 10 },
    ],
    wires: [
      { a: 'uno.5V', b: 'tabung.VCC', note: 'Daya 5 V untuk dua gerbang cahaya dan driver elektromagnet.' },
      { a: 'uno.GND', b: 'tabung.GND', note: 'Ground bersama Arduino dan alat.' },
      { a: 'uno.D7', b: 'tabung.MAG', note: 'D7 mengendalikan elektromagnet: HIGH menahan bola, LOW melepasnya.' },
      { a: 'uno.D2', b: 'tabung.G1', note: 'Gerbang atas G1 ke D2 — keluarannya LOW selama bola memotong berkas.' },
      { a: 'uno.D3', b: 'tabung.G2', note: 'Gerbang bawah G2 ke D3.' },
    ],
    code: `// Mengukur percepatan gravitasi g dengan tabung jatuh bebas + 2 gerbang cahaya.
// Metode dua kecepatan: v = d / (lama berkas terhalang), lalu g = (v2 - v1) / (t2 - t1).
const int MAG = 7;        // elektromagnet: HIGH = menahan bola
const int G1 = 2;         // gerbang cahaya atas  (LOW saat bola lewat)
const int G2 = 3;         // gerbang cahaya bawah
const float D = 0.016;    // diameter bola baja (meter)

int percobaan = 0;

void setup() {
  Serial.begin(115200);
  pinMode(MAG, OUTPUT);
  pinMode(G1, INPUT);
  pinMode(G2, INPUT);
  digitalWrite(MAG, HIGH);              // magnet menahan bola
  Serial.println("n,v1,v2,dt,g");       // judul kolom untuk tab Data
  delay(1000);
}

void loop() {
  if (percobaan >= 8) {                 // 8 kali percobaan sudah cukup
    delay(1000);
    return;
  }
  digitalWrite(MAG, LOW);               // lepaskan bola!

  // pulseIn menunggu berkas terhalang lalu mengukur lamanya (mikrodetik)
  unsigned long w1 = pulseIn(G1, LOW, 2000000);
  unsigned long akhir1 = micros();      // saat bola keluar dari G1
  unsigned long w2 = pulseIn(G2, LOW, 2000000);
  unsigned long akhir2 = micros();

  if (w1 == 0 || w2 == 0) {
    Serial.println("Bola tidak terdeteksi - periksa kabel G1/G2");
  } else {
    float v1 = D / (w1 / 1e6);          // kecepatan di G1 (m/s)
    float v2 = D / (w2 / 1e6);          // kecepatan di G2 (m/s)
    // kecepatan rata-rata = kecepatan pada TENGAH selang, jadi pakai titik tengah tiap pulsa
    float dt = ((akhir2 - w2 / 2.0) - (akhir1 - w1 / 2.0)) / 1e6;
    float g = (v2 - v1) / dt;
    percobaan++;
    Serial.print(percobaan);
    Serial.print(",");
    Serial.print(v1, 4);
    Serial.print(",");
    Serial.print(v2, 4);
    Serial.print(",");
    Serial.print(dt, 5);
    Serial.print(",");
    Serial.println(g, 3);
  }
  delay(1500);                          // bola sudah di dasar tabung
  digitalWrite(MAG, HIGH);              // magnet aktif: bola dipasang lagi di atas
  delay(1500);
}
`,
    runHint:
      'Buka tab Data dan tekan Rekam sebelum Jalankan. Setiap 3 detik bola dijatuhkan dan satu baris n, v1, v2, dt, g tercatat. Buka Statistik: rata-rata g seharusnya ±9,8 m/s².',
    tryIt: [
      'Geser gerbang G2 (Inspector) ke 60 cm lalu ulangi — v2 berubah, tetapi g tetap ±9,8 m/s².',
      'Ganti lokasi ke Bulan: g turun menjadi ±1,6 m/s² dan bola jatuh jauh lebih lambat.',
      'Hitung g = 2h/t² memakai waktu dari digitalWrite(MAG, LOW) sampai G2. Mengapa hasilnya lebih kecil? (magnet sisa menunda pelepasan 3–9 ms)',
      'Di tab Data buat grafik g terhadap n — apakah ada percobaan yang menyimpang?',
    ],
    learn: [
      'Jatuh bebas adalah GLBB dengan percepatan g: v = g·t dan s = ½·g·t² (dari keadaan diam).',
      'Gerbang cahaya mengukur lama berkas terhalang Δt; kecepatan rata-rata bola v = d/Δt sama dengan kecepatannya pada tengah selang itu.',
      'pulseIn(pin, LOW) mengembalikan lebar pulsa dalam mikrodetik — jauh lebih teliti daripada stopwatch tangan (±0,2 s).',
      'Hambatan udara membuat g terukur sedikit lebih kecil (±0,3 % untuk bola baja di tabung 1 m).',
      'Mengulang percobaan lalu merata-ratakan hasil mengurangi pengaruh galat acak.',
    ],
  },
  {
    id: 'bandul-periode',
    no: '66',
    level: 'Menengah',
    minutes: 15,
    title: 'Bandul: periode dan panjang tali',
    tagline: 'Ukur periode bandul dengan gerbang cahaya + interupsi, lalu tentukan g dari grafik T² terhadap L.',
    intro:
      'Beban bandul melewati gerbang cahaya di titik terendah dua kali setiap periode. Interupsi di pin D2 mencatat waktu tiap lintasan dengan micros(), sehingga periode T terukur sampai mikrodetik. Sensor panjang tali (PJG) memberi tahu Arduino nilai L. Untuk sudut kecil T = 2π√(L/g), jadi grafik T² terhadap L adalah garis lurus dengan gradien 4π²/g.',
    parts: [
      { id: 'uno', type: 'uno', x: -90, z: 10 },
      { id: 'bandul', type: 'pendulum', x: 70, z: 10, props: { L: 30, amp: 8 } },
    ],
    wires: [
      { a: 'uno.5V', b: 'bandul.VCC', note: 'Daya 5 V untuk gerbang cahaya dan sensor panjang tali.' },
      { a: 'uno.GND', b: 'bandul.GND', note: 'Ground bersama.' },
      { a: 'uno.D2', b: 'bandul.OUT', note: 'Gerbang cahaya ke D2 — pin interupsi 0 di Arduino Uno.' },
      { a: 'uno.A0', b: 'bandul.PJG', note: 'Sensor panjang tali ke A0: 0–5 V = 0–150 cm.' },
    ],
    code: `// Bandul sederhana: periode T dari gerbang cahaya + interupsi, panjang L dari sensor PJG.
const int GERBANG = 2;              // pin interupsi 0
const int PJG = A0;                 // sensor panjang tali: 0-5 V = 0-150 cm

volatile unsigned long waktu[3];    // waktu 3 lintasan berturut-turut (mikrodetik)
volatile byte lintasan = 0;

void lewat() {                      // ISR: beban memotong berkas (tepi turun)
  if (lintasan < 3) {
    waktu[lintasan] = micros();     // di dalam ISR micros() = saat tepi terjadi
    lintasan++;
  }
}

float bacaPanjang() {               // panjang tali dalam meter
  return analogRead(PJG) * 1.5 / 1023.0;
}

float Lsebelum = 0;

void setup() {
  Serial.begin(115200);
  pinMode(GERBANG, INPUT);
  attachInterrupt(digitalPinToInterrupt(GERBANG), lewat, FALLING);
  Serial.println("L,T,T2");         // judul kolom untuk tab Data
}

void loop() {
  if (lintasan < 3) {               // tunggu 3 lintasan = 1 periode penuh
    delay(10);
    return;
  }
  noInterrupts();
  unsigned long T_us = waktu[2] - waktu[0];   // titik terendah dilewati 2x per periode
  lintasan = 0;
  interrupts();

  float L = bacaPanjang();
  if (abs(L - Lsebelum) > 0.005) {  // tali baru diubah: buang periode pertama
    Lsebelum = L;
    return;
  }
  float T = T_us / 1e6;
  Serial.print(L, 3);
  Serial.print(",");
  Serial.print(T, 4);
  Serial.print(",");
  Serial.println(T * T, 4);
}
`,
    runHint:
      'Rekam di tab Data, lalu ubah panjang tali di Inspector (mis. 20, 40, 60, 80, 100 cm) dan tunggu ±5 periode di tiap panjang (periode pertama setelah tali diubah dibuang). Pilih X = L, Y = T2, nyalakan regresi: g = 4π² ÷ gradien.',
    tryIt: [
      'Hitung g = 39,48 ÷ gradien dari regresi T2 terhadap L. Apakah dekat 9,8 m/s²?',
      'Buat grafik T terhadap L (melengkung) lalu T terhadap √L (tambahkan kolom turunan √x) — mana yang lurus?',
      'Naikkan simpangan awal ke 40° dengan L tetap: periode bertambah ±3 % — rumus 2π√(L/g) hanya berlaku untuk sudut kecil.',
      'Ganti lokasi ke Bulan dan ulangi: gradien naik 6 kali lipat.',
    ],
    learn: [
      'Periode bandul untuk sudut kecil: T = 2π√(L/g) — tidak bergantung massa beban maupun simpangan.',
      'Mengkuadratkan T mengubah hubungan akar menjadi garis lurus: T² = (4π²/g)·L. Gradien grafik memberi g.',
      'Pada sudut besar periode lebih panjang: di 10° ±0,2 %, di 30° ±1,7 %, di 60° ±7 %.',
      'attachInterrupt(…, FALLING) menjalankan ISR tepat saat berkas terputus; micros() di dalam ISR mencatat waktu tepi.',
      'Variabel yang diubah ISR wajib volatile, dan dibaca di antara noInterrupts()…interrupts() agar tidak berubah di tengah jalan.',
    ],
  },
  {
    id: 'glb-glbb-mobil',
    no: '67',
    level: 'Menengah',
    minutes: 14,
    title: 'GLB dan GLBB mobil robot',
    tagline: 'Mobil robot melaju lurus ke dinding sambil HC-SR04 mencatat jaraknya — buat grafik s–t dan v–t.',
    intro:
      'Mobil robot berada di lapangan berpagar, menghadap lurus ke dinding sejauh ±1 m. Sensor ultrasonik di hidungnya mengukur jarak ke dinding setiap 0,1 detik; jarak tempuh s = jarak awal − jarak sekarang. Dengan PWM tetap mobil bergerak lurus beraturan (GLB). Dengan PWM yang terus dinaikkan, kecepatannya bertambah teratur (GLBB).',
    parts: [
      { id: 'uno', type: 'uno', x: -64, z: -6 },
      { id: 'driver', type: 'l298n', x: 36, z: -4, rot: -90 },
      { id: 'kanan', type: 'motor', x: 140, z: -50, rot: 180 },
      { id: 'kiri', type: 'motor', x: 140, z: 50, rot: 180, props: { flip: true } },
      { id: 'baterai', type: 'battery', x: 4, z: 96, rot: -90 },
      { id: 'sonar', type: 'ultrasonic', x: -150, z: -6, rot: -90, props: { distance: 100 } },
    ],
    wires: [
      { a: 'uno.5V', b: 'sonar.VCC', note: 'HC-SR04 di hidung mobil diberi 5 V.' },
      { a: 'uno.D12', b: 'sonar.TRIG', note: 'D12 memicu pulsa ultrasonik.' },
      { a: 'uno.D11', b: 'sonar.ECHO', note: 'D11 mengukur lama gema.' },
      { a: 'uno.GND', b: 'sonar.GND', note: 'Ground sensor.' },
      { a: 'baterai.P', b: 'driver.VS', note: 'Tenaga motor dari baterai 6 V.' },
      { a: 'baterai.N', b: 'driver.GND', note: 'Negatif baterai ke GND driver.' },
      { a: 'uno.GND', b: 'driver.GND', note: 'Satukan GND Arduino dan driver.' },
      { a: 'uno.D9', b: 'driver.ENA', note: 'PWM laju motor kanan.' },
      { a: 'uno.D7', b: 'driver.IN1', note: 'Arah motor kanan.' },
      { a: 'uno.D6', b: 'driver.IN2', note: 'Arah motor kanan.' },
      { a: 'uno.D5', b: 'driver.IN3', note: 'Arah motor kiri.' },
      { a: 'uno.D4', b: 'driver.IN4', note: 'Arah motor kiri.' },
      { a: 'uno.D10', b: 'driver.ENB', note: 'PWM laju motor kiri.' },
      { a: 'driver.OUT1', b: 'kanan.A', note: 'Motor kanan.' },
      { a: 'driver.OUT2', b: 'kanan.B', note: 'Motor kanan.' },
      { a: 'driver.OUT3', b: 'kiri.A', note: 'Motor kiri.' },
      { a: 'driver.OUT4', b: 'kiri.B', note: 'Motor kiri.' },
    ],
    code: `// GLB & GLBB: mobil robot melaju lurus ke dinding, HC-SR04 mencatat jarak tiap 0,1 s.
const int MODE = 1;                      // 1 = GLB (laju tetap), 2 = GLBB (makin cepat)
const int TRIG = 12, ECHO = 11;
const int ENA = 9, IN1 = 7, IN2 = 6;     // motor kanan
const int ENB = 10, IN3 = 5, IN4 = 4;    // motor kiri

float s0;                // jarak awal ke dinding (cm)
unsigned long t0;        // waktu mulai mencatat (ms)
float sLalu = 0, tLalu = 0;
int pwm;
bool selesai = false;

float jarak() {          // cm
  digitalWrite(TRIG, LOW);
  delayMicroseconds(2);
  digitalWrite(TRIG, HIGH);
  delayMicroseconds(10);
  digitalWrite(TRIG, LOW);
  return pulseIn(ECHO, HIGH) * 0.0343 / 2;
}

void maju(int laju) {    // kedua roda maju dengan PWM yang sama
  digitalWrite(IN1, HIGH);
  digitalWrite(IN2, LOW);
  digitalWrite(IN3, HIGH);
  digitalWrite(IN4, LOW);
  analogWrite(ENA, laju);
  analogWrite(ENB, laju);
}

void setup() {
  pinMode(TRIG, OUTPUT);
  pinMode(ECHO, INPUT);
  pinMode(IN1, OUTPUT);
  pinMode(IN2, OUTPUT);
  pinMode(IN3, OUTPUT);
  pinMode(IN4, OUTPUT);
  Serial.begin(115200);
  delay(300);
  pwm = (MODE == 1) ? 140 : 70;
  maju(pwm);
  if (MODE == 1) delay(700);             // GLB: tunggu motor mencapai laju tetap
  s0 = jarak();
  t0 = millis();
  Serial.println("t,s,v");               // judul kolom untuk tab Data
}

void loop() {
  if (selesai) {
    delay(500);
    return;
  }
  float t = (millis() - t0) / 1000.0;    // detik
  float s = s0 - jarak();                // jarak tempuh (cm)
  float v = (t > 0) ? (s - sLalu) / (t - tLalu) : 0;   // kecepatan rata-rata 0,1 s terakhir
  Serial.print(t, 2);
  Serial.print(",");
  Serial.print(s, 1);
  Serial.print(",");
  Serial.println(v, 1);
  sLalu = s;
  tLalu = t;

  if (MODE == 2 && pwm < 255) {          // GLBB: PWM naik tetap -> kecepatan naik tetap
    pwm = min(255, pwm + 8);
    maju(pwm);
  }
  if (s0 - s < 20 || t > 6) {            // 20 cm sebelum dinding: berhenti
    maju(0);
    selesai = true;
  }
  delay(100);
}
`,
    runHint:
      'Rekam di tab Data lalu Jalankan. Grafik X = t, Y = s: GLB memberi garis lurus (gradien = kecepatan). Ubah MODE = 2, Hapus data, jalankan lagi: grafik v–t lurus dengan gradien = percepatan.',
    tryIt: [
      'GLB: bandingkan gradien regresi s–t dengan rata-rata kolom v (tab Statistik). Mana yang lebih teliti?',
      'GLBB: tambahkan kolom turunan t² lalu buat grafik s terhadap t² — gradiennya ≈ ½·a.',
      'Ubah pwm GLB menjadi 200: gradien s–t bertambah, grafik tetap lurus.',
      'Ganti langkah PWM GLBB dari 8 menjadi 4: percepatan kira-kira tinggal separuh.',
    ],
    learn: [
      'GLB: kecepatan tetap → s = v·t, grafik s–t lurus dan v–t mendatar.',
      'GLBB: percepatan tetap → v = v₀ + a·t dan s = v₀·t + ½·a·t²; grafik s–t melengkung (parabola).',
      'Gradien grafik s–t adalah kecepatan; gradien grafik v–t adalah percepatan.',
      'Kecepatan dari selisih dua jarak yang berdekatan sangat peka derau sensor — regresi atas banyak titik lebih stabil.',
      'Motor butuh waktu ±0,5 s untuk mencapai laju tetap; karena itu pencatatan GLB baru dimulai setelah mobil melaju.',
    ],
  },
  {
    id: 'pendinginan-newton',
    no: '68',
    level: 'Menengah',
    minutes: 12,
    title: 'Hukum pendinginan Newton',
    tagline: 'Panaskan sensor dengan lampu pemanas, matikan, lalu rekam suhunya saat mendingin ke suhu ruang.',
    intro:
      'Benda panas mendingin makin lambat ketika suhunya mendekati suhu ruang. Newton menyatakan laju pendinginan sebanding dengan selisih suhu: dT/dt = −k·(T − Truang). Penyelesaiannya eksponensial, T − Truang = (T₀ − Truang)·e^(−k·t), sehingga grafik ln(T − Truang) terhadap t berupa garis lurus bergradien −k. Arduino mengukur suhu ruang, menyalakan lampu pemanas lewat relay sampai 45 °C, lalu mencatat pendinginan.',
    parts: [
      { id: 'uno', type: 'uno', x: -110, z: -50 },
      { id: 'bb', type: 'breadboard', x: -4, z: 54 },
      { id: 'dht', type: 'dht', x: -112, z: 60, props: { temp: 28, hum: 60, thermal: true } },
      { id: 'relay', type: 'relay', x: 60, z: -50 },
      { id: 'lampu', type: 'led', x: 130, z: -50, props: { color: 'yellow', heat: true } },
    ],
    wires: [
      { a: 'uno.5V', b: 'bb.TP2', note: 'Salurkan 5 V ke rel (+) breadboard.' },
      { a: 'uno.GND', b: 'bb.TN2', note: 'Salurkan GND ke rel (−) breadboard.' },
      { a: 'bb.TP4', b: 'dht.VCC', note: 'Daya sensor suhu DHT11.' },
      { a: 'bb.TN4', b: 'dht.GND', note: 'Ground DHT11.' },
      { a: 'uno.D2', b: 'dht.DATA', note: 'D2 membaca suhu dari DHT11.' },
      { a: 'bb.TP7', b: 'relay.VCC', note: 'Daya modul relay.' },
      { a: 'bb.TN7', b: 'relay.GND', note: 'Ground modul relay.' },
      { a: 'uno.D7', b: 'relay.IN', note: 'D7 menyalakan relay lampu pemanas.' },
      { a: 'bb.TP9', b: 'relay.COM', note: 'Sumber daya lampu ke terminal COM relay.' },
      { a: 'relay.NO', b: 'lampu.SIG', note: 'NO menyalurkan daya ke lampu pemanas saat relay aktif.' },
      { a: 'bb.TN10', b: 'lampu.GND', note: 'Ground lampu pemanas.' },
    ],
    code: `// Hukum pendinginan Newton: panaskan sampai 45 C, lalu catat suhu saat mendingin.
#include <DHT.h>

DHT dht(2, DHT11);
const int PEMANAS = 7;            // relay lampu pemanas
const float T_PANAS = 45.0;       // suhu awal pendinginan

float Truang;                     // suhu ruang (diukur di awal)
unsigned long t0;
bool mendingin = false;

void setup() {
  Serial.begin(115200);
  pinMode(PEMANAS, OUTPUT);
  dht.begin();
  delay(2000);
  Truang = dht.readTemperature();         // suhu ruang sebelum dipanaskan
  Serial.print("Suhu ruang ");
  Serial.print(Truang, 1);
  Serial.println(" C - memanaskan...");
  digitalWrite(PEMANAS, HIGH);
}

void loop() {
  float T = dht.readTemperature();
  if (!mendingin) {
    if (T >= T_PANAS) {                   // sudah cukup panas: matikan pemanas
      digitalWrite(PEMANAS, LOW);
      mendingin = true;
      t0 = millis();
      Serial.println("t,T,dT");           // judul kolom untuk tab Data
    }
    delay(1000);
    return;
  }
  float t = (millis() - t0) / 1000.0;
  if (t > 180) {                          // 3 menit cukup
    delay(1000);
    return;
  }
  Serial.print(t, 0);
  Serial.print(",");
  Serial.print(T, 1);
  Serial.print(",");
  Serial.println(T - Truang, 1);          // selisih dengan suhu ruang
  delay(3000);
}
`,
    runHint:
      'Rekam di tab Data. Pemanasan ±50 detik, lalu satu baris tiap 3 detik selama pendinginan. Tambahkan kolom turunan ln dT, pilih X = t, Y = ln dT, nyalakan regresi: gradien = −k.',
    tryIt: [
      'Dari regresi ln dT terhadap t, hitung k dan waktu paruh pendinginan t½ = ln 2 / k.',
      'Bandingkan grafik T terhadap t (melengkung) dengan ln dT terhadap t (lurus).',
      'Ubah suhu ruang awal di Inspector DHT11 menjadi 20 °C lalu ulangi — apakah k berubah?',
      'Tambahkan kipas (motor dengan props fan) untuk mempercepat pendinginan: k bertambah.',
    ],
    learn: [
      'Hukum pendinginan Newton: dT/dt = −k·(T − Truang) — makin besar selisih suhu, makin cepat turun.',
      'Penyelesaiannya eksponensial: T − Truang = (T₀ − Truang)·e^(−k·t).',
      'Logaritma natural mengubah kurva eksponensial menjadi garis lurus: ln(T − Truang) = ln(T₀ − Truang) − k·t.',
      'Konstanta k bergantung pada bahan, luas permukaan, dan aliran udara (kipas memperbesar k).',
      'Relay memisahkan rangkaian lampu pemanas dari pin Arduino yang hanya kuat ±20 mA.',
    ],
  },
  {
    id: 'cahaya-kuadrat-terbalik',
    no: '69',
    level: 'Menengah',
    minutes: 12,
    title: 'Intensitas cahaya dan jarak',
    tagline: 'Geser sensor cahaya menjauhi lampu di bangku optik dan buktikan hukum kuadrat terbalik.',
    intro:
      'Cahaya lampu menyebar ke segala arah, sehingga energinya terbagi pada permukaan bola yang luasnya 4πd². Akibatnya iluminansi E = I/d²: jarak dua kali lipat, cahaya tinggal seperempat. Bangku optik di kotak gelap punya lampu di ujung rel, sensor cahaya linear di kereta geser (AO), dan sensor posisi kereta (POS).',
    parts: [
      { id: 'uno', type: 'uno', x: -90, z: -90 },
      { id: 'optik', type: 'optbench', x: 10, z: 50 },
    ],
    wires: [
      { a: 'uno.5V', b: 'optik.VCC', note: 'Daya 5 V untuk lampu, sensor cahaya, dan sensor posisi.' },
      { a: 'uno.GND', b: 'optik.GND', note: 'Ground bersama.' },
      { a: 'uno.D9', b: 'optik.LAMP', note: 'D9 menyalakan lampu (pin PWM: bisa diredupkan).' },
      { a: 'uno.A0', b: 'optik.AO', note: 'Sensor cahaya ke A0: 0–5 V = 0–2000 lux.' },
      { a: 'uno.A1', b: 'optik.POS', note: 'Sensor posisi kereta ke A1: 0–5 V = 0–100 cm.' },
    ],
    code: `// Hukum kuadrat terbalik: iluminansi lampu terhadap jarak sensor.
const int LAMPU = 9;
const int CAHAYA = A0;    // 0-1023 = 0-2000 lux
const int POSISI = A1;    // 0-1023 = 0-100 cm

float bacaLux() {          // rata-rata 10 bacaan agar derau berkurang
  long jumlah = 0;
  for (int i = 0; i < 10; i++) {
    jumlah += analogRead(CAHAYA);
    delay(5);
  }
  return (jumlah / 10.0) * 2000.0 / 1023.0;
}

void setup() {
  Serial.begin(115200);
  pinMode(LAMPU, OUTPUT);
  digitalWrite(LAMPU, HIGH);       // lampu menyala penuh
  Serial.println("d,E");           // d (cm), E (lux)
}

void loop() {
  float d = analogRead(POSISI) * 100.0 / 1023.0;
  float E = bacaLux();
  Serial.print(d, 1);
  Serial.print(",");
  Serial.println(E, 1);
  delay(1000);
}
`,
    runHint:
      'Rekam di tab Data, lalu ubah jarak sensor di Inspector bangku optik: 10, 15, 20, 30, 40, 60 cm (tunggu 2 baris di tiap jarak). Grafik E–d melengkung; tambahkan kolom 1/d² dan buat grafik E terhadap 1/d² — lurus!',
    tryIt: [
      'Gradien regresi E terhadap 1/d² (d dalam cm) sama dengan I × 10⁴. Berapa intensitas lampu I dalam kandela?',
      'Matikan "Kotak gelap": titik potong regresi naik — itulah cahaya ruang yang ikut terukur.',
      'Ganti digitalWrite dengan analogWrite(LAMPU, 128): semua nilai E tinggal separuh, grafik tetap lurus.',
      'Dekatkan sensor ke 5 cm: sensor jenuh di 2000 lux dan titik itu keluar dari garis.',
    ],
    learn: [
      'Sumber titik: E = I/d², dengan E iluminansi (lux), I intensitas cahaya (kandela), d jarak (meter).',
      'Hubungan kebalikan kuadrat menjadi garis lurus bila sumbu X diganti 1/d².',
      'Rumus hanya berlaku bila lampu jauh lebih kecil daripada jaraknya dan tidak ada pantulan dinding.',
      'Merata-ratakan beberapa bacaan analogRead() mengurangi derau acak sensor.',
      'Sensor punya batas jenuh: di atasnya keluaran tidak lagi sebanding cahaya.',
    ],
  },
  {
    id: 'bunyi-frekuensi-nada',
    no: '70',
    level: 'Pemula',
    minutes: 10,
    title: 'Bunyi: frekuensi dan nada',
    tagline: 'Mainkan tangga nada dengan buzzer, lihat gelombangnya di tab Logika, dan temukan pola frekuensinya.',
    intro:
      'Bunyi adalah getaran. Buzzer piezo bergetar mengikuti gelombang kotak dari tone(): makin besar frekuensi f, makin tinggi nadanya, dan makin pendek periodenya (T = 1/f). Dalam tangga nada, setiap naik satu semitone frekuensi dikali ¹²√2 ≈ 1,0595, sehingga satu oktaf (12 semitone) tepat dua kali lipat frekuensi.',
    parts: [
      { id: 'uno', type: 'uno', x: -70, z: 0 },
      { id: 'buzzer', type: 'buzzer', x: 60, z: 0 },
    ],
    wires: [
      { a: 'uno.D8', b: 'buzzer.SIG', note: 'D8 mengirim gelombang kotak tone() ke buzzer.' },
      { a: 'uno.GND', b: 'buzzer.GND', note: 'Ground buzzer.' },
    ],
    code: `// Tangga nada C mayor: frekuensi tiap nada dihitung dari jumlah semitone di atas Do (C4).
const int BUZZER = 8;
const float DO = 261.63;                        // frekuensi C4 (Hz)
const int SEMITONE[] = {0, 2, 4, 5, 7, 9, 11, 12};  // do re mi fa sol la si do'

void setup() {
  Serial.begin(115200);
  pinMode(BUZZER, OUTPUT);
  Serial.println("n,f,T");                      // semitone, frekuensi (Hz), periode (us)
  for (int i = 0; i < 8; i++) {
    int n = SEMITONE[i];
    float f = DO * pow(2, n / 12.0);            // naik 1 semitone = kali 2^(1/12)
    float T = 1000000.0 / f;                    // periode dalam mikrodetik
    Serial.print(n);
    Serial.print(",");
    Serial.print(f, 2);
    Serial.print(",");
    Serial.println(T, 1);
    tone(BUZZER, f);
    delay(600);
    noTone(BUZZER);
    delay(200);
  }
}

void loop() {
  delay(1000);   // tangga nada hanya dimainkan sekali; tekan Jalankan lagi untuk mengulang
}
`,
    runHint:
      'Buka tab Logika saat nada berbunyi: ukur periode gelombang kotak di D8 dan bandingkan dengan kolom T. Di tab Data, tambahkan kolom ln f lalu buat grafik ln f terhadap n.',
    tryIt: [
      'Grafik f terhadap n melengkung ke atas. Tambahkan kolom ln f: grafik ln f terhadap n lurus dengan gradien ln 2 / 12 ≈ 0,0578.',
      'Buat grafik T terhadap 1/f (kolom turunan 1/x) — gradiennya 10⁶ karena T dalam mikrodetik.',
      'Ubah DO menjadi 523.25 (C5): semua frekuensi dua kali lipat, nada naik satu oktaf.',
      'Mainkan lagu pendek dengan array SEMITONE sendiri, mis. {0, 0, 7, 7, 9, 9, 7}.',
    ],
    learn: [
      'Frekuensi f (Hz) = banyak getaran per detik; periode T = 1/f adalah lama satu getaran.',
      'Tinggi nada ditentukan frekuensi; kuat bunyi ditentukan amplitudo getaran.',
      'Telinga mendengar perbandingan frekuensi, bukan selisihnya — karena itu tangga nada bersifat eksponensial: f = f₀·2^(n/12).',
      'Logaritma mengubah fungsi eksponensial menjadi fungsi linear: ln f = ln f₀ + (ln 2/12)·n.',
      'tone(pin, f) membuat gelombang kotak; tab Logika menampilkannya seperti osiloskop.',
    ],
  },
  {
    id: 'kalibrasi-sensor-linear',
    no: '71',
    level: 'Menengah',
    minutes: 12,
    title: 'Kalibrasi sensor: fungsi linear',
    tagline: 'Pasangkan bacaan mentah HC-SR04 dengan jarak acuan penggaris, lalu temukan fungsi linearnya.',
    intro:
      'Sensor hanya memberi angka mentah — HC-SR04 memberi lama gema dalam mikrodetik. Kalibrasi mencari fungsi yang mengubah angka mentah menjadi besaran sebenarnya. Kamu memasang benda pada jarak acuan (diukur penggaris), mengetik jarak itu di Serial Monitor, dan Arduino mencatat pasangan (jarak, durasi). Regresi linear memberi durasi = a·jarak + b; gradien a juga mengungkap kecepatan bunyi.',
    parts: [
      { id: 'uno', type: 'uno', x: -70, z: 0 },
      { id: 'sonar', type: 'ultrasonic', x: 70, z: 0, rot: 90, props: { distance: 10 } },
    ],
    wires: [
      { a: 'uno.5V', b: 'sonar.VCC', note: 'Daya 5 V untuk HC-SR04.' },
      { a: 'uno.D9', b: 'sonar.TRIG', note: 'D9 memicu pulsa ultrasonik.' },
      { a: 'uno.D10', b: 'sonar.ECHO', note: 'D10 mengukur lama gema.' },
      { a: 'uno.GND', b: 'sonar.GND', note: 'Ground sensor.' },
    ],
    code: `// Kalibrasi HC-SR04: catat pasangan (jarak acuan, durasi gema), lalu pakai fungsi linear hasil regresi.
const int TRIG = 9, ECHO = 10;

// hasil regresi di tab Data: durasi = A * jarak + B  -> ganti dengan nilaimu!
const float A = 58.0;     // mikrodetik per cm
const float B = 0.0;      // mikrodetik

float durasiRata() {      // rata-rata 5 kali ukur (mikrodetik)
  float jumlah = 0;
  for (int i = 0; i < 5; i++) {
    digitalWrite(TRIG, LOW);
    delayMicroseconds(2);
    digitalWrite(TRIG, HIGH);
    delayMicroseconds(10);
    digitalWrite(TRIG, LOW);
    jumlah += pulseIn(ECHO, HIGH);
    delay(60);
  }
  return jumlah / 5;
}

void setup() {
  Serial.begin(115200);
  pinMode(TRIG, OUTPUT);
  pinMode(ECHO, INPUT);
  Serial.println("Ketik jarak acuan (cm) di Serial Monitor lalu Enter");
  Serial.println("jarak,durasi");          // judul kolom untuk tab Data
}

void loop() {
  if (Serial.available()) {
    float acuan = Serial.parseFloat();     // jarak dari penggaris
    while (Serial.available()) Serial.read();
    if (acuan > 0) {
      float d = durasiRata();
      Serial.print(acuan, 1);
      Serial.print(",");
      Serial.println(d, 1);
    }
  }
  // pakai hasil kalibrasi: fungsi invers jarak = (durasi - B) / A, dibanding map() bilangan bulat
  static unsigned long terakhir = 0;
  if (millis() - terakhir > 3000) {
    terakhir = millis();
    float d = durasiRata();
    float cmRumus = (d - B) / A;
    long cmMap = map((long)d, 583, 5830, 10, 100);
    Serial.print("Sekarang rumus ");
    Serial.print(cmRumus, 1);
    Serial.print(" cm | map ");
    Serial.print(cmMap);
    Serial.println(" cm");
  }
  delay(20);
}
`,
    runHint:
      'Rekam di tab Data. Atur jarak HC-SR04 di Inspector (mis. 10 cm), ketik 10 di Serial lalu Enter; ulangi untuk 20, 40, 60, 80, 100 cm. Grafik X = jarak, Y = durasi + regresi: tulis A dan B hasilmu ke sketsa.',
    tryIt: [
      'Dari gradien A (µs/cm) hitung kecepatan bunyi: v = 2 / A × 10⁴ m/s. Apakah ±343 m/s?',
      'Salin A dan B hasil regresimu ke sketsa, jalankan lagi, lalu bandingkan "rumus" dan "map" pada 37 cm.',
      'Mengapa map() kadang meleset 1 cm? (map() memakai bilangan bulat dan memotong pecahan)',
      'Masukkan satu jarak acuan yang salah ketik (mis. 50 padahal 40): perhatikan R² dan titik yang menyimpang.',
    ],
    learn: [
      'Fungsi linear y = a·x + b: a gradien (perubahan y tiap 1 satuan x), b titik potong sumbu y.',
      'Kalibrasi = mencari fungsi dari bacaan mentah ke besaran sebenarnya memakai acuan yang diketahui.',
      'Untuk memakai sensor kita butuh fungsi invers: x = (y − b)/a.',
      'map(x, x1, x2, y1, y2) adalah fungsi linear dua titik, tetapi bekerja dengan bilangan bulat.',
      'R² mendekati 1 menunjukkan hubungan sangat linear; titik yang jauh dari garis perlu diperiksa ulang.',
    ],
  },
  {
    id: 'statistik-data-sensor',
    no: '72',
    level: 'Pemula',
    minutes: 10,
    title: 'Statistik data sensor',
    tagline: 'Rekam 150 bacaan sensor cahaya di ruangan yang terganggu, lalu hitung rata-rata, median, simpangan baku, dan pencilan.',
    intro:
      'Satu bacaan sensor tidak pernah tepat sama dengan bacaan berikutnya: ada derau listrik, lampu ruang berkedip, dan sesekali bayangan orang lewat. Statistik membantu meringkas banyak data: rata-rata dan median untuk nilai tengah, simpangan baku untuk sebaran, dan aturan 1,5 × IQR untuk menemukan pencilan.',
    parts: [
      { id: 'uno', type: 'uno', x: -90, z: -90 },
      { id: 'optik', type: 'optbench', x: 10, z: 50, props: { dist: 30, gangguan: true } },
    ],
    wires: [
      { a: 'uno.5V', b: 'optik.VCC', note: 'Daya 5 V untuk bangku optik.' },
      { a: 'uno.GND', b: 'optik.GND', note: 'Ground bersama.' },
      { a: 'uno.D9', b: 'optik.LAMP', note: 'D9 menyalakan lampu.' },
      { a: 'uno.A0', b: 'optik.AO', note: 'Sensor cahaya ke A0.' },
    ],
    code: `// Statistik data sensor: 150 bacaan sensor cahaya, satu tiap 0,1 detik.
const int LAMPU = 9;          // lampu bangku optik
const int CAHAYA = A0;        // sensor cahaya: 0-1023 = 0-2000 lux
const int JUMLAH = 150;       // banyak bacaan

int n = 0;                    // nomor bacaan

void setup() {
  Serial.begin(115200);
  pinMode(LAMPU, OUTPUT);
  digitalWrite(LAMPU, HIGH);  // nyalakan lampu
  delay(500);                 // tunggu lampu stabil
  Serial.println("n,lux");    // judul kolom untuk tab Data
}

void loop() {
  if (n >= JUMLAH) {          // selesai: hentikan pencatatan
    delay(1000);
    return;
  }
  float lux = analogRead(CAHAYA) * 2000.0 / 1023.0;   // satu bacaan mentah, tanpa dirata-rata
  n++;
  Serial.print(n);
  Serial.print(",");
  Serial.println(lux, 1);
  delay(100);                 // 10 bacaan per detik
}
`,
    runHint:
      'Rekam di tab Data lalu Jalankan (15 detik). Buka Statistik: bandingkan rata-rata dan median kolom lux, lihat simpangan baku dan jumlah pencilan. Grafik X = n, Y = lux memperlihatkan bayangan sebagai titik yang jatuh.',
    tryIt: [
      'Matikan "Gangguan" di Inspector bangku optik, Hapus data, rekam lagi: simpangan baku jauh mengecil dan pencilan hilang.',
      'Mengapa median lebih dekat ke nilai "sebenarnya" daripada rata-rata saat ada bayangan?',
      'Unduh CSV dan buat histogram di spreadsheet. Bentuknya mirip kurva lonceng?',
      'Ubah kode agar mengirim rata-rata 10 bacaan sekaligus — bagaimana simpangan bakunya berubah?',
    ],
    learn: [
      'Rata-rata = jumlah data ÷ banyak data; median = nilai tengah setelah data diurutkan.',
      'Simpangan baku s = √(Σ(x − x̄)² / (n − 1)) mengukur seberapa jauh data menyebar dari rata-rata.',
      'Kuartil Q1 dan Q3 membatasi 50 % data di tengah; IQR = Q3 − Q1. Data di luar Q1 − 1,5·IQR … Q3 + 1,5·IQR disebut pencilan.',
      'Rata-rata terpengaruh pencilan, median tidak — median lebih "kokoh".',
      'Merata-ratakan n bacaan memperkecil derau acak kira-kira √n kali.',
    ],
  },
];

// Misi terpandu: komponen di meja, kabel yang harus dipasang, sketsa, dan pelajaran.
import type { PartType } from './catalog';
import { MISSIONS_C } from './missions-c';
import { EXTRA_MISSIONS } from './missions-extra';
import { MISSIONS_IOT } from './missions-iot';
import { MISSIONS_ESP2 } from './missions-esp2';
import { MISSIONS_P3 } from './missions-p3';
import { MISSIONS_LISTRIK } from './missions-listrik';
import { MISSIONS_FISIKA } from './missions-fisika';
import { MISSIONS_SD } from './missions-sd';
import { MISSIONS_P5 } from './missions-p5';

export interface MissionPart {
  id: string;
  type: PartType;
  x: number;
  z: number;
  /** putaran dalam derajat (kelipatan 90) */
  rot?: number;
  props?: Record<string, any>;
}

export interface MissionWire {
  /** "idKomponen.PIN" */
  a: string;
  b: string;
  note: string;
}

export interface Mission {
  id: string;
  no: string;
  level: 'Pemula' | 'Menengah' | 'Lanjut' | 'Bebas';
  minutes: number;
  title: string;
  tagline: string;
  intro: string;
  parts: MissionPart[];
  wires: MissionWire[];
  code: string;
  /** petunjuk saat simulasi berjalan */
  runHint: string;
  tryIt: string[];
  learn: string[];
  /** ruang kerja Mode Blok awal (JSON serialisasi Blockly); bila ada, misi dibuka di mode blok */
  blocks?: string;
}

const UKUR_JARAK = `long ukurJarak() {
  digitalWrite(TRIG, LOW);
  delayMicroseconds(2);
  digitalWrite(TRIG, HIGH);            // pulsa pemicu 10 mikrodetik
  delayMicroseconds(10);
  digitalWrite(TRIG, LOW);

  long durasi = pulseIn(ECHO, HIGH);   // lama gema pergi-pulang (µs)
  return durasi * 0.0343 / 2;          // kecepatan suara -> cm
}`;

const BASE_MISSIONS: Mission[] = [
  {
    id: 'halo-led',
    no: '01',
    level: 'Pemula',
    minutes: 3,
    title: 'Halo, LED',
    tagline: 'Buat sebuah LED berkedip dengan Arduino Uno.',
    intro:
      'Semua pembuat robot mulai dari sini — mengedipkan LED adalah “Halo, dunia!”-nya elektronika. Dua kabel dan beberapa baris kode, dan rangkaian pertamamu hidup.',
    parts: [
      { id: 'uno', type: 'uno', x: -42, z: 0 },
      { id: 'led1', type: 'led', x: 46, z: -16, props: { color: 'red' } },
    ],
    wires: [
      { a: 'uno.D13', b: 'led1.SIG', note: 'D13 adalah pin yang dinyalakan-matikan oleh sketsa. Pin ini juga menggerakkan LED kecil “L” di papan.' },
      { a: 'uno.GND', b: 'led1.GND', note: 'Arus butuh jalan pulang: keluar dari pin, lewat LED, kembali ke GND.' },
    ],
    code: `// Halo, LED — kedipkan LED di pin 13.
const int LED = 13;

void setup() {
  pinMode(LED, OUTPUT);        // pin 13 menjadi keluaran
  Serial.begin(9600);          // buka sambungan ke Serial Monitor
}

void loop() {
  digitalWrite(LED, HIGH);     // 5 V -> LED menyala
  Serial.println("nyala");
  delay(500);                  // tunggu setengah detik
  digitalWrite(LED, LOW);      // 0 V -> LED padam
  Serial.println("padam");
  delay(500);
}
`,
    runHint: 'LED berkedip tiap setengah detik. Coba ubah angka delay() lalu jalankan lagi.',
    tryIt: [
      'Ubah delay(500) menjadi delay(100) — kedipan jadi lima kali lebih cepat.',
      'Pindahkan kabel SIG ke pin 8 dan ganti const int LED = 8.',
      'Redupkan lampu ruang supaya cahaya LED terlihat jelas.',
    ],
    learn: [
      'Pin digital itu sakelar kecil: sketsa mengubahnya antara 0 V (LOW) dan 5 V (HIGH).',
      'Arus hanya mengalir di lintasan tertutup — dari pin, lewat LED, kembali ke GND.',
      'LED selalu butuh resistor pembatas arus; modul ini sudah memilikinya.',
      'delay(500) menghentikan sketsa selama 500 milidetik.',
    ],
  },
  {
    id: 'lampu-lalu-lintas',
    no: '02',
    level: 'Pemula',
    minutes: 4,
    title: 'Lampu lalu lintas',
    tagline: 'Tiga LED menyala bergantian: merah, hijau, kuning.',
    intro:
      'Satu LED sudah bisa — sekarang atur tiga sekaligus. Kamu akan menulis fungsi sendiri supaya kode tidak berulang-ulang, persis seperti pengendali lampu lalu lintas sungguhan.',
    parts: [
      { id: 'uno', type: 'uno', x: -42, z: 0 },
      { id: 'merah', type: 'led', x: 46, z: -40, props: { color: 'red' } },
      { id: 'kuning', type: 'led', x: 46, z: -18, props: { color: 'yellow' } },
      { id: 'hijau', type: 'led', x: 46, z: 4, props: { color: 'green' } },
    ],
    wires: [
      { a: 'uno.D12', b: 'merah.SIG', note: 'LED merah dikendalikan pin 12.' },
      { a: 'uno.D11', b: 'kuning.SIG', note: 'LED kuning dikendalikan pin 11.' },
      { a: 'uno.D10', b: 'hijau.SIG', note: 'LED hijau dikendalikan pin 10.' },
      { a: 'uno.GND', b: 'merah.GND', note: 'Setiap LED butuh jalan pulang ke GND.' },
      { a: 'uno.GND', b: 'kuning.GND', note: 'Arduino Uno punya tiga pin GND — semuanya sama.' },
      { a: 'uno.GND', b: 'hijau.GND', note: 'GND boleh dipakai bersama oleh banyak komponen.' },
    ],
    code: `// Lampu lalu lintas — tiga LED menyala bergantian.
const int MERAH = 12;
const int KUNING = 11;
const int HIJAU = 10;

// Fungsi buatan sendiri: nyalakan satu lampu selama beberapa milidetik.
void nyalakan(int pin, int lamaMs) {
  digitalWrite(pin, HIGH);
  delay(lamaMs);
  digitalWrite(pin, LOW);
}

void setup() {
  pinMode(MERAH, OUTPUT);
  pinMode(KUNING, OUTPUT);
  pinMode(HIJAU, OUTPUT);
}

void loop() {
  nyalakan(MERAH, 3000);    // berhenti
  nyalakan(HIJAU, 3000);    // jalan
  nyalakan(KUNING, 1000);   // hati-hati
}
`,
    runHint: 'Merah 3 detik, hijau 3 detik, kuning 1 detik — lalu berulang.',
    tryIt: [
      'Buat kuning berkedip tiga kali sebelum merah menyala (pakai for).',
      'Tambahkan fase merah + kuning menyala bersama sebelum hijau.',
    ],
    learn: [
      'Fungsi mengemas langkah yang berulang menjadi satu perintah bernama.',
      'Parameter (pin, lamaMs) membuat satu fungsi bisa dipakai untuk banyak lampu.',
      'Beberapa komponen boleh berbagi GND yang sama.',
    ],
  },
  {
    id: 'tombol-led',
    no: '03',
    level: 'Pemula',
    minutes: 4,
    title: 'Tombol & LED',
    tagline: 'Tahan tombol, dan Arduino menyalakan LED.',
    intro:
      'Sejauh ini Arduino hanya “berbicara”. Sekarang ia belajar “mendengar”: membaca sebuah tombol, lalu memutuskan sendiri apa yang harus dilakukan.',
    parts: [
      { id: 'uno', type: 'uno', x: -42, z: 0 },
      { id: 'led1', type: 'led', x: 46, z: -24, props: { color: 'green' } },
      { id: 'tombol', type: 'button', x: 48, z: 14 },
    ],
    wires: [
      { a: 'uno.5V', b: 'tombol.VCC', note: 'Modul tombol butuh 5 V agar bisa mengeluarkan sinyal HIGH.' },
      { a: 'uno.D2', b: 'tombol.OUT', note: 'OUT menjadi HIGH saat tombol ditekan; pin 2 membacanya.' },
      { a: 'uno.GND', b: 'tombol.GND', note: 'GND menjaga OUT tetap LOW saat tombol dilepas.' },
      { a: 'uno.D13', b: 'led1.SIG', note: 'LED tetap di pin 13.' },
      { a: 'uno.GND', b: 'led1.GND', note: 'Jalan pulang arus LED.' },
    ],
    code: `// Tombol & LED — tahan tombol untuk menyalakan LED.
const int TOMBOL = 2;
const int LED = 13;

void setup() {
  pinMode(TOMBOL, INPUT);      // pin 2 membaca modul tombol
  pinMode(LED, OUTPUT);
  Serial.begin(9600);
}

void loop() {
  int ditekan = digitalRead(TOMBOL);   // HIGH saat ditekan

  if (ditekan == HIGH) {
    digitalWrite(LED, HIGH);
  } else {
    digitalWrite(LED, LOW);
  }

  Serial.println(ditekan);
  delay(50);
}
`,
    runHint: 'Klik dan tahan tutup tombol merah di modul — LED menyala selama ditekan.',
    tryIt: [
      'Balik logikanya: LED menyala saat tombol dilepas.',
      'Buat tombol menjadi sakelar: sekali tekan nyala, sekali tekan lagi padam.',
    ],
    learn: [
      'pinMode(pin, INPUT) membuat pin membaca tegangan, bukan mengeluarkannya.',
      'digitalRead() mengembalikan HIGH atau LOW.',
      'if … else membuat sketsa mengambil keputusan.',
    ],
  },
  {
    id: 'peredup',
    no: '04',
    level: 'Pemula',
    minutes: 5,
    title: 'Peredup kenop',
    tagline: 'Putar kenop untuk mengatur terang-redup LED.',
    intro:
      'Dunia nyata tidak hanya nyala dan padam. Potensiometer memberi tegangan yang bisa diputar halus, dan PWM membuat LED bisa menyala setengah terang.',
    parts: [
      { id: 'uno', type: 'uno', x: -42, z: 0 },
      { id: 'led1', type: 'led', x: 46, z: -24, props: { color: 'blue' } },
      { id: 'kenop', type: 'pot', x: 50, z: 16 },
    ],
    wires: [
      { a: 'uno.5V', b: 'kenop.VCC', note: 'Ujung atas potensiometer diberi 5 V.' },
      { a: 'uno.A0', b: 'kenop.OUT', note: 'Kaki tengah mengeluarkan 0–5 V; A0 mengubahnya menjadi angka 0–1023.' },
      { a: 'uno.GND', b: 'kenop.GND', note: 'Ujung bawah potensiometer ke 0 V.' },
      { a: 'uno.D9', b: 'led1.SIG', note: 'Pin 9 bertanda ~ : bisa PWM untuk mengatur kecerahan.' },
      { a: 'uno.GND', b: 'led1.GND', note: 'Jalan pulang arus LED.' },
    ],
    code: `// Peredup kenop — putar kenop untuk mengatur terang LED.
const int KENOP = A0;
const int LED = 9;             // pin 9 punya PWM (~)

void setup() {
  pinMode(LED, OUTPUT);
  Serial.begin(9600);
}

void loop() {
  int nilai = analogRead(KENOP);              // 0 ... 1023
  int terang = map(nilai, 0, 1023, 0, 255);   // ubah ke 0 ... 255
  analogWrite(LED, terang);                   // PWM: atur kecerahan

  Serial.print("kenop = ");
  Serial.print(nilai);
  Serial.print("   terang = ");
  Serial.println(terang);
  delay(100);
}
`,
    runHint: 'Seret kenop hitam ke kiri-kanan (atau pakai penggeser di panel komponen).',
    tryIt: [
      'Balik arahnya: map(nilai, 0, 1023, 255, 0).',
      'Pindahkan LED ke pin 8 (tanpa ~) dan lihat peringatan di Serial.',
    ],
    learn: [
      'analogRead() mengubah tegangan 0–5 V menjadi angka 0–1023.',
      'analogWrite() memakai PWM: pin dinyala-matikan sangat cepat sehingga LED tampak redup.',
      'map() mengubah satu rentang angka ke rentang lain.',
    ],
  },
  {
    id: 'servo-kenop',
    no: '05',
    level: 'Pemula',
    minutes: 5,
    title: 'Servo ikut kenop',
    tagline: 'Kemudikan lengan servo dengan memutar potensiometer.',
    intro:
      'Servo adalah otot robot: ia berputar ke sudut yang tepat dan menahannya. Dengan pustaka Servo, satu baris kode sudah cukup untuk menggerakkannya.',
    parts: [
      { id: 'uno', type: 'uno', x: -42, z: 0 },
      { id: 'servo', type: 'servo', x: 96, z: -26, rot: 180 },
      { id: 'kenop', type: 'pot', x: 50, z: 22 },
    ],
    wires: [
      { a: 'uno.D9', b: 'servo.SIG', note: 'Kabel oranye membawa sinyal sudut dari pin 9.' },
      { a: 'uno.5V', b: 'servo.VCC', note: 'Kabel merah: daya 5 V untuk motor di dalam servo.' },
      { a: 'uno.GND', b: 'servo.GND', note: 'Kabel cokelat: ground.' },
      { a: 'uno.5V', b: 'kenop.VCC', note: 'Potensiometer juga butuh 5 V — pin 5V boleh dipakai bersama.' },
      { a: 'uno.A0', b: 'kenop.OUT', note: 'A0 membaca posisi kenop.' },
      { a: 'uno.GND', b: 'kenop.GND', note: 'Ujung bawah potensiometer ke 0 V.' },
    ],
    code: `// Servo ikut kenop — sudut lengan servo mengikuti putaran kenop.
#include <Servo.h>

Servo lengan;
const int KENOP = A0;
int sudutLama = -1;

void setup() {
  lengan.attach(9);            // kabel sinyal servo di pin 9
  Serial.begin(9600);
}

void loop() {
  int nilai = analogRead(KENOP);             // 0 ... 1023
  int sudut = map(nilai, 0, 1023, 0, 180);   // ubah ke 0 ... 180 derajat
  lengan.write(sudut);

  if (sudut != sudutLama) {                  // cetak hanya bila berubah
    Serial.print("sudut = ");
    Serial.println(sudut);
    sudutLama = sudut;
  }
  delay(15);
}
`,
    runHint: 'Putar kenop — lengan putih servo mengikuti dari 0° sampai 180°.',
    tryIt: [
      'Buat servo menyapu sendiri bolak-balik dengan for dan delay(15).',
      'Batasi gerak hanya 45°–135° dengan mengubah map().',
    ],
    learn: [
      '#include <Servo.h> menambahkan pustaka siap pakai ke sketsa.',
      'Servo dikendalikan lebar pulsa: 0,5 ms = 0°, 2,4 ms = 180°.',
      'Satu sumber 5 V bisa memberi daya ke beberapa modul sekaligus.',
    ],
  },
  {
    id: 'lampu-malam',
    no: '06',
    level: 'Menengah',
    minutes: 5,
    title: 'Lampu malam otomatis',
    tagline: 'Ukur cahaya ruangan dan nyalakan lampu saat gelap.',
    intro:
      'Robot yang baik merasakan sekitarnya. Sensor cahaya (LDR) memberi tahu Arduino seberapa terang ruangan — dan sketsamu memutuskan kapan lampu menyala.',
    parts: [
      { id: 'uno', type: 'uno', x: -42, z: 0 },
      { id: 'led1', type: 'led', x: 46, z: -24, props: { color: 'white' } },
      { id: 'ldr', type: 'ldr', x: 52, z: 14 },
    ],
    wires: [
      { a: 'uno.5V', b: 'ldr.VCC', note: 'Daya untuk modul sensor cahaya.' },
      { a: 'uno.A0', b: 'ldr.AO', note: 'AO mengeluarkan tegangan: makin terang, makin tinggi.' },
      { a: 'uno.GND', b: 'ldr.GND', note: 'Ground modul sensor.' },
      { a: 'uno.D9', b: 'led1.SIG', note: 'Lampu malam dikendalikan pin 9.' },
      { a: 'uno.GND', b: 'led1.GND', note: 'Jalan pulang arus LED.' },
    ],
    code: `// Lampu malam — LED menyala otomatis saat ruangan gelap.
const int SENSOR = A0;
const int LAMPU = 9;
const int BATAS = 400;         // di bawah nilai ini dianggap gelap

void setup() {
  pinMode(LAMPU, OUTPUT);
  Serial.begin(9600);
}

void loop() {
  int cahaya = analogRead(SENSOR);     // makin terang makin besar

  if (cahaya < BATAS) {
    digitalWrite(LAMPU, HIGH);         // gelap -> nyalakan lampu
  } else {
    digitalWrite(LAMPU, LOW);
  }

  Serial.print("cahaya = ");
  Serial.println(cahaya);
  delay(200);
}
`,
    runHint: 'Geser “Lampu ruang” di bilah atas ke arah gelap — lampu malam menyala sendiri.',
    tryIt: [
      'Ubah BATAS dan lihat pada tingkat cahaya berapa lampu menyala.',
      'Buat lampu makin terang saat ruangan makin gelap dengan analogWrite().',
    ],
    learn: [
      'Sensor analog mengubah besaran fisik (cahaya) menjadi tegangan.',
      'Nilai ambang (threshold) mengubah bacaan halus menjadi keputusan ya/tidak.',
      'Serial Monitor adalah alat terbaik untuk mengintip angka dari sensor.',
    ],
  },
  {
    id: 'sensor-parkir',
    no: '07',
    level: 'Menengah',
    minutes: 6,
    title: 'Sensor parkir',
    tagline: 'Bunyi bip makin cepat saat benda makin dekat.',
    intro:
      'Sensor ultrasonik bekerja seperti kelelawar: mengirim “teriakan” tak terdengar lalu menghitung berapa lama gemanya kembali. Dari waktu itu Arduino menghitung jarak.',
    parts: [
      { id: 'uno', type: 'uno', x: -52, z: 0 },
      { id: 'sonar', type: 'ultrasonic', x: 44, z: -22, rot: 90, props: { distance: 60 } },
      { id: 'buzzer', type: 'buzzer', x: 44, z: 26 },
    ],
    wires: [
      { a: 'uno.5V', b: 'sonar.VCC', note: 'HC-SR04 wajib diberi 5 V.' },
      { a: 'uno.D9', b: 'sonar.TRIG', note: 'Pin 9 mengirim pulsa pemicu 10 mikrodetik.' },
      { a: 'uno.D10', b: 'sonar.ECHO', note: 'Pin 10 mengukur lamanya gema kembali.' },
      { a: 'uno.GND', b: 'sonar.GND', note: 'Ground sensor.' },
      { a: 'uno.D8', b: 'buzzer.SIG', note: 'Pin 8 membunyikan buzzer dengan tone().' },
      { a: 'uno.GND', b: 'buzzer.GND', note: 'Ground buzzer.' },
    ],
    code: `// Sensor parkir — bunyi bip makin cepat saat benda makin dekat.
const int TRIG = 9;
const int ECHO = 10;
const int BUZZER = 8;

${UKUR_JARAK}

void setup() {
  pinMode(TRIG, OUTPUT);
  pinMode(ECHO, INPUT);
  pinMode(BUZZER, OUTPUT);
  Serial.begin(9600);
}

void loop() {
  long jarak = ukurJarak();
  Serial.print("jarak = ");
  Serial.print(jarak);
  Serial.println(" cm");

  if (jarak < 5) {
    tone(BUZZER, 1000);                // sangat dekat: bunyi terus
    delay(100);
  } else if (jarak < 50) {
    tone(BUZZER, 1000, 60);            // bip pendek
    delay(jarak * 8);                  // makin dekat, jeda makin singkat
  } else {
    noTone(BUZZER);
    delay(200);
  }
}
`,
    runHint: 'Seret balok kayu mendekati sensor (atau geser “Jarak benda”) — bip makin rapat.',
    tryIt: [
      'Ganti nada: makin dekat makin tinggi, tone(BUZZER, 2000 - jarak * 30).',
      'Tambahkan LED merah yang menyala bila jarak di bawah 10 cm.',
    ],
    learn: [
      'Jarak = waktu gema × kecepatan suara ÷ 2 (karena suara pergi lalu pulang).',
      'pulseIn() mengukur lamanya sebuah pulsa dalam mikrodetik.',
      'tone(pin, frekuensi, lama) menghasilkan nada pada buzzer.',
    ],
  },
  {
    id: 'pemantau-suhu',
    no: '08',
    level: 'Menengah',
    minutes: 6,
    title: 'Pemantau suhu berwarna',
    tagline: 'Warna LED RGB berubah mengikuti suhu udara.',
    intro:
      'Gabungkan sensor digital dengan keluaran berwarna. DHT11 mengirim suhu dan kelembapan lewat satu kabel data; LED RGB mengubahnya menjadi warna yang langsung terbaca mata.',
    parts: [
      { id: 'uno', type: 'uno', x: -42, z: 0 },
      { id: 'rgb', type: 'rgb', x: 46, z: -26 },
      { id: 'dht', type: 'dht', x: 50, z: 16, props: { temp: 27, hum: 65 } },
    ],
    wires: [
      { a: 'uno.5V', b: 'dht.VCC', note: 'Daya untuk sensor DHT11.' },
      { a: 'uno.D2', b: 'dht.DATA', note: 'Suhu dan kelembapan dikirim bergantian lewat satu kabel ini.' },
      { a: 'uno.GND', b: 'dht.GND', note: 'Ground sensor.' },
      { a: 'uno.D9', b: 'rgb.R', note: 'Merah di pin PWM 9.' },
      { a: 'uno.D10', b: 'rgb.G', note: 'Hijau di pin PWM 10.' },
      { a: 'uno.D11', b: 'rgb.B', note: 'Biru di pin PWM 11.' },
      { a: 'uno.GND', b: 'rgb.GND', note: 'Kaki bersama LED RGB ke ground.' },
    ],
    code: `// Pemantau suhu — warna LED RGB mengikuti suhu udara.
#include <DHT.h>

DHT dht(2, DHT11);
const int R = 9;
const int G = 10;
const int B = 11;

void warna(int r, int g, int b) {
  analogWrite(R, r);
  analogWrite(G, g);
  analogWrite(B, b);
}

void setup() {
  dht.begin();
  Serial.begin(9600);
}

void loop() {
  float suhu = dht.readTemperature();   // derajat Celsius
  float lembap = dht.readHumidity();    // persen

  if (isnan(suhu)) {
    Serial.println("Sensor tidak terbaca - cek kabel!");
    warna(0, 0, 0);
  } else {
    Serial.print("suhu = ");
    Serial.print(suhu, 1);
    Serial.print(" C   lembap = ");
    Serial.print(lembap, 0);
    Serial.println(" %");

    if (suhu < 24)       warna(0, 60, 255);    // sejuk: biru
    else if (suhu < 30)  warna(0, 255, 40);    // nyaman: hijau
    else                 warna(255, 30, 0);    // panas: merah
  }
  delay(1000);
}
`,
    runHint: 'Klik sensor DHT11 lalu geser “Suhu” — warna LED berubah biru, hijau, merah.',
    tryIt: [
      'Tambah warna kuning untuk 30–33 °C: warna(255, 160, 0).',
      'Nyalakan warna ungu bila kelembapan di atas 80 %.',
    ],
    learn: [
      'Tipe float menyimpan angka pecahan seperti 27.4.',
      'Mencampur merah, hijau, biru dengan PWM menghasilkan jutaan warna.',
      'isnan() mendeteksi bacaan gagal — selalu periksa sebelum memakai data sensor.',
    ],
  },
  {
    id: 'robot-dua-roda',
    no: '09',
    level: 'Lanjut',
    minutes: 10,
    title: 'Robot: otak dan otot',
    tagline: 'Arduino mengatur arah dan laju dua motor lewat driver L298N.',
    intro:
      'Pin Arduino terlalu lemah untuk motor. Driver L298N menjadi “otot”: Arduino memberi perintah kecil, driver mengalirkan arus besar dari baterai ke roda. Inilah jantung setiap robot beroda.',
    parts: [
      { id: 'uno', type: 'uno', x: -104, z: -6 },
      { id: 'driver', type: 'l298n', x: -4, z: -4, rot: -90 },
      { id: 'kanan', type: 'motor', x: 100, z: -50, rot: 180 },
      { id: 'kiri', type: 'motor', x: 100, z: 50, rot: 180, props: { flip: true } },
      { id: 'baterai', type: 'battery', x: -36, z: 96, rot: -90 },
    ],
    wires: [
      { a: 'baterai.P', b: 'driver.VS', note: 'Baterai 6 V memberi tenaga untuk motor lewat terminal 12V driver.' },
      { a: 'baterai.N', b: 'driver.GND', note: 'Kutub negatif baterai ke GND driver.' },
      { a: 'uno.GND', b: 'driver.GND', note: 'PENTING: GND Arduino dan GND driver harus disatukan agar sinyal terbaca.' },
      { a: 'uno.D9', b: 'driver.ENA', note: 'ENA (PWM) mengatur laju motor kanan.' },
      { a: 'uno.D7', b: 'driver.IN1', note: 'IN1 dan IN2 menentukan arah motor kanan.' },
      { a: 'uno.D6', b: 'driver.IN2', note: 'IN1 HIGH + IN2 LOW = maju; kebalikannya = mundur.' },
      { a: 'uno.D5', b: 'driver.IN3', note: 'IN3 dan IN4 menentukan arah motor kiri.' },
      { a: 'uno.D4', b: 'driver.IN4', note: 'Kedua IN sama (LOW-LOW) = motor berhenti.' },
      { a: 'uno.D10', b: 'driver.ENB', note: 'ENB (PWM) mengatur laju motor kiri.' },
      { a: 'driver.OUT1', b: 'kanan.A', note: 'Keluaran A driver ke motor kanan.' },
      { a: 'driver.OUT2', b: 'kanan.B', note: 'Tukar dua kabel ini bila roda berputar terbalik.' },
      { a: 'driver.OUT3', b: 'kiri.A', note: 'Keluaran B driver ke motor kiri.' },
      { a: 'driver.OUT4', b: 'kiri.B', note: 'Selesai — dua roda siap digerakkan.' },
    ],
    code: `// Robot dua roda — atur arah dan laju dua motor lewat driver L298N.
const int ENA = 9;     // laju motor kanan (PWM)
const int IN1 = 7;     // arah motor kanan
const int IN2 = 6;
const int IN3 = 5;     // arah motor kiri
const int IN4 = 4;
const int ENB = 10;    // laju motor kiri (PWM)

void motorKanan(int laju) {           // -255 ... 255
  digitalWrite(IN1, laju > 0);
  digitalWrite(IN2, laju < 0);
  analogWrite(ENA, abs(laju));
}

void motorKiri(int laju) {
  digitalWrite(IN3, laju > 0);
  digitalWrite(IN4, laju < 0);
  analogWrite(ENB, abs(laju));
}

void gerak(int kiri, int kanan, int lamaMs) {
  motorKiri(kiri);
  motorKanan(kanan);
  delay(lamaMs);
}

void setup() {
  pinMode(IN1, OUTPUT);
  pinMode(IN2, OUTPUT);
  pinMode(IN3, OUTPUT);
  pinMode(IN4, OUTPUT);
  Serial.begin(9600);
}

void loop() {
  Serial.println("maju");
  gerak(220, 220, 2000);

  Serial.println("belok kanan");
  gerak(200, -200, 800);

  Serial.println("maju pelan");
  gerak(110, 110, 2000);

  Serial.println("mundur");
  gerak(-220, -220, 1500);

  Serial.println("berhenti");
  gerak(0, 0, 1500);
}
`,
    runHint: 'Roda berputar maju, berbelok, pelan, mundur, lalu berhenti. Lihat peta lintasan di kanan bawah.',
    tryIt: [
      'Buat robot menggambar persegi: maju lalu belok 90° empat kali.',
      'Lepas kabel GND antara Arduino dan driver — lihat apa yang terjadi.',
    ],
    learn: [
      'Jembatan-H membalik arah arus sehingga motor bisa maju dan mundur.',
      'PWM pada pin EN mengatur laju: 0 = diam, 255 = penuh.',
      'Motor memakai daya sendiri (baterai); Arduino hanya memberi sinyal — tetapi GND harus bersama.',
      'Dua roda berlawanan arah = robot berputar di tempat.',
    ],
  },
  {
    id: 'robot-penghindar',
    no: '10',
    level: 'Lanjut',
    minutes: 12,
    title: 'Robot penghindar rintangan',
    tagline: 'Robot maju sendiri dan berbelok bila ada benda di depannya.',
    intro:
      'Gabungkan semuanya: sensor ultrasonik sebagai mata, Arduino sebagai otak, driver dan motor sebagai otot. Robot ini mengambil keputusan sendiri — robot otonom pertamamu.',
    parts: [
      { id: 'uno', type: 'uno', x: -64, z: -6 },
      { id: 'driver', type: 'l298n', x: 36, z: -4, rot: -90 },
      { id: 'kanan', type: 'motor', x: 140, z: -50, rot: 180 },
      { id: 'kiri', type: 'motor', x: 140, z: 50, rot: 180, props: { flip: true } },
      { id: 'baterai', type: 'battery', x: 4, z: 96, rot: -90 },
      { id: 'sonar', type: 'ultrasonic', x: -150, z: -6, rot: -90, props: { distance: 80 } },
    ],
    wires: [
      { a: 'uno.5V', b: 'sonar.VCC', note: 'Mata robot: HC-SR04 diberi 5 V.' },
      { a: 'uno.D12', b: 'sonar.TRIG', note: 'Pin 12 memicu gelombang suara.' },
      { a: 'uno.D11', b: 'sonar.ECHO', note: 'Pin 11 mengukur gema.' },
      { a: 'uno.GND', b: 'sonar.GND', note: 'Ground sensor.' },
      { a: 'baterai.P', b: 'driver.VS', note: 'Tenaga motor dari baterai.' },
      { a: 'baterai.N', b: 'driver.GND', note: 'Negatif baterai ke GND driver.' },
      { a: 'uno.GND', b: 'driver.GND', note: 'Satukan GND Arduino dan driver.' },
      { a: 'uno.D9', b: 'driver.ENA', note: 'Laju motor kanan.' },
      { a: 'uno.D7', b: 'driver.IN1', note: 'Arah motor kanan.' },
      { a: 'uno.D6', b: 'driver.IN2', note: 'Arah motor kanan.' },
      { a: 'uno.D5', b: 'driver.IN3', note: 'Arah motor kiri.' },
      { a: 'uno.D4', b: 'driver.IN4', note: 'Arah motor kiri.' },
      { a: 'uno.D10', b: 'driver.ENB', note: 'Laju motor kiri.' },
      { a: 'driver.OUT1', b: 'kanan.A', note: 'Motor kanan.' },
      { a: 'driver.OUT2', b: 'kanan.B', note: 'Motor kanan.' },
      { a: 'driver.OUT3', b: 'kiri.A', note: 'Motor kiri.' },
      { a: 'driver.OUT4', b: 'kiri.B', note: 'Motor kiri.' },
    ],
    code: `// Robot penghindar rintangan — maju, dan berbelok bila ada benda di depan.
const int TRIG = 12;
const int ECHO = 11;
const int ENA = 9, IN1 = 7, IN2 = 6;     // motor kanan
const int ENB = 10, IN3 = 5, IN4 = 4;    // motor kiri
const int JARAK_AMAN = 25;               // cm

${UKUR_JARAK}

void roda(int kiri, int kanan) {         // -255 ... 255
  digitalWrite(IN1, kanan > 0);
  digitalWrite(IN2, kanan < 0);
  digitalWrite(IN3, kiri > 0);
  digitalWrite(IN4, kiri < 0);
  analogWrite(ENA, abs(kanan));
  analogWrite(ENB, abs(kiri));
}

void setup() {
  pinMode(TRIG, OUTPUT);
  pinMode(ECHO, INPUT);
  pinMode(IN1, OUTPUT);
  pinMode(IN2, OUTPUT);
  pinMode(IN3, OUTPUT);
  pinMode(IN4, OUTPUT);
  Serial.begin(9600);
}

void loop() {
  long jarak = ukurJarak();
  Serial.print("jarak = ");
  Serial.print(jarak);
  Serial.print(" cm -> ");

  if (jarak > 0 && jarak < JARAK_AMAN) {
    Serial.println("rintangan! mundur lalu belok");
    roda(-180, -180);
    delay(400);
    roda(190, -190);
    delay(450);
  } else {
    Serial.println("maju");
    roda(210, 210);
  }
  delay(60);
}
`,
    runHint: 'Lihat peta lintasan: robot virtual berkeliling Arena dan menghindari dinding sendiri.',
    tryIt: [
      'Ubah JARAK_AMAN menjadi 40 — robot jadi lebih berhati-hati.',
      'Buat robot kadang belok kiri, kadang kanan, dengan random(2).',
      'Matikan Arena lalu seret balok kayu mendekati sensor.',
    ],
    learn: [
      'Robot otonom = merasakan (sensor) → memutuskan (kode) → bertindak (motor), berulang-ulang.',
      'Loop yang cepat membuat robot tanggap; delay panjang membuatnya “buta”.',
      'Sistem besar dibangun dari bagian kecil yang sudah kamu kuasai.',
    ],
  },
  {
    id: 'palang-kereta',
    no: '11',
    level: 'Menengah',
    minutes: 8,
    title: 'Palang pintu kereta api',
    tagline: 'Deteksi kereta datang, tutup palang otomatis, dan bunyikan sirine.',
    intro:
      'Gunakan breadboard untuk membagi jalur 5 V dan GND ke banyak komponen sekaligus. Saat sensor ultrasonik mendeteksi kereta mendekat (< 25 cm), palang servo turun, lampu peringatan berkedip, dan bel berbunyi.',
    parts: [
      { id: 'uno', type: 'uno', x: -110, z: -20 },
      { id: 'bb', type: 'breadboard', x: 0, z: 42 },
      { id: 'sonar', type: 'ultrasonic', x: -120, z: 72, rot: -90, props: { distance: 80 } },
      { id: 'palang', type: 'servo', x: 105, z: -30, props: { kind: 'gate' } },
      { id: 'lampu', type: 'led', x: 90, z: 45, props: { color: 'red' } },
      { id: 'bel', type: 'buzzer', x: 90, z: 85 },
    ],
    wires: [
      { a: 'uno.5V', b: 'bb.TP2', note: 'Salurkan 5 V dari Uno ke rel (+) atas breadboard.' },
      { a: 'uno.GND', b: 'bb.TN2', note: 'Salurkan GND dari Uno ke rel (−) atas breadboard.' },
      { a: 'bb.TP4', b: 'sonar.VCC', note: 'Ambil daya 5 V untuk sensor ultrasonik dari rel (+) breadboard.' },
      { a: 'bb.TN4', b: 'sonar.GND', note: 'Sambung GND sensor ultrasonik ke rel (−) breadboard.' },
      { a: 'uno.D12', b: 'sonar.TRIG', note: 'Pin D12 mengirim pulsa pemicu ultrasonik.' },
      { a: 'uno.D11', b: 'sonar.ECHO', note: 'Pin D11 membaca gema pantulan kereta.' },
      { a: 'bb.TP8', b: 'palang.VCC', note: 'Ambil daya 5 V servo palang dari rel (+) breadboard.' },
      { a: 'bb.TN8', b: 'palang.GND', note: 'Sambung GND servo palang ke rel (−) breadboard.' },
      { a: 'uno.D9', b: 'palang.SIG', note: 'Pin D9 mengendalikan sudut palang servo.' },
      { a: 'uno.D6', b: 'bb.14a', note: 'Kirim sinyal lampu dari D6 ke kolom 14 breadboard.' },
      { a: 'bb.14e', b: 'lampu.SIG', note: 'Teruskan sinyal dari kolom 14 breadboard ke LED merah.' },
      { a: 'bb.TN14', b: 'lampu.GND', note: 'Sambung GND LED ke rel (−) breadboard.' },
      { a: 'uno.D5', b: 'bel.SIG', note: 'Pin D5 membunyikan bel peringatan.' },
      { a: 'bb.TN18', b: 'bel.GND', note: 'Sambung GND bel ke rel (−) breadboard.' },
    ],
    code: `// Palang pintu kereta api otomatis dengan breadboard.
#include <Servo.h>

const int TRIG = 12, ECHO = 11;
const int SERVO_PIN = 9;
const int LAMPU = 6, BEL = 5;
const int JARAK_KERETA = 25;   // cm

Servo palang;
bool tertutup = false;

${UKUR_JARAK}

void setup() {
  pinMode(TRIG, OUTPUT);
  pinMode(ECHO, INPUT);
  pinMode(LAMPU, OUTPUT);
  palang.attach(SERVO_PIN);
  palang.write(90);            // posisi awal: palang terbuka
  Serial.begin(9600);
}

void loop() {
  int d = ukurJarak();
  if (d > 0 && d < JARAK_KERETA) {
    if (!tertutup) {
      Serial.println("Kereta mendekat! Palang ditutup.");
      tertutup = true;
    }
    palang.write(0);           // turunkan palang
    digitalWrite(LAMPU, HIGH);
    tone(BEL, 880);
    delay(220);
    digitalWrite(LAMPU, LOW);
    tone(BEL, 660);
    delay(220);
  } else {
    if (tertutup) {
      Serial.println("Jalur aman. Palang dibuka.");
      tertutup = false;
    }
    palang.write(90);          // angkat palang
    digitalWrite(LAMPU, LOW);
    noTone(BEL);
    delay(120);
  }
}
`,
    runHint: 'Klik sensor ultrasonik lalu geser balok kayu < 25 cm untuk mensimulasikan kereta lewat.',
    tryIt: [
      'Klik sensor ultrasonik dan turunkan jarak ke < 25 cm — palang langsung turun, lampu berkedip, dan bel berbunyi.',
      'Tambahkan jeda 1 detik sebelum palang terbuka lagi agar lebih aman seperti palang asli.',
      'Tambahkan LED kuning kedua di kolom breadboard lain agar berkedip bergantian.',
    ],
    learn: [
      'Rel (+) dan (−) pada breadboard memudahkan pembagian daya 5 V dan GND dari satu pin Arduino ke banyak komponen.',
      'Kolom vertikal breadboard (a–e) bisa dipakai sebagai titik sambung sinyal sebelum menuju modul.',
      'Sistem perlintasan nyata menggabungkan sensor, aktuator (palang), dan peringatan visual-audio dalam satu loop.',
    ],
  },
  {
    id: 'termometer-lcd',
    no: '12',
    level: 'Menengah',
    minutes: 6,
    title: 'Termometer ruang di LCD 16×2',
    tagline: 'Tampilkan suhu & kelembapan langsung ke layar LCD I²C tanpa komputer.',
    intro:
      'Komputer tidak selalu tersedia di lapangan. Dengan layar LCD 16×2 berbasis I²C, Arduino cukup memakai 2 pin data (SDA ke A4, SCL ke A5) untuk menampilkan pembacaan sensor DHT11.',
    parts: [
      { id: 'uno', type: 'uno', x: -105, z: -18 },
      { id: 'bb', type: 'breadboard', x: -10, z: 54 },
      { id: 'dht', type: 'dht', x: -105, z: 62, props: { temp: 28, hum: 65 } },
      { id: 'lcd', type: 'lcd', x: 96, z: -12 },
    ],
    wires: [
      { a: 'uno.5V', b: 'bb.TP2', note: 'Salurkan 5 V dari Uno ke rel (+) atas breadboard.' },
      { a: 'uno.GND', b: 'bb.TN2', note: 'Salurkan GND dari Uno ke rel (−) atas breadboard.' },
      { a: 'bb.TP5', b: 'dht.VCC', note: 'Beri daya 5 V ke DHT11 lewat rel (+) breadboard.' },
      { a: 'bb.TN5', b: 'dht.GND', note: 'Sambung GND DHT11 ke rel (−) breadboard.' },
      { a: 'uno.D2', b: 'dht.DATA', note: 'Pin D2 membaca data digital dari sensor DHT11.' },
      { a: 'bb.TP14', b: 'lcd.VCC', note: 'Beri daya 5 V ke layar LCD dari rel (+) breadboard.' },
      { a: 'bb.TN14', b: 'lcd.GND', note: 'Sambung GND layar LCD ke rel (−) breadboard.' },
      { a: 'uno.A4', b: 'lcd.SDA', note: 'Jalur data I²C: sambungkan A4 (SDA) ke SDA LCD.' },
      { a: 'uno.A5', b: 'lcd.SCL', note: 'Jalur clock I²C: sambungkan A5 (SCL) ke SCL LCD.' },
    ],
    code: `// Termometer ruang: baca DHT11 dan tampilkan di layar LCD 16x2 I2C.
#include <DHT.h>
#include <LiquidCrystal_I2C.h>

DHT dht(2, DHT11);
LiquidCrystal_I2C lcd(0x27, 16, 2);

void setup() {
  dht.begin();
  lcd.init();
  lcd.backlight();
  lcd.setCursor(0, 0);
  lcd.print("Memuat sensor...");
}

void loop() {
  float t = dht.readTemperature();
  float h = dht.readHumidity();

  lcd.clear();
  lcd.setCursor(0, 0);
  lcd.print("Suhu  : ");
  lcd.print(t, 1);
  lcd.print(" C");

  lcd.setCursor(0, 1);
  lcd.print("Lembap: ");
  lcd.print(h, 0);
  lcd.print(" %");

  delay(1200);
}
`,
    runHint: 'Klik modul DHT11 lalu ubah penggeser suhu atau kelembapan — layar LCD 3D akan ikut berubah.',
    tryIt: [
      'Klik sensor DHT11 dan geser suhu ke 35 °C — tunggu sekitar 1 detik sampai layar LCD memperbarui angkanya.',
      'Tambahkan pesan "PANAS!" di baris kedua bila suhu melebihi 32 °C.',
      'Coba panggil lcd.noBacklight() untuk melihat tampilan LCD saat lampu latarnya dimatikan.',
    ],
    learn: [
      'Bus I²C (SDA = A4, SCL = A5) memungkinkan komunikasi ke layar hanya dengan 2 kabel sinyal.',
      'lcd.setCursor(kolom, baris) mengatur posisi penulisan dari kolom 0–15 dan baris 0–1.',
      'Breadboard menyalurkan 5 V dan GND dari satu pin Arduino ke sensor dan layar sekaligus.',
    ],
  },
  {
    id: 'penghitung-7seg',
    no: '13',
    level: 'Menengah',
    minutes: 6,
    title: 'Penghitung digital 7-Segment',
    tagline: 'Hitung jumlah klik tombol dan tampilkan di modul 7-Segment 4-Digit.',
    intro:
      'Setiap kali tombol ditekan, angka di layar 7-Segment TM1637 bertambah satu dan buzzer berbunyi singkat. Pola seperti ini dipakai di penghitung antrean, skor permainan, atau pencacah barang.',
    parts: [
      { id: 'uno', type: 'uno', x: -102, z: -18 },
      { id: 'bb', type: 'breadboard', x: -4, z: 48 },
      { id: 'tombol', type: 'button', x: -102, z: 62 },
      { id: 'disp', type: 'seg7', x: 96, z: -14 },
      { id: 'bip', type: 'buzzer', x: 96, z: 46 },
    ],
    wires: [
      { a: 'uno.5V', b: 'bb.TP2', note: 'Salurkan 5 V dari Uno ke rel (+) atas breadboard.' },
      { a: 'uno.GND', b: 'bb.TN2', note: 'Salurkan GND dari Uno ke rel (−) atas breadboard.' },
      { a: 'bb.TP5', b: 'tombol.VCC', note: 'Daya 5 V ke tombol dari rel (+) breadboard.' },
      { a: 'bb.TN5', b: 'tombol.GND', note: 'Ground tombol ke rel (−) breadboard.' },
      { a: 'uno.D4', b: 'tombol.OUT', note: 'Pin D4 mendeteksi kapan tombol ditekan.' },
      { a: 'bb.TP12', b: 'disp.VCC', note: 'Daya 5 V ke modul 7-Segment dari rel (+) breadboard.' },
      { a: 'bb.TN12', b: 'disp.GND', note: 'Ground modul 7-Segment ke rel (−) breadboard.' },
      { a: 'uno.D2', b: 'disp.CLK', note: 'Pin D2 sebagai sinyal clock (CLK) TM1637.' },
      { a: 'uno.D3', b: 'disp.DIO', note: 'Pin D3 sebagai jalur data (DIO) TM1637.' },
      { a: 'uno.D7', b: 'bip.SIG', note: 'Pin D7 membunyikan buzzer tiap hitungan bertambah.' },
      { a: 'bb.TN18', b: 'bip.GND', note: 'Ground buzzer ke rel (−) breadboard.' },
    ],
    code: `// Penghitung digital 4-digit dengan TM1637 dan tombol tekan.
#include <TM1637Display.h>

const int CLK = 2, DIO = 3;
const int TOMBOL = 4, BEL = 7;

TM1637Display display(CLK, DIO);
int jumlah = 0;
int terakhir = LOW;

void setup() {
  pinMode(TOMBOL, INPUT);
  display.setBrightness(7);
  display.showNumberDec(jumlah, true); // tampilkan 0000
  Serial.begin(9600);
}

void loop() {
  int skrg = digitalRead(TOMBOL);
  if (skrg == HIGH && terakhir == LOW) {
    jumlah = (jumlah + 1) % 10000;
    display.showNumberDec(jumlah, true);
    tone(BEL, 1320, 60);
    Serial.print("Hitungan: ");
    Serial.println(jumlah);
    delay(40);                         // debounce singkat
  }
  terakhir = skrg;
  delay(15);
}
`,
    runHint: 'Klik tombol tekan di meja (atau lewat Inspektor) untuk menambah angka pada 7-Segment.',
    tryIt: [
      'Tekan tombol berulang kali dan perhatikan angka bertambah 0001, 0002, dst. di modul 7-Segment.',
      'Ganti showNumberDec(jumlah, true) menjadi showNumberDec(jumlah, false) agar angka nol di depan tidak ditampilkan.',
      'Gunakan showNumberDecEx(1230, 0x40, true) untuk menyalakan titik dua tengah seperti jam digital 12:30.',
    ],
    learn: [
      'Deteksi tepi naik (skrg == HIGH && terakhir == LOW) memastikan satu klik hanya dihitung satu kali.',
      'Modul TM1637 mengendalikan 28 segmen LED hanya lewat 2 pin (CLK dan DIO).',
      'Debounce singkat (delay 40 ms) mencegah gangguan mekanis tombol dihitung ganda.',
    ],
  },
  {
    id: 'stasiun-cuaca-esp32',
    no: '14',
    level: 'Lanjut',
    minutes: 10,
    title: 'Stasiun cuaca IoT (ESP32)',
    tagline: 'Baca suhu & kelembapan DHT11 dengan ESP32, tampilkan di LCD 16×2, dan kirim ke WiFi.',
    intro:
      'ESP32 punya WiFi terintegrasi dan bekerja pada logika 3,3 V. Kamu akan membaca sensor DHT11, menampilkan data di layar LCD 16×2 lewat I²C (D21/D22), lalu mengirim telemetri JSON ke server lewat HTTPClient.',
    parts: [
      { id: 'esp32', type: 'esp32', x: -102, z: -18 },
      { id: 'bb', type: 'breadboard', x: -6, z: 54 },
      { id: 'dht', type: 'dht', x: -102, z: 62, props: { temp: 29, hum: 68 } },
      { id: 'lcd', type: 'lcd', x: 96, z: -12 },
    ],
    wires: [
      { a: 'esp32.GND', b: 'bb.TN1', note: 'Salurkan GND dari ESP32 ke rel (−) atas breadboard.' },
      { a: 'esp32.3V3', b: 'dht.VCC', note: 'Beri daya 3,3 V dari ESP32 ke sensor DHT11.' },
      { a: 'bb.TN4', b: 'dht.GND', note: 'Sambung GND DHT11 ke rel (−) breadboard.' },
      { a: 'esp32.D4', b: 'dht.DATA', note: 'Pin D4 membaca data digital dari sensor DHT11.' },
      { a: 'esp32.VIN', b: 'lcd.VCC', note: 'Ambil 5 V dari pin VIN ESP32 untuk menyalakan layar LCD 16×2.' },
      { a: 'bb.TN16', b: 'lcd.GND', note: 'Sambung GND layar LCD ke rel (−) breadboard.' },
      { a: 'esp32.D21', b: 'lcd.SDA', note: 'Jalur data I²C ESP32: sambungkan D21 ke SDA LCD.' },
      { a: 'esp32.D22', b: 'lcd.SCL', note: 'Jalur clock I²C ESP32: sambungkan D22 ke SCL LCD.' },
    ],
    code: `// Stasiun cuaca IoT — baca DHT11, tampilkan di LCD 16x2, dan kirim via WiFi.
#include <WiFi.h>
#include <HTTPClient.h>
#include <DHT.h>
#include <LiquidCrystal_I2C.h>

const char* SSID = "LabRobotika-WiFi";
const char* PASS = "iot-2026";

DHT dht(4, DHT11);
LiquidCrystal_I2C lcd(0x27, 16, 2);

void setup() {
  pinMode(LED_BUILTIN, OUTPUT);
  Serial.begin(115200);
  dht.begin();
  lcd.init();
  lcd.backlight();
  lcd.setCursor(0, 0);
  lcd.print("Hubung WiFi...");

  WiFi.mode(WIFI_STA);
  WiFi.begin(SSID, PASS);
  while (WiFi.status() != WL_CONNECTED) {
    digitalWrite(LED_BUILTIN, HIGH);
    delay(150);
    digitalWrite(LED_BUILTIN, LOW);
    delay(150);
  }

  Serial.print("WiFi terhubung! IP: ");
  Serial.print(WiFi.localIP());
  Serial.print("  RSSI: ");
  Serial.println(WiFi.RSSI());
}

void loop() {
  float t = dht.readTemperature();
  float h = dht.readHumidity();

  lcd.clear();
  lcd.setCursor(0, 0);
  lcd.print("Suhu : ");
  lcd.print(t, 1);
  lcd.print(" C");

  lcd.setCursor(0, 1);
  lcd.print("Lemb : ");
  lcd.print(h, 0);
  lcd.print("% ");
  lcd.print(WiFi.status() == WL_CONNECTED ? "WiFi" : "Off");

  if (WiFi.status() == WL_CONNECTED) {
    HTTPClient http;
    http.begin("https://iot.labrobotika.id/api/cuaca");
    http.addHeader("Content-Type", "application/json");
    String data = "{\\"suhu\\":" + String(t, 1) + ",\\"lembap\\":" + String(h, 0) + "}";
    int kode = http.POST(data);
    Serial.print("POST -> ");
    Serial.print(kode);
    Serial.print("  ");
    Serial.println(data);
    http.end();

    digitalWrite(LED_BUILTIN, HIGH);
    delay(100);
    digitalWrite(LED_BUILTIN, LOW);
  }

  delay(1500);
}
`,
    runHint: 'Tunggu WiFi terhubung (~1,2 dtk), lalu ubah suhu/kelembapan DHT11 dan pantau LCD + Serial + Inspektor ESP32.',
    tryIt: [
      'Klik sensor DHT11 lalu geser suhu dan kelembapan — lihat perubahan di LCD 16×2 dan payload JSON di Serial Monitor.',
      'Klik papan ESP32 untuk melihat status WiFi, IP, RSSI, dan jumlah kiriman HTTP di Inspektor.',
      'Ubah jeda pengiriman di loop() dari 1500 ms menjadi 3000 ms.',
    ],
    learn: [
      'ESP32 memakai logika 3,3 V dan pin I²C default di GPIO21 (SDA) dan GPIO22 (SCL).',
      'Pin VIN pada ESP32 DevKit V1 menyalurkan ~5 V dari USB untuk modul 5 V seperti LCD 16×2.',
      'WiFi.begin() menghubungkan papan ke jaringan sebelum HTTPClient mengirim data JSON lewat POST().',
    ],
  },
  {
    id: 'kunci-brankas',
    no: '15',
    level: 'Menengah',
    minutes: 8,
    title: 'Kunci brankas pintar',
    tagline: 'Masukkan PIN 4 digit di Keypad 4×4 untuk membuka kunci servo dan menampilkan status di LCD.',
    intro:
      'Gabungkan Keypad 4×4, layar LCD 16×2, servo pengunci, dan buzzer. Ketik PIN rahasia (1234) lalu tekan # untuk membuka kunci brankas; tekan * untuk menghapus masukan.',
    parts: [
      { id: 'uno', type: 'uno', x: -110, z: -48 },
      { id: 'bb', type: 'breadboard', x: 0, z: 54 },
      { id: 'keypad', type: 'keypad', x: -102, z: 52 },
      { id: 'lcd', type: 'lcd', x: 98, z: -44 },
      { id: 'servo', type: 'servo', x: 108, z: 22, props: { kind: 'arm' } },
      { id: 'buzzer', type: 'buzzer', x: 96, z: 80 },
    ],
    wires: [
      { a: 'uno.5V', b: 'bb.TP2', note: 'Salurkan 5 V dari Uno ke rel (+) atas breadboard.' },
      { a: 'uno.GND', b: 'bb.TN2', note: 'Salurkan GND dari Uno ke rel (−) atas breadboard.' },
      { a: 'bb.TP4', b: 'lcd.VCC', note: 'Beri daya 5 V ke layar LCD dari rel (+) breadboard.' },
      { a: 'bb.TN4', b: 'lcd.GND', note: 'Sambung GND layar LCD ke rel (−) breadboard.' },
      { a: 'uno.A4', b: 'lcd.SDA', note: 'Jalur data I²C LCD ke pin A4.' },
      { a: 'uno.A5', b: 'lcd.SCL', note: 'Jalur clock I²C LCD ke pin A5.' },
      { a: 'bb.TP8', b: 'servo.VCC', note: 'Daya 5 V untuk servo pengunci.' },
      { a: 'bb.TN8', b: 'servo.GND', note: 'Ground servo ke rel (−) breadboard.' },
      { a: 'uno.D9', b: 'servo.SIG', note: 'Pin D9 menggerakkan lengan servo.' },
      { a: 'uno.D10', b: 'buzzer.SIG', note: 'Pin D10 membunyikan buzzer konfirmasi.' },
      { a: 'bb.TN12', b: 'buzzer.GND', note: 'Ground buzzer ke rel (−) breadboard.' },
      { a: 'uno.D2', b: 'keypad.R1', note: 'Baris 1 keypad ke pin D2.' },
      { a: 'uno.D3', b: 'keypad.R2', note: 'Baris 2 keypad ke pin D3.' },
      { a: 'uno.D4', b: 'keypad.R3', note: 'Baris 3 keypad ke pin D4.' },
      { a: 'uno.D5', b: 'keypad.R4', note: 'Baris 4 keypad ke pin D5.' },
      { a: 'uno.D6', b: 'keypad.C1', note: 'Kolom 1 keypad ke pin D6.' },
      { a: 'uno.D7', b: 'keypad.C2', note: 'Kolom 2 keypad ke pin D7.' },
      { a: 'uno.D8', b: 'keypad.C3', note: 'Kolom 3 keypad ke pin D8.' },
      { a: 'uno.D11', b: 'keypad.C4', note: 'Kolom 4 keypad ke pin D11.' },
    ],
    code: `// Kunci brankas pintar — Keypad 4x4 + LCD 16x2 + Servo + Buzzer.
#include <Keypad.h>
#include <LiquidCrystal_I2C.h>
#include <Servo.h>

Keypad keypad(2, 3, 4, 5, 6, 7, 8, 11);
LiquidCrystal_I2C lcd(0x27, 16, 2);
Servo kunci;

const int BUZZER = 10;
String input = "";
const String PIN_BENAR = "1234";

void tampilAwal() {
  lcd.clear();
  lcd.setCursor(0, 0);
  lcd.print("Brankas Terkunci");
  lcd.setCursor(0, 1);
  lcd.print("PIN: ");
}

void setup() {
  lcd.init();
  lcd.backlight();
  kunci.attach(9);
  kunci.write(0);
  Serial.begin(9600);
  tampilAwal();
}

void loop() {
  char k = keypad.getKey();
  if (!k) {
    delay(20);
    return;
  }

  tone(BUZZER, 1400, 35);
  if (k == '*') {
    input = "";
    tampilAwal();
  } else if (k == '#') {
    lcd.clear();
    if (input == PIN_BENAR) {
      lcd.setCursor(0, 0);
      lcd.print("Akses Diterima!");
      lcd.setCursor(0, 1);
      lcd.print("Brankas Terbuka");
      kunci.write(90);
      tone(BUZZER, 1800, 180);
      Serial.println("BRANKAS TERBUKA");
      delay(2500);
      kunci.write(0);
    } else {
      lcd.setCursor(0, 0);
      lcd.print("PIN Salah!");
      tone(BUZZER, 400, 260);
      Serial.println("PIN SALAH");
      delay(1200);
    }
    input = "";
    tampilAwal();
  } else if (input.length() < 6) {
    input += k;
    lcd.setCursor(5, 1);
    for (int i = 0; i < input.length(); i++) lcd.print("*");
  }
  delay(20);
}
`,
    runHint: 'Klik tombol pada Keypad 4×4 di meja 3D atau di Inspektor: ketik 1 2 3 4 lalu #.',
    tryIt: [
      'Tekan 1, 2, 3, 4 lalu # — lengan servo berputar ke 90° dan LCD menampilkan "Akses Diterima!".',
      'Coba tekan PIN salah lalu # — buzzer berbunyi rendah dan brankas tetap terkunci.',
      'Ubah PIN_BENAR menjadi kombinasi 4 digit milikmu sendiri.',
    ],
    learn: [
      'Keypad matriks 4×4 membaca 16 tombol hanya dengan 8 pin (4 baris + 4 kolom).',
      'keypad.getKey() mengembalikan karakter tombol sekali setiap ditekan.',
      'Menggabungkan masukan, tampilan LCD, dan aktuator servo membentuk sistem kontrol akses lengkap.',
    ],
  },
  {
    id: 'dashboard-oled',
    no: '16',
    level: 'Lanjut',
    minutes: 9,
    title: 'Dashboard radar & suhu OLED',
    tagline: 'Gambar grafik batang jarak ultrasonik dan bacaan suhu DHT11 di layar OLED 128×64.',
    intro:
      'Berbeda dari LCD karakter, layar OLED 128×64 bisa menggambar piksel, garis, dan grafik batang secara bebas. Kamu akan memakai ESP32 untuk menggambar dashboard radar jarak dan suhu secara langsung.',
    parts: [
      { id: 'esp32', type: 'esp32', x: -104, z: -22 },
      { id: 'bb', type: 'breadboard', x: -4, z: 54 },
      { id: 'oled', type: 'oled', x: 96, z: -18 },
      { id: 'dht', type: 'dht', x: -104, z: 62, props: { temp: 27, hum: 62 } },
      { id: 'sonar', type: 'ultrasonic', x: 96, z: 56, rot: 90, props: { distance: 45 } },
    ],
    wires: [
      { a: 'esp32.3V3', b: 'bb.TP2', note: 'Salurkan 3,3 V dari ESP32 ke rel (+) atas breadboard.' },
      { a: 'esp32.GND', b: 'bb.TN2', note: 'Salurkan GND dari ESP32 ke rel (−) atas breadboard.' },
      { a: 'bb.TP4', b: 'oled.VCC', note: 'Beri daya 3,3 V ke layar OLED.' },
      { a: 'bb.TN4', b: 'oled.GND', note: 'Sambung GND layar OLED ke rel (−) breadboard.' },
      { a: 'esp32.D21', b: 'oled.SDA', note: 'Jalur data I²C ESP32 (D21) ke SDA OLED.' },
      { a: 'esp32.D22', b: 'oled.SCL', note: 'Jalur clock I²C ESP32 (D22) ke SCL OLED.' },
      { a: 'bb.TP8', b: 'dht.VCC', note: 'Daya 3,3 V untuk sensor DHT11.' },
      { a: 'bb.TN8', b: 'dht.GND', note: 'Ground DHT11 ke rel (−) breadboard.' },
      { a: 'esp32.D4', b: 'dht.DATA', note: 'Pin D4 membaca data sensor DHT11.' },
      { a: 'esp32.VIN', b: 'sonar.VCC', note: 'HC-SR04 memakai 5 V dari pin VIN ESP32.' },
      { a: 'bb.TN12', b: 'sonar.GND', note: 'Ground HC-SR04 ke rel (−) breadboard.' },
      { a: 'esp32.D12', b: 'sonar.TRIG', note: 'Pin D12 mengirim pulsa pemicu ultrasonik.' },
      { a: 'esp32.D14', b: 'sonar.ECHO', note: 'Pin D14 mengukur gema pantulan.' },
    ],
    code: `// Dashboard radar & suhu di layar OLED 128x64 I2C dengan ESP32.
#include <Wire.h>
#include <Adafruit_SSD1306.h>
#include <DHT.h>

Adafruit_SSD1306 display(128, 64, &Wire, -1);
DHT dht(4, DHT11);

const int TRIG = 12, ECHO = 14;

${UKUR_JARAK}

void setup() {
  pinMode(TRIG, OUTPUT);
  pinMode(ECHO, INPUT);
  dht.begin();
  display.begin(SSD1306_SWITCHCAPVCC, 0x3C);
  display.setTextColor(WHITE);
  Serial.begin(115200);
}

void loop() {
  long jarak = ukurJarak();
  float t = dht.readTemperature();
  float h = dht.readHumidity();

  int bar = map(constrain(jarak, 2, 120), 2, 120, 112, 6);

  display.clearDisplay();
  display.setTextSize(1);
  display.setCursor(0, 0);
  display.println("RADAR & SUHU ESP32");
  display.drawLine(0, 10, 127, 10, WHITE);

  display.setCursor(0, 15);
  display.print("Jarak: ");
  display.print(jarak);
  display.println(" cm");

  display.drawRect(4, 27, 120, 11, WHITE);
  display.fillRect(6, 29, bar, 7, WHITE);

  display.setCursor(0, 44);
  display.print("Suhu : ");
  display.print(t, 1);
  display.println(" C");
  display.setCursor(0, 54);
  display.print("Lemb : ");
  display.print(h, 0);
  display.println(" %");

  display.display();
  delay(250);
}
`,
    runHint: 'Geser jarak balok kayu atau suhu DHT11 — grafik batang dan angka di layar OLED 3D ikut berubah.',
    tryIt: [
      'Klik sensor ultrasonik dan ubah jarak benda — perhatikan panjang batang radar di OLED.',
      'Panggil display.invertDisplay(true) di setup() untuk membalik warna layar OLED.',
    ],
    learn: [
      'Layar OLED menyimpan gambar di buffer sementara; perubahan baru terlihat setelah display.display().',
      'drawRect() menggambar bingkai kosong, sedangkan fillRect() menggambar batang terisi.',
      'I²C bisa berbagi bus yang sama atau menghubungkan layar grafis hanya dengan 2 kabel (SDA & SCL).',
    ],
  },
  {
    id: 'lampu-pintar-pir',
    no: '17',
    level: 'Menengah',
    minutes: 7,
    title: 'Lampu pintar & alarm PIR',
    tagline: 'Deteksi gerakan dengan PIR untuk menyalakan Relay, cincin NeoPixel 12-LED, dan buzzer.',
    intro:
      'Sensor gerak PIR mendeteksi kehadiran seseorang. Saat gerakan terdeteksi, ESP32 mengaktifkan modul Relay, menyalakan cincin NeoPixel 12-LED berwarna hangat, dan membunyikan alarm singkat.',
    parts: [
      { id: 'esp32', type: 'esp32', x: -102, z: -22 },
      { id: 'bb', type: 'breadboard', x: -4, z: 54 },
      { id: 'pir', type: 'pir', x: -104, z: 58 },
      { id: 'neopixel', type: 'neopixel', x: 92, z: -24 },
      { id: 'relay', type: 'relay', x: 96, z: 32 },
      { id: 'buzzer', type: 'buzzer', x: 96, z: 80 },
    ],
    wires: [
      { a: 'esp32.3V3', b: 'bb.TP2', note: 'Salurkan 3,3 V dari ESP32 ke rel (+) atas breadboard.' },
      { a: 'esp32.GND', b: 'bb.TN2', note: 'Salurkan GND dari ESP32 ke rel (−) atas breadboard.' },
      { a: 'bb.TP4', b: 'pir.VCC', note: 'Daya sensor gerak PIR.' },
      { a: 'bb.TN4', b: 'pir.GND', note: 'Ground PIR ke rel (−) breadboard.' },
      { a: 'esp32.D13', b: 'pir.OUT', note: 'Pin D13 membaca keluaran digital sensor PIR.' },
      { a: 'bb.TP7', b: 'neopixel.VCC', note: 'Daya cincin NeoPixel 12-LED.' },
      { a: 'bb.TN7', b: 'neopixel.GND', note: 'Ground NeoPixel ke rel (−) breadboard.' },
      { a: 'esp32.D5', b: 'neopixel.DIN', note: 'Pin D5 mengirim data warna ke 12 LED NeoPixel.' },
      { a: 'bb.TP11', b: 'relay.VCC', note: 'Daya modul Relay 1-channel.' },
      { a: 'bb.TN11', b: 'relay.GND', note: 'Ground Relay ke rel (−) breadboard.' },
      { a: 'esp32.D18', b: 'relay.IN', note: 'Pin D18 mengaktifkan sakelar Relay.' },
      { a: 'esp32.D19', b: 'buzzer.SIG', note: 'Pin D19 membunyikan buzzer peringatan.' },
      { a: 'bb.TN15', b: 'buzzer.GND', note: 'Ground buzzer ke rel (−) breadboard.' },
    ],
    code: `// Lampu pintar & alarm PIR — ESP32 + PIR + NeoPixel 12-LED + Relay + Buzzer.
#include <Adafruit_NeoPixel.h>

const int PIR = 13;
const int NEO_PIN = 5;
const int RELAY = 18;
const int BUZZER = 19;

Adafruit_NeoPixel ring(12, NEO_PIN, NEO_GRB + NEO_KHZ800);
int fase = 0;

void setup() {
  pinMode(PIR, INPUT);
  pinMode(RELAY, OUTPUT);
  pinMode(BUZZER, OUTPUT);
  ring.begin();
  ring.setBrightness(220);
  ring.clear();
  ring.show();
  Serial.begin(115200);
}

void loop() {
  int gerak = digitalRead(PIR);
  if (gerak == HIGH) {
    digitalWrite(RELAY, HIGH);
    for (int i = 0; i < ring.numPixels(); i++) {
      if ((i + fase) % 3 == 0) ring.setPixelColor(i, ring.Color(255, 140, 20));
      else ring.setPixelColor(i, ring.Color(30, 170, 255));
    }
    ring.show();
    tone(BUZZER, fase % 2 == 0 ? 1100 : 880, 90);
    Serial.println("Gerakan terdeteksi! Relay & NeoPixel aktif.");
    fase++;
    delay(200);
  } else {
    digitalWrite(RELAY, LOW);
    ring.clear();
    ring.show();
    noTone(BUZZER);
    delay(120);
  }
}
`,
    runHint: 'Klik kubah sensor PIR di meja 3D (atau tombol "Picu gerakan" di Inspektor) untuk menyalakan Relay & NeoPixel.',
    tryIt: [
      'Klik kubah putih sensor PIR untuk mengaktifkan deteksi gerakan — lihat Relay menyala dan NeoPixel berputar.',
      'Ubah warna ring.Color(255, 140, 20) menjadi warna favoritmu.',
    ],
    learn: [
      'Satu pin data NeoPixel (DIN) bisa mengendalikan 12 LED RGB secara terpisah.',
      'Modul Relay mengisolasi sinyal kecil mikrokontroler dari sakelar beban berdaya besar.',
      'Sensor PIR menghasilkan sinyal digital sederhana HIGH/LOW saat ada perubahan inframerah.',
    ],
  },
  {
    id: 'halo-esp32',
    no: '18',
    level: 'Pemula',
    minutes: 4,
    title: 'Halo, ESP32!',
    tagline: 'Kenalan dengan ESP32: kedipkan LED bawaan, baca ADC 12-bit, dan atur PWM.',
    intro:
      'ESP32 memakai logika 3,3 V dan ADC 12-bit (0–4095) yang empat kali lebih halus dari Arduino Uno. Putar kenop untuk mengatur kecerahan LED biru sambil memantau LED bawaan GPIO2.',
    parts: [
      { id: 'esp32', type: 'esp32', x: -64, z: 0 },
      { id: 'led1', type: 'led', x: 52, z: -22, props: { color: 'blue' } },
      { id: 'kenop', type: 'pot', x: 54, z: 22 },
    ],
    wires: [
      { a: 'esp32.3V3', b: 'kenop.VCC', note: 'Potensiometer diberi 3,3 V sesuai batas aman pin ADC ESP32.' },
      { a: 'esp32.D34', b: 'kenop.OUT', note: 'Pin D34 (GPIO34) membaca tegangan analog 0–3,3 V sebagai 0–4095.' },
      { a: 'esp32.GND', b: 'kenop.GND', note: 'Ground potensiometer ke GND ESP32.' },
      { a: 'esp32.D4', b: 'led1.SIG', note: 'Pin D4 mengeluarkan PWM untuk mengatur terang LED biru.' },
      { a: 'esp32.GND2', b: 'led1.GND', note: 'Jalan pulang arus LED ke GND ESP32.' },
    ],
    code: `// Halo, ESP32! — LED bawaan GPIO2 + ADC 12-bit + PWM.
const int LED = 4;
const int KENOP = 34;

void setup() {
  pinMode(LED_BUILTIN, OUTPUT);   // GPIO2 pada ESP32
  pinMode(LED, OUTPUT);
  Serial.begin(115200);
}

void loop() {
  int nilai = analogRead(KENOP);            // 0 ... 4095 (12-bit)
  int terang = map(nilai, 0, 4095, 0, 255);
  analogWrite(LED, terang);

  digitalWrite(LED_BUILTIN, HIGH);
  delay(200);
  digitalWrite(LED_BUILTIN, LOW);
  delay(200);

  Serial.print("ADC = ");
  Serial.print(nilai);
  Serial.print("  PWM = ");
  Serial.println(terang);
}
`,
    runHint: 'Putar kenop di meja atau Inspektor — LED biru meredup-terang dan Serial menampilkan nilai ADC 0–4095.',
    tryIt: [
      'Putar potensiometer penuh ke kanan — nilai ADC mencapai 4095 (bukan 1023 seperti Uno).',
      'Ubah delay(200) agar kedipan LED bawaan ESP32 lebih cepat.',
    ],
    learn: [
      'LED_BUILTIN pada ESP32 DevKit V1 berada di GPIO2 (berwarna biru di papan).',
      'Pin GPIO34–GPIO39 pada ESP32 hanya bisa dipakai sebagai masukan (input-only) dan ADC.',
      'Semua pin GPIO keluaran di ESP32 mendukung PWM lewat analogWrite().',
    ],
  },
  {
    id: 'stopwatch-7seg',
    no: '19',
    level: 'Menengah',
    minutes: 6,
    title: 'Stopwatch digital 7-Segment',
    tagline: 'Stopwatch presisi dengan millis(), tombol Start/Pause, Reset, dan titik dua berkedip.',
    intro:
      'Alih-alih memakai delay() yang memblokir tombol, stopwatch ini memakai millis() agar tombol Start/Pause dan Reset tetap responsif setiap saat.',
    parts: [
      { id: 'uno', type: 'uno', x: -106, z: -22 },
      { id: 'bb', type: 'breadboard', x: -4, z: 52 },
      { id: 'seg7', type: 'seg7', x: 96, z: -22 },
      { id: 'start', type: 'button', x: -106, z: 58, props: { latch: true } },
      { id: 'reset', type: 'button', x: 96, z: 32 },
      { id: 'buzzer', type: 'buzzer', x: 96, z: 80 },
    ],
    wires: [
      { a: 'uno.5V', b: 'bb.TP2', note: 'Salurkan 5 V ke rel (+) breadboard.' },
      { a: 'uno.GND', b: 'bb.TN2', note: 'Salurkan GND ke rel (−) breadboard.' },
      { a: 'bb.TP4', b: 'seg7.VCC', note: 'Daya 5 V untuk modul 7-Segment.' },
      { a: 'bb.TN4', b: 'seg7.GND', note: 'Ground 7-Segment ke rel (−) breadboard.' },
      { a: 'uno.D2', b: 'seg7.CLK', note: 'Pin D2 sebagai clock (CLK) TM1637.' },
      { a: 'uno.D3', b: 'seg7.DIO', note: 'Pin D3 sebagai data (DIO) TM1637.' },
      { a: 'bb.TP8', b: 'start.VCC', note: 'Daya 5 V tombol Start/Pause.' },
      { a: 'bb.TN8', b: 'start.GND', note: 'Ground tombol Start/Pause.' },
      { a: 'uno.D4', b: 'start.OUT', note: 'Pin D4 membaca status tombol Start/Pause.' },
      { a: 'bb.TP12', b: 'reset.VCC', note: 'Daya 5 V tombol Reset.' },
      { a: 'bb.TN12', b: 'reset.GND', note: 'Ground tombol Reset.' },
      { a: 'uno.D5', b: 'reset.OUT', note: 'Pin D5 membaca tombol Reset.' },
      { a: 'uno.D6', b: 'buzzer.SIG', note: 'Pin D6 membunyikan bip saat Start/Reset.' },
      { a: 'bb.TN16', b: 'buzzer.GND', note: 'Ground buzzer ke rel (−) breadboard.' },
    ],
    code: `// Stopwatch digital 7-Segment TM1637 dengan millis().
#include <TM1637Display.h>

TM1637Display display(2, 3);
const int BTN_START = 4;
const int BTN_RESET = 5;
const int BUZZER = 6;

unsigned long totalMs = 0;
unsigned long lastTick = 0;
bool jalanLama = false;

void setup() {
  pinMode(BTN_START, INPUT);
  pinMode(BTN_RESET, INPUT);
  display.setBrightness(7);
  display.showNumberDecEx(0, 0x40, true);
  Serial.begin(9600);
}

void loop() {
  unsigned long now = millis();
  bool jalan = digitalRead(BTN_START) == HIGH;

  if (jalan != jalanLama) {
    tone(BUZZER, jalan ? 1400 : 900, 50);
    lastTick = now;
    jalanLama = jalan;
  }

  if (jalan) {
    totalMs += (now - lastTick);
  }
  lastTick = now;

  if (digitalRead(BTN_RESET) == HIGH) {
    totalMs = 0;
    tone(BUZZER, 600, 80);
  }

  int detik = (totalMs / 1000) % 60;
  int menit = (totalMs / 60000) % 100;
  int tampil = menit * 100 + detik;
  bool titik = !jalan || ((totalMs / 500) % 2 == 0);
  display.showNumberDecEx(tampil, titik ? 0x40 : 0, true);
  delay(40);
}
`,
    runHint: 'Klik tombol Start (kiri) untuk mulai/jeda stopwatch, dan tombol Reset (kanan) untuk mengembalikan ke 00:00.',
    tryIt: [
      'Tekan tombol Start sekali (terkunci) dan lihat detik berjalan dengan titik dua berkedip.',
      'Tekan tombol Reset saat berjalan atau dijeda untuk mengulang waktu ke 00:00.',
    ],
    learn: [
      'millis() mengembalikan waktu berjalan dalam milidetik tanpa menghentikan eksekusi kode.',
      'showNumberDecEx(angka, 0x40, true) menyalakan titik dua tengah pada modul 7-Segment jam.',
    ],
  },
  {
    id: 'vumeter-neopixel',
    no: '20',
    level: 'Pemula',
    minutes: 5,
    title: 'VU-Meter cincin NeoPixel',
    tagline: 'Ubah putaran potensiometer menjadi bar lampu hijau–kuning–merah di cincin NeoPixel.',
    intro:
      'Potensiometer dibaca lewat analogRead() dan dipetakan ke jumlah LED yang menyala di cincin NeoPixel 12-LED: hijau untuk level rendah, kuning di tengah, dan merah saat penuh.',
    parts: [
      { id: 'uno', type: 'uno', x: -64, z: 0 },
      { id: 'neopixel', type: 'neopixel', x: 54, z: -24 },
      { id: 'kenop', type: 'pot', x: 54, z: 30 },
    ],
    wires: [
      { a: 'uno.5V', b: 'neopixel.VCC', note: 'Daya 5 V untuk cincin NeoPixel.' },
      { a: 'uno.GND', b: 'neopixel.GND', note: 'Ground cincin NeoPixel.' },
      { a: 'uno.D6', b: 'neopixel.DIN', note: 'Pin D6 mengirim data warna ke NeoPixel.' },
      { a: 'uno.5V', b: 'kenop.VCC', note: 'Daya 5 V untuk potensiometer.' },
      { a: 'uno.A0', b: 'kenop.OUT', note: 'Pin A0 membaca posisi kenop (0–1023).' },
      { a: 'uno.GND2', b: 'kenop.GND', note: 'Ground potensiometer.' },
    ],
    code: `// VU-Meter cincin NeoPixel 12-LED mengikuti potensiometer.
#include <Adafruit_NeoPixel.h>

Adafruit_NeoPixel ring(12, 6, NEO_GRB + NEO_KHZ800);
const int KENOP = A0;

void setup() {
  ring.begin();
  ring.setBrightness(220);
  ring.clear();
  ring.show();
  Serial.begin(9600);
}

void loop() {
  int nilai = analogRead(KENOP);
  int level = map(nilai, 0, 1023, 0, 12);

  ring.clear();
  for (int i = 0; i < level; i++) {
    if (i < 6)       ring.setPixelColor(i, ring.Color(30, 220, 80));    // hijau
    else if (i < 10) ring.setPixelColor(i, ring.Color(255, 200, 20));   // kuning
    else             ring.setPixelColor(i, ring.Color(255, 45, 45));    // merah
  }
  ring.show();
  delay(40);
}
`,
    runHint: 'Putar kenop potensiometer di Inspektor atau meja 3D — LED menyala bertahap dari hijau ke merah.',
    tryIt: [
      'Putar kenop dari 0% ke 100% dan perhatikan transisi warna hijau → kuning → merah.',
      'Ubah skema warna menjadi gradasi biru → ungu.',
    ],
    learn: [
      'map(nilai, 0, 1023, 0, 12) mengubah bacaan analog menjadi jumlah LED aktif.',
      'ring.clear() lalu loop setPixelColor() dan ring.show() adalah pola dasar animasi LED addressable.',
    ],
  },
  {
    id: 'robot-line-follower',
    no: '21',
    level: 'Lanjut',
    minutes: 10,
    title: 'Robot pengikut garis',
    tagline: 'Dua sensor IR membaca garis hitam oval dan mengemudikan motor lewat driver L298N.',
    intro:
      'Robot pengikut garis memakai sepasang sensor inframerah (kiri dan kanan) di bagian depan. Bila salah satu sensor keluar dari garis hitam, Arduino memperlambat roda di sisi yang tepat agar robot kembali ke lintasan.',
    parts: [
      { id: 'uno', type: 'uno', x: -104, z: -20 },
      { id: 'driver', type: 'l298n', x: -4, z: -20, rot: -90 },
      { id: 'kanan', type: 'motor', x: 100, z: -60, rot: 180 },
      { id: 'kiri', type: 'motor', x: 100, z: 40, rot: 180, props: { flip: true } },
      { id: 'baterai', type: 'battery', x: -36, z: 96, rot: -90 },
      { id: 'ir_kiri', type: 'ir', x: -124, z: 54 },
      { id: 'ir_kanan', type: 'ir', x: -124, z: 88 },
      { id: 'bb', type: 'breadboard', x: 48, z: 96 },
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
      { a: 'uno.D9', b: 'driver.ENA', note: 'ENA mengatur laju motor kanan.' },
      { a: 'uno.D7', b: 'driver.IN1', note: 'Arah motor kanan.' },
      { a: 'uno.D6', b: 'driver.IN2', note: 'Arah motor kanan.' },
      { a: 'uno.D5', b: 'driver.IN3', note: 'Arah motor kiri.' },
      { a: 'uno.D4', b: 'driver.IN4', note: 'Arah motor kiri.' },
      { a: 'uno.D10', b: 'driver.ENB', note: 'ENB mengatur laju motor kiri.' },
      { a: 'driver.OUT1', b: 'kanan.A', note: 'Motor kanan.' },
      { a: 'driver.OUT2', b: 'kanan.B', note: 'Motor kanan.' },
      { a: 'driver.OUT3', b: 'kiri.A', note: 'Motor kiri.' },
      { a: 'driver.OUT4', b: 'kiri.B', note: 'Motor kiri.' },
    ],
    code: `// Robot pengikut garis — 2 sensor IR + driver motor L298N.
const int IR_KIRI = 2;
const int IR_KANAN = 3;
const int ENA = 9, IN1 = 7, IN2 = 6;     // motor kanan
const int ENB = 10, IN3 = 5, IN4 = 4;    // motor kiri

void roda(int kiri, int kanan) {
  digitalWrite(IN1, kanan > 0);
  digitalWrite(IN2, kanan < 0);
  digitalWrite(IN3, kiri > 0);
  digitalWrite(IN4, kiri < 0);
  analogWrite(ENA, abs(kanan));
  analogWrite(ENB, abs(kiri));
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
  int ki = digitalRead(IR_KIRI);
  int ka = digitalRead(IR_KANAN);

  if (ki == HIGH && ka == LOW) {
    roda(70, 195);     // garis di kiri -> belok kiri
  } else if (ki == LOW && ka == HIGH) {
    roda(195, 70);     // garis di kanan -> belok kanan
  } else {
    roda(170, 170);    // lurus mengikuti lintasan
  }
  delay(20);
}
`,
    runHint: 'Lihat peta lintasan di kanan bawah: robot mengikuti jalur garis hitam oval secara otomatis.',
    tryIt: [
      'Amati dua titik sensor IR di hidung robot pada peta lintasan saat melewati tikungan oval.',
      'Ubah kecepatan lurus roda(170, 170) menjadi lebih cepat atau lebih pelan.',
    ],
    learn: [
      'Kontrol diferensial membelokkan robot dengan memberi kecepatan berbeda pada roda kiri dan kanan.',
      'Dua sensor IR memberi umpan balik kiri/kanan agar robot tetap berada di atas garis.',
    ],
  },
  {
    id: 'kendali-joystick',
    no: '22',
    level: 'Menengah',
    minutes: 7,
    title: 'Kendali pan-tilt joystick',
    tagline: 'Gerakkan dua servo (Pan & Tilt) dengan joystick 2-sumbu dan nyalakan LED dengan tombolnya.',
    intro:
      'Joystick analog menggabungkan dua potensiometer (sumbu X dan Y) plus satu tombol tekan aktif-LOW (SW). Kamu akan memetakan VRx dan VRy ke sudut dua motor servo.',
    parts: [
      { id: 'uno', type: 'uno', x: -102, z: -16 },
      { id: 'bb', type: 'breadboard', x: -4, z: 58 },
      { id: 'joystick', type: 'joystick', x: -102, z: 58 },
      { id: 'pan', type: 'servo', x: 102, z: -38, props: { kind: 'arm' } },
      { id: 'tilt', type: 'servo', x: 102, z: 16, props: { kind: 'disc' } },
      { id: 'led1', type: 'led', x: 96, z: 74, props: { color: 'green' } },
    ],
    wires: [
      { a: 'uno.5V', b: 'bb.TP2', note: 'Salurkan 5 V ke rel (+) breadboard.' },
      { a: 'uno.GND', b: 'bb.TN2', note: 'Salurkan GND ke rel (−) breadboard.' },
      { a: 'bb.TP4', b: 'joystick.VCC', note: 'Daya 5 V untuk joystick.' },
      { a: 'bb.TN4', b: 'joystick.GND', note: 'Ground joystick.' },
      { a: 'uno.A0', b: 'joystick.VRX', note: 'A0 membaca sumbu X joystick.' },
      { a: 'uno.A1', b: 'joystick.VRY', note: 'A1 membaca sumbu Y joystick.' },
      { a: 'uno.D2', b: 'joystick.SW', note: 'D2 membaca tombol tekan joystick (aktif LOW).' },
      { a: 'bb.TP8', b: 'pan.VCC', note: 'Daya 5 V servo Pan.' },
      { a: 'bb.TN8', b: 'pan.GND', note: 'Ground servo Pan.' },
      { a: 'uno.D9', b: 'pan.SIG', note: 'Pin D9 menggerakkan servo Pan.' },
      { a: 'bb.TP12', b: 'tilt.VCC', note: 'Daya 5 V servo Tilt.' },
      { a: 'bb.TN12', b: 'tilt.GND', note: 'Ground servo Tilt.' },
      { a: 'uno.D10', b: 'tilt.SIG', note: 'Pin D10 menggerakkan servo Tilt.' },
      { a: 'uno.D13', b: 'led1.SIG', note: 'Pin D13 menyalakan LED saat tombol joystick ditekan.' },
      { a: 'bb.TN16', b: 'led1.GND', note: 'Ground LED ke rel (−) breadboard.' },
    ],
    code: `// Kendali pan-tilt dua servo dengan joystick 2-sumbu.
#include <Servo.h>

Servo pan;
Servo tilt;
const int LED = 13;
const int SW = 2;

void setup() {
  pan.attach(9);
  tilt.attach(10);
  pinMode(SW, INPUT_PULLUP);
  pinMode(LED, OUTPUT);
  Serial.begin(9600);
}

void loop() {
  int x = analogRead(A0);
  int y = analogRead(A1);
  int sudutPan = map(x, 0, 1023, 0, 180);
  int sudutTilt = map(y, 0, 1023, 0, 180);

  pan.write(sudutPan);
  tilt.write(sudutTilt);

  bool ditekan = digitalRead(SW) == LOW;
  digitalWrite(LED, ditekan ? HIGH : LOW);

  delay(25);
}
`,
    runHint: 'Seret tuas joystick di meja 3D atau pad 2D di Inspektor — kedua servo mengikuti gerakan X dan Y.',
    tryIt: [
      'Gerakkan joystick ke kiri-kanan dan atas-bawah untuk menguji servo Pan dan Tilt secara bersamaan.',
      'Klik ganda tuas joystick atau centang tombol SW untuk menyalakan LED hijau.',
    ],
    learn: [
      'Joystick 2-sumbu berisi dua potensiometer tegak lurus untuk sumbu X dan Y.',
      'Tombol SW bersifat aktif-LOW sehingga membutuhkan INPUT_PULLUP.',
    ],
  },
  {
    id: 'penyiram-tanaman',
    no: '23',
    level: 'Menengah',
    minutes: 7,
    title: 'Penyiram pot bunga otomatis',
    tagline: 'Pantau kelembapan tanah pot bunga dan aktifkan pompa air lewat Relay secara otomatis.',
    intro:
      'Sensor kelembapan tanah membaca kadar air di pot bunga. Saat tanah mengering (< 45%), Arduino mengaktifkan Relay agar pompa air menyiram sampai tanah cukup lembap (≥ 70%).',
    parts: [
      { id: 'uno', type: 'uno', x: -108, z: -22 },
      { id: 'bb', type: 'breadboard', x: -12, z: 54 },
      { id: 'pot', type: 'soil', x: 96, z: -28, props: { moisture: 25 } },
      { id: 'relay', type: 'relay', x: -108, z: 58 },
      { id: 'pompa', type: 'pump', x: 96, z: 46 },
      { id: 'lcd', type: 'lcd', x: -10, z: -48 },
    ],
    wires: [
      { a: 'uno.5V', b: 'bb.TP2', note: 'Salurkan 5 V dari Uno ke rel (+) atas breadboard.' },
      { a: 'uno.GND', b: 'bb.TN2', note: 'Salurkan GND dari Uno ke rel (−) atas breadboard.' },
      { a: 'bb.TP4', b: 'pot.VCC', note: 'Beri daya 5 V untuk sensor kelembapan tanah.' },
      { a: 'bb.TN4', b: 'pot.GND', note: 'Ground sensor tanah ke rel (−) breadboard.' },
      { a: 'pot.AO', b: 'uno.A0', note: 'Pin A0 membaca tegangan analog kelembapan tanah.' },
      { a: 'bb.TP7', b: 'relay.VCC', note: 'Daya 5 V untuk modul Relay.' },
      { a: 'bb.TN7', b: 'relay.GND', note: 'Ground modul Relay ke rel (−) breadboard.' },
      { a: 'uno.D7', b: 'relay.IN', note: 'Pin D7 mengendalikan sakelar Relay.' },
      { a: 'bb.TP10', b: 'relay.COM', note: 'Hubungkan sumber 5 V ke terminal COM Relay.' },
      { a: 'relay.NO', b: 'pompa.P', note: 'Terminal NO Relay mengalirkan 5 V ke (+) pompa saat aktif.' },
      { a: 'bb.TN12', b: 'pompa.N', note: 'Negatif (−) pompa kembali ke rel (−) breadboard.' },
      { a: 'bb.TP15', b: 'lcd.VCC', note: 'Daya 5 V untuk layar LCD 16×2.' },
      { a: 'bb.TN15', b: 'lcd.GND', note: 'Ground layar LCD ke rel (−) breadboard.' },
      { a: 'uno.A4', b: 'lcd.SDA', note: 'Jalur data I²C LCD ke pin A4.' },
      { a: 'uno.A5', b: 'lcd.SCL', note: 'Jalur clock I²C LCD ke pin A5.' },
    ],
    code: `// Penyiram pot bunga otomatis — Sensor tanah + Relay + Pompa 5V + LCD 16x2.
#include <LiquidCrystal_I2C.h>

LiquidCrystal_I2C lcd(0x27, 16, 2);
const int SENSOR_TANAH = A0;
const int RELAY = 7;

bool menyiram = false;

void setup() {
  pinMode(RELAY, OUTPUT);
  digitalWrite(RELAY, LOW);
  lcd.init();
  lcd.backlight();
  Serial.begin(9600);
}

void loop() {
  int baca = analogRead(SENSOR_TANAH);
  int lembap = constrain(map(baca, 950, 150, 0, 100), 0, 100);

  if (!menyiram && lembap < 45) {
    menyiram = true;
    digitalWrite(RELAY, HIGH);
  } else if (menyiram && lembap >= 70) {
    menyiram = false;
    digitalWrite(RELAY, LOW);
  }

  lcd.clear();
  lcd.setCursor(0, 0);
  lcd.print("Tanah: ");
  lcd.print(lembap);
  lcd.print(" %");

  lcd.setCursor(0, 1);
  lcd.print(menyiram ? "MENYIRAM..." : "TANAH LEMBAB");

  Serial.print("Kelembapan = ");
  Serial.print(lembap);
  Serial.print("% -> ");
  Serial.println(menyiram ? "POMPA NYALA" : "POMPA MATI");

  delay(350);
}
`,
    runHint: 'Amati pot bunga saat tanah kering (25%): Relay menyala, pompa menyemprotkan air, dan tanah menjadi gelap subur.',
    tryIt: [
      'Biarkan pompa menyiram sampai kelembapan mencapai ≥ 70% — pompa otomatis berhenti.',
      'Klik pot bunga dan geser "Kelembapan awal" ke 10% untuk memicu penyiraman ulang.',
    ],
    learn: [
      'Sensor tanah resistif menghasilkan tegangan tinggi saat kering dan rendah saat basah.',
      'Histeresis (< 45% nyala, ≥ 70% mati) mencegah relay berkedip cepat di sekitar titik ambang.',
      'Pompa air membutuhkan arus besar sehingga disambung lewat kontak COM–NO pada Relay.',
    ],
  },
  {
    id: 'piano-mini',
    no: '24',
    level: 'Pemula',
    minutes: 5,
    title: 'Piano mini 3-nada',
    tagline: 'Mainkan tangga nada Do-Re-Mi dengan tiga tombol, tiga LED indikator, dan buzzer piezo.',
    intro:
      'Setiap tombol menghasilkan frekuensi nada berbeda pada buzzer (Do = 262 Hz, Re = 294 Hz, Mi = 330 Hz) sekaligus menyalakan LED warnanya masing-masing.',
    parts: [
      { id: 'uno', type: 'uno', x: -104, z: -18 },
      { id: 'bb', type: 'breadboard', x: -4, z: 54 },
      { id: 'do_btn', type: 'button', x: -104, z: 46 },
      { id: 're_btn', type: 'button', x: -104, z: 76 },
      { id: 'mi_btn', type: 'button', x: -104, z: 106 },
      { id: 'led_do', type: 'led', x: 92, z: -32, props: { color: 'red' } },
      { id: 'led_re', type: 'led', x: 92, z: -4, props: { color: 'yellow' } },
      { id: 'led_mi', type: 'led', x: 92, z: 24, props: { color: 'green' } },
      { id: 'bip', type: 'buzzer', x: 92, z: 68 },
    ],
    wires: [
      { a: 'uno.5V', b: 'bb.TP2', note: 'Salurkan 5 V ke rel (+) breadboard.' },
      { a: 'uno.GND', b: 'bb.TN2', note: 'Salurkan GND ke rel (−) breadboard.' },
      { a: 'bb.TP4', b: 'do_btn.VCC', note: 'Daya 5 V tombol nada Do.' },
      { a: 'bb.TN4', b: 'do_btn.GND', note: 'Ground tombol nada Do.' },
      { a: 'uno.D2', b: 'do_btn.OUT', note: 'Pin D2 membaca tombol Do.' },
      { a: 'bb.TP7', b: 're_btn.VCC', note: 'Daya 5 V tombol nada Re.' },
      { a: 'bb.TN7', b: 're_btn.GND', note: 'Ground tombol nada Re.' },
      { a: 'uno.D3', b: 're_btn.OUT', note: 'Pin D3 membaca tombol Re.' },
      { a: 'bb.TP10', b: 'mi_btn.VCC', note: 'Daya 5 V tombol nada Mi.' },
      { a: 'bb.TN10', b: 'mi_btn.GND', note: 'Ground tombol nada Mi.' },
      { a: 'uno.D4', b: 'mi_btn.OUT', note: 'Pin D4 membaca tombol Mi.' },
      { a: 'uno.D8', b: 'led_do.SIG', note: 'LED merah indikator nada Do.' },
      { a: 'bb.TN13', b: 'led_do.GND', note: 'Ground LED Do.' },
      { a: 'uno.D9', b: 'led_re.SIG', note: 'LED kuning indikator nada Re.' },
      { a: 'bb.TN15', b: 'led_re.GND', note: 'Ground LED Re.' },
      { a: 'uno.D10', b: 'led_mi.SIG', note: 'LED hijau indikator nada Mi.' },
      { a: 'bb.TN17', b: 'led_mi.GND', note: 'Ground LED Mi.' },
      { a: 'uno.D6', b: 'bip.SIG', note: 'Pin D6 membunyikan nada pada buzzer.' },
      { a: 'bb.TN19', b: 'bip.GND', note: 'Ground buzzer.' },
    ],
    code: `// Piano mini 3-nada (Do - Re - Mi) dengan LED indikator.
const int BTN_DO = 2, BTN_RE = 3, BTN_MI = 4;
const int LED_DO = 8, LED_RE = 9, LED_MI = 10;
const int BUZZER = 6;

void setup() {
  pinMode(BTN_DO, INPUT);
  pinMode(BTN_RE, INPUT);
  pinMode(BTN_MI, INPUT);
  pinMode(LED_DO, OUTPUT);
  pinMode(LED_RE, OUTPUT);
  pinMode(LED_MI, OUTPUT);
  Serial.begin(9600);
}

void loop() {
  bool d = digitalRead(BTN_DO) == HIGH;
  bool r = digitalRead(BTN_RE) == HIGH;
  bool m = digitalRead(BTN_MI) == HIGH;

  digitalWrite(LED_DO, d ? HIGH : LOW);
  digitalWrite(LED_RE, r ? HIGH : LOW);
  digitalWrite(LED_MI, m ? HIGH : LOW);

  if (d)      tone(BUZZER, 262);   // Do (C4)
  else if (r) tone(BUZZER, 294);   // Re (D4)
  else if (m) tone(BUZZER, 330);   // Mi (E4)
  else        noTone(BUZZER);

  delay(20);
}
`,
    runHint: 'Klik tombol di meja 3D (atau aktifkan "Kunci" di Inspektor) untuk memainkan nada Do, Re, Mi.',
    tryIt: [
      'Tekan tombol Do, Re, dan Mi bergantian untuk memainkan melodi sederhana.',
      'Ubah frekuensi menjadi 523, 587, 659 untuk nada satu oktaf lebih tinggi.',
    ],
    learn: [
      'tone(pin, frekuensi) menghasilkan gelombang kotak pada frekuensi nada musik tertentu.',
      'noTone(pin) menghentikan suara segera saat tidak ada tombol yang ditekan.',
    ],
  },
  {
    id: 'smart-greenhouse',
    no: '25',
    level: 'Lanjut',
    minutes: 12,
    title: 'Smart greenhouse IoT (ESP32)',
    tagline: 'Otomasi rumah kaca: pantau suhu, cahaya, dan kelembapan tanah di OLED + siram otomatis & kirim WiFi.',
    intro:
      'Proyek IoT lengkap berbasis ESP32: memantau suhu/kelembapan udara (DHT11), intensitas cahaya (LDR), dan kelembapan tanah pot bunga, menyalakan pompa air otomatis lewat Relay 5 V, menampilkan grafik di OLED 128×64, serta mengirim telemetri JSON ke cloud.',
    parts: [
      { id: 'esp32', type: 'esp32', x: -112, z: -48 },
      { id: 'bb', type: 'breadboard', x: -10, z: 46 },
      { id: 'dht', type: 'dht', x: -112, z: 18, props: { temp: 30, hum: 62 } },
      { id: 'ldr', type: 'ldr', x: -112, z: 58 },
      { id: 'pot', type: 'soil', x: 102, z: -34, props: { moisture: 28 } },
      { id: 'relay', type: 'relay', x: -108, z: 102 },
      { id: 'pompa', type: 'pump', x: 102, z: 48 },
      { id: 'oled', type: 'oled', x: -10, z: -48 },
    ],
    wires: [
      { a: 'esp32.3V3', b: 'bb.TP1', note: 'Salurkan 3,3 V ke rel (+) atas breadboard untuk sensor & OLED.' },
      { a: 'esp32.VIN', b: 'bb.BP1', note: 'Salurkan 5 V (VIN) ke rel (+) bawah breadboard untuk Relay & Pompa.' },
      { a: 'esp32.GND', b: 'bb.TN1', note: 'Salurkan GND ESP32 ke rel (−) atas breadboard.' },
      { a: 'bb.TN18', b: 'bb.BN18', note: 'Satukan rel ground (−) atas dan bawah breadboard.' },
      { a: 'bb.TP3', b: 'dht.VCC', note: 'Daya 3,3 V untuk sensor DHT11.' },
      { a: 'bb.TN3', b: 'dht.GND', note: 'Ground DHT11.' },
      { a: 'esp32.D4', b: 'dht.DATA', note: 'Pin D4 membaca data suhu & kelembapan DHT11.' },
      { a: 'bb.TP6', b: 'ldr.VCC', note: 'Daya 3,3 V untuk sensor cahaya LDR.' },
      { a: 'bb.TN6', b: 'ldr.GND', note: 'Ground LDR.' },
      { a: 'esp32.D34', b: 'ldr.AO', note: 'Pin D34 membaca intensitas cahaya analog.' },
      { a: 'bb.TP9', b: 'pot.VCC', note: 'Daya 3,3 V untuk sensor kelembapan tanah.' },
      { a: 'bb.TN9', b: 'pot.GND', note: 'Ground sensor tanah.' },
      { a: 'esp32.D35', b: 'pot.AO', note: 'Pin D35 membaca kelembapan tanah 12-bit.' },
      { a: 'bb.TP13', b: 'oled.VCC', note: 'Daya 3,3 V untuk layar OLED 128×64.' },
      { a: 'bb.TN13', b: 'oled.GND', note: 'Ground layar OLED.' },
      { a: 'esp32.D21', b: 'oled.SDA', note: 'Jalur data I²C OLED ke D21.' },
      { a: 'esp32.D22', b: 'oled.SCL', note: 'Jalur clock I²C OLED ke D22.' },
      { a: 'bb.BP5', b: 'relay.VCC', note: 'Daya 5 V untuk koil modul Relay.' },
      { a: 'bb.BN5', b: 'relay.GND', note: 'Ground modul Relay.' },
      { a: 'esp32.D18', b: 'relay.IN', note: 'Pin D18 mengendalikan Relay.' },
      { a: 'bb.BP9', b: 'relay.COM', note: 'Sumber 5 V masuk ke terminal COM Relay.' },
      { a: 'relay.NO', b: 'pompa.P', note: 'Terminal NO mengalirkan 5 V ke (+) pompa saat menyiram.' },
      { a: 'bb.BN12', b: 'pompa.N', note: 'Negatif (−) pompa ke rel (−) bawah.' },
    ],
    code: `// Smart Greenhouse IoT — ESP32 + OLED + DHT11 + LDR + Soil + Relay + Pump + WiFi.
#include <WiFi.h>
#include <HTTPClient.h>
#include <Wire.h>
#include <Adafruit_SSD1306.h>
#include <DHT.h>

const char* SSID = "Greenhouse-WiFi";
const char* PASS = "kebun-2026";

Adafruit_SSD1306 display(128, 64, &Wire, -1);
DHT dht(4, DHT11);

const int LDR_PIN = 34;
const int SOIL_PIN = 35;
const int RELAY_PIN = 18;
bool menyiram = false;

void setup() {
  pinMode(RELAY_PIN, OUTPUT);
  digitalWrite(RELAY_PIN, LOW);
  Serial.begin(115200);
  dht.begin();
  display.begin(SSD1306_SWITCHCAPVCC, 0x3C);
  display.setTextColor(WHITE);
  display.clearDisplay();
  display.setCursor(0, 0);
  display.println("Hubung WiFi...");
  display.display();

  WiFi.mode(WIFI_STA);
  WiFi.begin(SSID, PASS);
  while (WiFi.status() != WL_CONNECTED) delay(200);
}

void loop() {
  float suhu = dht.readTemperature();
  int cahaya = map(analogRead(LDR_PIN), 0, 4095, 0, 100);
  int tanah = constrain(map(analogRead(SOIL_PIN), 3767, 491, 0, 100), 0, 100);

  if (!menyiram && tanah < 45) {
    menyiram = true;
    digitalWrite(RELAY_PIN, HIGH);
  } else if (menyiram && tanah >= 70) {
    menyiram = false;
    digitalWrite(RELAY_PIN, LOW);
  }

  display.clearDisplay();
  display.setCursor(0, 0);
  display.println("SMART GREENHOUSE");
  display.drawLine(0, 10, 127, 10, WHITE);
  display.setCursor(0, 14);
  display.print("Suhu : ");
  display.print(suhu, 1);
  display.println(" C");
  display.setCursor(0, 24);
  display.print("Cahaya: ");
  display.print(cahaya);
  display.println("%");
  display.setCursor(0, 34);
  display.print("Tanah: ");
  display.print(tanah);
  display.print("% ");
  display.println(menyiram ? "SIRAM" : "OK");
  display.drawRect(0, 48, 124, 12, WHITE);
  display.fillRect(2, 50, map(tanah, 0, 100, 0, 120), 8, WHITE);
  display.display();

  if (WiFi.status() == WL_CONNECTED) {
    HTTPClient http;
    http.begin("https://iot.labrobotika.id/api/greenhouse");
    String payload = "{\\"suhu\\":" + String(suhu, 1) + ",\\"tanah\\":" + String(tanah) + ",\\"cahaya\\":" + String(cahaya) + "}";
    int kode = http.POST(payload);
    Serial.print("POST ");
    Serial.print(kode);
    Serial.print(" -> ");
    Serial.println(payload);
    http.end();
  }
  delay(800);
}
`,
    runHint: 'Pantau OLED & pot bunga: saat tanah kering (< 45%), pompa menyiram otomatis dan data terkirim lewat WiFi.',
    tryIt: [
      'Geser penggeser Lampu ruang di bilah atas untuk melihat nilai Cahaya berubah di OLED.',
      'Klik ESP32 untuk memantau payload JSON terbaru dan jumlah kiriman HTTP.',
    ],
    learn: [
      'Rel daya terpisah di breadboard (3,3 V di atas, 5 V di bawah) menjaga sensor aman sambil memberi 5 V ke Relay/Pompa.',
      'Menggabungkan kontrol lokal (histeresis penyiraman) dan telemetri cloud adalah pola arsitektur IoT nyata.',
    ],
  },
  {
    id: 'robot-remote-serial',
    no: '26',
    level: 'Menengah',
    minutes: 8,
    title: 'Robot kendali Serial Monitor',
    tagline: 'Kemudikan robot beroda dua di peta lintasan lewat perintah W/A/S/D di Serial Monitor.',
    intro:
      'Gunakan tab Serial sebagai remote control robot: kirim huruf w (maju), s (mundur), a (belok kiri), d (belok kanan), x (berhenti), atau b untuk membunyikan klakson.',
    parts: [
      { id: 'uno', type: 'uno', x: -104, z: -18 },
      { id: 'driver', type: 'l298n', x: -4, z: -18, rot: -90 },
      { id: 'kanan', type: 'motor', x: 100, z: -58, rot: 180 },
      { id: 'kiri', type: 'motor', x: 100, z: 42, rot: 180, props: { flip: true } },
      { id: 'baterai', type: 'battery', x: -36, z: 94, rot: -90 },
      { id: 'bip', type: 'buzzer', x: -108, z: 62 },
    ],
    wires: [
      { a: 'baterai.P', b: 'driver.VS', note: 'Baterai 6 V memberi tenaga ke terminal daya L298N.' },
      { a: 'baterai.N', b: 'driver.GND', note: 'Negatif baterai ke GND driver.' },
      { a: 'uno.GND', b: 'driver.GND', note: 'Satukan GND Arduino dan driver.' },
      { a: 'uno.D9', b: 'driver.ENA', note: 'ENA mengatur laju motor kanan.' },
      { a: 'uno.D7', b: 'driver.IN1', note: 'Arah motor kanan.' },
      { a: 'uno.D6', b: 'driver.IN2', note: 'Arah motor kanan.' },
      { a: 'uno.D5', b: 'driver.IN3', note: 'Arah motor kiri.' },
      { a: 'uno.D4', b: 'driver.IN4', note: 'Arah motor kiri.' },
      { a: 'uno.D10', b: 'driver.ENB', note: 'ENB mengatur laju motor kiri.' },
      { a: 'driver.OUT1', b: 'kanan.A', note: 'Keluaran A driver ke motor kanan.' },
      { a: 'driver.OUT2', b: 'kanan.B', note: 'Keluaran A driver ke motor kanan.' },
      { a: 'driver.OUT3', b: 'kiri.A', note: 'Keluaran B driver ke motor kiri.' },
      { a: 'driver.OUT4', b: 'kiri.B', note: 'Keluaran B driver ke motor kiri.' },
      { a: 'uno.D11', b: 'bip.SIG', note: 'Pin D11 membunyikan klakson.' },
      { a: 'uno.GND2', b: 'bip.GND', note: 'Ground klakson.' },
    ],
    code: `// Robot kendali Serial Monitor — kirim w/a/s/d/x/b.
const int ENA = 9, IN1 = 7, IN2 = 6;
const int ENB = 10, IN3 = 5, IN4 = 4;
const int KLAKSON = 11;

void roda(int kiri, int kanan) {
  digitalWrite(IN1, kanan > 0);
  digitalWrite(IN2, kanan < 0);
  digitalWrite(IN3, kiri > 0);
  digitalWrite(IN4, kiri < 0);
  analogWrite(ENA, abs(kanan));
  analogWrite(ENB, abs(kiri));
}

void setup() {
  pinMode(IN1, OUTPUT);
  pinMode(IN2, OUTPUT);
  pinMode(IN3, OUTPUT);
  pinMode(IN4, OUTPUT);
  Serial.begin(9600);
  Serial.println("Siap! Ketik w (maju), s (mundur), a (kiri), d (kanan), x (stop), b (klakson)");
}

void loop() {
  if (Serial.available() > 0) {
    char cmd = Serial.read();
    if (cmd == 'w' || cmd == 'W') {
      roda(200, 200);
      Serial.println("Maju");
    } else if (cmd == 's' || cmd == 'S') {
      roda(-200, -200);
      Serial.println("Mundur");
    } else if (cmd == 'a' || cmd == 'A') {
      roda(-170, 170);
      Serial.println("Belok kiri");
    } else if (cmd == 'd' || cmd == 'D') {
      roda(170, -170);
      Serial.println("Belok kanan");
    } else if (cmd == 'x' || cmd == 'X') {
      roda(0, 0);
      Serial.println("Berhenti");
    } else if (cmd == 'b' || cmd == 'B') {
      tone(KLAKSON, 880, 180);
      Serial.println("Tin!");
    }
  }
  delay(20);
}
`,
    runHint: 'Buka tab Serial lalu ketik w, a, s, d, x, atau b dan tekan Enter untuk mengendalikan robot.',
    tryIt: [
      'Kirim "w" di Serial Monitor, lihat robot bergerak di peta lintasan, lalu kirim "d" untuk berbelok.',
      'Kirim "b" untuk membunyikan klakson robot.',
    ],
    learn: [
      'Serial.available() memeriksa apakah ada karakter baru yang dikirim dari komputer.',
      'Serial.read() mengambil satu karakter perintah untuk diterjemahkan menjadi aksi motor.',
    ],
  },
  {
    id: 'tempat-sampah-pintar',
    no: '27',
    level: 'Pemula',
    minutes: 6,
    title: 'Tempat sampah otomatis',
    tagline: 'Tutup terbuka otomatis lewat servo saat sensor ultrasonik mendeteksi tangan mendekat.',
    intro:
      'Sensor ultrasonik terus memantau jarak di depan tempat sampah. Saat tangan mendekat (< 25 cm), servo mengangkat tutup ke 110°, LED hijau menyala, dan buzzer berbunyi singkat.',
    parts: [
      { id: 'uno', type: 'uno', x: -104, z: -18 },
      { id: 'bb', type: 'breadboard', x: -4, z: 52 },
      { id: 'sonar', type: 'ultrasonic', x: 96, z: -24, rot: 90, props: { distance: 45 } },
      { id: 'tutup', type: 'servo', x: 98, z: 42, props: { kind: 'arm' } },
      { id: 'led1', type: 'led', x: -104, z: 52, props: { color: 'green' } },
      { id: 'bip', type: 'buzzer', x: -104, z: 84 },
    ],
    wires: [
      { a: 'uno.5V', b: 'bb.TP2', note: 'Salurkan 5 V ke rel (+) breadboard.' },
      { a: 'uno.GND', b: 'bb.TN2', note: 'Salurkan GND ke rel (−) breadboard.' },
      { a: 'bb.TP4', b: 'sonar.VCC', note: 'Daya 5 V untuk sensor ultrasonik.' },
      { a: 'bb.TN4', b: 'sonar.GND', note: 'Ground sensor ultrasonik.' },
      { a: 'uno.D9', b: 'sonar.TRIG', note: 'Pin D9 mengirim pulsa pemicu.' },
      { a: 'uno.D10', b: 'sonar.ECHO', note: 'Pin D10 membaca gema pantulan.' },
      { a: 'bb.TP8', b: 'tutup.VCC', note: 'Daya 5 V untuk servo tutup.' },
      { a: 'bb.TN8', b: 'tutup.GND', note: 'Ground servo tutup.' },
      { a: 'uno.D6', b: 'tutup.SIG', note: 'Pin D6 menggerakkan sudut servo tutup.' },
      { a: 'uno.D12', b: 'led1.SIG', note: 'Pin D12 menyalakan LED hijau saat terbuka.' },
      { a: 'bb.TN12', b: 'led1.GND', note: 'Ground LED hijau.' },
      { a: 'uno.D8', b: 'bip.SIG', note: 'Pin D8 membunyikan bip saat tutup terbuka.' },
      { a: 'bb.TN15', b: 'bip.GND', note: 'Ground buzzer.' },
    ],
    code: `// Tempat sampah otomatis — HC-SR04 + Servo + LED + Buzzer.
#include <Servo.h>

const int TRIG = 9, ECHO = 10;
const int LED = 12, BUZZER = 8;
Servo tutup;
bool terbuka = false;

${UKUR_JARAK}

void setup() {
  pinMode(TRIG, OUTPUT);
  pinMode(ECHO, INPUT);
  pinMode(LED, OUTPUT);
  tutup.attach(6);
  tutup.write(10);      // posisi tertutup
  Serial.begin(9600);
}

void loop() {
  long jarak = ukurJarak();
  if (jarak > 0 && jarak < 25) {
    if (!terbuka) {
      terbuka = true;
      digitalWrite(LED, HIGH);
      tone(BUZZER, 1200, 70);
      tutup.write(110);   // buka tutup
      Serial.println("Tangan terdeteksi -> tutup dibuka");
    }
    delay(1500);
  } else {
    if (terbuka) {
      terbuka = false;
      digitalWrite(LED, LOW);
      tutup.write(10);    // tutup kembali
      Serial.println("Tutup ditutup kembali");
    }
    delay(120);
  }
}
`,
    runHint: 'Klik sensor ultrasonik dan geser jarak benda < 25 cm untuk membuka tutup servo.',
    tryIt: [
      'Turunkan jarak ke 15 cm — servo membuka ke 110°, LED hijau menyala, lalu kembali menutup saat benda dijauhkan.',
      'Ubah jeda delay(1500) jika ingin tutup terbuka lebih lama.',
    ],
    learn: [
      'Menyimpan status terbuka (bool) mencegah bunyi bip berulang-ulang selama tangan masih di depan sensor.',
      'Kombinasi sensor jarak dan servo adalah dasar mekanisme otomatis tanpa sentuhan.',
    ],
  },
  {
    id: 'radar-sonar-oled',
    no: '28',
    level: 'Lanjut',
    minutes: 9,
    title: 'Radar sonar 180° di OLED',
    tagline: 'Servo menyapu 15°–165° sambil menggambar garis sapuan & titik objek pada layar OLED.',
    intro:
      'Menggabungkan aktuator servo, sensor jarak ultrasonik HC-SR04, dan layar grafis OLED 128×64 pada ESP32 untuk membuat tampilan radar mini real-time.',
    parts: [
      { id: 'esp32', type: 'esp32', x: -104, z: -20 },
      { id: 'bb', type: 'breadboard', x: -6, z: 54 },
      { id: 'radar', type: 'servo', x: 94, z: -34, props: { kind: 'arm' } },
      { id: 'sonar', type: 'ultrasonic', x: -104, z: 62, rot: -90, props: { distance: 45 } },
      { id: 'oled', type: 'oled', x: 96, z: 22 },
      { id: 'bip', type: 'buzzer', x: 96, z: 76 },
    ],
    wires: [
      { a: 'esp32.VIN', b: 'bb.TP1', note: 'Salurkan 5 V (VIN) ke rel (+) atas breadboard untuk servo dan HC-SR04.' },
      { a: 'esp32.GND', b: 'bb.TN1', note: 'Salurkan GND ESP32 ke rel (−) breadboard.' },
      { a: 'bb.TP4', b: 'radar.VCC', note: 'Daya 5 V untuk servo pemindai radar.' },
      { a: 'bb.TN4', b: 'radar.GND', note: 'Ground servo ke rel (−).' },
      { a: 'esp32.D13', b: 'radar.SIG', note: 'Pin D13 menggerakkan sudut sapuan servo.' },
      { a: 'bb.TP8', b: 'sonar.VCC', note: 'HC-SR04 membutuhkan suplai 5 V.' },
      { a: 'bb.TN8', b: 'sonar.GND', note: 'Ground HC-SR04 ke rel (−).' },
      { a: 'esp32.D18', b: 'sonar.TRIG', note: 'Pin D18 mengirim pulsa pemicu ultrasonik.' },
      { a: 'esp32.D19', b: 'sonar.ECHO', note: 'Pin D19 membaca gema pantulan.' },
      { a: 'esp32.3V3', b: 'oled.VCC', note: 'Layar OLED bekerja aman di 3,3 V.' },
      { a: 'bb.TN12', b: 'oled.GND', note: 'Ground layar OLED.' },
      { a: 'esp32.D21', b: 'oled.SDA', note: 'Data I²C OLED ke pin D21 (SDA).' },
      { a: 'esp32.D22', b: 'oled.SCL', note: 'Clock I²C OLED ke pin D22 (SCL).' },
      { a: 'esp32.D5', b: 'bip.SIG', note: 'Pin D5 membunyikan bip saat objek terlalu dekat (< 25 cm).' },
      { a: 'bb.TN16', b: 'bip.GND', note: 'Ground buzzer.' },
    ],
    code: `// Radar sonar 180° di OLED — ESP32 + Servo + HC-SR04 + SSD1306 + Buzzer.
#include <Wire.h>
#include <Adafruit_SSD1306.h>
#include <Servo.h>

const int TRIG = 18;
const int ECHO = 19;
const int SERVO_PIN = 13;
const int BUZZER = 5;

Adafruit_SSD1306 display(128, 64, &Wire, -1);
Servo radar;

int sudut = 15;
int arah = 5;

${UKUR_JARAK}

void gambarRadar(int deg, long jarak) {
  display.clearDisplay();
  display.setTextSize(1);
  display.setTextColor(WHITE);
  display.setCursor(0, 0);
  display.print("RADAR ");
  display.print(deg);
  display.print("deg ");
  display.print(jarak);
  display.print("cm");

  // Busur jarak & garis dasar radar
  display.drawLine(14, 62, 114, 62, WHITE);
  display.drawCircle(64, 62, 24, WHITE);
  display.drawCircle(64, 62, 46, WHITE);

  // Garis sapuan sudut aktif
  float rad = deg * DEG_TO_RAD;
  int sx = 64 + cos(rad) * 46;
  int sy = 62 - sin(rad) * 46;
  display.drawLine(64, 62, sx, sy, WHITE);

  // Titik objek jika terdeteksi <= 100 cm
  if (jarak > 0 && jarak <= 100) {
    float r = map(jarak, 2, 100, 6, 46);
    int ox = 64 + cos(rad) * r;
    int oy = 62 - sin(rad) * r;
    display.fillCircle(ox, oy, 3, WHITE);
  }
  display.display();
}

void setup() {
  pinMode(TRIG, OUTPUT);
  pinMode(ECHO, INPUT);
  pinMode(BUZZER, OUTPUT);
  radar.attach(SERVO_PIN);
  display.begin(SSD1306_SWITCHCAPVCC, 0x3C);
  Serial.begin(115200);
}

void loop() {
  radar.write(sudut);
  long jarak = ukurJarak();
  gambarRadar(sudut, jarak);

  if (jarak > 0 && jarak < 25) {
    tone(BUZZER, 1200, 60);
  }
  Serial.print("Sudut: ");
  Serial.print(sudut);
  Serial.print(" | Jarak: ");
  Serial.println(jarak);

  sudut += arah;
  if (sudut >= 165 || sudut <= 15) {
    arah = -arah;
  }
  delay(80);
}
`,
    runHint: 'Lihat lengan servo menyapu & layar OLED menggambar radar. Geser balok kayu di depan HC-SR04 < 25 cm untuk membunyikan alarm!',
    tryIt: [
      'Seret balok kayu di depan HC-SR04 ke jarak 18 cm — titik objek muncul lebih dekat ke pusat radar dan buzzer berbunyi.',
      'Ubah langkah sudut arah = 5 menjadi 10 agar sapuan radar dua kali lebih cepat.',
    ],
    learn: [
      'Trigonometri dasar (cos dan sin) mengubah koordinat polar (sudut, jarak) menjadi piksel (x, y) di layar OLED.',
      'Servo menyapu sudut secara bertahap tanpa delay panjang agar tampilan radar tetap halus.',
    ],
  },
  {
    id: 'game-pong-oled',
    no: '29',
    level: 'Menengah',
    minutes: 8,
    title: 'Game mini Pong di OLED',
    tagline: 'Kendalikan pemukul dengan Joystick melawan AI di layar OLED 128×64 lengkap dengan suara buzzer.',
    intro:
      'Layar OLED tidak hanya untuk menampilkan teks sensor — dengan fungsi gambar piksel dan kotak, kamu bisa membuat game arcade klasik Pong lengkap dengan skor dan efek suara.',
    parts: [
      { id: 'uno', type: 'uno', x: -104, z: -18 },
      { id: 'bb', type: 'breadboard', x: -4, z: 54 },
      { id: 'joystick', type: 'joystick', x: -104, z: 62 },
      { id: 'oled', type: 'oled', x: 96, z: -16 },
      { id: 'bip', type: 'buzzer', x: 96, z: 54 },
    ],
    wires: [
      { a: 'uno.5V', b: 'bb.TP1', note: 'Salurkan 5 V ke rel (+) breadboard.' },
      { a: 'uno.GND', b: 'bb.TN1', note: 'Salurkan GND ke rel (−) breadboard.' },
      { a: 'bb.TP4', b: 'joystick.VCC', note: 'Daya 5 V untuk modul Joystick.' },
      { a: 'bb.TN4', b: 'joystick.GND', note: 'Ground Joystick ke rel (−).' },
      { a: 'uno.A0', b: 'joystick.VRY', note: 'Sumbu Y Joystick menggerakkan pemukul naik-turun.' },
      { a: 'uno.D2', b: 'joystick.SW', note: 'Tombol tekan Joystick (SW) mereset skor game.' },
      { a: 'bb.TP9', b: 'oled.VCC', note: 'Daya 5 V untuk layar OLED.' },
      { a: 'bb.TN9', b: 'oled.GND', note: 'Ground layar OLED.' },
      { a: 'uno.A4', b: 'oled.SDA', note: 'Jalur data I²C OLED ke pin A4 (SDA).' },
      { a: 'uno.A5', b: 'oled.SCL', note: 'Jalur clock I²C OLED ke pin A5 (SCL).' },
      { a: 'uno.D8', b: 'bip.SIG', note: 'Pin D8 membunyikan efek suara pantulan bola.' },
      { a: 'bb.TN14', b: 'bip.GND', note: 'Ground buzzer.' },
    ],
    code: `// Game mini Pong di OLED — Uno + Joystick + SSD1306 + Buzzer.
#include <Wire.h>
#include <Adafruit_SSD1306.h>

const int JOY_Y = A0;
const int JOY_SW = 2;
const int BUZZER = 8;

Adafruit_SSD1306 display(128, 64, &Wire, -1);

float bx = 64, by = 34;
float vx = 3.2, vy = 2.1;
int aiY = 26;
int skorPemain = 0;
int skorAi = 0;

void setup() {
  pinMode(JOY_SW, INPUT_PULLUP);
  pinMode(BUZZER, OUTPUT);
  display.begin(SSD1306_SWITCHCAPVCC, 0x3C);
  Serial.begin(9600);
}

void loop() {
  if (digitalRead(JOY_SW) == LOW) {
    skorPemain = 0;
    skorAi = 0;
    bx = 64;
    by = 34;
    tone(BUZZER, 660, 80);
  }

  int pY = map(analogRead(JOY_Y), 0, 1023, 46, 12);
  if (aiY + 8 < by) aiY += 2;
  else if (aiY + 8 > by) aiY -= 2;
  aiY = constrain(aiY, 12, 46);

  bx += vx;
  by += vy;
  if (by <= 12 || by >= 61) {
    vy = -vy;
    tone(BUZZER, 520, 25);
  }

  if (bx <= 9 && by >= pY && by <= pY + 16 && vx < 0) {
    vx = -vx;
    tone(BUZZER, 880, 35);
  } else if (bx >= 119 && by >= aiY && by <= aiY + 16 && vx > 0) {
    vx = -vx;
    tone(BUZZER, 740, 35);
  }

  if (bx < 2) {
    skorAi++;
    bx = 64;
    by = 34;
    vx = 3.2;
    tone(BUZZER, 260, 120);
  } else if (bx > 125) {
    skorPemain++;
    bx = 64;
    by = 34;
    vx = -3.2;
    tone(BUZZER, 1100, 120);
  }

  display.clearDisplay();
  display.setTextSize(1);
  display.setTextColor(WHITE);
  display.setCursor(26, 1);
  display.print(skorPemain);
  display.setCursor(62, 1);
  display.print(":");
  display.setCursor(96, 1);
  display.print(skorAi);
  display.drawLine(0, 10, 127, 10, WHITE);
  for (int y = 12; y < 64; y += 6) display.drawLine(64, y, 64, y + 2, WHITE);

  display.fillRect(4, pY, 3, 16, WHITE);
  display.fillRect(121, aiY, 3, 16, WHITE);
  display.fillCircle(bx, by, 2, WHITE);
  display.display();

  delay(35);
}
`,
    runHint: 'Seret tuas Joystick naik-turun di meja 3D (atau pad di Inspektor) untuk menggerakkan pemukul kiri!',
    tryIt: [
      'Gerakkan Joystick ke atas dan bawah untuk memantulkan bola di layar OLED.',
      'Tekan tombol Joystick (SW) untuk mereset skor kembali ke 0 : 0.',
    ],
    learn: [
      'Loop game sederhana bekerja dengan pola: baca input → perbarui posisi & pantulan → gambar ulang seluruh frame.',
      'INPUT_PULLUP pada pin SW membuat tombol terbaca LOW saat ditekan.',
    ],
  },
  {
    id: 'penghitung-pengunjung',
    no: '30',
    level: 'Menengah',
    minutes: 6,
    title: 'Penghitung pengunjung & hemat energi',
    tagline: 'Hitung jumlah orang masuk-keluar ruangan di 7-Segment dan nyalakan Relay lampu hanya saat ada orang.',
    intro:
      'Sistem otomasi gedung cerdas menghitung jumlah pengunjung lewat dua tombol sensor pintu (masuk & keluar). Selama jumlah > 0, Relay menyalakan lampu ruangan; saat ruangan kosong (0), lampu otomatis dipadamkan.',
    parts: [
      { id: 'uno', type: 'uno', x: -104, z: -20 },
      { id: 'bb', type: 'breadboard', x: -4, z: 54 },
      { id: 'masuk', type: 'button', x: -104, z: 46 },
      { id: 'keluar', type: 'button', x: -104, z: 82 },
      { id: 'disp', type: 'seg7', x: 96, z: -22 },
      { id: 'relay', type: 'relay', x: 96, z: 32 },
      { id: 'lampu', type: 'led', x: 96, z: 82, props: { color: 'yellow' } },
    ],
    wires: [
      { a: 'uno.5V', b: 'bb.TP1', note: 'Salurkan 5 V ke rel (+) breadboard.' },
      { a: 'uno.GND', b: 'bb.TN1', note: 'Salurkan GND ke rel (−) breadboard.' },
      { a: 'bb.TP4', b: 'masuk.VCC', note: 'Daya 5 V tombol sensor masuk.' },
      { a: 'bb.TN4', b: 'masuk.GND', note: 'Ground tombol sensor masuk.' },
      { a: 'uno.D2', b: 'masuk.OUT', note: 'Pin D2 mendeteksi pengunjung masuk.' },
      { a: 'bb.TP7', b: 'keluar.VCC', note: 'Daya 5 V tombol sensor keluar.' },
      { a: 'bb.TN7', b: 'keluar.GND', note: 'Ground tombol sensor keluar.' },
      { a: 'uno.D3', b: 'keluar.OUT', note: 'Pin D3 mendeteksi pengunjung keluar.' },
      { a: 'bb.TP11', b: 'disp.VCC', note: 'Daya 5 V modul 7-Segment.' },
      { a: 'bb.TN11', b: 'disp.GND', note: 'Ground modul 7-Segment.' },
      { a: 'uno.D4', b: 'disp.CLK', note: 'Pin clock (CLK) TM1637 ke D4.' },
      { a: 'uno.D5', b: 'disp.DIO', note: 'Pin data (DIO) TM1637 ke D5.' },
      { a: 'bb.TP15', b: 'relay.VCC', note: 'Daya 5 V modul Relay.' },
      { a: 'bb.TN15', b: 'relay.GND', note: 'Ground modul Relay.' },
      { a: 'uno.D7', b: 'relay.IN', note: 'Pin D7 mengaktifkan Relay saat ruangan terisi.' },
      { a: 'bb.TP17', b: 'relay.COM', note: 'Suplai 5 V masuk ke kontak COM Relay.' },
      { a: 'relay.NO', b: 'lampu.SIG', note: 'Kontak NO menyalurkan daya ke LED lampu saat Relay aktif.' },
      { a: 'bb.TN19', b: 'lampu.GND', note: 'Ground LED lampu ruangan.' },
    ],
    code: `// Penghitung pengunjung & hemat energi — Uno + 2 Tombol + TM1637 + Relay + LED.
#include <TM1637Display.h>

const int BTN_MASUK = 2;
const int BTN_KELUAR = 3;
const int CLK = 4;
const int DIO = 5;
const int RELAY = 7;

TM1637Display display(CLK, DIO);

int jumlah = 0;
int prevMasuk = LOW;
int prevKeluar = LOW;

void perbaruiRuangan() {
  display.showNumberDec(jumlah, false);
  digitalWrite(RELAY, jumlah > 0 ? HIGH : LOW);
  Serial.print("Jumlah orang: ");
  Serial.print(jumlah);
  Serial.println(jumlah > 0 ? " | Lampu: NYALA" : " | Lampu: PADAM (hemat energi)");
}

void setup() {
  pinMode(BTN_MASUK, INPUT);
  pinMode(BTN_KELUAR, INPUT);
  pinMode(RELAY, OUTPUT);
  display.setBrightness(7);
  Serial.begin(9600);
  perbaruiRuangan();
}

void loop() {
  int m = digitalRead(BTN_MASUK);
  int k = digitalRead(BTN_KELUAR);

  if (m == HIGH && prevMasuk == LOW) {
    if (jumlah < 9999) jumlah++;
    perbaruiRuangan();
  }
  if (k == HIGH && prevKeluar == LOW) {
    if (jumlah > 0) jumlah--;
    perbaruiRuangan();
  }

  prevMasuk = m;
  prevKeluar = k;
  delay(40);
}
`,
    runHint: 'Tekan tombol Masuk untuk menambah jumlah pengunjung (Relay & lampu menyala), lalu tekan Keluar hingga 0 untuk memadamkan lampu!',
    tryIt: [
      'Tekan tombol Masuk 3 kali — 7-Segment menampilkan angka 3 dan lampu kuning menyala lewat Relay.',
      'Tekan tombol Keluar 3 kali hingga angka 0 — Relay dan lampu otomatis padam.',
    ],
    learn: [
      'Deteksi tepi naik (rising edge: HIGH sekarang, LOW sebelumnya) memastikan 1 klik hanya dihitung 1 orang.',
      'Menjaga batas bawah (jumlah > 0) mencegah penghitung turun menjadi angka negatif.',
    ],
  },
  {
    id: 'bebas',
    no: '∞',
    level: 'Bebas',
    minutes: 0,
    title: 'Eksperimen bebas',
    tagline: 'Kanvas kosong. Komponen apa pun, kabel dan kodemu sendiri.',
    intro:
      'Tidak ada panduan di sini. Ambil komponen dari rak di kiri, sambungkan pin ke pin, tulis sketsa di tab Kode, lalu tekan Jalankan.',
    parts: [{ id: 'uno', type: 'uno', x: -42, z: 0 }],
    wires: [],
    code: `// Meja bebas — tulis sketsamu sendiri.
void setup() {
  pinMode(LED_BUILTIN, OUTPUT);
  Serial.begin(9600);
  Serial.println("Halo dari Arduino!");
}

void loop() {
  digitalWrite(LED_BUILTIN, HIGH);   // LED "L" di papan
  delay(250);
  digitalWrite(LED_BUILTIN, LOW);
  delay(250);
}
`,
    runHint: 'Sketsa berjalan. Ketik sesuatu di kotak Serial untuk mengirim data ke Arduino.',
    tryIt: [
      'Klik komponen di rak untuk menaruhnya di meja, lalu seret ke posisi yang kamu mau.',
      'Klik sebuah pin, lalu pin lain, untuk memasang kabel jumper.',
      'Klik kabel lalu tekan Delete untuk melepasnya.',
    ],
    learn: [],
  },
];

/** semua misi terpandu (01–49) lalu mode bebas di urutan terakhir */
export const MISSIONS: Mission[] = (() => {
  const free = BASE_MISSIONS.filter((m) => m.level === 'Bebas');
  const guided = BASE_MISSIONS.filter((m) => m.level !== 'Bebas');
  return [...guided, ...EXTRA_MISSIONS, ...MISSIONS_C, ...MISSIONS_IOT, ...MISSIONS_ESP2, ...MISSIONS_P3, ...MISSIONS_LISTRIK, ...MISSIONS_FISIKA, ...MISSIONS_SD, ...MISSIONS_P5, ...free];
})();

export const missionById = (id: string): Mission => MISSIONS.find((m) => m.id === id) ?? MISSIONS[0];

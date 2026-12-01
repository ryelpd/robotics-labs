// Misi 57–64: Lab Listrik — komponen dasar, Hukum Ohm, seri-paralel, pembagi tegangan, kapasitor, dioda.
import type { Mission } from './missions';

export const MISSIONS_LISTRIK: Mission[] = [
  {
    id: 'led-dan-resistor',
    no: '57',
    level: 'Pemula',
    minutes: 8,
    title: 'LED butuh resistor',
    tagline: 'Rakit LED dengan resistor pembatas arus, lalu ukur arusnya dengan multimeter.',
    intro:
      'LED tidak boleh langsung disambung ke pin 5 V: arusnya bisa melebihi 100 mA dan LED putus. Resistor seri membatasi arus. Dengan Hukum Ohm, arusnya I = (5 V − 1,9 V) / 220 Ω ≈ 14 mA — aman untuk LED. Multimeter dipasang SERI di mode mA untuk membuktikannya.',
    parts: [
      { id: 'uno', type: 'uno', x: -70, z: 0 },
      { id: 'meter', type: 'multimeter', x: 40, z: -40, props: { mode: 'A' } },
      { id: 'r1', type: 'resistor', x: 70, z: 40, props: { ohm: 220 } },
      { id: 'led1', type: 'ledbare', x: 120, z: 40, props: { color: 'red' } },
    ],
    wires: [
      { a: 'uno.D9', b: 'meter.A', note: 'Pin D9 ke lubang mA multimeter (kabel merah) — arus masuk ke multimeter.' },
      { a: 'meter.COM', b: 'r1.A', note: 'Dari COM multimeter ke resistor: multimeter kini terpasang seri.' },
      { a: 'r1.B', b: 'led1.A', note: 'Resistor ke kaki panjang LED (anoda +).' },
      { a: 'led1.K', b: 'uno.GND', note: 'Kaki pendek LED (katoda −) ke GND.' },
    ],
    code: `// LED butuh resistor — arus dibatasi oleh resistor seri.
// Hukum Ohm: I = (V sumber − V LED) / R = (5 − 1,9) / 220 ≈ 0,014 A = 14 mA
const int LED = 9;

void setup() {
  pinMode(LED, OUTPUT);
  Serial.begin(9600);
  Serial.println("Perkiraan arus = (5 - 1.9) / 220 = 14 mA");
  Serial.println("Bandingkan dengan angka di layar multimeter!");
}

void loop() {
  digitalWrite(LED, HIGH);   // LED menyala: multimeter menunjukkan arusnya
  delay(2000);
  digitalWrite(LED, LOW);    // LED padam: arus 0 mA
  delay(1000);
}
`,
    runHint: 'Klik multimeter untuk melihat layarnya: saat LED menyala tertulis ±13 mA. Klik resistor lalu ganti nilainya (100 Ω, 1 kΩ) dan amati arus & terang LED.',
    tryIt: [
      'Ganti resistor menjadi 1 kΩ: arus turun ±3 mA dan LED lebih redup.',
      'Ganti resistor menjadi 47 Ω: arus ±60 mA — LED putus! Klik "Ganti LED" setelah memperbaikinya.',
      'Ganti warna LED menjadi biru (tegangan maju ±3 V) — arusnya lebih kecil. Mengapa?',
    ],
    learn: [
      'LED berkutub: anoda (+, kaki panjang) ke sisi positif, katoda (−) ke sisi negatif.',
      'Resistor seri membatasi arus: I = (V − V_LED) / R.',
      'Amperemeter dipasang SERI (rangkaian diputus, arus melewati multimeter).',
    ],
  },
  {
    id: 'seri-paralel',
    no: '58',
    level: 'Pemula',
    minutes: 10,
    title: 'Lampu seri vs paralel',
    tagline: 'Dua lampu seri dan satu lampu paralel dari baterai 6 V — mana yang paling terang?',
    intro:
      'Pada rangkaian seri, tegangan baterai dibagi ke tiap lampu sehingga lampu lebih redup. Pada rangkaian paralel, setiap cabang mendapat tegangan penuh baterai. Saklar memutus semuanya sekaligus. Arduino membaca tegangan di lampu 2, dan multimeter mengukur tegangan di lampu paralel.',
    parts: [
      { id: 'uno', type: 'uno', x: -90, z: 10 },
      { id: 'bat', type: 'cellpack', x: 20, z: 70, props: { v: 6 } },
      { id: 'sw', type: 'switch', x: 20, z: 20 },
      { id: 'l1', type: 'lamp', x: 70, z: -40 },
      { id: 'l2', type: 'lamp', x: 120, z: -40 },
      { id: 'l3', type: 'lamp', x: 100, z: 30 },
      { id: 'meter', type: 'multimeter', x: 170, z: 40, props: { mode: 'V' } },
    ],
    wires: [
      { a: 'bat.P', b: 'sw.A', note: 'Kutub + baterai ke saklar.' },
      { a: 'sw.B', b: 'l1.A', note: 'Saklar ke lampu 1.' },
      { a: 'l1.B', b: 'l2.A', note: 'Lampu 1 ke lampu 2 — keduanya SERI (satu jalur).' },
      { a: 'l2.B', b: 'bat.N', note: 'Lampu 2 kembali ke kutub − baterai.' },
      { a: 'sw.B', b: 'l3.A', note: 'Cabang kedua: saklar langsung ke lampu 3 — lampu 3 PARALEL.' },
      { a: 'l3.B', b: 'bat.N', note: 'Lampu 3 kembali ke kutub − baterai.' },
      { a: 'meter.V', b: 'l3.A', note: 'Probe merah multimeter (VΩ) ke kaki lampu 3.' },
      { a: 'meter.COM', b: 'l3.B', note: 'Probe hitam (COM) ke kaki lain lampu 3 — voltmeter dipasang paralel.' },
      { a: 'bat.N', b: 'uno.GND', note: 'Samakan acuan 0 V baterai dengan GND Arduino.' },
      { a: 'uno.A0', b: 'l2.A', note: 'A0 membaca tegangan di lampu 2 (titik tengah rangkaian seri).' },
    ],
    code: `// Lampu seri vs paralel — Arduino membaca tegangan pada lampu 2 (seri).
// Batas aman analogRead: 0–5 V. Titik tengah rangkaian seri hanya ±3 V.

void setup() {
  Serial.begin(9600);
  Serial.println("Nyalakan saklar, lalu bandingkan terang ketiga lampu.");
}

void loop() {
  float v = analogRead(A0) * 5.0 / 1023.0;   // ubah 0..1023 menjadi volt
  Serial.print("Tegangan lampu 2 (seri): ");
  Serial.print(v, 2);
  Serial.println(" V");
  delay(1000);
}
`,
    runHint: 'Klik saklar di meja untuk menyalakan. Lampu 3 (paralel) paling terang. Serial Monitor: lampu 2 hanya mendapat ±3 V, multimeter di lampu 3: ±6 V.',
    tryIt: [
      'Klik lampu 1 lalu hapus — lampu 2 ikut padam, lampu 3 tetap menyala. Mengapa?',
      'Ganti baterai menjadi 3 V (2×AA) dan bandingkan terangnya.',
      'Pindahkan multimeter ke lampu 1: berapa tegangannya?',
    ],
    learn: [
      'Rangkaian seri: arus sama, tegangan dibagi (V total = V1 + V2).',
      'Rangkaian paralel: tegangan sama, arus dibagi (I total = I1 + I2).',
      'Voltmeter dipasang PARALEL dengan komponen yang diukur.',
    ],
  },
  {
    id: 'hukum-ohm',
    no: '59',
    level: 'Menengah',
    minutes: 12,
    title: 'Hukum Ohm: grafik V–I',
    tagline: 'Arduino menjadi voltmeter dan amperemeter sekaligus untuk membuktikan V = I × R.',
    intro:
      'Potensiometer menjadi sumber tegangan yang bisa diatur. Arus melewati resistor uji 1 kΩ lalu resistor shunt 100 Ω. A0 membaca tegangan di atas resistor uji, A1 membaca tegangan shunt. Tegangan resistor uji V = A0 − A1 dan arusnya I = V_shunt / 100 Ω. Putar kenop, catat pasangan V dan I, lalu buat grafik: kemiringannya adalah R.',
    parts: [
      { id: 'uno', type: 'uno', x: -80, z: 0 },
      { id: 'pot', type: 'pot', x: 40, z: -50, props: { value: 0.6 } },
      { id: 'rx', type: 'resistor', x: 70, z: 10, props: { ohm: 1000 } },
      { id: 'rs', type: 'resistor', x: 70, z: 50, props: { ohm: 100 } },
    ],
    wires: [
      { a: 'uno.5V', b: 'pot.VCC', note: '5 V ke kaki atas potensiometer.' },
      { a: 'uno.GND', b: 'pot.GND', note: 'GND ke kaki bawah potensiometer.' },
      { a: 'pot.OUT', b: 'rx.A', note: 'Keluaran potensiometer (tegangan atur) ke resistor uji 1 kΩ.' },
      { a: 'rx.B', b: 'rs.A', note: 'Resistor uji ke resistor shunt 100 Ω (pengukur arus).' },
      { a: 'rs.B', b: 'uno.GND2', note: 'Resistor shunt ke GND.' },
      { a: 'uno.A0', b: 'rx.A', note: 'A0 mengukur tegangan di atas resistor uji.' },
      { a: 'uno.A1', b: 'rs.A', note: 'A1 mengukur tegangan di atas resistor shunt.' },
    ],
    code: `// Hukum Ohm — ukur tegangan & arus resistor uji, hitung R = V / I.
const float R_SHUNT = 100.0;   // resistor pengukur arus (ohm)

void setup() {
  Serial.begin(9600);
  Serial.println("V_R(V),I(mA),R(ohm)");    // judul kolom untuk tab Data
}

void loop() {
  float va = analogRead(A0) * 5.0 / 1023.0;  // tegangan di atas resistor uji
  float vb = analogRead(A1) * 5.0 / 1023.0;  // tegangan di atas resistor shunt
  float vR = va - vb;                        // tegangan resistor uji
  float i = vb / R_SHUNT;                    // arus (ampere), sama di seluruh rangkaian seri
  Serial.print(vR, 3);
  Serial.print(",");
  Serial.print(i * 1000.0, 3);
  Serial.print(",");
  if (i > 0.0002) Serial.println(vR / i, 0);
  else Serial.println(0);
  delay(500);
}
`,
    runHint: 'Klik potensiometer dan geser kenopnya sedikit demi sedikit. Catat V dan I (atau rekam di tab Data), lalu buat grafik V terhadap I: garis lurus dengan kemiringan ±1000 Ω.',
    tryIt: [
      'Ganti resistor uji menjadi 2,2 kΩ — kemiringan grafik ikut berubah.',
      'Mengapa arus diukur lewat tegangan resistor shunt, bukan langsung?',
      'Hitung rata-rata kolom R dari 5 pengukuran.',
    ],
    learn: [
      'Hukum Ohm: V = I × R — grafik V terhadap I pada resistor berupa garis lurus (ohmik).',
      'Arus dalam rangkaian seri sama besar, sehingga bisa diukur di resistor shunt yang nilainya diketahui.',
      'analogRead() memberi 0–1023 untuk 0–5 V: V = nilai × 5 / 1023.',
    ],
  },
  {
    id: 'karakteristik-led',
    no: '60',
    level: 'Lanjut',
    minutes: 12,
    title: 'Karakteristik I–V LED',
    tagline: 'LED tidak patuh Hukum Ohm: arus baru mengalir setelah tegangan ambang.',
    intro:
      'Rangkaian sama dengan percobaan Hukum Ohm, tetapi resistor uji diganti LED merah. Saat tegangan masih di bawah ±1,7 V hampir tidak ada arus; setelah melewati ambang, arus naik tajam. Grafiknya melengkung — LED adalah komponen non-ohmik. Resistor 220 Ω melindungi LED dari arus berlebih.',
    parts: [
      { id: 'uno', type: 'uno', x: -80, z: 0 },
      { id: 'pot', type: 'pot', x: 40, z: -50, props: { value: 0.3 } },
      { id: 'led1', type: 'ledbare', x: 70, z: 10, props: { color: 'red' } },
      { id: 'rs', type: 'resistor', x: 70, z: 50, props: { ohm: 220 } },
    ],
    wires: [
      { a: 'uno.5V', b: 'pot.VCC', note: '5 V ke kaki atas potensiometer.' },
      { a: 'uno.GND', b: 'pot.GND', note: 'GND ke kaki bawah potensiometer.' },
      { a: 'pot.OUT', b: 'led1.A', note: 'Tegangan atur ke anoda LED (kaki panjang).' },
      { a: 'led1.K', b: 'rs.A', note: 'Katoda LED ke resistor 220 Ω (pembatas & pengukur arus).' },
      { a: 'rs.B', b: 'uno.GND2', note: 'Resistor ke GND.' },
      { a: 'uno.A0', b: 'led1.A', note: 'A0 mengukur tegangan di anoda LED.' },
      { a: 'uno.A1', b: 'rs.A', note: 'A1 mengukur tegangan resistor (untuk menghitung arus).' },
    ],
    code: `// Karakteristik I-V LED — komponen non-ohmik.
const float R_SHUNT = 220.0;

void setup() {
  Serial.begin(9600);
  Serial.println("V_LED(V),I(mA)");
}

void loop() {
  float va = analogRead(A0) * 5.0 / 1023.0;
  float vb = analogRead(A1) * 5.0 / 1023.0;
  float vLed = va - vb;                 // tegangan di LED
  float iMa = vb / R_SHUNT * 1000.0;    // arus LED (mA)
  Serial.print(vLed, 3);
  Serial.print(",");
  Serial.println(iMa, 3);
  delay(500);
}
`,
    runHint: 'Geser kenop potensiometer dari kecil ke besar. Di bawah ±1,7 V arus hampir 0 mA; setelah itu arus naik cepat walau tegangan LED hanya naik sedikit.',
    tryIt: [
      'Ganti LED menjadi biru: tegangan ambangnya ±2,6–3 V.',
      'Buat grafik I terhadap V di tab Data — bandingkan dengan garis lurus resistor.',
      'Balik LED (A dan K ditukar): apa yang terjadi?',
    ],
    learn: [
      'LED/dioda hanya menghantarkan setelah tegangan maju (ambang) terlampaui.',
      'Komponen non-ohmik: hambatan V/I tidak tetap.',
      'Warna LED menentukan tegangan majunya (merah ±1,9 V, biru/putih ±3 V).',
    ],
  },
  {
    id: 'pembagi-tegangan-ldr',
    no: '61',
    level: 'Menengah',
    minutes: 10,
    title: 'Pembagi tegangan & LDR',
    tagline: 'LDR dan resistor 10 kΩ membagi tegangan — dasar sensor cahaya dan lampu otomatis.',
    intro:
      'Dua hambatan yang disusun seri membagi tegangan: V_out = 5 V × R_bawah / (R_atas + R_bawah). LDR di atas dan resistor 10 kΩ di bawah: saat terang hambatan LDR kecil sehingga V_out tinggi; saat gelap V_out rendah. Arduino membaca V_out dan menyalakan LED bila gelap.',
    parts: [
      { id: 'uno', type: 'uno', x: -80, z: 0 },
      { id: 'ldr', type: 'ldrbare', x: 50, z: -50 },
      { id: 'r1', type: 'resistor', x: 60, z: 0, props: { ohm: 10000 } },
      { id: 'r2', type: 'resistor', x: 110, z: 50, props: { ohm: 220 } },
      { id: 'led1', type: 'ledbare', x: 160, z: 50, props: { color: 'yellow' } },
    ],
    wires: [
      { a: 'uno.5V', b: 'ldr.A', note: '5 V ke salah satu kaki LDR.' },
      { a: 'ldr.B', b: 'r1.A', note: 'Kaki LDR lainnya ke resistor 10 kΩ — titik tengah pembagi tegangan.' },
      { a: 'r1.B', b: 'uno.GND', note: 'Resistor 10 kΩ ke GND.' },
      { a: 'uno.A0', b: 'r1.A', note: 'A0 membaca tegangan di titik tengah.' },
      { a: 'uno.D9', b: 'r2.A', note: 'D9 ke resistor 220 Ω untuk LED.' },
      { a: 'r2.B', b: 'led1.A', note: 'Resistor ke anoda LED.' },
      { a: 'led1.K', b: 'uno.GND2', note: 'Katoda LED ke GND.' },
    ],
    code: `// Pembagi tegangan LDR + 10 kΩ — lampu otomatis saat gelap.
const int LED = 9;
const int BATAS = 300;    // di bawah nilai ini dianggap gelap

void setup() {
  pinMode(LED, OUTPUT);
  Serial.begin(9600);
}

void loop() {
  int nilai = analogRead(A0);
  float vout = nilai * 5.0 / 1023.0;
  Serial.print("V_out = ");
  Serial.print(vout, 2);
  Serial.print(" V  (");
  Serial.print(nilai);
  Serial.println(")");
  digitalWrite(LED, nilai < BATAS ? HIGH : LOW);
  delay(500);
}
`,
    runHint: 'Geser penggeser "Lampu ruang" di bilah atas ke kiri (gelap): V_out turun dan LED kuning menyala. Klik LDR untuk melihat hambatannya.',
    tryIt: [
      'Tukar posisi LDR dan resistor 10 kΩ: kini V_out naik saat gelap — ubah syarat if-nya.',
      'Hitung V_out dengan rumus saat LDR 2 kΩ, lalu bandingkan dengan Serial Monitor.',
      'Ganti resistor 10 kΩ dengan 1 kΩ — kepekaan sensor berubah.',
    ],
    learn: [
      'Pembagi tegangan: V_out = V_in × R2 / (R1 + R2).',
      'Hambatan LDR turun saat terkena cahaya.',
      'Sensor resistif dibaca Arduino lewat pembagi tegangan dan analogRead().',
    ],
  },
  {
    id: 'tombol-pull-down',
    no: '62',
    level: 'Pemula',
    minutes: 8,
    title: 'Tombol, pull-down & pull-up',
    tagline: 'Mengapa tombol butuh resistor? Bandingkan pull-down 10 kΩ dengan INPUT_PULLUP.',
    intro:
      'Pin masukan yang tidak tersambung ke mana pun "mengambang" dan bisa terbaca acak. Tombol A memakai resistor pull-down 10 kΩ: terbaca LOW saat dilepas dan HIGH saat ditekan. Tombol B memakai pull-up internal Arduino (INPUT_PULLUP): terbaca HIGH saat dilepas dan LOW saat ditekan.',
    parts: [
      { id: 'uno', type: 'uno', x: -80, z: 0 },
      { id: 'tombolA', type: 'pushbtn', x: 50, z: -50 },
      { id: 'rpd', type: 'resistor', x: 100, z: -20, props: { ohm: 10000 } },
      { id: 'tombolB', type: 'pushbtn', x: 50, z: 40 },
      { id: 'r2', type: 'resistor', x: 110, z: 70, props: { ohm: 220 } },
      { id: 'led1', type: 'ledbare', x: 160, z: 70, props: { color: 'green' } },
    ],
    wires: [
      { a: 'uno.5V', b: 'tombolA.A', note: '5 V ke kaki tombol A.' },
      { a: 'tombolA.B', b: 'uno.D2', note: 'Kaki lain tombol A ke D2.' },
      { a: 'uno.D2', b: 'rpd.A', note: 'D2 juga ke resistor 10 kΩ…' },
      { a: 'rpd.B', b: 'uno.GND', note: '…yang menarik D2 ke GND (pull-down) saat tombol dilepas.' },
      { a: 'uno.D3', b: 'tombolB.A', note: 'D3 ke kaki tombol B.' },
      { a: 'tombolB.B', b: 'uno.GND2', note: 'Kaki lain tombol B ke GND (pull-up ada di dalam Arduino).' },
      { a: 'uno.D9', b: 'r2.A', note: 'D9 ke resistor 220 Ω untuk LED.' },
      { a: 'r2.B', b: 'led1.A', note: 'Resistor ke anoda LED hijau.' },
      { a: 'led1.K', b: 'uno.GND3', note: 'Katoda LED ke GND.' },
    ],
    code: `// Tombol dengan resistor pull-down (A) dan pull-up internal (B).
const int TOMBOL_A = 2;   // pull-down 10 kΩ: ditekan = HIGH
const int TOMBOL_B = 3;   // INPUT_PULLUP:    ditekan = LOW
const int LED = 9;

void setup() {
  pinMode(TOMBOL_A, INPUT);
  pinMode(TOMBOL_B, INPUT_PULLUP);
  pinMode(LED, OUTPUT);
  Serial.begin(9600);
}

void loop() {
  int a = digitalRead(TOMBOL_A);
  int b = digitalRead(TOMBOL_B);
  bool aDitekan = (a == HIGH);
  bool bDitekan = (b == LOW);          // logika terbalik!
  digitalWrite(LED, (aDitekan || bDitekan) ? HIGH : LOW);
  Serial.print("A=");
  Serial.print(a);
  Serial.print(" B=");
  Serial.print(b);
  Serial.println(aDitekan || bDitekan ? "  -> ada tombol ditekan" : "");
  delay(200);
}
`,
    runHint: 'Tekan tombol A atau B (klik dan tahan di meja). Perhatikan: A bernilai 1 saat ditekan, sedangkan B bernilai 0 saat ditekan.',
    tryIt: [
      'Hapus resistor 10 kΩ lalu jalankan lagi: pin D2 mengambang — mengapa itu berbahaya di papan asli?',
      'Ubah TOMBOL_B menjadi INPUT biasa: apa yang terbaca saat dilepas?',
      'Hitung tombol A sebagai penghitung (deteksi tepi naik).',
    ],
    learn: [
      'Pin masukan tanpa acuan disebut mengambang (floating) dan bisa terbaca acak.',
      'Resistor pull-down menarik pin ke LOW; pull-up menarik pin ke HIGH.',
      'INPUT_PULLUP memakai resistor ±35 kΩ di dalam Arduino, sehingga logikanya terbalik.',
    ],
  },
  {
    id: 'pengisian-kapasitor',
    no: '63',
    level: 'Lanjut',
    minutes: 12,
    title: 'Pengisian & pengosongan kapasitor',
    tagline: 'Rekam tegangan kapasitor dan temukan konstanta waktu RC = 1 detik.',
    intro:
      'Kapasitor 100 µF diisi lewat resistor 10 kΩ dari pin D7. Tegangannya naik mengikuti kurva eksponensial: setelah τ = R × C = 1 detik mencapai ±63% (3,16 V). Setelah 5 detik D7 dibuat LOW dan kapasitor mengosong: setelah 1 τ tinggal ±37% (1,84 V). Arduino mencatat waktu dan tegangan untuk dianalisis.',
    parts: [
      { id: 'uno', type: 'uno', x: -80, z: 0 },
      { id: 'r1', type: 'resistor', x: 50, z: -30, props: { ohm: 10000 } },
      { id: 'c1', type: 'capacitor', x: 110, z: 0, props: { uf: 100 } },
    ],
    wires: [
      { a: 'uno.D7', b: 'r1.A', note: 'D7 mengisi lewat resistor 10 kΩ.' },
      { a: 'r1.B', b: 'c1.P', note: 'Resistor ke kaki + kapasitor.' },
      { a: 'c1.N', b: 'uno.GND', note: 'Kaki − kapasitor (garis putih) ke GND.' },
      { a: 'uno.A0', b: 'c1.P', note: 'A0 membaca tegangan kapasitor.' },
    ],
    code: `// Pengisian & pengosongan kapasitor RC (R = 10 kΩ, C = 100 µF, τ = 1 s).
const int SUMBER = 7;
unsigned long mulai;

void setup() {
  pinMode(SUMBER, OUTPUT);
  digitalWrite(SUMBER, LOW);
  Serial.begin(9600);
  delay(500);                       // pastikan kapasitor kosong
  Serial.println("t(s),Vc(V)");
  mulai = millis();
  digitalWrite(SUMBER, HIGH);       // mulai mengisi
}

void loop() {
  float t = (millis() - mulai) / 1000.0;
  if (t >= 5.0 && digitalRead(SUMBER) == HIGH) {
    digitalWrite(SUMBER, LOW);      // mulai mengosongkan
  }
  float vc = analogRead(A0) * 5.0 / 1023.0;
  Serial.print(t, 2);
  Serial.print(",");
  Serial.println(vc, 3);
  delay(100);
}
`,
    runHint: 'Amati Serial Monitor atau tab Plotter: tegangan naik cepat lalu melambat (5 detik), kemudian turun saat mengosong. Pada t = 1 s, Vc ≈ 3,16 V.',
    tryIt: [
      'Ganti kapasitor menjadi 470 µF: τ menjadi 4,7 s — kurva jauh lebih lambat.',
      'Hitung τ dari data: waktu ketika Vc = 63% dari 5 V.',
      'Plot ln(5 − Vc) terhadap t di tab Data — kemiringannya −1/τ.',
    ],
    learn: [
      'Konstanta waktu RC: τ = R × C (10 kΩ × 100 µF = 1 s).',
      'Pengisian: Vc = V(1 − e^(−t/τ)); pengosongan: Vc = V₀ e^(−t/τ).',
      'Kapasitor elektrolit berkutub: kaki − (garis putih) ke tegangan lebih rendah.',
    ],
  },
  {
    id: 'dioda-polaritas',
    no: '64',
    level: 'Menengah',
    minutes: 8,
    title: 'Dioda: jalan satu arah',
    tagline: 'Dua LED dengan dioda pemasangan maju dan terbalik — hanya satu yang menyala.',
    intro:
      'Dioda hanya mengalirkan arus dari anoda ke katoda (sisi bergaris). Dioda maju "memakan" ±0,7 V, dioda terbalik memblokir arus. Pada cabang A, dioda dipasang maju sehingga LED A menyala. Pada cabang B, dioda dipasang terbalik sehingga LED B padam. Arduino mengukur tegangan setelah dioda maju.',
    parts: [
      { id: 'uno', type: 'uno', x: -90, z: 0 },
      { id: 'bat', type: 'cellpack', x: 10, z: 70, props: { v: 4.5 } },
      { id: 'dA', type: 'diode', x: 50, z: -50 },
      { id: 'rA', type: 'resistor', x: 100, z: -50, props: { ohm: 150 } },
      { id: 'ledA', type: 'ledbare', x: 150, z: -50, props: { color: 'green' } },
      { id: 'dB', type: 'diode', x: 50, z: 20 },
      { id: 'rB', type: 'resistor', x: 100, z: 20, props: { ohm: 150 } },
      { id: 'ledB', type: 'ledbare', x: 150, z: 20, props: { color: 'red' } },
    ],
    wires: [
      { a: 'bat.P', b: 'dA.A', note: 'Cabang A: + baterai ke anoda dioda (pemasangan maju).' },
      { a: 'dA.K', b: 'rA.A', note: 'Katoda dioda A ke resistor 150 Ω.' },
      { a: 'rA.B', b: 'ledA.A', note: 'Resistor ke anoda LED A.' },
      { a: 'ledA.K', b: 'bat.N', note: 'Katoda LED A ke − baterai.' },
      { a: 'bat.P', b: 'dB.K', note: 'Cabang B: + baterai ke KATODA dioda (pemasangan terbalik).' },
      { a: 'dB.A', b: 'rB.A', note: 'Anoda dioda B ke resistor 150 Ω.' },
      { a: 'rB.B', b: 'ledB.A', note: 'Resistor ke anoda LED B.' },
      { a: 'ledB.K', b: 'bat.N', note: 'Katoda LED B ke − baterai.' },
      { a: 'bat.N', b: 'uno.GND', note: 'Acuan 0 V baterai ke GND Arduino.' },
      { a: 'uno.A0', b: 'dA.K', note: 'A0 mengukur tegangan setelah dioda maju.' },
    ],
    code: `// Dioda: arus hanya mengalir satu arah. Ukur tegangan setelah dioda maju.

void setup() {
  Serial.begin(9600);
}

void loop() {
  float v = analogRead(A0) * 5.0 / 1023.0;
  Serial.print("Setelah dioda maju: ");
  Serial.print(v, 2);
  Serial.print(" V  (turun ");
  Serial.print(4.5 - v, 2);
  Serial.println(" V di dioda)");
  delay(1000);
}
`,
    runHint: 'LED hijau (cabang A) menyala, LED merah (cabang B) padam karena diodanya terbalik. Serial Monitor menunjukkan dioda "memakan" ±0,7 V.',
    tryIt: [
      'Klik dioda B lalu putar 180° (tukar kabel A dan K) — LED merah ikut menyala.',
      'Pasang multimeter mode Ω pada dioda yang dilepas, lalu balik probenya.',
      'Mengapa charger HP memakai dioda (penyearah)?',
    ],
    learn: [
      'Dioda menghantarkan arus hanya dari anoda ke katoda (bias maju).',
      'Dioda silikon maju menurunkan tegangan ±0,7 V.',
      'Pada bias mundur dioda memblokir arus — dasar penyearah dan pelindung polaritas.',
    ],
  },
];

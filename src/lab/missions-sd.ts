// Misi paket sekolah (sd): Misi 73–78 untuk SD (Fase B/C) dengan blok awal Mode Blok,
// dan Misi 79–84 berpikir komputasional (SMP Informatika / Koding & KA).
// Kode misi berblok dibuat oleh generator Mode Blok (scripts/blocks-test.ts memeriksa keduanya sama persis).
import type { Mission } from './missions';
import { B, blk, workspace } from '../blocks/build';

// ───────────── ruang kerja blok awal ─────────────

const WS_KEDIP = workspace([
  B.mulai(
    [B.serial('Lampu kedip siap!')],
    [
      B.led(13, true),
      B.serial('nyala'),
      B.detik(1),
      B.led(13, false),
      B.serial('padam'),
      B.detik(1),
    ],
  ),
]);

const WS_LALIN = workspace([
  B.mulai(
    [B.serial('Lampu lalu lintas mini')],
    [
      B.catatan('MERAH: kendaraan berhenti'),
      B.serial('MERAH - berhenti'),
      B.led(12, true),
      B.detik(3),
      B.led(12, false),
      B.catatan('HIJAU: kendaraan boleh jalan'),
      B.serial('HIJAU - jalan'),
      B.led(10, true),
      B.detik(3),
      B.led(10, false),
      B.catatan('KUNING berkedip 3 kali: hati-hati'),
      B.serial('KUNING - hati-hati'),
      B.ulangi(3, [B.led(11, true), B.ms(300), B.led(11, false), B.ms(300)]),
    ],
  ),
]);

const WS_ALARM = workspace([
  B.mulai(
    [B.serial('Alarm pintu aktif. Awas, ada penjaga!')],
    [
      B.jika(
        [
          [
            B.pir(2),
            [
              B.led(13, true),
              B.serial('Ada yang masuk!'),
              B.mainkan(880, 200, 8),
              B.mainkan(660, 200, 8),
            ],
          ],
        ],
        [B.led(13, false), B.diam(8)],
      ),
    ],
  ),
]);

const WS_PIANO = workspace([
  B.mulai(
    [B.serial('Piano do-re-mi: tekan tombol!')],
    [
      B.jika([
        [B.tombol(2), [B.serial('do'), B.mainkan(B.not('DO'), 250, 8)]],
        [B.tombol(3), [B.serial('re'), B.mainkan(B.not('RE'), 250, 8)]],
        [B.tombol(4), [B.serial('mi'), B.mainkan(B.not('MI'), 250, 8)]],
      ]),
    ],
  ),
]);

const WS_TERMO = workspace(
  [
    B.mulai(
      [B.serial('Termometer warna siap')],
      [
        B.set('suhu', B.dht(2)),
        B.serial(B.gabung('Suhu: ', B.get('suhu'), ' C')),
        B.jika(
          [
            [B.cmp('LT', B.get('suhu'), 25), [B.rgb('biru')]],
            [B.cmp('LT', B.get('suhu'), 31), [B.rgb('hijau')]],
          ],
          [B.rgb('merah')],
        ),
        B.detik(1),
      ],
    ),
  ],
  ['suhu'],
);

const pemenang = (n: 1 | 2, led: number) => [
  B.tambah(`skor${n}`, 1),
  B.led(led, true),
  B.mainkan(B.not('DO_TINGGI'), 300, 8),
  B.serial(B.gabung(`Pemain ${n} paling cepat! Skor `, B.get('skor1'), ' - ', B.get('skor2'))),
  B.detik(2),
  B.led(led, false),
  B.serial('Siap... soal berikutnya!'),
];
const WS_KUIS = workspace(
  [
    B.mulai(
      [B.serial('Kuis cepat tepat! Tekan tombolmu secepatnya.')],
      [
        B.jika([
          [B.tombol(2), pemenang(1, 12)],
          [B.tombol(3), pemenang(2, 11)],
        ]),
      ],
    ),
  ],
  ['skor1', 'skor2'],
);

const lembap = () => B.get('lembap');
const WS_TANAH = workspace(
  [
    B.fungsi('padamkan_semua', [B.led(12, false), B.led(11, false), B.led(10, false), B.led(9, false)]),
    B.mulai(
      [B.serial('Pemantau kelembapan tanah')],
      [
        B.set(
          'lembap',
          blk('math_constrain', {}, {
            VALUE: blk('dv_map', {}, { VALUE: B.analog('A0'), A: 940, B: 120, C: 0, D: 100 }),
            LOW: 0,
            HIGH: 100,
          }),
        ),
        B.serial(B.gabung('Kelembapan tanah: ', lembap(), '%')),
        B.panggil('padamkan_semua'),
        B.jika(
          [
            [B.cmp('LT', lembap(), 30), [B.led(12, true), B.serial('Kering! Ayo siram tanaman.')]],
            [B.cmp('LT', lembap(), 60), [B.led(11, true), B.serial('Agak kering.')]],
            [B.cmp('LT', lembap(), 85), [B.led(10, true), B.serial('Pas, tanaman senang.')]],
          ],
          [B.led(9, true), B.serial('Terlalu basah! Jangan disiram dulu.')],
        ),
        B.detik(1),
      ],
    ),
  ],
  ['lembap'],
);

const semua = (on: boolean) => B.hitung('i', 2, 6, 1, [B.tulisPin(B.get('i'), on)]);
const WS_POLA = workspace(
  [
    B.mulai(
      [B.hitung('i', 2, 6, 1, [B.modePin(B.get('i'))]), B.serial('Animasi lampu dimulai')],
      [
        B.serial('Pola 1: lampu berjalan'),
        B.hitung('i', 2, 6, 1, [B.tulisPin(B.get('i'), true), B.ms(150), B.tulisPin(B.get('i'), false)]),
        B.serial('Pola 2: berjalan balik'),
        B.hitung('i', 6, 2, 1, [B.tulisPin(B.get('i'), true), B.ms(150), B.tulisPin(B.get('i'), false)]),
        B.serial('Pola 3: semua berkedip 3 kali'),
        B.ulangi(3, [semua(true), B.ms(300), semua(false), B.ms(300)]),
      ],
    ),
  ],
  ['i'],
);

// ───────────── kode Arduino (dibuat dari blok di atas) ─────────────
// <gen sd-lampu-kedip CODE_KEDIP>
const CODE_KEDIP = `// Program dari Mode Blok DEV-IO.
// Kode ini dibuat otomatis dari blok — ubah lewat blok supaya tetap sama.

void setup() {
  // persiapan otomatis (dari blok yang dipakai)
  pinMode(13, OUTPUT);
  Serial.begin(9600);
  // blok "saat mulai"
  Serial.println("Lampu kedip siap!");
}

void loop() {
  digitalWrite(13, HIGH);
  Serial.println("nyala");
  delay(1000);  // 1 detik
  digitalWrite(13, LOW);
  Serial.println("padam");
  delay(1000);  // 1 detik
}
`;
// </gen>
// <gen sd-lalu-lintas-mini CODE_LALIN>
const CODE_LALIN = `// Program dari Mode Blok DEV-IO.
// Kode ini dibuat otomatis dari blok — ubah lewat blok supaya tetap sama.

void setup() {
  // persiapan otomatis (dari blok yang dipakai)
  pinMode(12, OUTPUT);
  pinMode(10, OUTPUT);
  pinMode(11, OUTPUT);
  Serial.begin(9600);
  // blok "saat mulai"
  Serial.println("Lampu lalu lintas mini");
}

void loop() {
  // MERAH: kendaraan berhenti
  Serial.println("MERAH - berhenti");
  digitalWrite(12, HIGH);
  delay(3000);  // 3 detik
  digitalWrite(12, LOW);
  // HIJAU: kendaraan boleh jalan
  Serial.println("HIJAU - jalan");
  digitalWrite(10, HIGH);
  delay(3000);  // 3 detik
  digitalWrite(10, LOW);
  // KUNING berkedip 3 kali: hati-hati
  Serial.println("KUNING - hati-hati");
  for (int ulang = 0; ulang < 3; ulang++) {
    digitalWrite(11, HIGH);
    delay(300);
    digitalWrite(11, LOW);
    delay(300);
  }
}
`;
// </gen>
// <gen sd-alarm-pintu CODE_ALARM>
const CODE_ALARM = `// Program dari Mode Blok DEV-IO.
// Kode ini dibuat otomatis dari blok — ubah lewat blok supaya tetap sama.

void setup() {
  // persiapan otomatis (dari blok yang dipakai)
  pinMode(2, INPUT);
  pinMode(13, OUTPUT);
  pinMode(8, OUTPUT);
  Serial.begin(9600);
  // blok "saat mulai"
  Serial.println("Alarm pintu aktif. Awas, ada penjaga!");
}

void loop() {
  if (digitalRead(2) == HIGH) {
    digitalWrite(13, HIGH);
    Serial.println("Ada yang masuk!");
    tone(8, 880);
    delay(200);
    noTone(8);
    tone(8, 660);
    delay(200);
    noTone(8);
  } else {
    digitalWrite(13, LOW);
    noTone(8);
  }
}
`;
// </gen>
// <gen sd-piano-doremi CODE_PIANO>
const CODE_PIANO = `// Program dari Mode Blok DEV-IO.
// Kode ini dibuat otomatis dari blok — ubah lewat blok supaya tetap sama.

// nada (frekuensi dalam Hz)
const int NADA_DO = 262;
const int NADA_RE = 294;
const int NADA_MI = 330;

void setup() {
  // persiapan otomatis (dari blok yang dipakai)
  pinMode(2, INPUT);
  pinMode(8, OUTPUT);
  pinMode(3, INPUT);
  pinMode(4, INPUT);
  Serial.begin(9600);
  // blok "saat mulai"
  Serial.println("Piano do-re-mi: tekan tombol!");
}

void loop() {
  if (digitalRead(2) == HIGH) {
    Serial.println("do");
    tone(8, NADA_DO);
    delay(250);
    noTone(8);
  } else if (digitalRead(3) == HIGH) {
    Serial.println("re");
    tone(8, NADA_RE);
    delay(250);
    noTone(8);
  } else if (digitalRead(4) == HIGH) {
    Serial.println("mi");
    tone(8, NADA_MI);
    delay(250);
    noTone(8);
  }
}
`;
// </gen>
// <gen sd-termometer-warna CODE_TERMO>
const CODE_TERMO = `// Program dari Mode Blok DEV-IO.
// Kode ini dibuat otomatis dari blok — ubah lewat blok supaya tetap sama.

#include <DHT.h>

DHT dht2(2, DHT11);  // sensor suhu & kelembapan di pin 2

// variabel
float suhu = 0;

void setup() {
  // persiapan otomatis (dari blok yang dipakai)
  pinMode(9, OUTPUT);
  pinMode(10, OUTPUT);
  pinMode(11, OUTPUT);
  Serial.begin(9600);
  dht2.begin();
  // blok "saat mulai"
  Serial.println("Termometer warna siap");
}

void loop() {
  suhu = dht2.readTemperature();
  Serial.println(String("Suhu: ") + String(suhu) + " C");
  if (suhu < 25) {
    // LED RGB: biru
    analogWrite(9, 0);
    analogWrite(10, 0);
    analogWrite(11, 255);
  } else if (suhu < 31) {
    // LED RGB: hijau
    analogWrite(9, 0);
    analogWrite(10, 255);
    analogWrite(11, 0);
  } else {
    // LED RGB: merah
    analogWrite(9, 255);
    analogWrite(10, 0);
    analogWrite(11, 0);
  }
  delay(1000);  // 1 detik
}
`;
// </gen>
// <gen sd-kuis-tombol CODE_KUIS>
const CODE_KUIS = `// Program dari Mode Blok DEV-IO.
// Kode ini dibuat otomatis dari blok — ubah lewat blok supaya tetap sama.

// nada (frekuensi dalam Hz)
const int NADA_DO_TINGGI = 523;

// variabel
long skor1 = 0;
long skor2 = 0;

void setup() {
  // persiapan otomatis (dari blok yang dipakai)
  pinMode(2, INPUT);
  pinMode(12, OUTPUT);
  pinMode(8, OUTPUT);
  pinMode(3, INPUT);
  pinMode(11, OUTPUT);
  Serial.begin(9600);
  // blok "saat mulai"
  Serial.println("Kuis cepat tepat! Tekan tombolmu secepatnya.");
}

void loop() {
  if (digitalRead(2) == HIGH) {
    skor1++;
    digitalWrite(12, HIGH);
    tone(8, NADA_DO_TINGGI);
    delay(300);
    noTone(8);
    Serial.println(String("Pemain 1 paling cepat! Skor ") + String(skor1) + " - " + String(skor2));
    delay(2000);  // 2 detik
    digitalWrite(12, LOW);
    Serial.println("Siap... soal berikutnya!");
  } else if (digitalRead(3) == HIGH) {
    skor2++;
    digitalWrite(11, HIGH);
    tone(8, NADA_DO_TINGGI);
    delay(300);
    noTone(8);
    Serial.println(String("Pemain 2 paling cepat! Skor ") + String(skor1) + " - " + String(skor2));
    delay(2000);  // 2 detik
    digitalWrite(11, LOW);
    Serial.println("Siap... soal berikutnya!");
  }
}
`;
// </gen>
// <gen ct-status-tanah CODE_TANAH>
const CODE_TANAH = `// Program dari Mode Blok DEV-IO.
// Kode ini dibuat otomatis dari blok — ubah lewat blok supaya tetap sama.

// variabel
long lembap = 0;

// fungsi buatan sendiri
void padamkan_semua() {
  digitalWrite(12, LOW);
  digitalWrite(11, LOW);
  digitalWrite(10, LOW);
  digitalWrite(9, LOW);
}

void setup() {
  // persiapan otomatis (dari blok yang dipakai)
  pinMode(12, OUTPUT);
  pinMode(11, OUTPUT);
  pinMode(10, OUTPUT);
  pinMode(9, OUTPUT);
  Serial.begin(9600);
  // blok "saat mulai"
  Serial.println("Pemantau kelembapan tanah");
}

void loop() {
  lembap = constrain(map(analogRead(A0), 940, 120, 0, 100), 0, 100);
  Serial.println(String("Kelembapan tanah: ") + String(lembap) + "%");
  padamkan_semua();
  if (lembap < 30) {
    digitalWrite(12, HIGH);
    Serial.println("Kering! Ayo siram tanaman.");
  } else if (lembap < 60) {
    digitalWrite(11, HIGH);
    Serial.println("Agak kering.");
  } else if (lembap < 85) {
    digitalWrite(10, HIGH);
    Serial.println("Pas, tanaman senang.");
  } else {
    digitalWrite(9, HIGH);
    Serial.println("Terlalu basah! Jangan disiram dulu.");
  }
  delay(1000);  // 1 detik
}
`;
// </gen>
// <gen ct-pola-lampu CODE_POLA>
const CODE_POLA = `// Program dari Mode Blok DEV-IO.
// Kode ini dibuat otomatis dari blok — ubah lewat blok supaya tetap sama.

// variabel
long i = 0;

void setup() {
  // persiapan otomatis (dari blok yang dipakai)
  Serial.begin(9600);
  // blok "saat mulai"
  for (i = 2; i <= 6; i++) {
    pinMode(i, OUTPUT);
  }
  Serial.println("Animasi lampu dimulai");
}

void loop() {
  Serial.println("Pola 1: lampu berjalan");
  for (i = 2; i <= 6; i++) {
    digitalWrite(i, HIGH);
    delay(150);
    digitalWrite(i, LOW);
  }
  Serial.println("Pola 2: berjalan balik");
  for (i = 6; i >= 2; i--) {
    digitalWrite(i, HIGH);
    delay(150);
    digitalWrite(i, LOW);
  }
  Serial.println("Pola 3: semua berkedip 3 kali");
  for (int ulang = 0; ulang < 3; ulang++) {
    for (i = 2; i <= 6; i++) {
      digitalWrite(i, HIGH);
    }
    delay(300);
    for (i = 2; i <= 6; i++) {
      digitalWrite(i, LOW);
    }
    delay(300);
  }
}
`;
// </gen>

export const MISSIONS_SD: Mission[] = [
  // ════════════ SD (Fase B/C) ════════════
  {
    id: 'sd-lampu-kedip',
    no: '73',
    level: 'Pemula',
    minutes: 4,
    title: 'Lampu kedip (Mode Blok)',
    tagline: 'Susun blok pertamamu: LED menyala, tunggu, padam, tunggu — terus berulang.',
    intro:
      'Program adalah daftar perintah yang dikerjakan berurutan. Di Mode Blok kamu menyusun perintah seperti menyusun kepingan puzzle. Blok "saat mulai" dikerjakan sekali, lalu blok di dalam "ulangi terus" dikerjakan berulang-ulang tanpa henti — itulah yang membuat lampu terus berkedip.',
    parts: [
      { id: 'uno', type: 'uno', x: -42, z: 0 },
      { id: 'led1', type: 'led', x: 46, z: -16, props: { color: 'red' } },
    ],
    wires: [
      { a: 'uno.D13', b: 'led1.SIG', note: 'Kabel sinyal: pin D13 menyalakan dan mematikan LED.' },
      { a: 'uno.GND', b: 'led1.GND', note: 'Kabel GND: jalan pulang arus listrik ke Arduino.' },
    ],
    blocks: WS_KEDIP,
    code: CODE_KEDIP,
    runHint: 'LED merah menyala 1 detik lalu padam 1 detik, terus berulang. Lihat juga tab Serial: tertulis "nyala" dan "padam".',
    tryIt: [
      'Ubah angka di blok "tunggu 1 detik" menjadi 0.2 — kedipan jadi cepat sekali.',
      'Buat lampu menyala lama (2 detik) tetapi padam sebentar (0.5 detik), seperti lampu mercusuar.',
      'Klik "Lihat C++" dan cari baris digitalWrite(13, HIGH). Itu terjemahan blok "nyalakan LED".',
    ],
    learn: [
      'Program dijalankan berurutan dari atas ke bawah.',
      '"ulangi terus" (loop) membuat perintah di dalamnya diulang selamanya.',
      'Tanpa blok "tunggu", lampu berganti terlalu cepat sehingga mata kita tidak bisa melihatnya.',
      'Setiap blok punya padanan kode Arduino C++ yang ditulis programmer sungguhan.',
    ],
  },
  {
    id: 'sd-lalu-lintas-mini',
    no: '74',
    level: 'Pemula',
    minutes: 6,
    title: 'Lampu lalu lintas mini',
    tagline: 'Merah, hijau, lalu kuning berkedip 3 kali — pakai blok "ulangi 3 kali".',
    intro:
      'Lampu lalu lintas mengatur giliran kendaraan supaya jalan aman. Kamu akan menyusun urutan lampu dengan blok, lalu memakai blok "ulangi 3 kali" agar lampu kuning berkedip tanpa harus menyusun blok yang sama berkali-kali.',
    parts: [
      { id: 'uno', type: 'uno', x: -42, z: 0 },
      { id: 'merah', type: 'led', x: 46, z: -40, props: { color: 'red' } },
      { id: 'kuning', type: 'led', x: 46, z: -18, props: { color: 'yellow' } },
      { id: 'hijau', type: 'led', x: 46, z: 4, props: { color: 'green' } },
    ],
    wires: [
      { a: 'uno.D12', b: 'merah.SIG', note: 'LED merah dikendalikan pin D12.' },
      { a: 'uno.D11', b: 'kuning.SIG', note: 'LED kuning dikendalikan pin D11.' },
      { a: 'uno.D10', b: 'hijau.SIG', note: 'LED hijau dikendalikan pin D10.' },
      { a: 'uno.GND', b: 'merah.GND', note: 'GND LED merah.' },
      { a: 'uno.GND2', b: 'kuning.GND', note: 'GND LED kuning — Arduino Uno punya tiga pin GND.' },
      { a: 'uno.GND3', b: 'hijau.GND', note: 'GND LED hijau.' },
    ],
    blocks: WS_LALIN,
    code: CODE_LALIN,
    runHint: 'Merah 3 detik, hijau 3 detik, lalu kuning berkedip 3 kali. Tab Serial menuliskan nama lampu yang sedang menyala.',
    tryIt: [
      'Ubah "ulangi 3 kali" menjadi 5 kali.',
      'Tambahkan lampu kuning menyala sebentar sebelum merah, seperti di beberapa negara.',
      'Pakai blok "catatan" untuk menjelaskan bagian programmu kepada teman.',
    ],
    learn: [
      'Perulangan "ulangi N kali" menghemat blok: tulis sekali, dikerjakan berkali-kali.',
      'Urutan (sekuens) menentukan hasil: menukar dua blok bisa mengubah lampu yang menyala.',
      'Satu pin GND boleh dipakai bersama, tetapi Arduino Uno juga menyediakan tiga pin GND.',
    ],
  },
  {
    id: 'sd-alarm-pintu',
    no: '75',
    level: 'Pemula',
    minutes: 6,
    title: 'Alarm pintu',
    tagline: 'Sensor gerak PIR + buzzer: berbunyi saat ada yang masuk kamar.',
    intro:
      'Sensor PIR menangkap panas tubuh yang bergerak. Dengan blok "jika … lainnya", Arduino mengambil keputusan: jika ada gerakan, nyalakan lampu dan bunyikan alarm; jika tidak, semuanya diam. Inilah dasar alarm rumah dan lampu otomatis.',
    parts: [
      { id: 'uno', type: 'uno', x: -60, z: 0 },
      { id: 'pir', type: 'pir', x: 60, z: -50 },
      { id: 'alarm', type: 'buzzer', x: 60, z: 10 },
      { id: 'lampu', type: 'led', x: 60, z: 50, props: { color: 'red' } },
    ],
    wires: [
      { a: 'uno.5V', b: 'pir.VCC', note: 'Daya 5 V untuk sensor PIR.' },
      { a: 'uno.GND', b: 'pir.GND', note: 'GND sensor PIR.' },
      { a: 'uno.D2', b: 'pir.OUT', note: 'Keluaran PIR ke pin D2: HIGH saat ada gerakan.' },
      { a: 'uno.D8', b: 'alarm.SIG', note: 'Pin D8 membunyikan buzzer alarm.' },
      { a: 'uno.GND2', b: 'alarm.GND', note: 'GND buzzer.' },
      { a: 'uno.D13', b: 'lampu.SIG', note: 'Pin D13 menyalakan lampu tanda bahaya.' },
      { a: 'uno.GND3', b: 'lampu.GND', note: 'GND lampu.' },
    ],
    blocks: WS_ALARM,
    code: CODE_ALARM,
    runHint: 'Klik sensor PIR (atau aktifkan "gerakan" di panel komponen) untuk pura-pura lewat di depannya. Alarm berbunyi "tiu-tiu" dan lampu menyala.',
    tryIt: [
      'Ganti nada 880 dan 660 dengan angka lain — dengarkan bedanya.',
      'Tambahkan blok "tulis ke Serial" di bagian "lainnya" yang menulis "Aman".',
      'Ganti sensor PIR dengan tombol: pakai blok "tombol di pin 2 ditekan?".',
    ],
    learn: [
      'Blok "jika … lainnya" adalah percabangan: program memilih salah satu jalan.',
      'Sensor mengubah kejadian di dunia nyata (gerakan) menjadi sinyal listrik HIGH/LOW.',
      'Frekuensi (Hz) menentukan tinggi-rendah nada: makin besar, makin tinggi.',
    ],
  },
  {
    id: 'sd-piano-doremi',
    no: '76',
    level: 'Pemula',
    minutes: 8,
    title: 'Piano do-re-mi',
    tagline: 'Tiga tombol, tiga nada: mainkan lagu sederhana dengan buzzer.',
    intro:
      'Setiap nada punya frekuensi: do = 262 Hz, re = 294 Hz, mi = 330 Hz. Breadboard membagi daya 5 V dan GND ke tiga tombol. Blok "jika … atau jika" memeriksa tombol satu per satu dan memainkan nada yang sesuai.',
    parts: [
      { id: 'uno', type: 'uno', x: -110, z: -20 },
      { id: 'bb', type: 'breadboard', x: 0, z: 42 },
      { id: 'tDo', type: 'button', x: 100, z: -60 },
      { id: 'tRe', type: 'button', x: 100, z: -25 },
      { id: 'tMi', type: 'button', x: 100, z: 10 },
      { id: 'buzzer', type: 'buzzer', x: 100, z: 60 },
    ],
    wires: [
      { a: 'uno.5V', b: 'bb.TP2', note: 'Salurkan 5 V ke rel (+) breadboard.' },
      { a: 'uno.GND', b: 'bb.TN2', note: 'Salurkan GND ke rel (−) breadboard.' },
      { a: 'bb.TP6', b: 'tDo.VCC', note: 'Daya tombol do.' },
      { a: 'bb.TN6', b: 'tDo.GND', note: 'GND tombol do.' },
      { a: 'uno.D2', b: 'tDo.OUT', note: 'Tombol do ke pin D2.' },
      { a: 'bb.TP10', b: 'tRe.VCC', note: 'Daya tombol re.' },
      { a: 'bb.TN10', b: 'tRe.GND', note: 'GND tombol re.' },
      { a: 'uno.D3', b: 'tRe.OUT', note: 'Tombol re ke pin D3.' },
      { a: 'bb.TP14', b: 'tMi.VCC', note: 'Daya tombol mi.' },
      { a: 'bb.TN14', b: 'tMi.GND', note: 'GND tombol mi.' },
      { a: 'uno.D4', b: 'tMi.OUT', note: 'Tombol mi ke pin D4.' },
      { a: 'uno.D8', b: 'buzzer.SIG', note: 'Pin D8 memainkan nada di buzzer.' },
      { a: 'uno.GND2', b: 'buzzer.GND', note: 'GND buzzer.' },
    ],
    blocks: WS_PIANO,
    code: CODE_PIANO,
    runHint: 'Klik tombol satu per satu: do, re, mi. Coba mainkan "mi re do re mi mi mi".',
    tryIt: [
      'Tambahkan tombol keempat di pin D5 untuk nada fa.',
      'Ubah lama nada dari 250 ms menjadi 500 ms.',
      'Ganti not di tiap tombol untuk membuat tangga nada sendiri.',
    ],
    learn: [
      'Bunyi adalah getaran; frekuensi = jumlah getaran per detik (Hz).',
      '"jika … atau jika …" memeriksa syarat berurutan dan menjalankan yang pertama benar.',
      'Breadboard membagi satu sumber 5 V dan GND ke banyak komponen.',
    ],
  },
  {
    id: 'sd-termometer-warna',
    no: '77',
    level: 'Pemula',
    minutes: 8,
    title: 'Termometer warna',
    tagline: 'Sensor DHT11 membaca suhu, LED RGB menunjukkan dingin (biru), nyaman (hijau), atau panas (merah).',
    intro:
      'Kita merasakan panas dan dingin, tetapi berapa derajat tepatnya? Sensor DHT11 mengukur suhu udara. Hasilnya disimpan di variabel "suhu", lalu dibandingkan dengan batas 25 °C dan 31 °C untuk memilih warna LED RGB.',
    parts: [
      { id: 'uno', type: 'uno', x: -60, z: 0 },
      { id: 'dht', type: 'dht', x: 60, z: -40, props: { temp: 28, hum: 65 } },
      { id: 'rgb', type: 'rgb', x: 60, z: 30 },
    ],
    wires: [
      { a: 'uno.5V', b: 'dht.VCC', note: 'Daya 5 V untuk sensor DHT11.' },
      { a: 'uno.GND', b: 'dht.GND', note: 'GND sensor DHT11.' },
      { a: 'uno.D2', b: 'dht.DATA', note: 'Data suhu dikirim lewat pin D2.' },
      { a: 'uno.D9', b: 'rgb.R', note: 'Pin D9 (PWM) mengatur cahaya merah.' },
      { a: 'uno.D10', b: 'rgb.G', note: 'Pin D10 (PWM) mengatur cahaya hijau.' },
      { a: 'uno.D11', b: 'rgb.B', note: 'Pin D11 (PWM) mengatur cahaya biru.' },
      { a: 'uno.GND2', b: 'rgb.GND', note: 'GND bersama LED RGB.' },
    ],
    blocks: WS_TERMO,
    code: CODE_TERMO,
    runHint: 'Suhu awal 28 °C → hijau. Klik sensor DHT11 lalu ubah suhunya menjadi 20 °C (biru) atau 35 °C (merah).',
    tryIt: [
      'Ubah batas suhu "nyaman" menjadi 27 °C.',
      'Tambahkan warna kuning untuk suhu 29–31 °C dengan cabang "atau jika" baru.',
      'Tampilkan juga kelembapan udara di Serial memakai blok DHT11 "kelembapan".',
    ],
    learn: [
      'Variabel adalah kotak penyimpan nilai, misalnya suhu yang baru diukur.',
      'Perbandingan (<, >) menghasilkan benar atau salah untuk blok "jika".',
      'LED RGB mencampur cahaya merah, hijau, dan biru menjadi banyak warna.',
    ],
  },
  {
    id: 'sd-kuis-tombol',
    no: '78',
    level: 'Pemula',
    minutes: 10,
    title: 'Kuis tombol cepat tepat',
    tagline: 'Dua pemain berlomba menekan tombol — siapa paling cepat, lampunya menyala dan skornya bertambah.',
    intro:
      'Seperti lomba cerdas cermat: setelah soal dibacakan, pemain menekan tombolnya. Arduino memeriksa tombol ribuan kali per detik, jadi yang pertama ditekan langsung ketahuan. Skor tiap pemain disimpan di variabel skor1 dan skor2.',
    parts: [
      { id: 'uno', type: 'uno', x: -110, z: -20 },
      { id: 'bb', type: 'breadboard', x: 0, z: 42 },
      { id: 'tombol1', type: 'button', x: 100, z: -60 },
      { id: 'tombol2', type: 'button', x: 100, z: -20 },
      { id: 'lampu1', type: 'led', x: 100, z: 25, props: { color: 'red' } },
      { id: 'lampu2', type: 'led', x: 100, z: 55, props: { color: 'blue' } },
      { id: 'bel', type: 'buzzer', x: -110, z: 75 },
    ],
    wires: [
      { a: 'uno.5V', b: 'bb.TP2', note: 'Salurkan 5 V ke rel (+) breadboard.' },
      { a: 'uno.GND', b: 'bb.TN2', note: 'Salurkan GND ke rel (−) breadboard.' },
      { a: 'bb.TP6', b: 'tombol1.VCC', note: 'Daya tombol pemain 1.' },
      { a: 'bb.TN6', b: 'tombol1.GND', note: 'GND tombol pemain 1.' },
      { a: 'uno.D2', b: 'tombol1.OUT', note: 'Tombol pemain 1 ke pin D2.' },
      { a: 'bb.TP10', b: 'tombol2.VCC', note: 'Daya tombol pemain 2.' },
      { a: 'bb.TN10', b: 'tombol2.GND', note: 'GND tombol pemain 2.' },
      { a: 'uno.D3', b: 'tombol2.OUT', note: 'Tombol pemain 2 ke pin D3.' },
      { a: 'uno.D12', b: 'lampu1.SIG', note: 'Lampu merah pemain 1 di pin D12.' },
      { a: 'bb.TN14', b: 'lampu1.GND', note: 'GND lampu pemain 1.' },
      { a: 'uno.D11', b: 'lampu2.SIG', note: 'Lampu biru pemain 2 di pin D11.' },
      { a: 'bb.TN16', b: 'lampu2.GND', note: 'GND lampu pemain 2.' },
      { a: 'uno.D8', b: 'bel.SIG', note: 'Bel tanda pemenang di pin D8.' },
      { a: 'uno.GND2', b: 'bel.GND', note: 'GND bel.' },
    ],
    blocks: WS_KUIS,
    code: CODE_KUIS,
    runHint: 'Klik tombol pemain 1 atau pemain 2. Lampu pemenang menyala, bel berbunyi, dan skor tampil di tab Serial.',
    tryIt: [
      'Tambahkan bunyi berbeda untuk tiap pemain.',
      'Buat pemenang jika skornya sudah 5: tulis "JUARA!" di Serial.',
      'Tambahkan pemain ketiga dengan tombol di pin D4 dan lampu di pin D10.',
    ],
    learn: [
      'Variabel skor bertambah 1 setiap kali menang — inilah cara komputer menghitung.',
      'Blok "gabungkan" menyusun teks dan angka menjadi satu kalimat.',
      'Arduino memeriksa tombol sangat cepat, jadi yang ditekan duluan terdeteksi lebih dulu.',
    ],
  },

  // ════════════ Berpikir komputasional (SMP Informatika / Koding & KA) ════════════
  {
    id: 'ct-bilangan-biner',
    no: '79',
    level: 'Menengah',
    minutes: 10,
    title: 'Bilangan biner 8 LED',
    tagline: 'Setiap tekan tombol, angka bertambah 1 dan tampil sebagai biner di 8 LED (74HC595).',
    intro:
      'Komputer menyimpan semua angka sebagai deretan 0 dan 1 (bit). Delapan LED di modul 74HC595 mewakili 8 bit = 1 byte: LED menyala berarti 1, padam berarti 0. LED paling kanan bernilai 1, lalu 2, 4, 8, … sampai 128. Tekan tombol dan amati pola bit untuk 1, 2, 3, 4 …',
    parts: [
      { id: 'uno', type: 'uno', x: -50, z: 0 },
      { id: 'sr', type: 'sr595', x: 70, z: -30 },
      { id: 'tombol', type: 'button', x: 70, z: 40 },
    ],
    wires: [
      { a: 'uno.5V', b: 'sr.VCC', note: 'Daya 5 V modul 74HC595.' },
      { a: 'uno.GND', b: 'sr.GND', note: 'GND modul 74HC595.' },
      { a: 'uno.D11', b: 'sr.DS', note: 'D11 → DS: bit dikirim satu per satu.' },
      { a: 'uno.D12', b: 'sr.SHCP', note: 'D12 → SHCP: detak penggeser bit.' },
      { a: 'uno.D8', b: 'sr.STCP', note: 'D8 → STCP: tampilkan 8 bit sekaligus.' },
      { a: 'uno.3V3', b: 'tombol.VCC', note: 'Daya tombol (3,3 V sudah terbaca HIGH oleh Uno).' },
      { a: 'uno.GND2', b: 'tombol.GND', note: 'GND tombol.' },
      { a: 'uno.D2', b: 'tombol.OUT', note: 'Tombol "tambah 1" ke pin D2.' },
    ],
    code: `// Bilangan biner dengan 8 LED (modul 74HC595).
// Setiap tombol ditekan, angka bertambah 1 dan tampil sebagai 8 bit.
const int DS = 11;      // data
const int SHCP = 12;    // detak geser
const int STCP = 8;     // detak tampil (latch)
const int TOMBOL = 2;

byte angka = 0;         // 0..255 (8 bit)
bool tadiDitekan = false;

// kirim 8 bit ke LED
void tampil(byte n) {
  digitalWrite(STCP, LOW);
  shiftOut(DS, SHCP, MSBFIRST, n);  // bit 7 (nilai 128) dikirim dulu
  digitalWrite(STCP, HIGH);
}

// tulis angka desimal dan bentuk binernya, mis. 5 = 00000101
void cetakBiner(byte n) {
  Serial.print(n);
  Serial.print(" = ");
  for (int bit = 7; bit >= 0; bit--) {
    Serial.print(bitRead(n, bit));
  }
  Serial.println();
}

void setup() {
  pinMode(DS, OUTPUT);
  pinMode(SHCP, OUTPUT);
  pinMode(STCP, OUTPUT);
  pinMode(TOMBOL, INPUT);
  Serial.begin(9600);
  Serial.println("Tekan tombol untuk menambah 1");
  tampil(angka);
  cetakBiner(angka);
}

void loop() {
  bool ditekan = digitalRead(TOMBOL) == HIGH;
  if (ditekan && !tadiDitekan) {   // hanya saat baru ditekan
    angka++;                       // 255 + 1 kembali ke 0 (meluap)
    tampil(angka);
    cetakBiner(angka);
  }
  tadiDitekan = ditekan;
  delay(20);
}
`,
    runHint: 'Klik tombol berkali-kali. LED menunjukkan 1, 10, 11, 100, 101 … dan tab Serial menuliskan angka desimal = biner.',
    tryIt: [
      'Tebak dulu: LED mana saja yang menyala untuk angka 10? Lalu buktikan.',
      'Ubah angka++ menjadi angka = angka * 2 — lampu "melompat" ke kiri. Mengapa?',
      'Ganti MSBFIRST menjadi LSBFIRST dan amati urutan LED terbalik.',
    ],
    learn: [
      'Satu bit bernilai 0 atau 1; 8 bit = 1 byte dapat menyimpan 0 sampai 255.',
      'Nilai tiap bit dari kanan: 1, 2, 4, 8, 16, 32, 64, 128 (pangkat dua).',
      'Variabel byte meluap: 255 + 1 kembali menjadi 0.',
      'Deteksi tepi (tadiDitekan) membuat satu tekanan hanya dihitung sekali.',
    ],
  },
  {
    id: 'ct-kode-morse',
    no: '80',
    level: 'Menengah',
    minutes: 10,
    title: 'Pemancar kode Morse',
    tagline: 'Ketik pesan di Serial Monitor — Arduino mengirimnya sebagai titik-garis lewat lampu dan bunyi.',
    intro:
      'Kode Morse adalah salah satu kode digital tertua: setiap huruf diubah menjadi titik (sinyal pendek) dan garis (sinyal panjang). SOS = ... --- ... Program ini memakai larik (array) sebagai tabel terjemahan: huruf A ada di indeks 0, B di indeks 1, dan seterusnya.',
    parts: [
      { id: 'uno', type: 'uno', x: -50, z: 0 },
      { id: 'lampu', type: 'led', x: 60, z: -30, props: { color: 'yellow' } },
      { id: 'bunyi', type: 'buzzer', x: 60, z: 25 },
    ],
    wires: [
      { a: 'uno.D13', b: 'lampu.SIG', note: 'Lampu sinyal di pin D13.' },
      { a: 'uno.GND', b: 'lampu.GND', note: 'GND lampu.' },
      { a: 'uno.D8', b: 'bunyi.SIG', note: 'Buzzer sinyal di pin D8.' },
      { a: 'uno.GND2', b: 'bunyi.GND', note: 'GND buzzer.' },
    ],
    code: `// Pemancar kode Morse: teks dari Serial -> lampu & bunyi.
const int LAMPU = 13;
const int BUZZER = 8;
const int SATUAN = 120;   // lama satu titik (ms)

// tabel kode: indeks 0 = A, 1 = B, ... 25 = Z
const char* HURUF[26] = {
  ".-", "-...", "-.-.", "-..", ".", "..-.", "--.", "....", "..", ".---",
  "-.-", ".-..", "--", "-.", "---", ".--.", "--.-", ".-.", "...", "-",
  "..-", "...-", ".--", "-..-", "-.--", "--.."
};
// indeks 0 = angka 0, ... 9 = angka 9
const char* ANGKA[10] = {
  "-----", ".----", "..---", "...--", "....-",
  ".....", "-....", "--...", "---..", "----."
};

// satu sinyal: titik = 1 satuan, garis = 3 satuan
void sinyal(int lama) {
  digitalWrite(LAMPU, HIGH);
  tone(BUZZER, 700);
  delay(lama);
  digitalWrite(LAMPU, LOW);
  noTone(BUZZER);
  delay(SATUAN);          // jeda antarsinyal
}

void kirimHuruf(char c) {
  String kode = "";
  if (c >= 'A' && c <= 'Z') {
    kode = HURUF[c - 'A'];
  } else if (c >= '0' && c <= '9') {
    kode = ANGKA[c - '0'];
  } else if (c == ' ') {
    Serial.print("/ ");
    delay(SATUAN * 4);    // jeda antarkata
    return;
  } else {
    return;               // tanda lain dilewati
  }
  Serial.print(kode);
  Serial.print(" ");
  for (int i = 0; i < kode.length(); i++) {
    if (kode[i] == '.') {
      sinyal(SATUAN);
    } else {
      sinyal(SATUAN * 3);
    }
  }
  delay(SATUAN * 2);      // jeda antarhuruf
}

void setup() {
  pinMode(LAMPU, OUTPUT);
  pinMode(BUZZER, OUTPUT);
  Serial.begin(9600);
  Serial.println("Ketik pesan lalu Enter, contoh: SOS");
}

void loop() {
  if (Serial.available() > 0) {
    String pesan = Serial.readStringUntil('\\n');
    pesan.trim();
    pesan.toUpperCase();
    Serial.print(pesan);
    Serial.print(" -> ");
    for (int i = 0; i < pesan.length(); i++) {
      kirimHuruf(pesan[i]);
    }
    Serial.println();
  }
}
`,
    runHint: 'Buka tab Serial, ketik SOS lalu kirim. Lampu dan buzzer berkedip ... --- ... dan Serial menuliskan kodenya.',
    tryIt: [
      'Kirim namamu dan catat kode Morse-nya di LKPD.',
      'Ubah SATUAN menjadi 60 supaya pengiriman dua kali lebih cepat.',
      'Minta teman menebak pesan hanya dari bunyinya.',
    ],
    learn: [
      'Encoding: mengubah informasi (huruf) menjadi kode lain (titik-garis) dengan aturan tetap.',
      'Larik (array) adalah tabel; huruf - \'A\' menghitung nomor indeksnya.',
      'Perulangan for memproses teks huruf demi huruf.',
    ],
  },
  {
    id: 'ct-sandi-caesar',
    no: '81',
    level: 'Menengah',
    minutes: 12,
    title: 'Mesin sandi Caesar',
    tagline: 'Putar kenop untuk memilih kunci, ketik pesan rahasia, dan lihat sandinya di LCD.',
    intro:
      'Julius Caesar menyandikan pesan dengan menggeser setiap huruf sejauh beberapa langkah dalam abjad: dengan kunci 3, A menjadi D dan HALO menjadi KDOR. Kenop (potensiometer) memilih kunci 0–25. Ketik pesan di Serial untuk menyandikan; awali dengan tanda ? untuk membuka sandi.',
    parts: [
      { id: 'uno', type: 'uno', x: -110, z: -20 },
      { id: 'bb', type: 'breadboard', x: 0, z: 42 },
      { id: 'kenop', type: 'pot', x: 100, z: 60, props: { value: 0.13 } },
      { id: 'lcd', type: 'lcd', x: 70, z: -50 },
    ],
    wires: [
      { a: 'uno.5V', b: 'bb.TP2', note: 'Salurkan 5 V ke rel (+) breadboard.' },
      { a: 'uno.GND', b: 'bb.TN2', note: 'Salurkan GND ke rel (−) breadboard.' },
      { a: 'bb.TP8', b: 'kenop.VCC', note: 'Ujung atas kenop ke 5 V.' },
      { a: 'bb.TN8', b: 'kenop.GND', note: 'Ujung bawah kenop ke GND.' },
      { a: 'uno.A0', b: 'kenop.OUT', note: 'Keluaran kenop dibaca pin A0 untuk memilih kunci.' },
      { a: 'bb.TP14', b: 'lcd.VCC', note: 'Daya 5 V LCD.' },
      { a: 'bb.TN14', b: 'lcd.GND', note: 'GND LCD.' },
      { a: 'uno.SDA', b: 'lcd.SDA', note: 'Jalur data I2C LCD.' },
      { a: 'uno.SCL', b: 'lcd.SCL', note: 'Jalur detak I2C LCD.' },
    ],
    code: `// Mesin sandi Caesar: geser huruf sejauh "kunci" langkah.
#include <LiquidCrystal_I2C.h>

LiquidCrystal_I2C lcd(0x27, 16, 2);
const int KENOP = A0;
int kunci = 0;

// geser satu huruf; huruf besar & kecil berputar di dalam abjad (Z -> A)
char geserHuruf(char c, int k) {
  if (c >= 'A' && c <= 'Z') return 'A' + (c - 'A' + k + 26) % 26;
  if (c >= 'a' && c <= 'z') return 'a' + (c - 'a' + k + 26) % 26;
  return c;               // spasi & tanda baca tetap
}

String caesar(String teks, int k) {
  String hasil = "";
  for (int i = 0; i < teks.length(); i++) {
    hasil += geserHuruf(teks[i], k);
  }
  return hasil;
}

// kenop 0..1023 dibagi rata menjadi 26 bagian -> kunci 0..25
int bacaKunci() {
  return map(analogRead(KENOP), 0, 1024, 0, 26);
}

void setup() {
  Serial.begin(9600);
  lcd.init();
  lcd.backlight();
  kunci = bacaKunci();
  lcd.setCursor(0, 0);
  lcd.print("Kunci Caesar: ");
  lcd.print(kunci);
  Serial.println("Ketik pesan untuk disandikan.");
  Serial.println("Awali dengan ? untuk membuka sandi, contoh: ?KDOR");
}

void loop() {
  int baru = bacaKunci();
  if (baru != kunci) {            // kenop diputar
    kunci = baru;
    lcd.setCursor(0, 0);
    lcd.print("Kunci Caesar:   ");
    lcd.setCursor(14, 0);
    lcd.print(kunci);
  }
  if (Serial.available() > 0) {
    String pesan = Serial.readStringUntil('\\n');
    pesan.trim();
    String hasil;
    if (pesan.startsWith("?")) {  // buka sandi = geser mundur
      pesan = pesan.substring(1);
      hasil = caesar(pesan, -kunci);
      Serial.print("Sandi : ");
      Serial.println(pesan);
      Serial.print("Asli  : ");
    } else {
      hasil = caesar(pesan, kunci);
      Serial.print("Asli  : ");
      Serial.println(pesan);
      Serial.print("Sandi : ");
    }
    Serial.println(hasil);
    lcd.setCursor(0, 1);
    lcd.print("                ");
    lcd.setCursor(0, 1);
    lcd.print(hasil);
  }
  delay(50);
}
`,
    runHint: 'Kunci awal 3. Di tab Serial kirim HALO → sandinya KDOR muncul di Serial dan LCD. Kirim ?KDOR untuk membukanya. Putar kenop untuk mengganti kunci.',
    tryIt: [
      'Sandikan namamu dengan kunci 13 (ROT13), lalu sandikan hasilnya sekali lagi. Apa yang terjadi?',
      'Tukar pesan bersandi dengan teman; beri tahu kuncinya secara lisan saja.',
      'Coba pecahkan sandi tanpa kunci: kirim ?pesan dengan semua kunci 1–25 (brute force).',
    ],
    learn: [
      'Algoritma = langkah-langkah pasti; sandi Caesar menggeser setiap huruf sejauh k.',
      'Operasi sisa bagi (% 26) membuat abjad berputar: setelah Z kembali ke A.',
      'Membuka sandi = menjalankan algoritma yang sama dengan kunci negatif.',
      'Sandi Caesar mudah dipecahkan karena hanya ada 25 kunci — kriptografi modern jauh lebih kuat.',
    ],
  },
  {
    id: 'ct-bubble-sort',
    no: '82',
    level: 'Menengah',
    minutes: 12,
    title: 'Visualisasi bubble sort',
    tagline: 'Dua belas warna diacak, lalu diurutkan langkah demi langkah di cincin NeoPixel.',
    intro:
      'Algoritma pengurutan menyusun data dari kecil ke besar. Bubble sort membandingkan dua tetangga (lampu putih); bila urutannya salah, keduanya ditukar. Setelah setiap putaran, nilai terbesar "menggelembung" ke ujung. Nilai kecil berwarna biru, nilai besar berwarna merah.',
    parts: [
      { id: 'uno', type: 'uno', x: -60, z: 0 },
      { id: 'cincin', type: 'neopixel', x: 70, z: -30 },
      { id: 'tombol', type: 'button', x: 70, z: 50 },
    ],
    wires: [
      { a: 'uno.5V', b: 'cincin.VCC', note: 'Daya 5 V cincin NeoPixel.' },
      { a: 'uno.GND', b: 'cincin.GND', note: 'GND cincin NeoPixel.' },
      { a: 'uno.D6', b: 'cincin.DIN', note: 'Data warna lewat pin D6.' },
      { a: 'uno.3V3', b: 'tombol.VCC', note: 'Daya tombol (3,3 V terbaca HIGH oleh Uno).' },
      { a: 'uno.GND2', b: 'tombol.GND', note: 'GND tombol.' },
      { a: 'uno.D2', b: 'tombol.OUT', note: 'Tombol "urutkan" ke pin D2.' },
    ],
    code: `// Visualisasi bubble sort di cincin NeoPixel 12 LED.
#include <Adafruit_NeoPixel.h>

const int PIN_NEO = 6;
const int TOMBOL = 2;
const int N = 12;
const int JEDA = 80;      // ms per langkah (perbesar agar lebih lambat)

Adafruit_NeoPixel cincin(N, PIN_NEO, NEO_GRB + NEO_KHZ800);
int data[N];
int jumlahBanding = 0;
int jumlahTukar = 0;

// nilai 1..12 -> warna dari biru (kecil) ke merah (besar)
uint32_t warnaNilai(int v) {
  int merah = map(v, 1, N, 0, 255);
  return cincin.Color(merah, 20, 255 - merah);
}

// gambar semua nilai; lampu a & b (yang sedang dibandingkan) putih
void tampil(int a, int b) {
  for (int i = 0; i < N; i++) {
    if (i == a || i == b) {
      cincin.setPixelColor(i, cincin.Color(255, 255, 255));
    } else {
      cincin.setPixelColor(i, warnaNilai(data[i]));
    }
  }
  cincin.show();
}

void cetak() {
  for (int i = 0; i < N; i++) {
    Serial.print(data[i]);
    if (i < N - 1) Serial.print(",");
  }
  Serial.println();
}

// isi 1..12 lalu acak (algoritma Fisher-Yates)
void acak() {
  for (int i = 0; i < N; i++) data[i] = i + 1;
  for (int i = N - 1; i > 0; i--) {
    int j = random(0, i + 1);
    int t = data[i];
    data[i] = data[j];
    data[j] = t;
  }
}

void bubbleSort() {
  jumlahBanding = 0;
  jumlahTukar = 0;
  for (int putaran = 0; putaran < N - 1; putaran++) {
    bool adaTukar = false;
    for (int i = 0; i < N - 1 - putaran; i++) {
      jumlahBanding++;
      tampil(i, i + 1);
      delay(JEDA);
      if (data[i] > data[i + 1]) {     // urutan salah -> tukar
        int t = data[i];
        data[i] = data[i + 1];
        data[i + 1] = t;
        jumlahTukar++;
        adaTukar = true;
        tampil(i, i + 1);
        delay(JEDA);
      }
    }
    Serial.print("Putaran ");
    Serial.print(putaran + 1);
    Serial.print(": ");
    cetak();
    if (!adaTukar) break;              // sudah urut, berhenti lebih awal
  }
  tampil(-1, -1);
  Serial.print("Selesai! Perbandingan: ");
  Serial.print(jumlahBanding);
  Serial.print(", penukaran: ");
  Serial.println(jumlahTukar);
}

void setup() {
  pinMode(TOMBOL, INPUT);
  Serial.begin(9600);
  cincin.begin();
  cincin.setBrightness(80);
  randomSeed(analogRead(A0));
  acak();
  tampil(-1, -1);
  Serial.print("Data acak: ");
  cetak();
  Serial.println("Tekan tombol untuk mulai mengurutkan.");
}

void loop() {
  if (digitalRead(TOMBOL) == HIGH) {
    bubbleSort();
    delay(3000);
    acak();                            // siapkan data baru
    tampil(-1, -1);
    Serial.print("Data acak baru: ");
    cetak();
  }
}
`,
    runHint: 'Klik tombol. Dua lampu putih menandai pasangan yang dibandingkan; amati warna merah bergeser ke ujung. Tab Serial mencatat data setiap putaran.',
    tryIt: [
      'Ubah JEDA menjadi 300 supaya setiap langkah mudah diikuti.',
      'Catat jumlah perbandingan dan penukaran beberapa kali. Apakah selalu sama?',
      'Ubah tanda > menjadi < — data diurutkan dari besar ke kecil.',
    ],
    learn: [
      'Bubble sort membandingkan dua tetangga dan menukarnya bila urutannya salah.',
      'Setiap putaran memastikan satu nilai terbesar sampai di posisi akhirnya.',
      'Untuk N data, perbandingan terbanyak N×(N−1)/2 = 66 untuk 12 data.',
      'Berhenti lebih awal (adaTukar) menghemat langkah bila data sudah urut.',
    ],
  },
  {
    id: 'ct-status-tanah',
    no: '83',
    level: 'Menengah',
    minutes: 10,
    title: 'Status tanah: jika bertingkat',
    tagline: 'Empat lampu menunjukkan tanah kering, agak kering, pas, atau terlalu basah.',
    intro:
      'Satu syarat saja kadang tidak cukup. "Jika bertingkat" (if – else if – else) memeriksa beberapa batas berurutan: di bawah 30% kering, di bawah 60% agak kering, di bawah 85% pas, sisanya terlalu basah. Urutan pemeriksaan penting — coba tukar urutannya dan lihat apa yang salah!',
    parts: [
      { id: 'uno', type: 'uno', x: -110, z: -20 },
      { id: 'bb', type: 'breadboard', x: 0, z: 42 },
      { id: 'pot', type: 'soil', x: -120, z: 80, props: { moisture: 25 } },
      { id: 'merah', type: 'led', x: 100, z: -60, props: { color: 'red' } },
      { id: 'kuning', type: 'led', x: 100, z: -30, props: { color: 'yellow' } },
      { id: 'hijau', type: 'led', x: 100, z: 0, props: { color: 'green' } },
      { id: 'biru', type: 'led', x: 100, z: 30, props: { color: 'blue' } },
    ],
    wires: [
      { a: 'uno.5V', b: 'bb.TP2', note: 'Salurkan 5 V ke rel (+) breadboard.' },
      { a: 'uno.GND', b: 'bb.TN2', note: 'Salurkan GND ke rel (−) breadboard.' },
      { a: 'bb.TP4', b: 'pot.VCC', note: 'Daya sensor kelembapan tanah.' },
      { a: 'bb.TN4', b: 'pot.GND', note: 'GND sensor tanah.' },
      { a: 'uno.A0', b: 'pot.AO', note: 'Keluaran analog sensor tanah ke A0.' },
      { a: 'uno.D12', b: 'merah.SIG', note: 'Lampu merah (kering) di D12.' },
      { a: 'bb.TN10', b: 'merah.GND', note: 'GND lampu merah.' },
      { a: 'uno.D11', b: 'kuning.SIG', note: 'Lampu kuning (agak kering) di D11.' },
      { a: 'bb.TN12', b: 'kuning.GND', note: 'GND lampu kuning.' },
      { a: 'uno.D10', b: 'hijau.SIG', note: 'Lampu hijau (pas) di D10.' },
      { a: 'bb.TN14', b: 'hijau.GND', note: 'GND lampu hijau.' },
      { a: 'uno.D9', b: 'biru.SIG', note: 'Lampu biru (terlalu basah) di D9.' },
      { a: 'bb.TN16', b: 'biru.GND', note: 'GND lampu biru.' },
    ],
    blocks: WS_TANAH,
    code: CODE_TANAH,
    runHint: 'Kelembapan awal 25% → lampu merah. Klik pot tanaman lalu ubah kelembapan ke 50%, 70%, dan 95% — lampu berganti kuning, hijau, biru.',
    tryIt: [
      'Tukar urutan cabang: periksa "< 85" lebih dulu daripada "< 30". Mengapa lampu hijau selalu menang?',
      'Tambahkan buzzer yang berbunyi hanya saat tanah kering.',
      'Ganti batas 30/60/85 sesuai kebutuhan tanaman kaktus (lebih kering).',
    ],
    learn: [
      'if – else if – else memeriksa syarat dari atas; hanya cabang pertama yang benar yang dijalankan.',
      'map() mengubah bacaan 940–120 menjadi persen 0–100; constrain() menjaga hasil tetap 0–100.',
      'Fungsi "padamkan_semua" dipakai ulang agar hanya satu lampu yang menyala.',
    ],
  },
  {
    id: 'ct-pola-lampu',
    no: '84',
    level: 'Menengah',
    minutes: 10,
    title: 'Pola & perulangan lampu',
    tagline: 'Lima LED membuat animasi: berjalan, berjalan balik, dan berkedip — semuanya dengan perulangan.',
    intro:
      'Pola adalah sesuatu yang berulang secara teratur. Dengan perulangan "hitung i dari 2 sampai 6", satu blok bisa menyalakan lima lampu bergantian karena nomor pin disimpan di variabel i. Cari pola pada animasinya, lalu buat pola ciptaanmu sendiri!',
    parts: [
      { id: 'uno', type: 'uno', x: -110, z: -20 },
      { id: 'bb', type: 'breadboard', x: 0, z: 42 },
      { id: 'l2', type: 'led', x: 100, z: -70, props: { color: 'red' } },
      { id: 'l3', type: 'led', x: 100, z: -45, props: { color: 'yellow' } },
      { id: 'l4', type: 'led', x: 100, z: -20, props: { color: 'green' } },
      { id: 'l5', type: 'led', x: 100, z: 5, props: { color: 'blue' } },
      { id: 'l6', type: 'led', x: 100, z: 30, props: { color: 'white' } },
    ],
    wires: [
      { a: 'uno.GND', b: 'bb.TN2', note: 'Salurkan GND ke rel (−) breadboard untuk kelima LED.' },
      { a: 'uno.D2', b: 'l2.SIG', note: 'LED merah di pin D2.' },
      { a: 'bb.TN6', b: 'l2.GND', note: 'GND LED merah.' },
      { a: 'uno.D3', b: 'l3.SIG', note: 'LED kuning di pin D3.' },
      { a: 'bb.TN8', b: 'l3.GND', note: 'GND LED kuning.' },
      { a: 'uno.D4', b: 'l4.SIG', note: 'LED hijau di pin D4.' },
      { a: 'bb.TN10', b: 'l4.GND', note: 'GND LED hijau.' },
      { a: 'uno.D5', b: 'l5.SIG', note: 'LED biru di pin D5.' },
      { a: 'bb.TN12', b: 'l5.GND', note: 'GND LED biru.' },
      { a: 'uno.D6', b: 'l6.SIG', note: 'LED putih di pin D6.' },
      { a: 'bb.TN14', b: 'l6.GND', note: 'GND LED putih.' },
    ],
    blocks: WS_POLA,
    code: CODE_POLA,
    runHint: 'Amati tiga pola bergantian: lampu berjalan ke kanan, berjalan balik, lalu semua berkedip 3 kali. Tab Serial menuliskan nama pola.',
    tryIt: [
      'Ubah langkah perulangan menjadi 2: hanya LED pin 2, 4, 6 yang menyala.',
      'Buat pola "mengisi": lampu menyala satu per satu tanpa dipadamkan, lalu padam semua.',
      'Gabungkan dua perulangan agar lampu berjalan bolak-balik 3 kali.',
    ],
    learn: [
      'Perulangan dengan penghitung (for) mengubah nilai i setiap putaran: 2, 3, 4, 5, 6.',
      'Nomor pin boleh diambil dari variabel, sehingga satu blok mengendalikan banyak lampu.',
      'Perulangan bersarang (perulangan di dalam perulangan) membuat pola yang lebih rumit.',
    ],
  },
];

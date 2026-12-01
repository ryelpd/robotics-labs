# DEV-IO — Simulator Arduino & ESP32 3D

**DEV-IO** adalah simulator elektronika, mikrokontroler, IoT, dan robotika 3D interaktif berbasis web. Pengguna dapat merangkai komponen secara visual di meja kerja 3D, menulis sketsa Arduino C++, menjalankan simulasi fisika & rangkaian secara real-time, serta memantau Serial Monitor dan peta lintasan robot 2D langsung dari browser.

🔗 **Live Demo:** https://fable-robotics-microcontroller.ryelpd.workers.dev

---

## Fitur Utama

- **Meja Kerja 3D Interaktif (Three.js + React Three Fiber)**
  - Model 3D prosedural dengan silkscreen PCB, indikator LED/glow dinamis, layar karakter/piksel real-time, dan animasi mekanik (servo, motor roda, pompa air & tetesan air, pot bunga & tanah dinamis).
  - Pemasangan kabel jumper dengan kurva Bezier 3D, panduan langkah demi langkah, dan fitur **Rangkai Otomatis**.
- **2 Papan Mikrokontroler**
  - **Arduino Uno R3** (ATmega328P, logika 5 V, ADC 10-bit, PWM, I²C `A4/A5`).
  - **ESP32 DevKit V1** (30-pin, logika 3,3 V, ADC 12-bit, I²C `D21/D22`, SPI `D18/D19/D23`, simulasi `WiFi` & `HTTPClient` GET/POST dengan balasan server yang bisa diatur).
- **ESP32 IoT sungguhan + Ponsel Virtual**
  - Pustaka standar: **ArduinoJson** (`JsonDocument`, `serializeJson`/`deserializeJson`, nilai bawaan `|`), **WebServer** (ESP32 menyajikan halaman web, `server.on`, `server.arg`), dan **PubSubClient** (MQTT: publish, subscribe, callback `byte* payload`).
  - Tombol **📱 Ponsel** membuka ponsel virtual: aplikasi **Browser** menampilkan halaman dari ESP32 (HTML disanitasi, tautan & form diteruskan ke papan) dan aplikasi **MQTT** berisi topik, grafik nilai, tombol ON/OFF, dan form kirim pesan ke broker lokal.
  - Fungsi sebagai callback, `strcmp`/`atoi`/`sprintf`/`dtostrf`, dan galat berbahasa Indonesia untuk pola yang belum didukung (lambda, range-for).
- **Fitur khas ESP32 (Paket 2)**
  - **PWM `ledc`**: API core 3.x (`ledcAttach`, `ledcWrite(pin, …)`, `ledcFade`) maupun 2.x (`ledcSetup`/`ledcAttachPin`/`ledcWrite(kanal, …)`), `ledcWriteTone`/`ledcWriteNote`, cek batas frekuensi × resolusi ≤ 80 MHz, dan servo lewat PWM 50 Hz.
  - **`dacWrite`** (GPIO25/26), **`touchRead`** dengan komponen *pelat sentuh* (klik & tahan di meja), dan objek `ESP` (`ESP.restart()`, `ESP.getFreeHeap()`, …).
  - **Preferences (flash NVS)**: data `putInt`/`getString`/… bertahan walau daya dicabut atau halaman dimuat ulang; Inspector ESP32 menampilkan isinya, memperingatkan tipe yang tidak cocok dan penulisan berlebihan.
  - **Deep sleep & light sleep**: bangun oleh timer, tombol (`ext0`), atau sentuhan; `setup()` berjalan lagi saat bangun, variabel `RTC_DATA_ATTR` tetap, `millis()` mulai dari 0. Inspector menampilkan hitung mundur dan jumlah boot.
  - **Jam internet (NTP)**: `configTime`/`configTzTime`, `getLocalTime(&tm)`, `struct tm`, `time()`, `strftime`, `Serial.println(&tm, "%H:%M")`. Jam awal bisa diatur di Inspector (mis. 06:29:50) untuk menguji alarm.
- **Paket 3: interupsi, multitasking, radio & alat ukur**
  - **Interupsi** `attachInterrupt`/`detachInterrupt` (RISING/FALLING/CHANGE/LOW; Uno hanya D2 & D3), ISR menyela `delay()`, `noInterrupts()`, `IRAM_ATTR`, peringatan `delay()` di dalam ISR. ESP32 `INPUT_PULLDOWN`.
  - **`shiftOut`/`shiftIn`** dan modul **74HC595 + 8 LED** (bisa dirantai lewat Q7S, PWM di OE untuk meredupkan); **pemindai I²C** (`Wire.beginTransmission/endTransmission`) dan alamat modul LCD (0x27/0x3F) & OLED (0x3C/0x3D) yang bisa salah seperti di dunia nyata.
  - **Peringatan 5 V ke pin ESP32** dan **pencatat daya**: arus saat ini/rata-rata/puncak, mAh terpakai, rincian per modul, dan perkiraan umur baterai (deep sleep terlihat dampaknya).
  - **WiFi realistis**: sinyal kuat/lemah/router mati, tombol *Restart router*, sambung ulang otomatis, `WiFi.scanNetworks()`, HTTP habis waktu (-11) saat sinyal lemah.
  - **Bluetooth Serial** (`BluetoothSerial`) dan **ESP-NOW** (`esp_now_*`, callback kirim/terima) dengan aplikasi *Bluetooth* (terminal) dan *ESP-NOW* (ESP32 kedua virtual) di ponsel.
  - **FreeRTOS**: `xTaskCreate`/`xTaskCreatePinnedToCore`, `vTaskDelay`, `vTaskDelete`, mutex/semaphore, dan antrean (`xQueueSend/Receive`) — tugas berjalan bersamaan dengan jam masing-masing.
  - **Debugger langkah demi langkah**: klik nomor baris untuk memasang titik henti; simulasi berhenti di baris itu dan panel menampilkan variabel lokal & global. Tombol Lanjut (F8), Langkah (F11), Langkah lewati (F10), Keluar (Shift+F11), Jeda — juga di dalam ISR dan tugas FreeRTOS.
  - **Tab Logika** (penganalisis logika): bentuk sinyal tiap pin terhadap waktu — PWM, pulsa servo, nada, shiftOut — dengan pengukuran frekuensi, duty, dan lebar pulsa.
- **Paket Sekolah (SD · SMP · SMA, Kurikulum Merdeka)**
  - **Lab Listrik**: komponen dasar (resistor bergelang warna, LED tanpa modul yang bisa putus, lampu pijar, saklar, tombol taktil, baterai 1,5–9 V, kapasitor elektrolit, dioda, LDR) dihitung oleh **penghitung rangkaian analog** (analisis nodal + Newton untuk dioda + langkah waktu kapasitor), lengkap dengan **multimeter** (V, mA, Ω, uji sambung; sekring bisa putus).
  - **Lab Data**: tab *Data* merekam angka dari Serial → tabel, grafik X–Y, regresi linear (R²), kolom turunan (x², 1/x², ln x), statistik, ekspor CSV.
  - **Alat praktikum fisika** berwaktu-tepat mikrodetik: gerbang cahaya, tabung jatuh bebas (Bumi/Bulan/Mars), bandul, bangku optik.
  - **Sensor biologi, kimia & energi**: detak jantung (PPG), pH (PH-4502C, larutan & titrasi), TDS, panel surya, RTC DS3231 (`RTClib`), sensor suara KY-038.
  - **Mode Blok** (Google Blockly, bahasa Indonesia) yang menghasilkan C++ — untuk SD/SMP dan mapel Koding & KA; bisa beralih ke mode teks.
  - **Perangkat guru**: filter jenjang & mapel, **LKPD** siap cetak (A4/PDF), **kuis** per misi, dan **Mode Kelas** tanpa server (tautan tugas → kode hasil siswa → rekap & CSV; bukan anti-curang).
- **53 Komponen & Modul**
  - **Papan**: Arduino Uno R3, ESP32 DevKit V1, Breadboard 280 lubang.
  - **Keluaran**: LED 5 mm, LED RGB, Buzzer Piezo (WebAudio), LCD 16×2 I²C, 7-Segment 4-Digit (TM1637), OLED 128×64 I²C (SSD1306), Cincin NeoPixel 12-LED (WS2812B).
  - **Masukan**: Tombol tekan, Potensiometer 10 kΩ, Keypad Matriks 4×4, Joystick Analog 2-Sumbu (KY-023), Pembaca RFID RC522 (SPI, kartu virtual), Pelat Sentuh Logam (pin sentuh ESP32).
  - **Register geser**: Modul 74HC595 + 8 LED.
  - **Komponen dasar**: Resistor, LED 5 mm, Lampu pijar, Saklar geser, Tombol taktil, Baterai praktikum, Kapasitor elektrolit, Dioda 1N4007, LDR, Multimeter digital.
  - **Alat praktikum**: Gerbang cahaya, Tabung jatuh bebas, Bandul sederhana, Bangku optik.
  - **Sensor sekolah**: Pulse Sensor, Sensor pH, Sensor TDS, Panel surya mini, RTC DS3231, Sensor suara KY-038.
  - **Sensor**: Ultrasonik (HC-SR04), Sensor Cahaya (LDR), Suhu & Kelembapan (DHT11), Sensor Gerak PIR (HC-SR501), Sensor Garis IR (TCRT5000), Pot Bunga & Sensor Kelembapan Tanah (YL-69), Sensor Gas MQ-2 (dengan masa pemanasan), Sensor Hujan (FC-37 + LM393), Timbangan Load Cell + HX711.
  - **Aktuator & Daya**: Servo SG90/MG996R (berbagai horn), Motor Gir TT + Roda, Driver Motor L298N, Relay 1-Channel 5V (`COM/NO/NC`), Pompa Air Mini 5V, Motor Stepper 28BYJ-48 + ULN2003, Kotak Baterai 4×AA.
- **94 Skenario Terpandu + Mode Eksperimen Bebas**
  - Mulai dari *Halo, LED*, *Lampu Lalu Lintas*, *Piano Mini*, hingga *Robot Penghindar Rintangan*, *Robot Pengikut Garis (Line Follower)*, *Kunci Brankas Pintar*, *Stasiun Cuaca IoT (ESP32)*, *Smart Greenhouse IoT*, dan *Penyiram Pot Bunga Otomatis*.
  - IoT (47–49): *Saklar Lampu lewat Web*, *Dashboard MQTT Rumah*, *Papan Info Cuaca (JSON)*.
  - Fitur ESP32 (50–52): *Lampu Tidur Sentuh* (touch + ledc + Preferences), *Sensor Suhu Hemat Baterai* (deep sleep), *Jam Alarm Internet* (NTP + LCD).
  - Paket 3 (53–56): *Lampu Berjalan 74HC595* (shiftOut + interupsi), *Remote Rumah via Bluetooth*, *Bel Nirkabel ESP-NOW*, *Multitasking FreeRTOS*.
  - Lab Listrik (57–64): LED & resistor, seri vs paralel, Hukum Ohm (grafik V–I), karakteristik I–V LED, pembagi tegangan & LDR, pull-down & pull-up, pengisian kapasitor RC, dioda.
  - Praktikum fisika & matematika (65–72): mengukur g, bandul, GLB/GLBB, pendinginan Newton, intensitas cahaya, frekuensi nada, kalibrasi sensor, statistik data.
  - SD & berpikir komputasional (73–84): lampu kedip, lalu lintas mini, alarm pintu, piano do-re-mi, termometer warna, kuis tombol (Mode Blok), bilangan biner, Morse, sandi Caesar, bubble sort, if-else bertingkat, pola perulangan.
  - Proyek P5 & sains (85–94): bel sekolah otomatis, hidroponik pintar, detak jantung, panel surya, titrasi asam-basa, kebisingan kelas, line follower PID, klasifikasi air layak minum, jam meja RTC, penghitung pengunjung perpustakaan.
  - Skenario dunia nyata (31–46): *Monitor Tandon Air*, *Inkubator Telur*, *Lampu Koridor Hemat Energi*, *Alarm Rumah dengan PIN*, *Penyeberangan untuk Tunanetra*, *Kipas Termostat*, *Timer Dapur*, *Lengan Pan-Tilt*, *Peringatan Dini Banjir (ESP32)*, *Bel Pintu Pintar (ESP32)*, *Saklar Lampu Jarak Jauh (ESP32)*, *Detektor Kebocoran Gas LPG*, *Atap Jemuran Otomatis*, *Absensi RFID*, *Dispenser Pakan*, dan *Tirai Jendela Otomatis*.
- **Mode Tantangan dengan Penilaian Otomatis**
  - 12 tantangan pemrograman bernilai (T1–T12): kedipan tepat 2 Hz, SOS Morse, jadwal lampu lalu lintas, peredup terbalik, sensor parkir 3 zona, termometer dengan peringatan, penghitung tombol (deteksi tepi), servo penyapu, kirim data cuaca ESP32 (JSON + `millis()`), sensor hemat baterai (deep sleep), lampu sentuh pintar (touch + ledc + Preferences), dan jadwal lampu teras (NTP).
  - Tombol **Periksa jawaban** menjalankan kode siswa di simulasi terpisah (Web Worker) dengan skenario uji, lalu memberi nilai per kriteria beserta angka terukur dan petunjuk perbaikan. Nilai terbaik tersimpan di browser.
  - Bisa dipakai LMS: embed `?challenge=<id>`, perintah `grade()`, dan event `grade`; atau dinilai tanpa browser lewat `gradeChallenge()` di core.
- **Mode Mobil 3D**
  - Setelah robot dua roda selesai dirakit, tombol **Jadikan Mobil** mengubah rakitan di meja (papan, L298N, baterai, motor, sonar, sensor IR) menjadi mobil yang benar-benar berjalan di lapangan 3D berpagar: **lintasan garis** atau **arena rintangan**.
  - Tiga sumber kendali: **Kode** (sketsa yang menyetir), **Setir manual** (W A S D / panah / d-pad, mengambil alih motor seperti mobil RC), dan **Remote Serial** (tombol dikirim sebagai `w/a/s/d/x` ke sketsa).
  - Kamera kejar atau tampak atas, jejak lintasan, telemetri kecepatan/jarak/sonar/IR, dan deteksi tabrakan.
- **Mode Dunia (uji di dunia nyata tiruan)**
  - Setelah rangkaian lengkap, tombol **Mode Dunia** memindahkan rangkaianmu ke diorama 3D yang hidup: dunia menggerakkan sensor (kereta mendekat, mobil mundur, air sungai naik, penyusup datang) dan bereaksi pada aktuator (palang, lampu, buzzer, pompa, NeoPixel).
  - 11 dunia, termasuk diorama ruangan Gelombang 2: *Koridor kos* (lampu koridor & PIR, senja ke malam), *Halaman jemuran* (cuaca sehari, atap servo), *Dapur rumah* (kebocoran LPG, exhaust, risiko kebakaran), *Kamar Dina* (tirai otomatis & privasi), dan *Kamar kos panas* (kipas termostat).
  - Gelombang 1 — 6 dunia untuk 7 misi: **Perlintasan kereta** (11), **Persimpangan jalan** (02, 35 — mobil patuh lampu, pejalan kaki & tunanetra menekan tombol), **Garasi parkir** (07), **Tandon air rumah** (31 — pemakaian air sepanjang hari), **Sungai & jembatan** (39 — hujan, banjir kiriman, status Siaga), **Radar pengawas** (28).
  - Statistik, log kejadian, dan **insiden otomatis** (palang terlambat, tabrakan, konflik lampu, tandon kering/meluap, peringatan banjir telat, penyusup lolos) — sketsa yang salah langsung terlihat akibatnya.
- **Fisika Umpan Balik**
  - Aktuator memengaruhi sensor: pompa mengisi tandon (jarak HC-SR04 mengecil), lampu pemanas & kipas mengubah suhu DHT, kipas exhaust membuang gas MQ-2, servo pintu pakan menambah berat di timbangan, pompa membasahi tanah.
- **Engine Simulasi C++ & Rangkaian Mandiri**
  - Lexer, parser, resolver, dan interpreter dual-path (sync + generator non-blocking untuk `delay`, `pulseIn`, `Serial.parse*`, `HTTPClient`).
  - Semantik C/C++ yang setia: `int` 16-bit di Uno dan 32-bit di ESP32, overflow & aritmetika unsigned, larik `char` berbatas, preprocessor `#if/#ifdef`, literal oktal, dan peringatan `"teks" + angka`.
  - Pemodelan net listrik berbasis Union-Find dengan deteksi korsleting (termasuk pin OUTPUT yang beradu dengan rel atau pin lain saat simulasi berjalan) dan validasi pin sebelum simulasi berjalan.
- **Headless Core & Hosted 3D Embed SDK**
  - `lab-robotika/core`: engine simulasi headless murni TypeScript (tanpa dependensi React/Three.js/DOM).
  - `lab-robotika/embed`: SDK `postMessage` ringan untuk menyematkan simulator 3D interaktif ke LMS atau aplikasi web lain via `<iframe>`.

---

## Tech Stack

- **Frontend & UI**: React 19, TypeScript, Zustand, CodeMirror 6 (`@codemirror/lang-cpp`)
- **3D Rendering**: Three.js, `@react-three/fiber`, `@react-three/drei`
- **Build & Tooling**: Vite 8, `tsx`
- **Hosting**: Cloudflare Workers (Static Assets)

---

## Memulai Secara Lokal

### Prasyarat
- Node.js 20+ dan npm

### Instalasi & Menjalankan Dev Server
```bash
npm install
npm run dev
```
Aplikasi akan berjalan di `http://127.0.0.1:5173/` (atau port berikutnya jika sudah dipakai).

### Perintah Lainnya
| Perintah | Deskripsi |
|---|---|
| `npm run typecheck` | Pemeriksaan tipe TypeScript (`tsc --noEmit`) |
| `npm run build` | Build produksi aplikasi web ke `dist/` |
| `npm run preview` | Pratinjau hasil build produksi secara lokal |
| `npm run build:lib` | Build library headless `core` & `embed` + `.d.ts` ke `dist-lib/` |
| `npm run test:sim` | Menjalankan suite test engine simulasi & seluruh misi (`scripts/sim-test.ts`) |
| `npm run test:core` | Menjalankan suite test headless core multi-sesi (`scripts/core-test.ts`) |
| `npm run test:components` | Test komponen tambahan, fisika umpan balik, & misi 42–46 (`scripts/components-test.ts`) |
| `npm run test:missions` | Test misi 31–41 (`scripts/missions-extra-test.ts`) |
| `npm run test:car` | Test Mode Mobil: pagar dunia, setir manual, line follower & penghindar di dunia 3D (`scripts/car-test.ts`) |
| `npm run test:worlds` | Test Mode Dunia: tiap dunia dijalankan bersama sketsa misinya, termasuk sketsa yang sengaja salah (`scripts/worlds-test.ts`, `world-a-test.ts`, `world-b-test.ts`, `world-c-test.ts`) |
| `npm run test:debug` | Test debugger: titik henti, langkah, variabel, ISR & tugas FreeRTOS (`scripts/debugger-test.ts`) |
| `npm run test:listrik` | Test Lab Listrik: penghitung rangkaian, multimeter, misi 57–64 (`scripts/listrik-test.ts`) |
| `npm run test:fisika` | Test alat praktikum, tab Data, misi 65–72 (`scripts/fisika-test.ts`) |
| `npm run test:blocks` | Test Mode Blok & misi 73–84 (`scripts/blocks-test.ts`) |
| `npm run test:p5` | Test sensor sekolah, RTClib, misi 85–94 (`scripts/p5-test.ts`) |
| `npm run test:guru` | Test data kurikulum, filter, kode tugas & hasil Mode Kelas (`scripts/guru-test.ts`) |
| `npm run test:iot` | Test jaringan tiruan, sanitasi HTML, pustaka ESP32 IoT, Paket 2 & 3, dan misi 47–56 (`scripts/net-test.ts`, `iot-engine-test.ts`, `iot-missions-test.ts`, `esp32-p2-test.ts`, `esp2-missions-test.ts`, `engine-p3-test.ts`, `p3-missions-test.ts`) |
| `npm run test:logic` | Test perekam & pengukuran tab Logika (`scripts/logic-test.ts`) |
| `npm run test:challenges` | Test penilai: solusi acuan 100%, kode awal & varian salah gagal (`scripts/challenges-test.ts`) |
| `npm test` | Typecheck + seluruh suite test di atas |

---

## Menggunakan sebagai Package / Embed

### 1. Headless Core (`lab-robotika/core`)
Jalankan simulasi secara programatik di Node.js, Edge, atau auto-grader tanpa browser:

```ts
import { createSimulation } from 'lab-robotika/core';

const sim = createSimulation({
  missionId: 'stasiun-cuaca-esp32',
  autoWire: true,
  onSerial: (chunk) => process.stdout.write(chunk),
});

sim.start();
const snap = sim.runFor(3000);
console.log(snap.board.lcd.rows, snap.board.wifi);
```

### 2. Tutorial Embed 3D ke Project Lain

Ada dua cara menyematkan simulator **DEV-IO** ke web lain (LMS, Next.js, React, Vue, Laravel, atau HTML statis): lewat **HTML `<iframe>` langsung** (paling cepat) atau lewat **Embed SDK (`lab-robotika/embed`)** untuk kontrol dua arah (ubah kode, kirim input sensor, baca Serial Monitor, dan auto-grading).

#### Opsi A: Embed Cepat via `<iframe>` (Tanpa SDK)
Cocok untuk blog, dokumentasi, LMS, atau halaman HTML biasa. Cukup tambahkan `?embed=1` dan `mission=<id>`:

```html
<iframe
  src="https://fable-robotics-microcontroller.ryelpd.workers.dev/?embed=1&mission=stasiun-cuaca-esp32&ui=compact&autoWire=1"
  style="width: 100%; height: 640px; border: 0; border-radius: 12px"
  allow="autoplay"
></iframe>
```

**Parameter URL yang didukung:**

| Parameter | Nilai | Keterangan |
|---|---|---|
| `embed` | `1` | **Wajib** — mengaktifkan mode embed (tanpa landing page) |
| `mission` | id misi, mis. `halo-led`, `stasiun-cuaca-esp32`, `penyiram-tanaman` | Simulasi yang dimuat |
| `challenge` | id tantangan, mis. `kedip-2hz` | Buka tantangan bernilai (menggantikan `mission`) |
| `ui` | `full` / `compact` / `stage` | `full`: UI lengkap · `compact`: rak komponen kiri dilipat · `stage`: hanya panggung 3D |
| `autoWire` | `1` | Pasang semua kabel misi secara otomatis saat dimuat |
| `autoRun` | `1` | Langsung jalankan simulasi setelah termuat |
| `readonly` | `1` | Kunci editor kode menjadi hanya-baca |
| `hideMissions` | `0` | Default terkunci (`1`); isi `0` agar pengguna boleh ganti misi dari dalam iframe |
| `light` | `0`–`1` | Tingkat cahaya ruang awal (default `1`) |

---

#### Opsi B: Embed Interaktif Dua Arah dengan SDK (`lab-robotika/embed`)
Gunakan SDK jika aplikasi host perlu mengontrol simulasi secara programatik (mengisi kode siswa, mengubah nilai sensor dari luar, membaca output Serial/WiFi, atau mengambil nilai tantangan).

**Langkah 1 — Siapkan SDK:**
```bash
# Build bundle library (menghasilkan dist-lib/embed.js & dist-lib/types/)
npm run build:lib
```
Atau pasang langsung dari GitHub di project host:
```bash
npm install github:ryelpd/robotics-labs
```

**Langkah 2 — Mount di Vanilla JS / TypeScript:**
```ts
import { mountRoboticsLab } from 'lab-robotika/embed';

const lab = await mountRoboticsLab(document.getElementById('stage')!, {
  baseUrl: 'https://fable-robotics-microcontroller.ryelpd.workers.dev/',
  mission: 'stasiun-cuaca-esp32',
  ui: 'compact',
  autoWire: true,
});

// Dengarkan event dari simulator
const stopSerial = lab.on('serial', ({ text }) => console.log('[Serial]', text));
lab.on('wifiTx', ({ url, payload, count }) => console.log('[HTTP]', count, url, payload));

// Kendalikan simulasi dari halaman host
await lab.start();
await lab.setProp('dht', 'temp', 34.5); // ubah suhu DHT11 secara live
const snapshot = await lab.getSnapshot();
console.log('LCD:', snapshot.board.lcd.rows);

// Bersihkan saat selesai
stopSerial();
lab.destroy();
```

**Langkah 3 — Contoh di React / Next.js:**
```tsx
import { useEffect, useRef } from 'react';
import { mountRoboticsLab, type RoboticsLabHandle } from 'lab-robotika/embed';

export function SimulatorEmbed({ mission }: { mission: string }) {
  const hostRef = useRef<HTMLDivElement>(null);
  const labRef = useRef<RoboticsLabHandle | null>(null);

  useEffect(() => {
    let cancelled = false;
    if (!hostRef.current) return;

    mountRoboticsLab(hostRef.current, {
      baseUrl: 'https://fable-robotics-microcontroller.ryelpd.workers.dev/',
      mission,
      ui: 'compact',
      autoWire: true,
      height: '640px',
    }).then((lab) => {
      if (cancelled) return lab.destroy();
      labRef.current = lab;
      lab.on('serial', ({ text }) => console.log(text));
    });

    return () => {
      cancelled = true;
      labRef.current?.destroy();
      labRef.current = null;
    };
  }, [mission]);

  return <div ref={hostRef} style={{ width: '100%', height: 640 }} />;
}
```

**Referensi Metode `RoboticsLabHandle`:**

| Metode | Keterangan |
|---|---|
| `loadMission(missionId)` | Muat misi bawaan lain di iframe yang sama |
| `loadCustomMission(mission)` | Muat definisi misi kustom (JSON) secara dinamis |
| `loadChallenge(challengeId)` | Muat tantangan bernilai |
| `setCode(code)` / `getCode()` | Atur atau baca kode sketsa C++ siswa |
| `autoWire()` / `clearWires()` | Pasang otomatis semua kabel misi / lepas semua kabel |
| `start()` / `stop()` | Nyalakan atau matikan simulasi |
| `sendSerial(text)` | Kirim teks masukan ke Serial Monitor |
| `setProp(partId, key, value)` | Ubah properti komponen (mis. suhu `dht`, kelembapan `pot`, jarak `sonar`, `moisture` tanah) |
| `setLight(0..1)` / `setView('iso' \| 'top')` / `reframe(keys?)` | Atur cahaya ruang dan sudut kamera 3D |
| `getSnapshot()` | Ambil status lengkap (`board`, `lcd`, `wifi`, `parts`, `robot`, `stepsDone`, `serial`) |
| `grade()` | Jalankan penilai tantangan aktif & kembalikan `GradeResult` |
| `on(event, cb)` / `destroy()` | Berlangganan event (`unsubscribe` dikembalikan) / hapus iframe |

**Event yang tersedia di `lab.on(event, cb)`:**
- `ready`: `{ missionId, challengeId? }` — iframe siap menerima perintah
- `runningChange`: `{ running }` — simulasi mulai/berhenti
- `serial`: `{ text }` — potongan teks keluaran Serial Monitor
- `stepsChange`: `{ stepsDone }` — progres pemasangan kabel misi berubah
- `error`: `{ line, msg } | null` — galat kompilasi atau runtime sketsa
- `wifiTx`: `{ url, payload, count }` — paket HTTP dikirim oleh ESP32
- `grade`: `GradeResult` — hasil penilaian saat siswa menekan *Periksa jawaban*

**Opsi Konfigurasi `mountRoboticsLab`:**

| Opsi | Default | Keterangan |
|---|---|---|
| `baseUrl` | `window.location.origin + '/'` | URL tempat aplikasi DEV-IO di-host |
| `targetOrigin` | origin `baseUrl` | Origin iframe; pesan dari origin lain diabaikan |
| `timeoutMs` | `10000` | Batas waktu tiap perintah (`0` = tanpa batas) |
| `readyTimeoutMs` | `20000` | Batas waktu iframe siap; bila lewat, promise mount ditolak & iframe dilepas |
| `hideMissions` | `true` | `false` mengizinkan pengguna membuka pemilih misi |
| `customMission` | — | Misi kustom; divalidasi (tipe komponen, pin, id ganda) sebelum dimuat |
| `width` / `height` / `title` | `'100%'` / `'100%'` / `'DEV-IO 3D'` | Atribut ukuran & aksesibilitas iframe |

**Uji Demo Lokal:** jalankan `npm run dev`, lalu buka `http://127.0.0.1:5173/embed-demo.html` (file contoh ada di [`embed-demo.html`](embed-demo.html)).

---

### 3. Tantangan & Penilaian Otomatis (LMS)
Buka tantangan dan ambil nilainya dari aplikasi host:

```ts
const lab = await mountRoboticsLab(el, { challenge: 'kedip-2hz', autoWire: true });
lab.on('grade', (g) => simpanNilai(g.challengeId, g.percent)); // tiap siswa menekan "Periksa jawaban"
const hasil = await lab.grade();   // atau minta penilaian dari host
// hasil.results: [{ id, label, points, pass, detail }], hasil.percent: 0–100
```

Penilaian tanpa browser (mis. auto-grader server) dengan core headless:

```ts
import { gradeChallenge, MISSIONS } from 'lab-robotika/core';

const m = MISSIONS.find((x) => x.id === 'halo-led')!;
const hasil = gradeChallenge('kedip-2hz', { parts: m.parts, wires: kabelSiswa, code: kodeSiswa });
console.log(hasil.percent, hasil.results);
```

### Keamanan Embed
- Iframe hanya menerima perintah dari `window.parent` — iframe lain di halaman yang sama (iklan, widget) tidak bisa membaca atau mengganti kode siswa.
- Origin host dikunci: dari parameter `parentOrigin` (diisi otomatis oleh SDK), lalu `location.ancestorOrigins`, lalu `document.referrer`, atau origin permintaan pertama. Event berisi data (serial, telemetri WiFi, galat) hanya dikirim ke origin tersebut.
- SDK hanya menerima balasan dari origin `baseUrl` (atau `targetOrigin`).
- Payload perintah divalidasi; misi kustom diperiksa sebelum dimuat.

---

## Struktur Direktori

```text
├── scripts/
│   ├── challenges-test.ts    # Penilai tantangan T1–T12
│   ├── components-test.ts    # Komponen tambahan, fisika umpan balik, misi 42–46
│   ├── core-test.ts          # Unit test headless core (multi-instance, custom circuit)
│   ├── missions-extra-test.ts# Misi 31–41
│   └── sim-test.ts           # Unit test compiler, hardware, & skenario misi
├── src/
│   ├── core/                 # Entrypoint headless core (SimulationSession)
│   ├── embed/                # Protokol postMessage, bridge iframe, & client SDK
│   ├── lab/                  # Katalog komponen, geometri, misi, store Zustand
│   ├── sim/                  # Lexer, parser, interpreter, board, circuit, robot 2WD
│   ├── three/                # Scene R3F, kabel 3D, tekstur prosedural, & model part
│   └── ui/                   # Landing page, diagram SVG, editor kode, inspektor, peta robot
├── embed-demo.html           # Demo integrasi Embed SDK
├── vite.config.ts            # Konfigurasi build aplikasi web
├── vite.lib.config.ts        # Konfigurasi build library (core & embed)
└── wrangler.jsonc            # Konfigurasi deploy Cloudflare Workers
```

---

## Deploy ke Cloudflare Workers

Pastikan sudah login ke Wrangler (`npx wrangler login`), lalu build dan deploy:

```bash
npm run build
npx wrangler deploy
```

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
  - **ESP32 DevKit V1** (30-pin, logika 3,3 V, ADC 12-bit, I²C `D21/D22`, simulasi `WiFi` & `HTTPClient`).
- **26 Komponen & Modul**
  - **Papan**: Arduino Uno R3, ESP32 DevKit V1, Breadboard 280 lubang.
  - **Keluaran**: LED 5 mm, LED RGB, Buzzer Piezo (WebAudio), LCD 16×2 I²C, 7-Segment 4-Digit (TM1637), OLED 128×64 I²C (SSD1306), Cincin NeoPixel 12-LED (WS2812B).
  - **Masukan**: Tombol tekan, Potensiometer 10 kΩ, Keypad Matriks 4×4, Joystick Analog 2-Sumbu (KY-023).
  - **Sensor**: Ultrasonik (HC-SR04), Sensor Cahaya (LDR), Suhu & Kelembapan (DHT11), Sensor Gerak PIR (HC-SR501), Sensor Garis IR (TCRT5000), Pot Bunga & Sensor Kelembapan Tanah (YL-69).
  - **Aktuator & Daya**: Servo SG90/MG996R (berbagai horn), Motor Gir TT + Roda, Driver Motor L298N, Relay 1-Channel 5V (`COM/NO/NC`), Pompa Air Mini 5V, Kotak Baterai 4×AA.
- **27 Skenario Terpandu + Mode Eksperimen Bebas**
  - Mulai dari *Halo, LED*, *Lampu Lalu Lintas*, *Piano Mini*, hingga *Robot Penghindar Rintangan*, *Robot Pengikut Garis (Line Follower)*, *Kunci Brankas Pintar*, *Stasiun Cuaca IoT (ESP32)*, *Smart Greenhouse IoT*, dan *Penyiram Pot Bunga Otomatis*.
- **Engine Simulasi C++ & Rangkaian Mandiri**
  - Lexer, parser, resolver, dan interpreter dual-path (sync + generator non-blocking untuk `delay`, `pulseIn`, `Serial.parse*`, `HTTPClient`).
  - Pemodelan net listrik berbasis Union-Find dengan deteksi korsleting dan validasi pin sebelum simulasi berjalan.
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

### 2. Hosted 3D Embed SDK (`lab-robotika/embed`)
Sematkan simulator 3D interaktif ke aplikasi web lain (Next.js, Vue, Laravel, LMS):

```ts
import { mountRoboticsLab } from 'lab-robotika/embed';

const lab = await mountRoboticsLab(document.getElementById('stage')!, {
  baseUrl: 'https://fable-robotics-microcontroller.ryelpd.workers.dev/',
  mission: 'stasiun-cuaca-esp32',
  ui: 'compact',
  autoWire: true,
  onSerial: (text) => console.log(text),
});

await lab.start();
const snapshot = await lab.getSnapshot();
```
Contoh halaman host interaktif tersedia di [`embed-demo.html`](embed-demo.html).

---

## Struktur Direktori

```text
├── scripts/
│   ├── core-test.ts          # Unit test headless core (multi-instance, custom circuit)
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

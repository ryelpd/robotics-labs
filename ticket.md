# Daftar Ticket

## PD2131A - Dukungan Board ESP32 DevKit V1 & Ekspansi Misi Simulasi
- Menambahkan dukungan mikrokontroler ESP32 DevKit V1 30-pin beserta model 3D (`src/three/parts/Esp32.tsx`), definisi katalog (`src/lab/catalog.ts`), dan simulasi pin/ADC/PWM (`src/sim/arduino.ts`, `src/sim/circuit.ts`).
- Menambahkan komponen dan modul baru: `oled`, `neopixel`, `keypad`, `pir`, `relay`, `ir`, `joystick`, pot tanaman + sensor kelembapan tanah `soil`, serta pompa air mini `pump`.
- Menambahkan misi simulasi lanjutan hingga Misi 30, termasuk Stasiun Cuaca ESP32, Kunci Brankas, Dashboard OLED, Lampu Pintar PIR, Line Follower, Kendali Joystick, Penyiram Tanaman, serta `radar-sonar-oled`, `game-pong-oled`, dan `penghitung-pengunjung`.

## PD2131A - Headless Core & Hosted 3D Embed SDK
- Membuat headless simulation core (`src/core/session.ts`, `src/core/index.ts`) dan `RobotSim` (`src/sim/robot.ts`) untuk menjalankan simulasi secara terpisah dari UI.
- Membangun Hosted 3D Embed SDK (`src/embed/protocol.ts`, `src/embed/client.ts`, `src/embed/bridge.ts`, `src/embed/index.ts`), halaman contoh `embed-demo.html`, serta konfigurasi build library (`vite.lib.config.ts`, `tsconfig.lib.json`).
- Menambahkan `README.md` lengkap dengan dokumentasi dan tutorial integrasi Embed SDK.

## PD2131A - Landing Page DEV-IO, Branding & Diagram Skenario
- Membangun halaman pembuka single-viewport (`src/ui/Landing.tsx`) lengkap dengan diagram skenario SVG dinamis (`src/ui/ScenarioDiagram.tsx`).
- Memperbarui identitas brand menjadi `DEV-IO`, menyesuaikan label mode bebas menjadi `Eksperimen Bebas`, dan menambahkan filter `Mode Dunia` di landing page.

## PD2131A - UX Polish Workspace: Undo/Redo, Persistensi, Export/Import & Serial Plotter
- Menambahkan auto-save `localStorage` untuk kode dan sandbox `bebas`, serta dukungan riwayat `Undo/Redo` (`Ctrl+Z` / `Ctrl+Y`) di `src/lab/store.ts` dan `src/App.tsx`.
- Menambahkan fitur export/import proyek (`.json`), unduh file `.ino`, tombol `Salin Kode` dan `Salin Log`, serta pilihan warna kabel (*wire color swatches*).
- Menambahkan `PlotterTab` (`Serial Plotter`) pada `src/ui/SidePanel.tsx` dan modal pintasan keyboard `ShortcutsDialog` (`?`) pada `src/ui/Overlays.tsx`.

## PD2131B - Perbaikan Dudukan Pin Header ESP32 & Filter Papan Misi
- Memperbaiki tinggi dudukan pin header `ESP32.pinH = 2.5` agar konektor Dupont menancap presisi pada papan ESP32.
- Menambahkan filter board (`Semua`, `Arduino Uno`, `ESP32`) dan pencarian misi pada `MissionsDialog` di `src/ui/Overlays.tsx`.

## PD2131B - Perbaikan Stabilitas Simulasi, Memori Three.js & Responsivitas Mobile
- Memperbaiki pelanggaran Rules of Hooks pada `Controls` di `src/ui/Inspector.tsx`, pembersihan `flashTimer` di `src/ui/SidePanel.tsx`, serta perbaikan logika simulasi (`lcdWrite` di `src/sim/arduino.ts`, `Interp.evg` di `src/sim/interp.ts`, `rayBox` di `src/sim/robot.ts`).
- Memperbaiki disposal geometri dan material Three.js pada `src/three/Wires.tsx`, `src/three/PartView.tsx`, `src/three/parts/Displays.tsx`, `src/three/parts/Uno.tsx`, `src/three/parts/Modules.tsx`, dan `src/three/parts/Robot.tsx`.
- Memperbaiki CSS Grid `minmax(0, 1fr)` pada `src/styles.css` agar tampilan mobile tidak terpotong, serta menyelaraskan class/JSX pada `src/ui/TopBar.tsx` dan `src/ui/RobotMap.tsx`.

// Katalog komponen: data murni (ukuran, pin, teks). Satuan: milimeter.
// Posisi pin = titik "dudukan" konektor kabel jumper, relatif pusat komponen.
import { CATALOG_FISIKA, LAB_PALETTE, type LabPartType } from './catalog-fisika';

export type PartType =
  | 'uno' | 'esp32' | 'breadboard' | 'led' | 'rgb' | 'buzzer' | 'lcd' | 'seg7'
  | 'oled' | 'neopixel' | 'button' | 'pot' | 'keypad' | 'joystick' | 'ultrasonic' | 'ldr' | 'dht' | 'pir' | 'ir' | 'soil'
  | 'servo' | 'motor' | 'l298n' | 'relay' | 'pump' | 'battery'
  | LabPartType
  | 'mq2' | 'rain' | 'rfid' | 'hx711' | 'stepper' | 'touchpad' | 'sr595'
  // komponen dasar (Lab Listrik): dihitung penghitung rangkaian analog
  | 'resistor' | 'ledbare' | 'lamp' | 'switch' | 'pushbtn' | 'cellpack' | 'capacitor' | 'diode' | 'ldrbare' | 'multimeter'
  // paket sekolah: sensor biologi/kimia/energi + RTC
  | 'pulse' | 'ph' | 'tds' | 'solar' | 'rtc' | 'mic';

/** komponen dasar yang dihitung oleh penghitung rangkaian analog (src/sim/analog.ts) */
export const DISCRETE = new Set<PartType>(['resistor', 'ledbare', 'lamp', 'switch', 'pushbtn', 'cellpack', 'capacitor', 'diode', 'ldrbare', 'multimeter']);

export const isMcu = (t: PartType) => t === 'uno' || t === 'esp32';

export type Rail = '5V' | '3V3' | 'GND' | 'VIN' | 'BAT+' | 'BAT-';
export type PinKind = 'socket' | 'header' | 'screw' | 'plug';

export interface PinDef {
  id: string;
  label: string;
  desc: string;
  x: number;
  y: number;
  z: number;
  dir: [number, number, number];
  kind: PinKind;
  role: 'gnd' | 'power' | 'signal';
  /** nomor pin Arduino (0–13, A0–A5 = 14–19) */
  uno?: number;
  rail?: Rail;
}

export type Category = 'dasar' | 'keluaran' | 'masukan' | 'sensor' | 'aktuator' | 'daya' | 'papan' | 'praktikum';

export interface PartDef {
  type: PartType;
  name: string;
  short: string;
  code: string;
  desc: string;
  category: Category | 'papan';
  /** tapak di meja: lebar (x) × dalam (z) */
  size: [number, number];
  /** geseran pusat tapak dari titik asal komponen */
  offset?: [number, number];
  height: number;
  pins: PinDef[];
  /** kelompok pin yang tersambung di dalam komponen */
  internal?: string[][];
  props: Record<string, any>;
}

const UP: [number, number, number] = [0, 1, 0];

// ── Breadboard 280-titik (20 kolom × 10 baris + 4 rel daya) ──
export const BB = {
  cols: 20,
  colX: (col: number) => (col - 10.5) * 2.54,
  topRows: [-13.97, -11.43, -8.89, -6.35, -3.81] as const,
  botRows: [3.81, 6.35, 8.89, 11.43, 13.97] as const,
  /** z rel: atas (−, +), bawah (+, −) */
  railsZ: [-21.59, -19.05, 19.05, 21.59] as const,
};

function breadboardData(): { pins: PinDef[]; internal: string[][] } {
  const pins: PinDef[] = [];
  const internal: string[][] = [];
  const y = 8.5;
  const topLetters = ['a', 'b', 'c', 'd', 'e'] as const;
  const botLetters = ['f', 'g', 'h', 'i', 'j'] as const;
  const tp: string[] = [];
  const tn: string[] = [];
  const bp: string[] = [];
  const bn: string[] = [];

  for (let c = 1; c <= BB.cols; c++) {
    const x = BB.colX(c);
    const colTop: string[] = [];
    const colBot: string[] = [];
    for (let r = 0; r < 5; r++) {
      const id = `${c}${topLetters[r]}`;
      colTop.push(id);
      pins.push({
        id, label: id, desc: `Kolom ${c} (a–e terhubung vertikal)`,
        x, y, z: BB.topRows[r], dir: UP, kind: 'socket', role: 'signal',
      });
    }
    for (let r = 0; r < 5; r++) {
      const id = `${c}${botLetters[r]}`;
      colBot.push(id);
      pins.push({
        id, label: id, desc: `Kolom ${c} (f–j terhubung vertikal)`,
        x, y, z: BB.botRows[r], dir: UP, kind: 'socket', role: 'signal',
      });
    }
    internal.push(colTop, colBot);

    const tnId = `TN${c}`;
    const tpId = `TP${c}`;
    const bpId = `BP${c}`;
    const bnId = `BN${c}`;
    tn.push(tnId);
    tp.push(tpId);
    bp.push(bpId);
    bn.push(bnId);
    pins.push(
      { id: tnId, label: `−${c}`, desc: 'Rel ground (−) atas — terhubung horizontal', x, y, z: BB.railsZ[0], dir: UP, kind: 'socket', role: 'gnd' },
      { id: tpId, label: `+${c}`, desc: 'Rel daya (+) atas — terhubung horizontal', x, y, z: BB.railsZ[1], dir: UP, kind: 'socket', role: 'power' },
      { id: bpId, label: `+${c}`, desc: 'Rel daya (+) bawah — terhubung horizontal', x, y, z: BB.railsZ[2], dir: UP, kind: 'socket', role: 'power' },
      { id: bnId, label: `−${c}`, desc: 'Rel ground (−) bawah — terhubung horizontal', x, y, z: BB.railsZ[3], dir: UP, kind: 'socket', role: 'gnd' },
    );
  }
  internal.push(tn, tp, bp, bn);
  return { pins, internal };
}
const BB_DATA = breadboardData();

// ── Arduino Uno R3 ──
export const UNO = {
  w: 68.58,
  d: 53.34,
  /** permukaan atas PCB */
  top: 4.8,
  thick: 1.6,
  headerH: 8.5,
  /** konversi koordinat PCB (asal kiri-bawah, mm) → lokal */
  x: (px: number) => px - 34.29,
  z: (py: number) => 26.67 - py,
};
const UNO_SEAT = UNO.top + UNO.headerH;

function unoPins(): PinDef[] {
  const pins: PinDef[] = [];
  const add = (id: string, label: string, px: number, py: number, desc: string, extra: Partial<PinDef> = {}) =>
    pins.push({
      id, label, desc, x: UNO.x(px), y: UNO_SEAT, z: UNO.z(py), dir: UP, kind: 'socket',
      role: 'signal', ...extra,
    });
  const TOP = 50.8;
  const BOT = 2.54;
  add('SCL', 'SCL', 18.796, TOP, 'Jalur clock I²C (sama dengan A5)', { uno: 19 });
  add('SDA', 'SDA', 21.336, TOP, 'Jalur data I²C (sama dengan A4)', { uno: 18 });
  add('AREF', 'AREF', 23.876, TOP, 'Tegangan acuan untuk analogRead()');
  add('GND3', 'GND', 26.416, TOP, 'Ground — titik 0 V, jalur balik arus', { role: 'gnd', rail: 'GND' });
  const pwm = new Set([3, 5, 6, 9, 10, 11]);
  const dDesc = (n: number) =>
    n === 13 ? 'Pin digital 13 — juga menyalakan LED “L” di papan'
    : n === 0 ? 'Pin digital 0 (RX) — dipakai komunikasi serial USB'
    : n === 1 ? 'Pin digital 1 (TX) — dipakai komunikasi serial USB'
    : pwm.has(n) ? `Pin digital ${n} dengan PWM (~) — bisa analogWrite()`
    : `Pin digital ${n} — masukan atau keluaran 0 V / 5 V`;
  for (let i = 0; i < 6; i++) {
    const n = 13 - i;
    add(`D${n}`, `D${n}`, 28.956 + i * 2.54, TOP, dDesc(n), { uno: n });
  }
  for (let i = 0; i < 8; i++) {
    const n = 7 - i;
    add(`D${n}`, `D${n}`, 45.72 + i * 2.54, TOP, dDesc(n), { uno: n });
  }
  add('NC', 'NC', 27.94, BOT, 'Tidak tersambung ke apa pun');
  add('IOREF', 'IOREF', 30.48, BOT, 'Acuan tegangan logika papan (5 V)', { role: 'power', rail: '5V' });
  add('RESET', 'RESET', 33.02, BOT, 'Tarik ke GND untuk mengulang sketsa dari awal');
  add('3V3', '3.3V', 35.56, BOT, 'Sumber 3,3 V (maks. 50 mA)', { role: 'power', rail: '3V3' });
  add('5V', '5V', 38.1, BOT, 'Sumber 5 V untuk sensor dan modul', { role: 'power', rail: '5V' });
  add('GND', 'GND', 40.64, BOT, 'Ground — titik 0 V, jalur balik arus', { role: 'gnd', rail: 'GND' });
  add('GND2', 'GND', 43.18, BOT, 'Ground — titik 0 V, jalur balik arus', { role: 'gnd', rail: 'GND' });
  add('VIN', 'VIN', 45.72, BOT, 'Masukan daya luar 7–12 V (baterai)', { role: 'power', rail: 'VIN' });
  for (let i = 0; i < 6; i++) {
    add(`A${i}`, `A${i}`, 50.8 + i * 2.54, BOT, `Masukan analog A${i} — membaca 0–5 V sebagai 0–1023`, { uno: 14 + i });
  }
  return pins;
}

// ── ESP32 DevKit V1 (30-pin) ──
export const ESP32 = {
  w: 55.0,
  d: 28.0,
  top: 4.8,
  thick: 1.6,
  pinH: 2.5,
  x: (px: number) => px - 27.5,
  z: (py: number) => 14.0 - py,
};
const ESP32_SEAT = ESP32.top + ESP32.pinH;

export const ESP32_TOP_PINS = ['3V3', 'GND', 'D15', 'D2', 'D4', 'RX2', 'TX2', 'D5', 'D18', 'D19', 'D21', 'RX0', 'TX0', 'D22', 'D23'] as const;
export const ESP32_BOT_PINS = ['VIN', 'GND', 'D13', 'D12', 'D14', 'D27', 'D26', 'D25', 'D33', 'D32', 'D35', 'D34', 'VN', 'VP', 'EN'] as const;

function esp32Pins(): PinDef[] {
  const pins: PinDef[] = [];
  const add = (id: string, label: string, px: number, py: number, desc: string, extra: Partial<PinDef> = {}) =>
    pins.push({
      id, label, desc, x: ESP32.x(px), y: ESP32_SEAT, z: ESP32.z(py), dir: UP, kind: 'header',
      role: 'signal', ...extra,
    });
  const TOP = 26.7;
  const BOT = 1.3;
  const topSpecs: [string, string, string, Partial<PinDef>][] = [
    ['3V3', '3V3', 'Sumber 3,3 V untuk sensor dan modul', { role: 'power', rail: '3V3' }],
    ['GND2', 'GND', 'Ground — titik 0 V, jalur balik arus', { role: 'gnd', rail: 'GND' }],
    ['D15', 'D15', 'GPIO15 — pin digital/PWM/ADC', { uno: 15 }],
    ['D2', 'D2', 'GPIO2 — juga menyalakan LED biru bawaan ESP32', { uno: 2 }],
    ['D4', 'D4', 'GPIO4 — pin digital/PWM/ADC', { uno: 4 }],
    ['D16', 'RX2', 'GPIO16 (RX2) — pin digital/UART2', { uno: 16 }],
    ['D17', 'TX2', 'GPIO17 (TX2) — pin digital/UART2', { uno: 17 }],
    ['D5', 'D5', 'GPIO5 — pin digital/PWM', { uno: 5 }],
    ['D18', 'D18', 'GPIO18 — pin digital/PWM/SPI SCK', { uno: 18 }],
    ['D19', 'D19', 'GPIO19 — pin digital/PWM/SPI MISO', { uno: 19 }],
    ['D21', 'D21', 'GPIO21 — jalur data I²C (SDA)', { uno: 21 }],
    ['D3', 'RX0', 'GPIO3 (RX0) — komunikasi serial USB', { uno: 3 }],
    ['D1', 'TX0', 'GPIO1 (TX0) — komunikasi serial USB', { uno: 1 }],
    ['D22', 'D22', 'GPIO22 — jalur clock I²C (SCL)', { uno: 22 }],
    ['D23', 'D23', 'GPIO23 — pin digital/PWM/SPI MOSI', { uno: 23 }],
  ];
  topSpecs.forEach(([id, label, desc, extra], i) => add(id, label, 4.2 + i * 2.54, TOP, desc, extra));

  const botSpecs: [string, string, string, Partial<PinDef>][] = [
    ['VIN', 'VIN', 'Masukan/keluaran 5 V dari USB untuk modul 5 V seperti LCD 16×2', { role: 'power', rail: '5V' }],
    ['GND', 'GND', 'Ground — titik 0 V, jalur balik arus', { role: 'gnd', rail: 'GND' }],
    ['D13', 'D13', 'GPIO13 — pin digital/PWM/ADC', { uno: 13 }],
    ['D12', 'D12', 'GPIO12 — pin digital/PWM/ADC', { uno: 12 }],
    ['D14', 'D14', 'GPIO14 — pin digital/PWM/ADC', { uno: 14 }],
    ['D27', 'D27', 'GPIO27 — pin digital/PWM/ADC', { uno: 27 }],
    ['D26', 'D26', 'GPIO26 — pin digital/PWM/ADC', { uno: 26 }],
    ['D25', 'D25', 'GPIO25 — pin digital/PWM/ADC', { uno: 25 }],
    ['D33', 'D33', 'GPIO33 — pin digital/PWM/ADC1', { uno: 33 }],
    ['D32', 'D32', 'GPIO32 — pin digital/PWM/ADC1', { uno: 32 }],
    ['D35', 'D35', 'GPIO35 — hanya masukan (input-only) & ADC1', { uno: 35 }],
    ['D34', 'D34', 'GPIO34 — hanya masukan (input-only) & ADC1', { uno: 34 }],
    ['VN', 'VN', 'GPIO39 (VN) — hanya masukan (input-only) & ADC1', { uno: 39 }],
    ['VP', 'VP', 'GPIO36 (VP) — hanya masukan (input-only) & ADC1', { uno: 36 }],
    ['EN', 'EN', 'Enable / Reset — tarik ke GND untuk me-reset ESP32', { role: 'signal' }],
  ];
  botSpecs.forEach(([id, label, desc, extra], i) => add(id, label, 4.2 + i * 2.54, BOT, desc, extra));
  return pins;
}

// ── modul kecil dengan header pin tegak ──
export const MOD = { pcbY: 1.2, thick: 1.6, top: 2.8, seat: 5.3 };

function headerPins(
  x: number,
  list: [id: string, label: string, desc: string, role: PinDef['role']][],
): PinDef[] {
  const n = list.length;
  return list.map(([id, label, desc, role], i) => ({
    id, label, desc, role,
    x, y: MOD.seat, z: (i - (n - 1) / 2) * 2.54,
    dir: UP, kind: 'header' as const,
  }));
}

/** dua kaki tegak di ujung kiri-kanan balok dudukan komponen dasar */
function twoPins(
  idA: string, lblA: string, idB: string, lblB: string, span: number,
  roleA: PinDef['role'], roleB: PinDef['role'], descA: string, descB = descA,
): PinDef[] {
  return [
    { id: idA, label: lblA, desc: descA, x: -span, y: MOD.seat, z: 0, dir: UP, kind: 'header', role: roleA },
    { id: idB, label: lblB, desc: descB, x: span, y: MOD.seat, z: 0, dir: UP, kind: 'header', role: roleB },
  ];
}

export const L298 = { pcbY: 3, top: 4.6, size: 43 };

export const CATALOG: Record<PartType, PartDef> = {
  uno: {
    type: 'uno', name: 'Arduino Uno R3', short: 'Uno', code: 'MCU-01', category: 'papan',
    desc: 'Papan mikrokontroler ATmega328P, logika 5 V. Otak dari rangkaianmu.',
    size: [UNO.w + 8, UNO.d], height: 16,
    pins: unoPins(),
    internal: [['GND', 'GND2', 'GND3'], ['SDA', 'A4'], ['SCL', 'A5'], ['IOREF', '5V']],
    props: {},
  },
  esp32: {
    type: 'esp32', name: 'ESP32 DevKit V1', short: 'ESP32', code: 'MCU-02', category: 'papan',
    desc: 'Papan mikrokontroler WiFi & Bluetooth 30-pin, logika 3,3 V dan ADC 12-bit.',
    size: [ESP32.w + 8, ESP32.d], height: 14,
    pins: esp32Pins(),
    internal: [['GND', 'GND2']],
    props: {},
  },
  led: {
    type: 'led', name: 'Modul LED 5 mm', short: 'LED', code: 'OUT-01', category: 'keluaran',
    desc: 'Menyala saat pin SIG diberi HIGH. Resistor sudah ada di modul.',
    size: [24, 14], height: 14,
    pins: headerPins(-9.5, [
      ['SIG', 'SIG', 'Sinyal — sambungkan ke pin digital', 'signal'],
      ['GND', 'GND', 'Ground — sambungkan ke GND Arduino', 'gnd'],
    ]),
    props: { color: 'red' },
  },
  rgb: {
    type: 'rgb', name: 'Modul LED RGB', short: 'RGB', code: 'OUT-02', category: 'keluaran',
    desc: 'Tiga LED dalam satu lensa: campur merah, hijau, biru jadi warna apa pun.',
    size: [24, 16], height: 14,
    pins: headerPins(-9.5, [
      ['R', 'R', 'Merah — pin PWM untuk mengatur terang', 'signal'],
      ['G', 'G', 'Hijau — pin PWM untuk mengatur terang', 'signal'],
      ['B', 'B', 'Biru — pin PWM untuk mengatur terang', 'signal'],
      ['GND', 'GND', 'Ground bersama (katode)', 'gnd'],
    ]),
    props: {},
  },
  buzzer: {
    type: 'buzzer', name: 'Modul buzzer piezo', short: 'Buzzer', code: 'OUT-03', category: 'keluaran',
    desc: 'Berbunyi bip dan memainkan nada sederhana dengan tone().',
    size: [26, 16], height: 13,
    pins: headerPins(-10.5, [
      ['SIG', 'SIG', 'Sinyal nada — pakai tone(pin, frekuensi)', 'signal'],
      ['GND', 'GND', 'Ground — sambungkan ke GND Arduino', 'gnd'],
    ]),
    props: {},
  },
  button: {
    type: 'button', name: 'Modul tombol tekan', short: 'Tombol', code: 'IN-01', category: 'masukan',
    desc: 'Ditekan: OUT menjadi HIGH. Dilepas: OUT kembali LOW.',
    size: [26, 16], height: 12,
    pins: headerPins(-10.5, [
      ['VCC', 'VCC', 'Daya modul — sambungkan ke 5V', 'power'],
      ['OUT', 'OUT', 'Keluaran: HIGH saat tombol ditekan', 'signal'],
      ['GND', 'GND', 'Ground — sambungkan ke GND Arduino', 'gnd'],
    ]),
    props: { pressed: false, latch: false },
  },
  pot: {
    type: 'pot', name: 'Modul potensiometer 10 kΩ', short: 'Kenop', code: 'IN-02', category: 'masukan',
    desc: 'Kenop putar yang mengeluarkan tegangan 0 V … VCC.',
    size: [28, 18], height: 22,
    pins: headerPins(-11.5, [
      ['VCC', 'VCC', 'Ujung atas — sambungkan ke 5V', 'power'],
      ['OUT', 'OUT', 'Keluaran analog 0 V … VCC', 'signal'],
      ['GND', 'GND', 'Ujung bawah — sambungkan ke GND', 'gnd'],
    ]),
    props: { value: 0.5 },
  },
  ultrasonic: {
    type: 'ultrasonic', name: 'Sensor ultrasonik HC-SR04', short: 'HC-SR04', code: 'SNS-01', category: 'sensor',
    desc: 'Mengukur jarak 2–400 cm dari pantulan gelombang suara.',
    size: [52, 30], offset: [0, 3], height: 26,
    pins: (
      [
        ['VCC', 'VCC', 'Daya sensor — wajib 5V', 'power', -3.81],
        ['TRIG', 'TRIG', 'Pemicu: beri pulsa HIGH 10 µs', 'signal', -1.27],
        ['ECHO', 'ECHO', 'Gema: HIGH selama suara pergi-pulang', 'signal', 1.27],
        ['GND', 'GND', 'Ground — sambungkan ke GND Arduino', 'gnd', 3.81],
      ] as const
    ).map(([id, label, desc, role, x]) => ({
      id, label, desc, role, x, y: 4.6, z: -4.2, dir: [0, 0, -1] as [number, number, number], kind: 'header' as const,
    })),
    props: { distance: 30 },
  },
  ldr: {
    type: 'ldr', name: 'Modul sensor cahaya (LDR)', short: 'LDR', code: 'SNS-02', category: 'sensor',
    desc: 'Merasakan terang-gelap. Makin terang, makin besar nilai AO.',
    size: [32, 14], height: 12,
    pins: headerPins(-13.5, [
      ['VCC', 'VCC', 'Daya modul — sambungkan ke 5V', 'power'],
      ['AO', 'AO', 'Keluaran analog: makin terang makin tinggi', 'signal'],
      ['GND', 'GND', 'Ground — sambungkan ke GND Arduino', 'gnd'],
    ]),
    props: { covered: false },
  },
  dht: {
    type: 'dht', name: 'Sensor suhu & kelembapan DHT11', short: 'DHT11', code: 'SNS-03', category: 'sensor',
    desc: 'Membaca suhu udara (°C) dan kelembapan (%).',
    size: [30, 16], height: 10,
    pins: headerPins(-12.5, [
      ['VCC', 'VCC', 'Daya sensor — sambungkan ke 5V', 'power'],
      ['DATA', 'DATA', 'Data digital satu kabel', 'signal'],
      ['GND', 'GND', 'Ground — sambungkan ke GND Arduino', 'gnd'],
    ]),
    props: { temp: 28, hum: 65 },
  },
  servo: {
    type: 'servo', name: 'Servo mikro SG90', short: 'Servo', code: 'ACT-01', category: 'aktuator',
    desc: 'Memutar lengannya ke sudut tertentu, 0°–180°.',
    size: [80, 30], offset: [22, 4], height: 32,
    pins: (
      [
        ['SIG', 'SIG', 'Sinyal (kabel oranye) — pin digital', 'signal', -2.54],
        ['VCC', 'VCC', 'Daya (kabel merah) — sambungkan ke 5V', 'power', 0],
        ['GND', 'GND', 'Ground (kabel cokelat)', 'gnd', 2.54],
      ] as const
    ).map(([id, label, desc, role, dz]) => ({
      id, label, desc, role, x: 49, y: 1.5, z: 10 + dz, dir: [1, 0, 0] as [number, number, number], kind: 'plug' as const,
    })),
    props: {},
  },
  motor: {
    type: 'motor', name: 'Motor gir TT + roda', short: 'Motor', code: 'ACT-02', category: 'aktuator',
    desc: 'Motor DC bergir yang memutar roda robot. Butuh driver.',
    size: [102, 82], offset: [3, 0], height: 70,
    pins: [
      { id: 'A', label: 'M+', desc: 'Terminal motor (+) — ke keluaran driver', x: 46, y: 4.5, z: -1.27, dir: UP, kind: 'header', role: 'signal' },
      { id: 'B', label: 'M−', desc: 'Terminal motor (−) — ke keluaran driver', x: 46, y: 4.5, z: 1.27, dir: UP, kind: 'header', role: 'signal' },
    ],
    props: { flip: false },
  },
  l298n: {
    type: 'l298n', name: 'Driver motor L298N', short: 'L298N', code: 'ACT-03', category: 'aktuator',
    desc: 'Jembatan-H ganda: membuat Arduino bisa menggerakkan dua motor.',
    size: [L298.size, L298.size], height: 30,
    pins: [
      { id: 'OUT1', label: 'OUT1', desc: 'Keluaran motor A (1)', x: -21.5, y: 9.1, z: -2.54, dir: [-1, 0, 0], kind: 'screw', role: 'signal' },
      { id: 'OUT2', label: 'OUT2', desc: 'Keluaran motor A (2)', x: -21.5, y: 9.1, z: 2.54, dir: [-1, 0, 0], kind: 'screw', role: 'signal' },
      { id: 'OUT3', label: 'OUT3', desc: 'Keluaran motor B (1)', x: 21.5, y: 9.1, z: -2.54, dir: [1, 0, 0], kind: 'screw', role: 'signal' },
      { id: 'OUT4', label: 'OUT4', desc: 'Keluaran motor B (2)', x: 21.5, y: 9.1, z: 2.54, dir: [1, 0, 0], kind: 'screw', role: 'signal' },
      { id: 'VS', label: '12V', desc: 'Daya motor 5–12 V — dari baterai (+)', x: -13.5, y: 9.1, z: 21.5, dir: [0, 0, 1], kind: 'screw', role: 'power' },
      { id: 'GND', label: 'GND', desc: 'Ground — ke baterai (−) DAN GND Arduino', x: -8.42, y: 9.1, z: 21.5, dir: [0, 0, 1], kind: 'screw', role: 'gnd' },
      { id: '5V', label: '5V', desc: 'Keluaran regulator 5 V modul (tidak wajib dipakai)', x: -3.34, y: 9.1, z: 21.5, dir: [0, 0, 1], kind: 'screw', role: 'signal' },
      ...(['ENA', 'IN1', 'IN2', 'IN3', 'IN4', 'ENB'] as const).map((id, i) => ({
        id, label: id,
        desc: id === 'ENA' ? 'Aktifkan/kecepatan motor A (PWM). Kosong = penuh'
          : id === 'ENB' ? 'Aktifkan/kecepatan motor B (PWM). Kosong = penuh'
          : `Arah motor ${i <= 2 ? 'A' : 'B'} — HIGH/LOW dari Arduino`,
        x: 3.2 + i * 2.54, y: L298.top + 2.5, z: 18.5, dir: UP, kind: 'header' as const, role: 'signal' as const,
      })),
    ],
    props: {},
  },
  battery: {
    type: 'battery', name: 'Kotak baterai 4 × AA', short: 'Baterai', code: 'PWR-01', category: 'daya',
    desc: 'Sumber 6 V portabel untuk motor.',
    size: [74, 60], offset: [-4, 0], height: 16,
    pins: [
      { id: 'P', label: '+', desc: 'Kutub positif 6 V', x: -38.5, y: 5.2, z: -2.54, dir: [-1, 0, 0], kind: 'screw', role: 'power', rail: 'BAT+' },
      { id: 'N', label: '−', desc: 'Kutub negatif (0 V baterai)', x: -38.5, y: 5.2, z: 2.54, dir: [-1, 0, 0], kind: 'screw', role: 'gnd', rail: 'BAT-' },
    ],
    props: {},
  },
  breadboard: {
    type: 'breadboard', name: 'Breadboard 280 lubang', short: 'Breadboard', code: 'BRD-01', category: 'papan',
    desc: 'Papan rakit tanpa solder: 20 kolom (a–e, f–j) dan 4 rel daya (+/−).',
    size: [58, 50], height: 8.5,
    pins: BB_DATA.pins,
    internal: BB_DATA.internal,
    props: {},
  },
  lcd: {
    type: 'lcd', name: 'Layar LCD 16×2 I²C', short: 'LCD 16×2', code: 'OUT-04', category: 'keluaran',
    desc: 'Menampilkan 2 baris × 16 karakter lewat antarmuka I²C (SDA → A4, SCL → A5).',
    size: [80, 36], height: 12,
    pins: [
      { id: 'GND', label: 'GND', desc: 'Ground — sambung ke GND', x: -37.2, y: 5.3, z: -3.81, dir: UP, kind: 'header', role: 'gnd' },
      { id: 'VCC', label: 'VCC', desc: 'Daya 5 V', x: -37.2, y: 5.3, z: -1.27, dir: UP, kind: 'header', role: 'power' },
      { id: 'SDA', label: 'SDA', desc: 'Data I²C — sambung ke pin A4 / SDA', x: -37.2, y: 5.3, z: 1.27, dir: UP, kind: 'header', role: 'signal' },
      { id: 'SCL', label: 'SCL', desc: 'Clock I²C — sambung ke pin A5 / SCL', x: -37.2, y: 5.3, z: 3.81, dir: UP, kind: 'header', role: 'signal' },
    ],
    props: { addr: 0x27 },
  },
  seg7: {
    type: 'seg7', name: '7-Segment 4-Digit', short: '7-Segment', code: 'OUT-05', category: 'keluaran',
    desc: 'Tampilan angka LED 4 digit (TM1637) cukup dengan 2 pin sinyal CLK dan DIO.',
    size: [42, 24], height: 10.5,
    pins: [
      { id: 'CLK', label: 'CLK', desc: 'Pin clock — sambung ke pin digital mana saja', x: -18.2, y: 5.3, z: -3.81, dir: UP, kind: 'header', role: 'signal' },
      { id: 'DIO', label: 'DIO', desc: 'Pin data I/O — sambung ke pin digital mana saja', x: -18.2, y: 5.3, z: -1.27, dir: UP, kind: 'header', role: 'signal' },
      { id: 'VCC', label: 'VCC', desc: 'Daya 5 V', x: -18.2, y: 5.3, z: 1.27, dir: UP, kind: 'header', role: 'power' },
      { id: 'GND', label: 'GND', desc: 'Ground — sambung ke GND', x: -18.2, y: 5.3, z: 3.81, dir: UP, kind: 'header', role: 'gnd' },
    ],
    props: {},
  },
  oled: {
    type: 'oled', name: 'Layar OLED 128×64 I²C', short: 'OLED', code: 'OUT-06', category: 'keluaran',
    desc: 'Layar grafis OLED 128×64 piksel lewat antarmuka I²C (SDA, SCL).',
    size: [36, 36], height: 8,
    pins: [
      { id: 'GND', label: 'GND', desc: 'Ground — sambung ke GND', x: -3.81, y: 3.4, z: -15.5, dir: UP, kind: 'header', role: 'gnd' },
      { id: 'VCC', label: 'VCC', desc: 'Daya 3,3–5 V', x: -1.27, y: 3.4, z: -15.5, dir: UP, kind: 'header', role: 'power' },
      { id: 'SCL', label: 'SCL', desc: 'Clock I²C — sambung ke SCL (A5 / D22)', x: 1.27, y: 3.4, z: -15.5, dir: UP, kind: 'header', role: 'signal' },
      { id: 'SDA', label: 'SDA', desc: 'Data I²C — sambung ke SDA (A4 / D21)', x: 3.81, y: 3.4, z: -15.5, dir: UP, kind: 'header', role: 'signal' },
    ],
    props: { addr: 0x3c },
  },
  neopixel: {
    type: 'neopixel', name: 'Cincin NeoPixel 12-LED', short: 'NeoPixel', code: 'OUT-07', category: 'keluaran',
    desc: '12 LED RGB WS2812B yang bisa diatur warnanya satu per satu lewat satu kabel DIN.',
    size: [40, 40], height: 8,
    pins: headerPins(-16.5, [
      ['VCC', 'VCC', 'Daya 5 V / 3,3 V', 'power'],
      ['DIN', 'DIN', 'Data masuk — sambung ke pin digital', 'signal'],
      ['GND', 'GND', 'Ground — sambung ke GND', 'gnd'],
    ]),
    props: {},
  },
  keypad: {
    type: 'keypad', name: 'Keypad Matriks 4×4', short: 'Keypad', code: 'IN-03', category: 'masukan',
    desc: 'Papan 16 tombol (0–9, A–D, *, #) dengan 4 pin baris dan 4 pin kolom.',
    size: [72, 82], height: 10,
    pins: (['R1', 'R2', 'R3', 'R4', 'C1', 'C2', 'C3', 'C4'] as const).map((id, i) => ({
      id,
      label: id,
      desc: i < 4 ? `Baris ${i + 1} matriks keypad` : `Kolom ${i - 3} matriks keypad`,
      x: (i - 3.5) * 2.54,
      y: 5.3,
      z: 38.5,
      dir: UP,
      kind: 'header' as const,
      role: 'signal' as const,
    })),
    props: { activeKey: '' },
  },
  joystick: {
    type: 'joystick', name: 'Joystick analog 2-sumbu', short: 'Joystick', code: 'IN-04', category: 'masukan',
    desc: 'Tuas kendali 2 sumbu analog (VRx, VRy) lengkap dengan tombol tekan (SW).',
    size: [36, 36], height: 26,
    pins: headerPins(-15.5, [
      ['GND', 'GND', 'Ground', 'gnd'],
      ['VCC', 'VCC', 'Daya — 5V atau 3,3V', 'power'],
      ['VRX', 'VRx', 'Sumbu X analog (0..1023)', 'signal'],
      ['VRY', 'VRy', 'Sumbu Y analog (0..1023)', 'signal'],
      ['SW', 'SW', 'Tombol tekan (aktif LOW, pakai INPUT_PULLUP)', 'signal'],
    ]),
    props: { x: 0, y: 0, sw: false },
  },
  pir: {
    type: 'pir', name: 'Sensor gerak PIR (HC-SR501)', short: 'PIR', code: 'SNS-04', category: 'sensor',
    desc: 'Mendeteksi gerakan lewat inframerah; OUT menjadi HIGH saat ada gerakan.',
    size: [34, 28], height: 22,
    pins: headerPins(-14.5, [
      ['VCC', 'VCC', 'Daya sensor 5 V / 3,3 V', 'power'],
      ['OUT', 'OUT', 'Keluaran digital: HIGH saat ada gerakan', 'signal'],
      ['GND', 'GND', 'Ground — sambung ke GND', 'gnd'],
    ]),
    props: { motion: false },
  },
  ir: {
    type: 'ir', name: 'Sensor garis IR (TCRT5000)', short: 'Sensor IR', code: 'SNS-05', category: 'sensor',
    desc: 'Mendeteksi garis hitam di lantai: OUT menjadi HIGH saat sensor berada di atas garis hitam.',
    size: [32, 16], height: 12,
    pins: headerPins(-13.5, [
      ['VCC', 'VCC', 'Daya modul — 3,3V atau 5V', 'power'],
      ['OUT', 'OUT', 'Keluaran digital: HIGH di atas garis hitam', 'signal'],
      ['GND', 'GND', 'Ground', 'gnd'],
    ]),
    props: { onLine: false },
  },
  soil: {
    type: 'soil', name: 'Pot bunga & sensor tanah', short: 'Pot & Tanah', code: 'SNS-06', category: 'sensor',
    desc: 'Pot tanaman dengan sensor kelembapan tanah (YL-69). Nilai AO tinggi saat kering dan turun saat basah.',
    size: [48, 52], offset: [0, 4], height: 46,
    pins: [
      { id: 'VCC', label: 'VCC', desc: 'Daya modul sensor — 5 V / 3,3 V', x: -2.54, y: 5.3, z: -20.5, dir: UP, kind: 'header', role: 'power' },
      { id: 'AO', label: 'AO', desc: 'Keluaran analog: tinggi saat kering, rendah saat basah', x: 0, y: 5.3, z: -20.5, dir: UP, kind: 'header', role: 'signal' },
      { id: 'GND', label: 'GND', desc: 'Ground — sambung ke GND', x: 2.54, y: 5.3, z: -20.5, dir: UP, kind: 'header', role: 'gnd' },
    ],
    props: { moisture: 25 },
  },
  relay: {
    type: 'relay', name: 'Modul relay 1-channel', short: 'Relay', code: 'ACT-04', category: 'aktuator',
    desc: 'Sakelar elektromagnetik untuk menyalakan beban besar lewat satu sinyal digital.',
    size: [46, 28], height: 20,
    pins: [
      ...headerPins(-20.5, [
        ['VCC', 'VCC', 'Daya modul relay', 'power'],
        ['IN', 'IN', 'Sinyal pemicu HIGH untuk mengaktifkan relay', 'signal'],
        ['GND', 'GND', 'Ground — sambung ke GND', 'gnd'],
      ]),
      { id: 'NO', label: 'NO', desc: 'Normally Open — tersambung ke COM saat relay aktif', x: 20.5, y: 8.5, z: -5.08, dir: [1, 0, 0], kind: 'screw', role: 'signal' },
      { id: 'COM', label: 'COM', desc: 'Common — terminal bersama sakelar relay', x: 20.5, y: 8.5, z: 0, dir: [1, 0, 0], kind: 'screw', role: 'signal' },
      { id: 'NC', label: 'NC', desc: 'Normally Closed — tersambung ke COM saat relay siaga', x: 20.5, y: 8.5, z: 5.08, dir: [1, 0, 0], kind: 'screw', role: 'signal' },
    ],
    props: {},
  },
  pump: {
    type: 'pump', name: 'Pompa air mini 5V', short: 'Pompa Air', code: 'ACT-05', category: 'aktuator',
    desc: 'Pompa air celup 5 V untuk menyiram tanaman. Kendalikan lewat Relay agar aman.',
    size: [38, 32], height: 30,
    pins: [
      { id: 'P', label: '+', desc: 'Kutub positif pompa (+)', x: -16.5, y: 5.3, z: -1.27, dir: UP, kind: 'header', role: 'power' },
      { id: 'N', label: '−', desc: 'Kutub negatif pompa (−)', x: -16.5, y: 5.3, z: 1.27, dir: UP, kind: 'header', role: 'gnd' },
    ],
    props: {},
  },
  sr595: {
    type: 'sr595', name: 'Modul 74HC595 + 8 LED', short: '74HC595', code: 'OUT-08', category: 'keluaran',
    desc: 'Register geser 8-bit: 3 pin papan mengendalikan 8 LED. Data digeser masuk tiap tepi naik SHCP, lalu tampil saat STCP naik. Q7S menyambung ke DS modul berikutnya.',
    size: [44, 24], height: 9,
    pins: headerPins(-19.5, [
      ['VCC', 'VCC', 'Daya 5 V (atau 3,3 V di ESP32)', 'power'],
      ['GND', 'GND', 'Ground', 'gnd'],
      ['DS', 'DS', 'Data serial (SER) — dari papan atau Q7S modul sebelumnya', 'signal'],
      ['SHCP', 'SHCP', 'Clock geser (SRCLK): tiap tepi naik menggeser 1 bit', 'signal'],
      ['STCP', 'STCP', 'Clock latch (RCLK): tepi naik menampilkan isi register ke LED', 'signal'],
      ['OE', 'OE', 'Output Enable aktif LOW — boleh kosong (di modul ditarik ke GND); PWM untuk meredupkan', 'signal'],
      ['MR', 'MR', 'Master Reset aktif LOW — boleh kosong (di modul ditarik ke VCC)', 'signal'],
      ['Q7S', "Q7'", 'Keluaran berantai — sambungkan ke DS modul 74HC595 berikutnya', 'signal'],
    ]),
    props: {},
  },
  // ───────── komponen dasar (di atas balok dudukan dengan 2 kaki tegak, seperti kit praktikum) ─────────
  resistor: {
    type: 'resistor', name: 'Resistor (hambatan)', short: 'Resistor', code: 'DSR-01', category: 'dasar',
    desc: 'Menghambat arus listrik. Nilainya dibaca dari gelang warna. Tidak berkutub — boleh dipasang bolak-balik.',
    size: [34, 12], height: 9,
    pins: twoPins('A', 'Kaki 1', 'B', 'Kaki 2', 15.24, 'signal', 'signal', 'Ujung resistor — tidak berkutub'),
    props: { ohm: 220 },
  },
  ledbare: {
    type: 'ledbare', name: 'LED 5 mm (tanpa modul)', short: 'LED', code: 'DSR-02', category: 'dasar',
    desc: 'Dioda pemancar cahaya. Berkutub: arus hanya mengalir dari anoda (+, kaki panjang) ke katoda (−). Wajib memakai resistor seri, atau LED putus.',
    size: [20, 12], height: 14,
    pins: twoPins('A', 'A+', 'K', 'K−', 5.08, 'signal', 'gnd', 'Anoda (+, kaki panjang)', 'Katoda (−, kaki pendek, sisi rata)'),
    props: { color: 'red' },
  },
  lamp: {
    type: 'lamp', name: 'Lampu pijar 6 V (0,6 W)', short: 'Lampu', code: 'DSR-03', category: 'dasar',
    desc: 'Bola lampu kecil berfilamen. Makin besar arusnya makin terang. Tidak berkutub.',
    size: [30, 22], height: 26,
    pins: twoPins('A', 'Kaki 1', 'B', 'Kaki 2', 12.7, 'signal', 'signal', 'Terminal lampu'),
    props: {},
  },
  switch: {
    type: 'switch', name: 'Saklar geser', short: 'Saklar', code: 'DSR-04', category: 'dasar',
    desc: 'Memutus atau menyambung rangkaian. Klik untuk menggeser ON/OFF.',
    size: [26, 14], height: 11,
    pins: twoPins('A', 'Kaki 1', 'B', 'Kaki 2', 10.16, 'signal', 'signal', 'Terminal saklar'),
    props: { closed: false },
  },
  pushbtn: {
    type: 'pushbtn', name: 'Tombol taktil (2 kaki)', short: 'Tombol', code: 'DSR-05', category: 'dasar',
    desc: 'Tersambung hanya selama ditekan. Butuh resistor pull-down/pull-up agar pin tidak mengambang.',
    size: [22, 14], height: 11,
    pins: twoPins('A', 'Kaki 1', 'B', 'Kaki 2', 7.62, 'signal', 'signal', 'Terminal tombol'),
    props: { pressed: false },
  },
  cellpack: {
    type: 'cellpack', name: 'Baterai praktikum (1,5–9 V)', short: 'Baterai', code: 'DSR-06', category: 'dasar',
    desc: 'Sumber tegangan searah. Pilih 1–4 baterai AA (1,5 V tiap sel) atau baterai kotak 9 V. Punya hambatan dalam.',
    size: [40, 24], height: 16,
    pins: twoPins('P', '+', 'N', '−', 15.24, 'power', 'gnd', 'Kutub positif (+)', 'Kutub negatif (−)'),
    props: { v: 3 },
  },
  capacitor: {
    type: 'capacitor', name: 'Kapasitor elektrolit', short: 'Kapasitor', code: 'DSR-07', category: 'dasar',
    desc: 'Menyimpan muatan listrik. Berkutub: kaki + ke tegangan lebih tinggi, kaki − (garis putih) ke yang lebih rendah.',
    size: [20, 14], height: 22,
    pins: twoPins('P', '+', 'N', '−', 5.08, 'signal', 'gnd', 'Kaki positif (panjang)', 'Kaki negatif (garis putih)'),
    props: { uf: 100 },
  },
  diode: {
    type: 'diode', name: 'Dioda 1N4007', short: 'Dioda', code: 'DSR-08', category: 'dasar',
    desc: 'Hanya mengalirkan arus satu arah: dari anoda ke katoda (sisi bergaris perak). Tegangan maju ±0,7 V.',
    size: [30, 12], height: 9,
    pins: twoPins('A', 'A', 'K', 'K', 12.7, 'signal', 'signal', 'Anoda', 'Katoda (sisi bergaris)'),
    props: {},
  },
  ldrbare: {
    type: 'ldrbare', name: 'LDR (fotoresistor)', short: 'LDR', code: 'DSR-09', category: 'dasar',
    desc: 'Hambatannya turun saat terkena cahaya (±1 kΩ terang, >100 kΩ gelap). Biasanya dipasang sebagai pembagi tegangan.',
    size: [20, 12], height: 12,
    pins: twoPins('A', 'Kaki 1', 'B', 'Kaki 2', 5.08, 'signal', 'signal', 'Terminal LDR — tidak berkutub'),
    props: {},
  },
  multimeter: {
    type: 'multimeter', name: 'Multimeter digital', short: 'Multimeter', code: 'DSR-10', category: 'dasar',
    desc: 'Mengukur tegangan (V, dipasang paralel), arus (mA, dipasang seri lewat lubang mA), hambatan (Ω, rangkaian tanpa tegangan), dan uji sambung.',
    size: [56, 86], height: 18,
    pins: [
      { id: 'A', label: 'mA', desc: 'Lubang arus (mA) — pasang SERI. Bersekring 400 mA', x: -14, y: 18, z: 34, dir: UP, kind: 'socket', role: 'signal' },
      { id: 'COM', label: 'COM', desc: 'Lubang bersama (kabel hitam)', x: 0, y: 18, z: 34, dir: UP, kind: 'socket', role: 'gnd' },
      { id: 'V', label: 'VΩ', desc: 'Lubang tegangan & hambatan (kabel merah)', x: 14, y: 18, z: 34, dir: UP, kind: 'socket', role: 'signal' },
    ],
    props: { mode: 'V' },
  },
  touchpad: {
    type: 'touchpad', name: 'Pelat sentuh logam (touch pad)', short: 'Pad Sentuh', code: 'IN-06', category: 'masukan',
    desc: 'Pelat tembaga untuk pin sentuh kapasitif ESP32. Jari mengubah kapasitansi sehingga touchRead() turun.',
    size: [30, 24], height: 8,
    pins: headerPins(-12.5, [
      ['PAD', 'PAD', 'Sambungkan ke pin sentuh ESP32 (T0=GPIO4, T3=GPIO15, T8=GPIO33, …)', 'signal'],
    ]),
    props: { touched: false },
  },
  mq2: {
    type: 'mq2', name: 'Sensor gas MQ-2 (LPG/asap)', short: 'Sensor Gas', code: 'SNS-07', category: 'sensor',
    desc: 'Mendeteksi gas LPG, metana, dan asap. AO naik seiring kadar gas; DO menjadi LOW saat melewati ambang trimpot.',
    size: [36, 22], height: 24,
    pins: headerPins(-15.5, [
      ['VCC', 'VCC', 'Daya 5 V — elemen pemanas sensor butuh ±150 mA', 'power'],
      ['GND', 'GND', 'Ground — sambung ke GND', 'gnd'],
      ['DO', 'DO', 'Keluaran digital: LOW saat gas melewati ambang', 'signal'],
      ['AO', 'AO', 'Keluaran analog: makin tinggi makin pekat gasnya', 'signal'],
    ]),
    props: { ppm: 150, leak: false },
  },
  rain: {
    type: 'rain', name: 'Sensor hujan (FC-37 + LM393)', short: 'Sensor Hujan', code: 'SNS-08', category: 'sensor',
    desc: 'Pelat sensor mendeteksi tetesan air. AO turun saat basah; DO menjadi LOW saat hujan melewati ambang.',
    size: [64, 32], offset: [4, 0], height: 10,
    pins: headerPins(-25.5, [
      ['VCC', 'VCC', 'Daya modul — 3,3 V atau 5 V', 'power'],
      ['GND', 'GND', 'Ground — sambung ke GND', 'gnd'],
      ['DO', 'DO', 'Keluaran digital: LOW saat pelat basah', 'signal'],
      ['AO', 'AO', 'Keluaran analog: tinggi saat kering, rendah saat basah', 'signal'],
    ]),
    props: { wet: 0 },
  },
  rfid: {
    type: 'rfid', name: 'Pembaca RFID RC522 (13,56 MHz)', short: 'RFID', code: 'INP-05', category: 'masukan',
    desc: 'Membaca UID kartu/gantungan kunci RFID lewat SPI. Logika 3,3 V — jangan beri daya 5 V.',
    size: [60, 40], height: 8,
    pins: headerPins(-27.5, [
      ['SDA', 'SDA', 'SS / chip select SPI (Uno: D10)', 'signal'],
      ['SCK', 'SCK', 'Clock SPI (Uno: D13)', 'signal'],
      ['MOSI', 'MOSI', 'Data dari Arduino ke modul (Uno: D11)', 'signal'],
      ['MISO', 'MISO', 'Data dari modul ke Arduino (Uno: D12)', 'signal'],
      ['IRQ', 'IRQ', 'Interupsi — boleh tidak disambung', 'signal'],
      ['GND', 'GND', 'Ground — sambung ke GND', 'gnd'],
      ['RST', 'RST', 'Reset modul (Uno: D9)', 'signal'],
      ['3V3', '3.3V', 'Daya 3,3 V — BUKAN 5 V', 'power'],
    ]),
    props: { card: '' },
  },
  hx711: {
    type: 'hx711', name: 'Timbangan load cell + HX711', short: 'Timbangan', code: 'SNS-09', category: 'sensor',
    desc: 'Load cell 1 kg dengan penguat ADC 24-bit HX711. Membaca berat benda di atas wadah timbangan.',
    size: [80, 44], offset: [6, 0], height: 22,
    pins: headerPins(-31.5, [
      ['GND', 'GND', 'Ground — sambung ke GND', 'gnd'],
      ['DT', 'DT', 'Data serial HX711 (DOUT)', 'signal'],
      ['SCK', 'SCK', 'Clock serial HX711 (PD_SCK)', 'signal'],
      ['VCC', 'VCC', 'Daya 2,7–5 V', 'power'],
    ]),
    props: { grams: 0 },
  },
  stepper: {
    type: 'stepper', name: 'Motor stepper 28BYJ-48 + ULN2003', short: 'Stepper', code: 'ACT-06', category: 'aktuator',
    desc: 'Motor stepper 5 V dengan gir reduksi (2048 langkah/putaran). Driver ULN2003 menyalakan 4 kumparan bergantian.',
    size: [70, 38], offset: [6, 0], height: 24,
    pins: headerPins(-28.5, [
      ['IN1', 'IN1', 'Kumparan A (biru)', 'signal'],
      ['IN2', 'IN2', 'Kumparan B (merah muda)', 'signal'],
      ['IN3', 'IN3', 'Kumparan C (kuning)', 'signal'],
      ['IN4', 'IN4', 'Kumparan D (oranye)', 'signal'],
      ['VCC', '+5V', 'Daya motor 5 V (bisa dari baterai)', 'power'],
      ['GND', 'GND', 'Ground — satukan dengan GND Arduino', 'gnd'],
    ]),
    props: {},
  },
  // alat praktikum fisika (gerbang cahaya, jatuh bebas, bandul, bangku optik) — catalog-fisika.ts
  ...CATALOG_FISIKA,
  // ── paket sekolah: sensor biologi/kimia/energi + RTC ──
  pulse: {
    type: 'pulse', name: 'Sensor detak jantung (Pulse Sensor)', short: 'Detak Jantung', code: 'SNS-10', category: 'sensor',
    desc: 'Sensor optik PPG: LED hijau menyinari ujung jari dan fotodiode membaca denyut aliran darah. Keluaran analog berbentuk gelombang dengan satu puncak tiap detak.',
    size: [36, 24], height: 9,
    pins: headerPins(-15.5, [
      ['SIG', 'S', 'Sinyal analog (kabel ungu) — sambungkan ke A0', 'signal'],
      ['VCC', '+', 'Daya 3,3–5 V (kabel merah)', 'power'],
      ['GND', '−', 'Ground (kabel hitam)', 'gnd'],
    ]),
    props: { mode: 'istirahat', bpm: 72, noise: 0.2 },
  },
  ph: {
    type: 'ph', name: 'Sensor pH PH-4502C + probe', short: 'Sensor pH', code: 'SNS-11', category: 'sensor',
    desc: 'Probe kaca + modul penguat PH-4502C. Po ≈ 2,5 V di pH 7 dan turun ±0,18 V per kenaikan 1 pH (25 °C). Wajib dikalibrasi dengan larutan buffer.',
    size: [70, 44], offset: [12, 0], height: 40,
    pins: headerPins(-20.5, [
      ['VCC', 'V+', 'Daya 5 V modul penguat', 'power'],
      ['GND', 'G', 'Ground — sambung ke GND', 'gnd'],
      ['PO', 'Po', 'Keluaran analog pH: ±2,5 V di pH 7, naik saat makin asam', 'signal'],
    ]),
    props: { sample: 'ledeng', temp: 27, offset: 0.05, naoh: 0 },
  },
  tds: {
    type: 'tds', name: 'Sensor TDS (Gravity SEN0244)', short: 'Sensor TDS', code: 'SNS-12', category: 'sensor',
    desc: 'Mengukur padatan terlarut (ppm) dari daya hantar listrik air. Keluaran 0–2,3 V; daya hantar naik ±2 % per °C sehingga perlu kompensasi suhu.',
    size: [62, 40], offset: [10, 0], height: 40,
    pins: headerPins(-18.5, [
      ['VCC', '+', 'Daya 3,3–5,5 V', 'power'],
      ['GND', '−', 'Ground — sambung ke GND', 'gnd'],
      ['A', 'A', 'Keluaran analog 0–2,3 V — sambungkan ke A1', 'signal'],
    ]),
    props: { sample: 'ledeng', temp: 27 },
  },
  solar: {
    type: 'solar', name: 'Panel surya mini 6 V 1 W + sensor tegangan', short: 'Panel Surya', code: 'PWR-02', category: 'daya',
    desc: 'Panel polikristal 12 sel (Voc ±7,2 V, Isc ±190 mA) dengan resistor beban dan modul sensor tegangan (pembagi 1:5). Daya keluaran bergantung cahaya dan sudut panel.',
    size: [84, 56], offset: [8, 0], height: 22,
    pins: headerPins(-31.5, [
      ['P', 'V+', 'Kutub (+) panel — tegangan di resistor beban', 'power'],
      ['GND', '−', 'Kutub (−) panel — satukan dengan GND papan', 'gnd'],
      ['S', 'S', 'Sinyal sensor tegangan = V panel ÷ 5 — sambungkan ke pin analog', 'signal'],
    ]),
    props: { tilt: 0, load: 47 },
  },
  rtc: {
    type: 'rtc', name: 'Modul jam RTC DS3231 (ZS-042)', short: 'RTC DS3231', code: 'MOD-01', category: 'masukan',
    desc: 'Jam waktu nyata presisi ±2 ppm dengan baterai CR2032: waktu tetap berjalan walau papan dimatikan. Alamat I²C 0x68 (EEPROM AT24C32 di 0x57).',
    size: [40, 24], height: 12,
    pins: headerPins(-17.5, [
      ['32K', '32K', 'Keluaran 32 kHz — boleh tidak disambung', 'signal'],
      ['SQW', 'SQW', 'Gelombang kotak / alarm — boleh tidak disambung', 'signal'],
      ['SCL', 'SCL', 'Clock I²C — sambung ke SCL (A5 / D22)', 'signal'],
      ['SDA', 'SDA', 'Data I²C — sambung ke SDA (A4 / D21)', 'signal'],
      ['VCC', 'VCC', 'Daya 3,3–5 V', 'power'],
      ['GND', 'GND', 'Ground — sambung ke GND', 'gnd'],
    ]),
    props: { time: '', battery: true, temp: 28 },
  },
  mic: {
    type: 'mic', name: 'Sensor suara KY-038 (mikrofon)', short: 'Sensor Suara', code: 'SNS-13', category: 'sensor',
    desc: 'Mikrofon elektret + penguat. AO = sinyal bunyi di sekitar VCC/2 (amplitudo makin besar makin keras); DO menjadi HIGH saat bunyi melewati ambang trimpot.',
    size: [44, 18], offset: [2, 0], height: 14,
    pins: headerPins(-18.5, [
      ['AO', 'AO', 'Keluaran analog: bias VCC/2 ± amplitudo bunyi', 'signal'],
      ['GND', 'G', 'Ground — sambung ke GND', 'gnd'],
      ['VCC', '+', 'Daya 3,3–5 V', 'power'],
      ['DO', 'DO', 'Keluaran digital: HIGH saat bunyi melewati ambang', 'signal'],
    ]),
    props: { db: 45, thr: 65, clap: 0 },
  },
};

export const CATEGORY_LABEL: Record<Category, string> = {
  dasar: 'Komponen dasar',
  keluaran: 'Keluaran',
  masukan: 'Masukan',
  sensor: 'Sensor',
  aktuator: 'Aktuator',
  daya: 'Daya',
  papan: 'Papan Rakit',
  praktikum: 'Alat Praktikum',
};

export const PALETTE: { cat: Category; types: PartType[] }[] = [
  { cat: 'dasar', types: ['resistor', 'ledbare', 'lamp', 'switch', 'pushbtn', 'cellpack', 'capacitor', 'diode', 'ldrbare', 'multimeter'] },
  { cat: 'keluaran', types: ['led', 'rgb', 'buzzer', 'lcd', 'seg7', 'oled', 'neopixel', 'sr595'] },
  { cat: 'masukan', types: ['button', 'pot', 'keypad', 'joystick', 'rfid', 'touchpad', 'rtc'] },
  { cat: 'sensor', types: ['ultrasonic', 'ldr', 'dht', 'pir', 'ir', 'soil', 'mq2', 'rain', 'hx711', 'pulse', 'ph', 'tds', 'mic'] },
  { cat: 'aktuator', types: ['servo', 'motor', 'l298n', 'relay', 'pump', 'stepper'] },
  { cat: 'daya', types: ['battery'] },
  { cat: 'praktikum', types: LAB_PALETTE },
  { cat: 'daya', types: ['battery', 'solar'] },
  { cat: 'papan', types: ['breadboard', 'esp32', 'uno'] },
];

export const LED_COLORS: Record<string, { name: string; hex: string }> = {
  red: { name: 'Merah', hex: '#ff2a1a' },
  yellow: { name: 'Kuning', hex: '#ffb300' },
  green: { name: 'Hijau', hex: '#22e06a' },
  blue: { name: 'Biru', hex: '#2f7bff' },
  white: { name: 'Putih', hex: '#f4f8ff' },
};

export const SERVO_KINDS: Record<string, { name: string; desc: string }> = {
  arm: { name: 'Lengan', desc: 'SG90 standar dengan lengan tunggal' },
  cross: { name: 'Silang', desc: 'SG90 dengan baling-baling 4 arah' },
  disc: { name: 'Cakram', desc: 'SG90 dengan piringan bulat' },
  gate: { name: 'Palang', desc: 'SG90 dengan palang merah-putih' },
  mg996r: { name: 'MG996R', desc: 'Servo hitam torsi tinggi gigi logam' },
};

export const pinKey = (partId: string, pinId: string) => `${partId}.${pinId}`;

export function findPin(type: PartType, pinId: string): PinDef | undefined {
  return CATALOG[type].pins.find((p) => p.id === pinId);
}

/** pin dengan label tertentu (GND bisa lebih dari satu) */
export function pinsByLabel(type: PartType, labelOrId: string): PinDef[] {
  const def = CATALOG[type];
  const byId = def.pins.filter((p) => p.id === labelOrId);
  if (byId.length) {
    const lbl = byId[0].label;
    const same = def.pins.filter((p) => p.label === lbl && p.rail === byId[0].rail);
    return same.length ? same : byId;
  }
  return def.pins.filter((p) => p.label === labelOrId);
}

/** kartu RFID virtual yang bisa "ditempelkan" lewat Inspector */
export const RFID_CARDS: { uid: string; name: string }[] = [
  { uid: 'DE AD BE EF', name: 'Kartu siswa — Ani' },
  { uid: '12 34 56 78', name: 'Kartu siswa — Budi' },
  { uid: 'A1 B2 C3 D4', name: 'Gantungan kunci — Citra' },
  { uid: '0F 0E 0D 0C', name: 'Kartu tidak terdaftar' },
];

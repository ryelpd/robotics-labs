// Definisi blok Mode Blok DEV-IO (bahasa Indonesia, ramah anak) + warna per kategori.
import { Blockly, localize } from './blockly';
import { pinOptions, type PinKind } from './pins';

/** warna tiap kategori (dipakai blok & toolbox) */
export const COLORS = {
  mulai: '#e8930c',
  pin: '#0e8fd0',
  waktu: '#119c8f',
  logika: '#5a5fd6',
  ulang: '#1f9a4c',
  variabel: '#d9437f',
  matematika: '#7d56d6',
  teks: '#d9620f',
  suara: '#b02cc2',
  servo: '#5b6b80',
  layar: '#1f55c8',
  neopixel: '#d61f4f',
  sensor: '#5e8f0c',
  fungsi: '#9a6a0c',
} as const;
export type CatKey = keyof typeof COLORS;

const pinField = (name: string, kind: PinKind) => ({
  type: 'field_dropdown',
  name,
  options: function () {
    return pinOptions(kind);
  },
});
const num = (name: string) => ({ type: 'input_value', name, check: 'Number' });
const any = (name: string) => ({ type: 'input_value', name });

/** nada tangga nada C mayor (Hz) untuk blok "not" */
export const NOTES: [label: string, name: string, hz: number][] = [
  ['do', 'DO', 262],
  ['re', 'RE', 294],
  ['mi', 'MI', 330],
  ['fa', 'FA', 349],
  ['sol', 'SOL', 392],
  ['la', 'LA', 440],
  ['si', 'SI', 494],
  ["do' (tinggi)", 'DO_TINGGI', 523],
];

/** warna bernama untuk LED RGB: [label, kunci, r, g, b] */
export const RGB_COLORS: [string, string, number, number, number][] = [
  ['merah', 'merah', 255, 0, 0],
  ['hijau', 'hijau', 0, 255, 0],
  ['biru', 'biru', 0, 0, 255],
  ['kuning', 'kuning', 255, 180, 0],
  ['oranye', 'oranye', 255, 80, 0],
  ['ungu', 'ungu', 160, 0, 255],
  ['putih', 'putih', 255, 255, 255],
  ['padam', 'padam', 0, 0, 0],
];

const stmt = { previousStatement: null, nextStatement: null };

export const BLOCK_DEFS: any[] = [
  // ── Mulai & Ulangi ──
  {
    type: 'dv_mulai',
    message0: '▶ saat mulai',
    message1: '%1',
    args1: [{ type: 'input_statement', name: 'SETUP' }],
    message2: '🔁 ulangi terus',
    message3: '%1',
    args3: [{ type: 'input_statement', name: 'LOOP' }],
    colour: COLORS.mulai,
    tooltip: 'Blok "saat mulai" dijalankan sekali saat papan menyala (setup). Blok "ulangi terus" diulang selamanya (loop).',
  },
  {
    type: 'dv_catatan',
    message0: '📝 catatan %1',
    args0: [{ type: 'field_input', name: 'TEXT', text: 'tulis catatanmu di sini' }],
    ...stmt,
    colour: COLORS.mulai,
    tooltip: 'Catatan untuk pembaca kode. Tidak menjalankan apa-apa.',
  },

  // ── Pin ──
  {
    type: 'dv_led',
    message0: '%1 LED di pin %2',
    args0: [
      { type: 'field_dropdown', name: 'STATE', options: [['💡 nyalakan', 'HIGH'], ['⚫ matikan', 'LOW']] },
      pinField('PIN', 'out'),
    ],
    ...stmt,
    colour: COLORS.pin,
    tooltip: 'Nyalakan (HIGH = 5 V) atau matikan (LOW = 0 V) LED di pin digital.',
  },
  {
    type: 'dv_led_terang',
    message0: 'atur terang LED pin %1 ke %2 (0–255)',
    args0: [pinField('PIN', 'pwm'), num('VALUE')],
    inputsInline: true,
    ...stmt,
    colour: COLORS.pin,
    tooltip: 'Redupkan LED dengan PWM: 0 = padam, 255 = paling terang. Hanya pin bertanda ~.',
  },
  {
    type: 'dv_rgb',
    message0: 'LED RGB warna %1 pin R %2 G %3 B %4',
    args0: [
      { type: 'field_dropdown', name: 'WARNA', options: RGB_COLORS.map(([l, k]) => [l, k]) },
      pinField('R', 'pwm'),
      pinField('G', 'pwm'),
      pinField('B', 'pwm'),
    ],
    ...stmt,
    colour: COLORS.pin,
    tooltip: 'Campur cahaya merah, hijau, dan biru menjadi warna pilihan.',
  },
  {
    type: 'dv_tulis_pin',
    message0: 'tulis pin %1 menjadi %2',
    args0: [num('PIN'), { type: 'field_dropdown', name: 'STATE', options: [['HIGH (nyala)', 'HIGH'], ['LOW (mati)', 'LOW']] }],
    inputsInline: true,
    ...stmt,
    colour: COLORS.pin,
    tooltip: 'Seperti blok LED, tetapi nomor pin boleh berupa angka atau variabel.',
  },
  {
    type: 'dv_mode_pin',
    message0: 'jadikan pin %1 sebagai %2',
    args0: [num('PIN'), { type: 'field_dropdown', name: 'MODE', options: [['keluaran', 'OUTPUT'], ['masukan', 'INPUT']] }],
    inputsInline: true,
    ...stmt,
    colour: COLORS.pin,
    tooltip: 'pinMode: atur pin sebagai keluaran (LED, buzzer) atau masukan (tombol, sensor).',
  },
  {
    type: 'dv_tombol',
    message0: '🔘 tombol di pin %1 ditekan?',
    args0: [pinField('PIN', 'in')],
    output: 'Boolean',
    colour: COLORS.pin,
    tooltip: 'Benar bila tombol ditekan (pin bernilai HIGH).',
  },
  {
    type: 'dv_pir',
    message0: '👀 ada gerakan (PIR) di pin %1?',
    args0: [pinField('PIN', 'in')],
    output: 'Boolean',
    colour: COLORS.pin,
    tooltip: 'Benar bila sensor PIR melihat gerakan (pin bernilai HIGH).',
  },
  {
    type: 'dv_baca_digital',
    message0: 'baca pin digital %1',
    args0: [pinField('PIN', 'in')],
    output: 'Number',
    colour: COLORS.pin,
    tooltip: 'Hasilnya 1 (HIGH) atau 0 (LOW).',
  },
  {
    type: 'dv_baca_analog',
    message0: 'baca analog %1',
    args0: [pinField('PIN', 'analog')],
    output: 'Number',
    colour: COLORS.pin,
    tooltip: 'Baca tegangan pin analog: 0–1023 di Arduino Uno (0–4095 di ESP32).',
  },

  // ── Waktu ──
  {
    type: 'dv_tunggu_detik',
    message0: '⏱ tunggu %1 detik',
    args0: [num('DETIK')],
    inputsInline: true,
    ...stmt,
    colour: COLORS.waktu,
    tooltip: 'Berhenti sejenak. 1 detik = 1000 milidetik.',
  },
  {
    type: 'dv_tunggu_ms',
    message0: '⏱ tunggu %1 milidetik',
    args0: [num('MS')],
    inputsInline: true,
    ...stmt,
    colour: COLORS.waktu,
    tooltip: 'Berhenti sejenak (delay). 1000 milidetik = 1 detik.',
  },
  {
    type: 'dv_millis',
    message0: 'waktu sejak mulai (ms)',
    output: 'Number',
    colour: COLORS.waktu,
    tooltip: 'millis(): sudah berapa milidetik sejak papan menyala.',
  },

  // ── Matematika (tambahan) ──
  {
    type: 'dv_map',
    message0: 'ubah skala %1 dari %2 – %3 ke %4 – %5',
    args0: [num('VALUE'), num('A'), num('B'), num('C'), num('D')],
    inputsInline: true,
    output: 'Number',
    colour: COLORS.matematika,
    tooltip: 'map(): ubah angka dari satu rentang ke rentang lain, misalnya 0–1023 menjadi 0–100.',
  },

  // ── Teks & Serial ──
  {
    type: 'dv_serial_tulis',
    message0: '🖥 tulis ke Serial %1 %2',
    args0: [any('TEKS'), { type: 'field_dropdown', name: 'MODE', options: [['lalu pindah baris', 'println'], ['tanpa pindah baris', 'print']] }],
    inputsInline: true,
    ...stmt,
    colour: COLORS.teks,
    tooltip: 'Tampilkan teks atau angka di Serial Monitor.',
  },
  {
    type: 'dv_serial_ada',
    message0: 'ada pesan dari Serial?',
    output: 'Boolean',
    colour: COLORS.teks,
    tooltip: 'Benar bila ada huruf yang dikirim dari Serial Monitor.',
  },
  {
    type: 'dv_serial_angka',
    message0: 'baca angka dari Serial',
    output: 'Number',
    colour: COLORS.teks,
    tooltip: 'Ambil angka yang diketik di Serial Monitor (satu baris, diakhiri Enter).',
  },

  // ── Suara ──
  {
    type: 'dv_not',
    message0: '🎵 not %1',
    args0: [{ type: 'field_dropdown', name: 'NOT', options: NOTES.map(([l, n]) => [l, n]) }],
    output: 'Number',
    colour: COLORS.suara,
    tooltip: 'Frekuensi nada do-re-mi (Hz).',
  },
  {
    type: 'dv_mainkan',
    message0: '🎶 mainkan nada %1 selama %2 ms buzzer pin %3',
    args0: [num('NADA'), num('LAMA'), pinField('PIN', 'out')],
    inputsInline: true,
    ...stmt,
    colour: COLORS.suara,
    tooltip: 'Bunyikan satu nada, tunggu sampai selesai, lalu diam.',
  },
  {
    type: 'dv_bunyi',
    message0: '🔊 bunyikan buzzer pin %1 nada %2 Hz',
    args0: [pinField('PIN', 'out'), num('HZ')],
    inputsInline: true,
    ...stmt,
    colour: COLORS.suara,
    tooltip: 'tone(): buzzer berbunyi terus sampai dihentikan.',
  },
  {
    type: 'dv_diam',
    message0: '🔇 hentikan bunyi buzzer pin %1',
    args0: [pinField('PIN', 'out')],
    ...stmt,
    colour: COLORS.suara,
    tooltip: 'noTone(): buzzer diam.',
  },

  // ── Servo ──
  {
    type: 'dv_servo',
    message0: '⚙ putar servo pin %1 ke %2 derajat',
    args0: [pinField('PIN', 'out'), num('SUDUT')],
    inputsInline: true,
    ...stmt,
    colour: COLORS.servo,
    tooltip: 'Putar lengan servo ke sudut 0–180 derajat.',
  },

  // ── Layar: LCD & 7-segmen ──
  {
    type: 'dv_lcd_tulis',
    message0: '📟 LCD tulis %1 di baris %2',
    args0: [any('TEKS'), { type: 'field_dropdown', name: 'BARIS', options: [['1', '0'], ['2', '1']] }],
    inputsInline: true,
    ...stmt,
    colour: COLORS.layar,
    tooltip: 'Tulis teks/angka di LCD 16×2 mulai dari kiri baris yang dipilih.',
  },
  {
    type: 'dv_lcd_hapus',
    message0: '📟 LCD bersihkan layar',
    ...stmt,
    colour: COLORS.layar,
    tooltip: 'Hapus semua tulisan di LCD.',
  },
  {
    type: 'dv_seg7',
    message0: '🔢 7-segmen tampilkan %1 CLK %2 DIO %3',
    args0: [num('ANGKA'), pinField('CLK', 'out'), pinField('DIO', 'out')],
    inputsInline: true,
    ...stmt,
    colour: COLORS.layar,
    tooltip: 'Tampilkan angka (−999 … 9999) di layar 7-segmen 4 digit TM1637.',
  },
  {
    type: 'dv_seg7_hapus',
    message0: '🔢 7-segmen kosongkan CLK %1 DIO %2',
    args0: [pinField('CLK', 'out'), pinField('DIO', 'out')],
    ...stmt,
    colour: COLORS.layar,
    tooltip: 'Padamkan semua digit.',
  },

  // ── NeoPixel ──
  {
    type: 'dv_neo_warna',
    message0: '🌈 NeoPixel pin %1 lampu nomor %2 merah %3 hijau %4 biru %5',
    args0: [pinField('PIN', 'out'), num('NO'), num('R'), num('G'), num('B')],
    inputsInline: true,
    ...stmt,
    colour: COLORS.neopixel,
    tooltip: 'Atur warna satu lampu cincin (nomor 0–11, warna 0–255). Belum terlihat sampai blok "tampilkan".',
  },
  {
    type: 'dv_neo_tampil',
    message0: '🌈 NeoPixel pin %1 tampilkan',
    args0: [pinField('PIN', 'out')],
    ...stmt,
    colour: COLORS.neopixel,
    tooltip: 'Kirim semua warna ke cincin NeoPixel.',
  },
  {
    type: 'dv_neo_hapus',
    message0: '🌈 NeoPixel pin %1 padamkan semua',
    args0: [pinField('PIN', 'out')],
    ...stmt,
    colour: COLORS.neopixel,
    tooltip: 'Padamkan ke-12 lampu sekaligus.',
  },

  // ── Sensor ──
  {
    type: 'dv_jarak',
    message0: '📏 jarak ultrasonik (cm) TRIG %1 ECHO %2',
    args0: [pinField('TRIG', 'out'), pinField('ECHO', 'in')],
    output: 'Number',
    colour: COLORS.sensor,
    tooltip: 'Ukur jarak benda di depan sensor HC-SR04 (cm).',
  },
  {
    type: 'dv_dht',
    message0: '🌡 %1 dari DHT11 pin %2',
    args0: [{ type: 'field_dropdown', name: 'JENIS', options: [['suhu (°C)', 'T'], ['kelembapan (%)', 'H']] }, pinField('PIN', 'in')],
    output: 'Number',
    colour: COLORS.sensor,
    tooltip: 'Baca suhu udara atau kelembapan dari sensor DHT11.',
  },
];

/** semua jenis blok buatan DEV-IO */
export const DV_TYPES = BLOCK_DEFS.map((d) => d.type as string);

/** jenis blok bawaan Blockly yang dipakai (dan punya generator Arduino) */
export const BUILTIN_TYPES = [
  'controls_if', 'logic_compare', 'logic_operation', 'logic_negate', 'logic_boolean',
  'controls_repeat_ext', 'controls_whileUntil', 'controls_for', 'controls_flow_statements',
  'math_number', 'math_arithmetic', 'math_modulo', 'math_random_int', 'math_constrain',
  'variables_get', 'variables_set', 'math_change',
  'text', 'text_join',
  'procedures_defnoreturn', 'procedures_callnoreturn',
];

let registered = false;
/** daftarkan blok DEV-IO (sekali saja) */
export function registerBlocks() {
  if (registered) return;
  registered = true;
  localize();
  Blockly.common.defineBlocksWithJsonArray(BLOCK_DEFS);
  // fungsi yang mengembalikan nilai tidak dipakai (lebih sederhana untuk siswa)
  delete (Blockly.Blocks as any).procedures_defreturn;
  delete (Blockly.Blocks as any).procedures_ifreturn;
}

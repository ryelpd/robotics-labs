// Kotak alat (toolbox) Mode Blok: kategori berwarna, blok dengan nilai awal yang masuk akal.
import { COLORS } from './defs';
import { numShadow, textShadow, type BlockJson } from './build';

type Item = { kind: 'block'; type: string; fields?: Record<string, unknown>; inputs?: BlockJson['inputs']; extraState?: unknown } | { kind: 'label'; text: string } | { kind: 'sep'; gap?: number };

const n = (v: number) => ({ shadow: numShadow(v) });
const t = (s: string) => ({ shadow: textShadow(s) });
const b = (type: string, inputs?: BlockJson['inputs'], fields?: Record<string, unknown>, extraState?: unknown): Item => ({
  kind: 'block', type, ...(inputs ? { inputs } : {}), ...(fields ? { fields } : {}), ...(extraState ? { extraState } : {}),
});

const cat = (name: string, colour: string, contents: Item[], extra: Record<string, unknown> = {}) => ({
  kind: 'category', name, colour, contents, ...extra,
});

export function buildToolbox() {
  return {
    kind: 'categoryToolbox',
    contents: [
      cat('Mulai', COLORS.mulai, [b('dv_mulai'), b('dv_catatan')]),
      cat('Pin', COLORS.pin, [
        b('dv_led', undefined, { STATE: 'HIGH', PIN: '13' }),
        b('dv_led', undefined, { STATE: 'LOW', PIN: '13' }),
        b('dv_tombol', undefined, { PIN: '2' }),
        b('dv_pir', undefined, { PIN: '2' }),
        b('dv_baca_analog', undefined, { PIN: 'A0' }),
        b('dv_baca_digital', undefined, { PIN: '2' }),
        b('dv_led_terang', { VALUE: n(128) }, { PIN: '9' }),
        b('dv_rgb', undefined, { WARNA: 'merah', R: '9', G: '10', B: '11' }),
        { kind: 'label', text: 'pin dari angka / variabel' },
        b('dv_mode_pin', { PIN: n(2) }),
        b('dv_tulis_pin', { PIN: n(2) }),
      ]),
      cat('Waktu', COLORS.waktu, [
        b('dv_tunggu_detik', { DETIK: n(1) }),
        b('dv_tunggu_ms', { MS: n(500) }),
        b('dv_millis'),
      ]),
      cat('Logika', COLORS.logika, [
        b('controls_if'),
        b('controls_if', undefined, undefined, { hasElse: true }),
        b('logic_compare', { A: n(0), B: n(0) }, { OP: 'GT' }),
        b('logic_operation'),
        b('logic_negate'),
        b('logic_boolean'),
      ]),
      cat('Perulangan', COLORS.ulang, [
        b('controls_repeat_ext', { TIMES: n(3) }),
        b('controls_whileUntil'),
        b('controls_for', { FROM: n(1), TO: n(10), BY: n(1) }),
        b('controls_flow_statements'),
      ]),
      cat('Variabel', COLORS.variabel, [], { custom: 'VARIABLE' }),
      cat('Matematika', COLORS.matematika, [
        b('math_number', undefined, { NUM: 0 }),
        b('math_arithmetic', { A: n(1), B: n(1) }),
        b('math_modulo', { DIVIDEND: n(10), DIVISOR: n(3) }),
        b('math_random_int', { FROM: n(1), TO: n(6) }),
        b('dv_map', { VALUE: n(512), A: n(0), B: n(1023), C: n(0), D: n(100) }),
        b('math_constrain', { VALUE: n(50), LOW: n(0), HIGH: n(100) }),
      ]),
      cat('Teks & Serial', COLORS.teks, [
        b('dv_serial_tulis', { TEKS: t('Halo!') }),
        b('text'),
        b('text_join', undefined, undefined, { itemCount: 2 }),
        b('dv_serial_ada'),
        b('dv_serial_angka'),
      ]),
      cat('Suara', COLORS.suara, [
        b('dv_mainkan', { NADA: { shadow: { type: 'dv_not', fields: { NOT: 'DO' } } }, LAMA: n(300) }, { PIN: '8' }),
        b('dv_not'),
        b('dv_bunyi', { HZ: n(440) }, { PIN: '8' }),
        b('dv_diam', undefined, { PIN: '8' }),
      ]),
      cat('Servo', COLORS.servo, [b('dv_servo', { SUDUT: n(90) }, { PIN: '9' })]),
      cat('Layar', COLORS.layar, [
        { kind: 'label', text: 'LCD 16×2 (I2C)' },
        b('dv_lcd_tulis', { TEKS: t('Halo!') }),
        b('dv_lcd_hapus'),
        { kind: 'label', text: '7-segmen 4 digit' },
        b('dv_seg7', { ANGKA: n(1234) }, { CLK: '2', DIO: '3' }),
        b('dv_seg7_hapus', undefined, { CLK: '2', DIO: '3' }),
      ]),
      cat('NeoPixel', COLORS.neopixel, [
        b('dv_neo_warna', { NO: n(0), R: n(255), G: n(0), B: n(0) }, { PIN: '6' }),
        b('dv_neo_tampil', undefined, { PIN: '6' }),
        b('dv_neo_hapus', undefined, { PIN: '6' }),
      ]),
      cat('Sensor', COLORS.sensor, [
        b('dv_jarak', undefined, { TRIG: '9', ECHO: '10' }),
        b('dv_dht', undefined, { JENIS: 'T', PIN: '2' }),
        b('dv_dht', undefined, { JENIS: 'H', PIN: '2' }),
      ]),
      cat('Fungsi', COLORS.fungsi, [], { custom: 'PROCEDURE' }),
    ],
  };
}

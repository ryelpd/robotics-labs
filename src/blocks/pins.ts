// Daftar pin untuk menu tarik-turun blok, menurut papan (Arduino Uno / ESP32).
// Modul ini murni data (tanpa Blockly) agar bisa dipakai di mana saja.

export type BlockBoard = 'uno' | 'esp32';
export type PinKind = 'out' | 'in' | 'pwm' | 'analog';

type Opt = [label: string, value: string];

const range = (a: number, b: number) => Array.from({ length: b - a + 1 }, (_, i) => a + i);

const UNO_DIGITAL: Opt[] = [...range(2, 13).map((n): Opt => [`D${n}`, String(n)]), ...range(0, 5).map((n): Opt => [`A${n}`, `A${n}`])];
const UNO_PWM: Opt[] = [3, 5, 6, 9, 10, 11].map((n): Opt => [`D${n} ~`, String(n)]);
const UNO_ANALOG: Opt[] = range(0, 5).map((n): Opt => [`A${n}`, `A${n}`]);

const ESP_OUT = [2, 4, 5, 12, 13, 14, 15, 16, 17, 18, 19, 21, 22, 23, 25, 26, 27, 32, 33];
const ESP_IN = [...ESP_OUT, 34, 35, 36, 39].sort((a, b) => a - b);
const ESP_ADC = [2, 4, 12, 13, 14, 15, 25, 26, 27, 32, 33, 34, 35, 36, 39];
const espLabel = (n: number) => (n === 36 ? 'VP (36)' : n === 39 ? 'VN (39)' : `D${n}`);

const PINS: Record<BlockBoard, Record<PinKind, Opt[]>> = {
  uno: { out: UNO_DIGITAL, in: UNO_DIGITAL, pwm: UNO_PWM, analog: UNO_ANALOG },
  esp32: {
    out: ESP_OUT.map((n): Opt => [espLabel(n), String(n)]),
    in: ESP_IN.map((n): Opt => [espLabel(n), String(n)]),
    pwm: ESP_OUT.map((n): Opt => [espLabel(n), String(n)]),
    analog: ESP_ADC.map((n): Opt => [espLabel(n), String(n)]),
  },
};

let current: BlockBoard = 'uno';

/** papan yang dipakai menu pin blok (diatur editor blok dari komponen di meja) */
export function setBlockBoard(b: BlockBoard) {
  current = b;
}
export const getBlockBoard = (): BlockBoard => current;

/** pilihan pin [label, nilai] untuk jenis pin tertentu di papan aktif */
export function pinOptions(kind: PinKind, board: BlockBoard = current): Opt[] {
  // salinan baru: Blockly boleh menyimpan larik pilihan
  return PINS[board][kind].map(([l, v]): Opt => [l, v]);
}

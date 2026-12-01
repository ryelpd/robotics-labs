// Alat praktikum fisika (paket sekolah). Fisika & waktu tepatnya ada di src/sim/apparatus.ts.
// Model 3D dibuat lebih kecil dari aslinya (tabung 1 m digambar ±15 cm) agar muat di meja kerja.
import type { PartDef, PinDef } from './catalog';

const UP: [number, number, number] = [0, 1, 0];
/** tinggi dudukan header modul kecil — sama dengan MOD.seat di catalog.ts (tidak diimpor: hindari impor melingkar) */
const SEAT = 5.3;

function header(x: number, list: [id: string, label: string, desc: string, role: PinDef['role']][], z0 = 0): PinDef[] {
  const n = list.length;
  return list.map(([id, label, desc, role], i) => ({
    id, label, desc, role, x, y: SEAT, z: z0 + (i - (n - 1) / 2) * 2.54, dir: UP, kind: 'header' as const,
  }));
}

export type LabPartType = 'photogate' | 'freefall' | 'pendulum' | 'optbench';

export const CATALOG_FISIKA: Record<LabPartType, PartDef> = {
  photogate: {
    type: 'photogate', name: 'Gerbang cahaya (photogate)', short: 'Gerbang Cahaya', code: 'LAB-01', category: 'praktikum',
    desc: 'Garpu berkas inframerah. OUT HIGH saat berkas utuh dan LOW selama berkas terhalang benda — waktunya tepat sampai mikrodetik. Klik garpu untuk melewatkan kartu.',
    size: [46, 30], height: 30,
    pins: header(-20, [
      ['VCC', 'VCC', 'Daya 3,3–5 V', 'power'],
      ['GND', 'GND', 'Ground', 'gnd'],
      ['OUT', 'OUT', 'Keluaran digital: LOW selama berkas terhalang', 'signal'],
    ]),
    props: { blocked: false, pass: 0, cardW: 5, speed: 0.5 },
  },
  freefall: {
    type: 'freefall', name: 'Tabung jatuh bebas + 2 gerbang cahaya', short: 'Jatuh Bebas', code: 'LAB-02', category: 'praktikum',
    desc: 'Tabung 1 m: elektromagnet menahan bola baja Ø16 mm di atas, lalu bola jatuh melewati gerbang cahaya G1 dan G2 yang tingginya bisa diatur. G1/G2 LOW selama bola memotong berkas.',
    size: [72, 60], height: 170,
    pins: header(-30, [
      ['VCC', 'VCC', 'Daya modul gerbang cahaya & driver magnet (5 V)', 'power'],
      ['GND', 'GND', 'Ground', 'gnd'],
      ['MAG', 'MAG', 'Masukan driver elektromagnet: HIGH = menahan bola, HIGH→LOW = melepas', 'signal'],
      ['G1', 'G1', 'Gerbang cahaya atas: LOW selama bola lewat', 'signal'],
      ['G2', 'G2', 'Gerbang cahaya bawah: LOW selama bola lewat', 'signal'],
    ], 12),
    props: { h1: 20, h2: 80, drop: 0, lokasi: 'bumi' },
  },
  pendulum: {
    type: 'pendulum', name: 'Bandul sederhana + gerbang cahaya', short: 'Bandul', code: 'LAB-03', category: 'praktikum',
    desc: 'Statif dengan tali yang panjangnya bisa diatur (10–150 cm) dan beban Ø25 mm. Gerbang cahaya di titik terendah: OUT LOW tiap kali beban lewat. PJG = sensor panjang tali (0–VCC untuk 0–150 cm).',
    size: [80, 56], height: 178,
    pins: header(-34, [
      ['VCC', 'VCC', 'Daya 5 V', 'power'],
      ['GND', 'GND', 'Ground', 'gnd'],
      ['OUT', 'OUT', 'Gerbang cahaya: LOW saat beban melintas di titik terendah', 'signal'],
      ['PJG', 'PJG', 'Keluaran analog panjang tali: 0–VCC = 0–150 cm', 'signal'],
    ], 14),
    props: { L: 50, amp: 8, swing: 0, lokasi: 'bumi' },
  },
  optbench: {
    type: 'optbench', name: 'Bangku optik (lampu + sensor cahaya)', short: 'Bangku Optik', code: 'LAB-04', category: 'praktikum',
    desc: 'Rel 1 m dalam kotak gelap: lampu di ujung, sensor cahaya linear di kereta geser. AO sebanding iluminansi (0–VCC = 0–2000 lux), POS = posisi kereta (0–VCC = 0–100 cm).',
    size: [232, 46], offset: [4, 0], height: 40,
    pins: header(-104, [
      ['VCC', 'VCC', 'Daya 5 V', 'power'],
      ['GND', 'GND', 'Ground', 'gnd'],
      ['LAMP', 'LAMP', 'Lampu: HIGH = menyala penuh, PWM = redup', 'signal'],
      ['AO', 'AO', 'Sensor cahaya: tegangan sebanding iluminansi (lux)', 'signal'],
      ['POS', 'POS', 'Sensor posisi kereta: 0–VCC = 0–100 cm dari lampu', 'signal'],
    ]),
    props: { dist: 20, gelap: true, gangguan: false },
  },
};

export const LAB_PALETTE: LabPartType[] = ['photogate', 'freefall', 'pendulum', 'optbench'];

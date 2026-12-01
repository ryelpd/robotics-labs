// Uji misi ESP32 Paket 2 (50–52): npx tsx scripts/esp2-missions-test.ts
import { createSimulation, type SimulationSession } from '../src/core';

let pass = 0;
let fail = 0;
function check(name: string, got: unknown, want: unknown, extra?: () => string) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (ok) pass++;
  else fail++;
  console.log(`${ok ? '  ok ' : 'GAGAL'} ${name}${ok ? '' : `\n      dapat: ${JSON.stringify(got)}\n      harap: ${JSON.stringify(want)}${extra ? `\n      ${extra()}` : ''}`}`);
}

/** Kamis, 1 Jan 2026 00:00 UTC */
const EPOCH = 1767225600;

function boot(missionId: string): SimulationSession {
  const s = createSimulation({ missionId, autoWire: true, seed: 5 });
  s.rt.wallClock = () => EPOCH;
  const r = s.start();
  if (!r.ok) throw new Error(`${missionId}: ${JSON.stringify(r)}`);
  return s;
}
const serial = (s: SimulationSession) => s.snapshot().serial;
const lines = (s: SimulationSession) => serial(s).trim().split('\n');

// ── 50 Lampu tidur sentuh ──
{
  const s = boot('lampu-sentuh');
  s.runFor(600);
  check('50: boot pertama tingkat 0, lampu mati', [/Tingkat tersimpan: 0/.test(serial(s)), (s.snapshot().parts.lampu?.b ?? 1) < 0.02], [true, true]);
  const tap = () => {
    s.setPartProp('pad', 'touched', true);
    s.runFor(150);
    s.setPartProp('pad', 'touched', false);
    s.runFor(500);
  };
  tap();
  const b1 = s.snapshot().parts.lampu?.b ?? 0;
  check('50: sentuh 1 → redup (20/255 ≈ 8%)', Math.abs(b1 - 20 / 255) < 0.02, true, () => `b=${b1}`);
  tap();
  tap();
  const b3 = s.snapshot().parts.lampu?.b ?? 0;
  check('50: sentuh 3 → terang 100%', b3 > 0.97, true, () => `b=${b3}`);
  check('50: satu sentuhan lama dihitung sekali', lines(s).filter((l) => l.startsWith('Lampu:')).length, 4);
  check('50: tingkat tersimpan di flash', s.rt.nvs.get('lampu')?.get('tingkat'), { t: 'i32', v: 3 });
  s.stop();
  s.start();
  s.runFor(800);
  check('50: setelah daya dimatikan, lampu kembali terang', [/Tingkat tersimpan: 3/.test(serial(s)), (s.snapshot().parts.lampu?.b ?? 0) > 0.97], [true, true]);
  tap();
  check('50: sentuh lagi → kembali mati', (s.snapshot().parts.lampu?.b ?? 1) < 0.02, true);
  check('50: tanpa peringatan', s.snapshot().warnings, []);
}

// ── 51 Sensor suhu hemat baterai ──
{
  const s = boot('sensor-hemat-baterai');
  s.runFor(3000);
  check('51: bangun pertama (daya dinyalakan)', lines(s)[0], 'Bangun ke-1 (daya dinyalakan)');
  // DHT11 asli berderau ±0,1–1 °C
  check('51: suhu terkirim lewat HTTP POST', [/Terkirim (28\.[89]|29\.[01]) C \(kode 200\)/.test(serial(s)), /^\{"suhu":(28\.[89]|29\.[01]),"boot":1\}$/.test(s.snapshot().board.wifi.lastPayload)], [true, true], () => s.snapshot().board.wifi.lastPayload);
  check('51: sedang deep sleep, LED biru padam', [s.snapshot().board.esp32.sleep, s.snapshot().board.esp32.led], [1, 0]);
  s.runFor(10_500);
  check('51: bangun oleh timer 10 dtk, bootKe = 2', lines(s).some((l) => l === 'Bangun ke-2 (timer)'), true, () => serial(s).slice(-200));
  s.setPartProp('dht', 'temp', 31);
  s.runFor(2600);
  check('51: tidur lagi setelah mengirim', s.snapshot().board.esp32.sleep, 1);
  s.setPartProp('tombol', 'pressed', true);
  s.runFor(150);
  s.setPartProp('tombol', 'pressed', false);
  s.runFor(2600);
  check('51: tombol membangunkan lebih cepat', lines(s).some((l) => l === 'Bangun ke-3 (tombol)'), true, () => serial(s).slice(-200));
  check('51: suhu baru terkirim', /"suhu":(30\.[89]|31\.[01]),"boot":3/.test(s.snapshot().board.wifi.lastPayload), true, () => s.snapshot().board.wifi.lastPayload);
  check('51: tanpa peringatan', s.snapshot().warnings, []);
}

// ── 52 Jam alarm internet ──
{
  const s = boot('jam-alarm-ntp');
  s.runFor(2500);
  const r = s.snapshot().board.lcd.rows;
  check('52: LCD baris 1 hari & tanggal', r[0], 'Kam 01-01-2026  ');
  check('52: LCD baris 2 jam 06:29:5x', /^06:29:5\d {8}$/.test(r[1]), true, () => JSON.stringify(r[1]));
  check('52: buzzer diam sebelum 06:30', s.snapshot().parts.buzzer?.hz ?? 0, 0);
  s.runFor(10_000);
  check('52: alarm berbunyi pukul 06:30', [/ALARM! Waktunya bangun/.test(serial(s)), /^06:30:0\d   ALARM$/.test(s.snapshot().board.lcd.rows[1])], [true, true], () => s.snapshot().board.lcd.rows[1]);
  let heard = 0;
  for (let i = 0; i < 10; i++) {
    s.runFor(100);
    if ((s.snapshot().parts.buzzer?.hz ?? 0) === 2000) heard++;
  }
  check('52: buzzer bip-bip 2 kHz', heard >= 3 && heard <= 7, true, () => `hz-samples=${heard}`);
  s.setPartProp('tombol', 'pressed', true);
  s.runFor(300);
  s.setPartProp('tombol', 'pressed', false);
  s.runFor(1000);
  check('52: tombol mematikan alarm', [/Alarm dimatikan/.test(serial(s)), s.snapshot().parts.buzzer?.hz ?? 0, s.snapshot().board.lcd.rows[1].endsWith('        ')], [true, 0, true]);
  s.runFor(2000);
  check('52: tidak berbunyi lagi di menit yang sama', s.snapshot().parts.buzzer?.hz ?? 0, 0);
  check('52: tanpa peringatan', s.snapshot().warnings, []);
}

console.log(`\n${pass} lulus, ${fail} gagal`);
process.exit(fail ? 1 : 0);

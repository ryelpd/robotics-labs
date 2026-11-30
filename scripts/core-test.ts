// Uji mesin simulasi headless (tanpa browser/React/Three.js): npx tsx scripts/core-test.ts
import { createSimulation, WL_CONNECTED } from '../src/core';
import { robot } from '../src/sim/robot';

let pass = 0;
let fail = 0;
function check(name: string, got: unknown, want: unknown) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (ok) pass++;
  else fail++;
  console.log(`${ok ? '  ok ' : 'GAGAL'} ${name}${ok ? '' : `\n      dapat: ${JSON.stringify(got)}\n      harap: ${JSON.stringify(want)}`}`);
}

// 1. Dua sesi paralel (Uno halo-led + ESP32 stasiun-cuaca-esp32) tanpa saling ganggu
{
  const uno = createSimulation({ missionId: 'halo-led', autoWire: true });
  let serialChunks = '';
  let wifiTxCount = 0;
  const esp = createSimulation({
    missionId: 'stasiun-cuaca-esp32',
    autoWire: true,
    onSerial: (c) => { serialChunks += c; },
    onWifiTx: (info) => { wifiTxCount = info.count; },
  });

  const s1 = uno.start();
  const s2 = esp.start();
  check('uno start ok', s1.ok, true);
  check('esp start ok', s2.ok, true);

  const snapUno = uno.runFor(600);
  const snapEsp = esp.runFor(5000);

  check('uno boardKind', snapUno.boardKind, 'uno');
  check('esp boardKind', snapEsp.boardKind, 'esp32');
  check('uno wifi tetap terputus', snapUno.board.wifi.txCount, 0);
  check('esp wifi WL_CONNECTED', snapEsp.board.wifi.status, WL_CONNECTED);
  check('esp txCount >= 1', snapEsp.board.wifi.txCount >= 1, true);
  check('esp onWifiTx callback terpanggil', wifiTxCount >= 1, true);
  check('esp serial berisi POST -> 200', snapEsp.serial.includes('POST -> 200'), true);
  check('esp onSerial callback sinkron', serialChunks === snapEsp.serial, true);
  check('esp stepsDone semua true', snapEsp.stepsDone.length > 0 && snapEsp.stepsDone.every(Boolean), true);
  check('esp LCD menampilkan suhu ~29 C', /Suhu : (28\.[89]|29\.[0-2]) C/.test(snapEsp.board.lcd.rows[0]), true);

  // 2. Ubah properti DHT di tengah jalan -> LCD & payload ikut berubah
  esp.setPartProp('dht', 'temp', 38.5);
  const snapEsp2 = esp.runFor(2000);
  check('esp suhu baru ~38.5 di LCD', /Suhu : 38\.[3-7] C/.test(snapEsp2.board.lcd.rows[0]), true);
  check('esp payload JSON berisi suhu baru', /"suhu":38\.[3-7]/.test(snapEsp2.board.wifi.lastPayload), true);

  uno.stop();
  esp.stop();
}

// 3. Rangkaian kustom via setCircuit (tanpa missionId)
{
  const sim = createSimulation({
    parts: [
      { id: 'uno', type: 'uno', x: 0, z: 0 },
      { id: 'led1', type: 'led', x: 60, z: 0, props: { color: 'green' } },
    ],
    wires: [
      { a: 'uno.D9', b: 'led1.SIG' },
      { a: 'uno.GND', b: 'led1.GND' },
    ],
    code: `void setup() { pinMode(9, OUTPUT); digitalWrite(9, HIGH); }
           void loop() {}`,
  });
  const res = sim.start();
  check('custom circuit start ok', res.ok, true);
  const snap = sim.runFor(100);
  check('custom circuit missionId null', snap.missionId, null);
  check('custom circuit LED menyala penuh', (snap.parts.led1?.b ?? 0) > 0.9, true);
  sim.stop();
}

// 4. Robot arena terisolasi (tidak mengubah singleton global robot)
{
  const beforeOdo = robot.odo;
  const rsim = createSimulation({ missionId: 'robot-penghindar', autoWire: true });
  rsim.setArena(true);
  const res = rsim.start();
  check('robot-penghindar start ok', res.ok, true);
  const snap = rsim.runFor(1200);
  check('robot arena bergerak (odo > 0)', (snap.robot?.odo ?? 0) > 0, true);
  check('robot global singleton tidak termutasi', robot.odo, beforeOdo);
  rsim.stop();
}

console.log(`\n${pass} lulus, ${fail} gagal`);
process.exit(fail ? 1 : 0);

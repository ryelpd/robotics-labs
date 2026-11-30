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

// 5. Misi kustom dengan pin tak dikenal: validasi menolak, autoWire tidak menggantung
{
  const bad = {
    id: 'tugas-rusak',
    parts: [{ id: 'uno', type: 'uno', x: 0, z: 0 }, { id: 'led', type: 'led', x: 40, z: 0 }],
    wires: [{ a: 'uno.D99', b: 'led.A', note: '' }],
    code: 'void setup(){}\nvoid loop(){}',
  };
  let msg = '';
  try {
    createSimulation({ mission: bad as any, autoWire: true });
  } catch (e) {
    msg = (e as Error).message;
  }
  check('misi kustom pin tak dikenal ditolak', msg.includes('uno.D99'), true);

  let unknown = '';
  try {
    createSimulation({ missionId: 'tidak-ada' });
  } catch (e) {
    unknown = (e as Error).message;
  }
  check('id misi tak dikenal ditolak', unknown.includes('tidak-ada'), true);

  // langkah dengan pin rusak pada misi yang sudah dimuat (dimutasi setelah validasi) tetap berhenti
  const s = createSimulation({ missionId: 'halo-led' });
  (s as any).mission = {
    ...(s as any).mission,
    wires: [{ a: 'uno.D99', b: 'led.A', note: '' }, ...(s as any).mission.wires],
  };
  const t0 = Date.now();
  const wires = s.autoWire();
  check('autoWire dengan pin rusak selesai cepat', Date.now() - t0 < 1000, true);
  check('autoWire tetap memasang langkah yang valid', wires.length, 2);
  check('autoWire memberi peringatan langkah dilewati', s.snapshot().warnings.some((w) => w.includes('dilewati')), true);
}

// 6. Props default katalog dipakai headless (sama seperti UI): HC-SR04 tanpa props = 30 cm
{
  const code = `
const int TRIG = 9, ECHO = 10;
void setup() { Serial.begin(9600); pinMode(TRIG, OUTPUT); pinMode(ECHO, INPUT); }
void loop() {
  digitalWrite(TRIG, LOW); delayMicroseconds(2);
  digitalWrite(TRIG, HIGH); delayMicroseconds(10); digitalWrite(TRIG, LOW);
  long d = pulseIn(ECHO, HIGH) * 0.0343 / 2;
  Serial.print("cm="); Serial.println(d);
  delay(200);
}`;
  const s = createSimulation({
    parts: [
      { id: 'uno', type: 'uno', x: 0, z: 0 },
      { id: 'us', type: 'ultrasonic', x: 40, z: 0 },
    ],
    wires: [
      { a: 'uno.5V', b: 'us.VCC' },
      { a: 'uno.D9', b: 'us.TRIG' },
      { a: 'uno.D10', b: 'us.ECHO' },
      { a: 'uno.GND', b: 'us.GND' },
    ],
    code,
  });
  const r = s.start();
  check('rangkaian HC-SR04 kustom start ok', r.ok, true);
  const snap = s.runFor(600);
  const m = /cm=(\d+)/.exec(snap.serial);
  const cm = m ? Number(m[1]) : -1;
  check('HC-SR04 tanpa props membaca ~30 cm (default katalog)', cm >= 29 && cm <= 31, true);
}

// 7. Buffer serial berbatas
{
  const s = createSimulation({
    parts: [{ id: 'uno', type: 'uno', x: 0, z: 0 }],
    wires: [],
    code: 'void setup(){ Serial.begin(115200); }\nvoid loop(){ Serial.println("0123456789012345678901234567890123456789"); }',
  });
  s.start();
  const snap = s.runFor(60_000, { stepMs: 50, maxWallMs: 8000 });
  check('buffer serial dibatasi (<= 64 KB)', snap.serial.length <= 64 * 1024, true);
  check('buffer serial tetap berisi keluaran terbaru', snap.serial.endsWith('0123456789\r\n') || snap.serial.endsWith('0123456789\n'), true);
}

// 8. Rangkai otomatis versi meja kerja (browser) menuntaskan semua misi dalam satu panggilan
{
  const { useLab, getActiveMission } = await import('../src/lab/store');
  const { autoWireInstant, stepStatus } = await import('../src/lab/steps');
  const { MISSIONS } = await import('../src/lab/missions');
  const incomplete: string[] = [];
  for (const m of MISSIONS) {
    useLab.getState().loadMission(m.id);
    autoWireInstant();
    const st = useLab.getState();
    const done = stepStatus(getActiveMission(st), st.parts, st.wires);
    if (done.some((d) => !d)) incomplete.push(`${m.id} ${done.filter(Boolean).length}/${done.length}`);
  }
  check('rangkai otomatis (meja) menuntaskan semua misi', incomplete, []);
  // pemanggilan kedua tidak menambah kabel ganda
  useLab.getState().loadMission('palang-kereta');
  autoWireInstant();
  const n = useLab.getState().wires.length;
  autoWireInstant();
  check('rangkai otomatis kedua kali tidak menambah kabel', useLab.getState().wires.length, n);
}

console.log(`\n${pass} lulus, ${fail} gagal`);
process.exit(fail ? 1 : 0);

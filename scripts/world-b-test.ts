// Uji Mode Dunia (kelompok B): Tandon air rumah, Sungai & jembatan, Radar pengawas.
// npx tsx scripts/world-b-test.ts
import { createSimulation, type SimulationSession } from '../src/core';
import { MISSIONS } from '../src/lab/missions';
import type { WorldDef } from '../src/sim/world';
import { WORLDS, worldForMission } from '../src/sim/worlds';
import { FENCE, RadarWorld, RADAR_CFG } from '../src/sim/worlds/radar';
import { ringStatus, RIVER, statusOf, SungaiWorld } from '../src/sim/worlds/sungai';
import { TANK, TandonWorld } from '../src/sim/worlds/tandon';

let pass = 0;
let fail = 0;
function check(name: string, got: unknown, want: unknown, extra?: () => string) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (ok) pass++;
  else fail++;
  console.log(`${ok ? '  ok ' : 'GAGAL'} ${name}${ok ? '' : `\n      dapat: ${JSON.stringify(got)}\n      harap: ${JSON.stringify(want)}${extra ? `\n      ${extra()}` : ''}`}`);
}

const def = (id: string): WorldDef => WORLDS.find((w) => w.id === id)!;

/** sesi misi + dunia, sketsa bawaan (atau kode lain) */
function boot(missionId: string, worldId: string, code?: (c: string) => string): SimulationSession {
  const m = MISSIONS.find((x) => x.id === missionId)!;
  const s = createSimulation({ mission: m, autoWire: true, seed: 5 });
  if (code) {
    const c = code(m.code);
    if (c === m.code) throw new Error(`${missionId}: penggantian kode tidak mengenai apa pun`);
    s.setCode(c);
  }
  s.attachWorld(def(worldId));
  const r = s.start();
  if (!r.ok) throw new Error(`${missionId}: start gagal ${JSON.stringify(r)}`);
  return s;
}
const run = (s: SimulationSession, sec: number, each?: () => void) => {
  for (let i = 0, n = Math.round(sec / 0.02); i < n; i++) {
    s.step(0.02);
    each?.();
  }
};
type Ev = { tone: string; text: string; t: number };
const events = (w: { events: Ev[] }) => w.events.map((e) => `${e.t.toFixed(1)} ${e.tone}: ${e.text}`).join(' | ');
const has = (w: { events: Ev[] }, tone: string, txt: string) => w.events.some((e) => e.tone === tone && e.text.includes(txt));
const count = (w: { events: Ev[] }, tone: string) => w.events.filter((e) => e.tone === tone).length;

// ── registri ──
for (const [wid, mid] of [['tandon-rumah', 'tandon-air'], ['sungai-banjir', 'ews-banjir'], ['radar', 'radar-sonar-oled']]) {
  const m = MISSIONS.find((x) => x.id === mid);
  check(`${wid}: misi ${mid} ada`, !!m, true);
  if (m) check(`${wid}: cocok dengan komponen misi`, worldForMission(mid, m.parts.map((p) => ({ id: p.id, type: p.type, props: p.props ?? {} })))?.id, wid);
}
check('tandon: tidak cocok tanpa pompa', def('tandon-rumah').fits([{ id: 's', type: 'ultrasonic', props: {} }]), false);

// ───────────── Tandon air rumah ─────────────
{
  const s = boot('tandon-air', 'tandon-rumah');
  const w = s.world.logic as TandonWorld;
  let minL = 100;
  let maxL = 0;
  run(s, 180, () => {
    minL = Math.min(minL, w.levelPct());
    maxL = Math.max(maxL, w.levelPct());
  });
  check('tandon: 3 menit tanpa insiden (sketsa bawaan)', w.incidents, 0, () => events(w));
  check('tandon: pompa menyala ≥ 1 kali', w.pumpStarts >= 1, true, () => events(w));
  check('tandon: tandon sempat terisi ≥ 90%', maxL >= 90, true, () => `maks ${maxL.toFixed(1)}`);
  check('tandon: level tidak pernah ≤ 2%', minL > 2, true, () => `min ${minL.toFixed(1)}`);
  check('tandon: air dipompa tercatat (L)', w.pumped > 300, true, () => `${w.pumped}`);
  check('tandon: air terpakai tercatat (L)', w.used > 100, true, () => `${w.used}`);
  check('tandon: jam dunia maju 12 jam (05.30 → 17.30)', w.timeText(), '17.30');
  check('tandon: jadwal mandi pagi & sore tercatat', has(w, 'info', 'Mandi sore'), true, () => events(w));
  check('tandon: pompa berhenti karena penuh (ok)', has(w, 'ok', 'Tandon penuh'), true, () => events(w));
  check('tandon: tanpa peringatan rangkaian', s.snapshot().warnings.length, 0, () => s.snapshot().warnings.join(' | '));
}
{
  const s = boot('tandon-air', 'tandon-rumah');
  const w = s.world.logic as TandonWorld;
  run(s, 1);
  const base = w.use;
  s.world.act('keran', true);
  run(s, 0.1);
  check('tandon: tahan "Buka keran" menambah pemakaian', Math.abs(w.use - base - TANK.tapUse) < 1e-6, true, () => `${base} → ${w.use}`);
  s.world.act('keran', false);
  run(s, 0.1);
  check('tandon: lepas keran → pemakaian kembali', Math.abs(w.use - base) < 1e-6, true);
  s.world.act('pemakaian'); // ramai
  const ramai = w.use;
  s.world.act('pemakaian'); // hemat
  const hemat = w.use;
  check('tandon: mode Ramai > Normal > Hemat', ramai > base && base > hemat, true, () => `${ramai} ${base} ${hemat}`);
}
{
  // pompa tidak pernah dinyalakan → tandon kering
  const s = boot('tandon-air', 'tandon-rumah', (c) => c.replace('digitalWrite(RELAY, HIGH);', 'digitalWrite(RELAY, LOW);'));
  const w = s.world.logic as TandonWorld;
  run(s, 180);
  check('tandon: pompa mati terus → "Air habis!"', has(w, 'bad', 'Air habis'), true, () => events(w));
  check('tandon: pompa mati terus → insiden kering tercatat', w.dryEvents >= 1, true);
}
{
  // batas penuh 100% tidak pernah tercapai (fisika mentok di bibir tandon) → meluap
  const s = boot('tandon-air', 'tandon-rumah', (c) => c.replace('BATAS_PENUH = 95', 'BATAS_PENUH = 100'));
  const w = s.world.logic as TandonWorld;
  run(s, 60);
  check('tandon: BATAS_PENUH 100 → "Tandon meluap!"', has(w, 'bad', 'Tandon meluap'), true, () => events(w));
  check('tandon: meluap dicatat sekali per kejadian', w.overflowEvents, 1, () => events(w));
}
// ───────────── Sungai & jembatan ─────────────
check('sungai: ringStatus hijau → NORMAL', ringStatus([0x00c83c, 0x00c83c, 0x00c83c, 0, 0]), 0);
check('sungai: ringStatus kuning → SIAGA 3', ringStatus([0xffc800, 0xffc800]), 1);
check('sungai: ringStatus oranye → SIAGA 2', ringStatus([0xff5a00]), 2);
check('sungai: ringStatus merah → SIAGA 1', ringStatus([0xff0000]), 3);
check('sungai: ringStatus biru/padam → tak terbaca', [ringStatus([0x003cff]), ringStatus([0, 0]), ringStatus(null)], [-1, -1, -1]);
check('sungai: statusOf ambang 150/200/250', [statusOf(149), statusOf(150), statusOf(200), statusOf(260)], [0, 1, 2, 3]);
{
  const s = boot('ews-banjir', 'sungai-banjir');
  const w = s.world.logic as SungaiWorld;
  run(s, 3);
  check('sungai: cerah → NORMAL di cincin', w.ring, 0);
  s.world.act('skenario');
  let maxH = 0;
  let sirenAt = -1;
  run(s, 150, () => {
    maxH = Math.max(maxH, w.height);
    if (sirenAt < 0 && w.siren) sirenAt = w.height;
  });
  check('sungai: skenario badai tanpa insiden (sketsa bawaan)', w.incidents, 0, () => events(w));
  check('sungai: tanpa peringatan terlambat', w.lateWarnings, 0, () => events(w));
  check('sungai: SIAGA 3, 2, 1 naik tepat waktu', [1, 2, 3].map((k) => has(w, 'ok', `naik ke ${['', 'SIAGA 3', 'SIAGA 2', 'SIAGA 1'][k]}`)), [true, true, true], () => events(w));
  check('sungai: banjir kiriman meluap ke permukiman (> 280 cm)', maxH > RIVER.floodH, true, () => `maks ${maxH.toFixed(1)}`);
  check('sungai: warga sudah mengungsi (warn, bukan bad)', has(w, 'warn', 'mengungsi'), true, () => events(w));
  check('sungai: sirene mulai di ≥ 250 cm', sirenAt >= 249 && sirenAt < 262, true, () => `${sirenAt}`);
  check('sungai: air surut setelah skenario', w.height < 200, true, () => `${w.height}`);
  check('sungai: sonar terbaca rangkaian (override)', s.snapshot().warnings.length, 0);
}
{
  // ambang SIAGA 2 terlalu tinggi → peringatan terlambat
  const s = boot('ews-banjir', 'sungai-banjir', (c) => c.replace('if (tinggi >= 200) return SIAGA2;', 'if (tinggi >= 235) return SIAGA2;'));
  const w = s.world.logic as SungaiWorld;
  s.world.act('skenario');
  run(s, 150);
  check('sungai: ambang SIAGA 2 = 235 → peringatan terlambat', w.lateWarnings >= 1 && has(w, 'warn', 'Peringatan terlambat: air sudah SIAGA 2'), true, () => events(w));
}
{
  // SIAGA 1 tidak pernah tercapai → rumah warga terendam
  const s = boot('ews-banjir', 'sungai-banjir', (c) => c.replace('if (tinggi >= 250) return SIAGA1;', 'if (tinggi >= 299) return SIAGA1;'));
  const w = s.world.logic as SungaiWorld;
  s.world.act('skenario');
  run(s, 150);
  check('sungai: tanpa Siaga 1 → "Rumah warga terendam"', has(w, 'bad', 'Rumah warga terendam') && w.incidents === 1, true, () => events(w));
}
{
  // tanpa sketsa berjalan: tidak ada status sama sekali
  const s = boot('ews-banjir', 'sungai-banjir');
  s.stop();
  const w = s.world.logic as SungaiWorld;
  s.world.act('deras');
  run(s, 50);
  s.world.act('kiriman');
  run(s, 100);
  check('sungai: sketsa berhenti → banjir tanpa peringatan = insiden', w.incidents, 1, () => events(w));
  check('sungai: cuaca dipilih manual', [w.weatherIdx, w.scenario], [2, false]);
}

// ───────────── Radar pengawas ─────────────
{
  const s = boot('radar-sonar-oled', 'radar');
  const w = s.world.logic as RadarWorld;
  let minGap = Infinity;
  let falseAlarm = 0;
  run(s, 150, () => {
    if (w.intruder?.state === 'datang') minGap = Math.min(minGap, w.intruderGap());
    if (w.alarm && w.intruderGap() > RADAR_CFG.alarm + 8) falseAlarm++;
  });
  check('radar: ≥ 4 penyusup berkala dalam 150 dtk', w.intruders >= 4, true, () => `${w.intruders}`);
  check('radar: semua penyusup memicu alarm (sketsa bawaan)', w.caught, w.intruders - (w.intruder?.state === 'datang' ? 1 : 0), () => events(w));
  check('radar: tanpa insiden', w.incidents, 0, () => events(w));
  check('radar: alarm selalu sebelum 15 cm', minGap > RADAR_CFG.breach, true, () => `min ${minGap.toFixed(1)}`);
  check('radar: penyusup tampil di layar sebelum alarm', count(w, 'info') >= w.intruders * 2, true, () => events(w));
  check('radar: tidak ada alarm palsu dari peti', falseAlarm, 0);
  const inRange = w.crates.filter((c) => Math.hypot(c.x, c.y) - c.half <= RADAR_CFG.screen).length;
  check('radar: semua peti terdeteksi dalam satu sapuan', w.lastSweepSeen >= inRange && inRange >= 3, true, () => `${w.lastSweepSeen}/${inRange}`);
  check('radar: servo menyapu (≥ 40 sapuan)', w.sweeps >= 40, true, () => `${w.sweeps}`);
  check('radar: tanpa peringatan rangkaian', s.snapshot().warnings.length, 0, () => s.snapshot().warnings.join(' | '));
}
{
  // setiap arah datang dalam sektor 60–120° tertangkap, apa pun fase sapuan
  let bad = 0;
  const notes: string[] = [];
  for (const deg of [60, 75, 90, 105, 120]) {
    for (const delay of [0, 0.8, 1.6, 2.4]) {
      const s = boot('radar-sonar-oled', 'radar');
      const w = s.world.logic as RadarWorld;
      w.act('otomatis', null as any); // matikan penyusup berkala
      w.crates = [];
      run(s, delay);
      w.sendIntruder({ time: 0 } as any, deg);
      run(s, 60);
      if (w.incidents || w.caught !== 1) {
        bad++;
        notes.push(`${deg}°/${delay}s: ${events(w)}`);
      }
    }
  }
  check('radar: penyusup dari 60–120° selalu tertangkap (20 kasus)', bad, 0, () => notes.join('\n      '));
}
{
  // tanpa bunyi buzzer → penyusup lolos
  const s = boot('radar-sonar-oled', 'radar', (c) => c.replace('tone(BUZZER, 1200, 60);', 'noTone(BUZZER);'));
  const w = s.world.logic as RadarWorld;
  run(s, 60);
  check('radar: buzzer bisu → "Penyusup lolos"', has(w, 'bad', 'Penyusup lolos') && w.incidents >= 1, true, () => events(w));
}
{
  // susunan peti: selalu ada lajur bebas & peti di luar jarak alarm
  const w = new RadarWorld();
  let okLane = 0;
  let okFar = 0;
  const N = 60;
  for (let k = 0; k < N; k++) {
    w.layout(1000 + k * 17);
    let lane = -Infinity;
    for (let d = 60; d <= 120; d += 1) lane = Math.max(lane, w.laneClearance(d));
    if (lane >= 4) okLane++;
    const apart = w.crates.every((c, i) => w.crates.every((o, j) => i === j || Math.hypot(c.x - o.x, c.y - o.y) > (c.half + o.half) * 1.42));
    if (w.crates.length >= RADAR_CFG.crates - 1 && apart && w.crates.every((c) => Math.hypot(c.x, c.y) - c.half * 1.42 > RADAR_CFG.alarm)) okFar++;
  }
  check(`radar: ${N} susunan acak punya lajur penyusup`, okLane, N);
  check(`radar: ${N} susunan acak: ≥ 3 peti, tidak bertumpuk, di luar 25 cm`, okFar, N);
  w.crates = [];
  check('radar: berkas kosong lewat gerbang → 400 cm', w.cast(90).d, 400);
  w.crates = [{ id: 0, x: 0, y: 50, half: 10, yaw: 0, color: '#000', seen: false }];
  check('radar: peti di 90°/50 cm terbaca ±39 cm', Math.round(w.cast(90).d), 39);
  check('radar: berkas ±8° masih mengenai peti di 100°', w.cast(100).hit, 0);
  check('radar: 130° meleset peti, kena pagar 200 cm', [w.cast(130).hit, w.cast(130).d], [FENCE, RADAR_CFG.fenceR]);
  check('radar: gerbang 90° terbuka → 400 cm', w.cast(90).d === 400 || w.cast(90).hit === 0, true);
}
{
  // "Acak benda" deterministik & mengubah susunan
  const a = boot('radar-sonar-oled', 'radar');
  const b = boot('radar-sonar-oled', 'radar');
  const wa = a.world.logic as RadarWorld;
  const wb = b.world.logic as RadarWorld;
  const before = JSON.stringify(wa.crates.map((c) => [c.x, c.y]));
  a.world.act('acak');
  b.world.act('acak');
  check('radar: Acak benda mengubah susunan', JSON.stringify(wa.crates.map((c) => [c.x, c.y])) !== before, true);
  check('radar: Acak benda deterministik', wa.crates.map((c) => [c.x, c.y]), wb.crates.map((c) => [c.x, c.y]));
}

// ── reset dunia tandon mengembalikan ketinggian air awal ──
{
  const s = boot('tandon-air', 'tandon-rumah');
  const w = s.world.logic as TandonWorld;
  run(s, 0.1);
  const awal = w.levelPct();
  run(s, 25);
  const berubah = Math.abs(w.levelPct() - awal) > 3;
  s.world.reset();
  run(s, 0.1);
  check('tandon: reset ↺ mengembalikan tinggi air ke kondisi awal', [berubah, Math.abs(w.levelPct() - awal) < 1.5], [true, true], () => `awal ${awal.toFixed(1)} sekarang ${w.levelPct().toFixed(1)}`);
}

console.log(`\n${pass} lulus, ${fail} gagal`);
process.exit(fail ? 1 : 0);

// Uji Mode Dunia: tiap dunia dijalankan headless bersama sketsa misinya.
// npx tsx scripts/worlds-test.ts
import { createSimulation, type SimulationSession } from '../src/core';
import { MISSIONS } from '../src/lab/missions';
import type { WorldDef } from '../src/sim/world';
import { WORLDS, worldForMission } from '../src/sim/worlds';
import { KeretaWorld, RAIL, TRAIN_SPEEDS } from '../src/sim/worlds/kereta';

let pass = 0;
let fail = 0;
export function check(name: string, got: unknown, want: unknown, extra?: () => string) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (ok) pass++;
  else fail++;
  console.log(`${ok ? '  ok ' : 'GAGAL'} ${name}${ok ? '' : `\n      dapat: ${JSON.stringify(got)}\n      harap: ${JSON.stringify(want)}${extra ? `\n      ${extra()}` : ''}`}`);
}

/** sesi misi + dunia, sketsa bawaan (atau kode lain) */
function boot(missionId: string, def: WorldDef, code?: (c: string) => string): SimulationSession {
  const m = MISSIONS.find((x) => x.id === missionId)!;
  const s = createSimulation({ mission: m, autoWire: true, seed: 5 });
  if (code) s.setCode(code(m.code));
  s.attachWorld(def);
  const r = s.start();
  if (!r.ok) throw new Error(`${missionId}: start gagal ${JSON.stringify(r)}`);
  return s;
}
const run = (s: SimulationSession, ms: number, each?: () => void) => {
  for (let t = 0; t < ms; t += 20) {
    s.step(0.02);
    each?.();
  }
};
const events = (w: { events: { text: string }[] }) => w.events.map((e) => e.text).join(' | ');

// ── registri ──
check('registri: 11 dunia', WORLDS.length, 11);
for (const w of WORLDS) {
  for (const mid of w.missions) {
    const m = MISSIONS.find((x) => x.id === mid);
    check(`${w.id}: misi ${mid} ada`, !!m, true);
    if (m) check(`${w.id}: cocok dengan komponen misi ${mid}`, worldForMission(mid, m.parts.map((p) => ({ id: p.id, type: p.type, props: p.props ?? {} })))?.id, w.id);
  }
}

// ── Perlintasan kereta ──
{
  const def = WORLDS.find((w) => w.id === 'rel-kereta')!;
  const s = boot('palang-kereta', def);
  const w = s.world.logic as KeretaWorld;
  let unsafe = 0;
  run(s, 100_000, () => {
    const tr = w.train;
    if (tr && tr.front > -RAIL.roadHalf && tr.front - RAIL.trainLen < RAIL.roadHalf && !w.gateClosed()) unsafe++;
  });
  check('kereta (sedang): ≥ 3 kereta lewat dalam 100 dtk', w.trainsPassed >= 3, true, () => `lewat ${w.trainsPassed}`);
  check('kereta (sedang): tanpa insiden dengan sketsa bawaan', w.incidents, 0, () => events(w));
  check('kereta: palang selalu tertutup saat kereta di perlintasan', unsafe, 0);
  check('kereta: mobil tetap lewat bergantian (≥ 6)', w.carsPassed >= 6, true, () => `mobil ${w.carsPassed}`);
  check('kereta: sonar terbaca rangkaian (override)', s.snapshot().warnings.length, 0);
}
{
  // ambang terlalu kecil: palang terlambat → insiden
  const def = WORLDS.find((w) => w.id === 'rel-kereta')!;
  const s = boot('palang-kereta', def, (c) => c.replace('JARAK_KERETA = 25', 'JARAK_KERETA = 8'));
  const w = s.world.logic as KeretaWorld;
  run(s, 30_000);
  check('kereta: ambang 8 cm → palang terlambat terdeteksi', w.incidents > 0, true, () => events(w));
}
{
  // tanpa sketsa berjalan: kereta manual tetap bisa dikirim, palang tidak turun → insiden
  const def = WORLDS.find((w) => w.id === 'rel-kereta')!;
  const s = boot('palang-kereta', def);
  s.stop();
  const w = s.world.logic as KeretaWorld;
  w.speedIdx = TRAIN_SPEEDS.findIndex((x) => x.id === 'cepat');
  w.act('kirim');
  run(s, 20_000);
  check('kereta: tanpa sketsa, palang tetap terbuka → insiden', w.incidents > 0, true, () => events(w));
}

console.log(`\n${pass} lulus, ${fail} gagal`);
process.exit(fail ? 1 : 0);

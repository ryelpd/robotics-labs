// Uji Mode Dunia (kelompok C, diorama rumah): Koridor kos, Halaman jemuran, Dapur rumah, Kamar Dina (tirai),
// Kamar kos panas (kipas). Tiap dunia dijalankan headless bersama sketsa misinya — sketsa bawaan harus aman,
// sketsa keliru harus tertangkap dunia.
// npx tsx scripts/world-c-test.ts
import { createSimulation, type SimulationSession } from '../src/core';
import { MISSIONS } from '../src/lab/missions';
import type { WorldDef, WorldPart } from '../src/sim/world';
import { WORLDS, worldForMission } from '../src/sim/worlds';
import { DapurWorld, KITCHEN } from '../src/sim/worlds/dapur';
import { JemuranWorld } from '../src/sim/worlds/jemuran';
import { HEAT, KipasWorld, outdoorTemp } from '../src/sim/worlds/kipas';
import { KoridorWorld } from '../src/sim/worlds/koridor';
import { clockText, ldrAdc, sunLight } from '../src/sim/worlds/rumah';
import { TiraiWorld } from '../src/sim/worlds/tirai';

let pass = 0;
let fail = 0;
function check(name: string, got: unknown, want: unknown, extra?: () => string) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (ok) pass++;
  else fail++;
  console.log(`${ok ? '  ok ' : 'GAGAL'} ${name}${ok ? '' : `\n      dapat: ${JSON.stringify(got)}\n      harap: ${JSON.stringify(want)}${extra ? `\n      ${extra()}` : ''}`}`);
}

const def = (id: string): WorldDef => WORLDS.find((w) => w.id === id)!;
const partsOf = (id: string): WorldPart[] => MISSIONS.find((x) => x.id === id)!.parts.map((p) => ({ id: p.id, type: p.type, props: p.props ?? {} }));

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
const count = (w: { events: Ev[] }, tone: string, txt = '') => w.events.filter((e) => e.tone === tone && e.text.includes(txt)).length;
const warnings = (s: SimulationSession) => s.snapshot().warnings.join(' | ');

// ── registri & pembantu ──
for (const [wid, mid] of [
  ['koridor', 'lampu-koridor'],
  ['koridor', 'lampu-pintar-pir'],
  ['jemuran', 'jemuran-otomatis'],
  ['dapur-lpg', 'detektor-gas-lpg'],
  ['kamar-tirai', 'tirai-otomatis'],
  ['kamar-kipas', 'kipas-termostat'],
]) {
  check(`${wid}: cocok dengan komponen misi ${mid}`, worldForMission(mid, partsOf(mid))?.id, wid);
}
check('jemuran: tidak cocok tanpa servo', def('jemuran').fits([{ id: 'h', type: 'rain', props: {} }]), false);
check('kamar-kipas: tidak cocok tanpa motor', def('kamar-kipas').fits([{ id: 'd', type: 'dht', props: {} }]), false);
check('rumah: matahari gelap tengah malam, terik tengah hari', [sunLight(0), sunLight(12 * 60) > 0.95], [0, true]);
check('rumah: senja 18.00 sudah redup', sunLight(18 * 60) < 0.6 && sunLight(18 * 60) > 0.1, true);
check('rumah: ldrAdc sama dengan rumus LDR rangkaian', [ldrAdc(0), ldrAdc(1)], [31, 1003]);
check('rumah: clockText membungkus 24 jam', [clockText(0), clockText(1439), clockText(1440 + 65)], ['00.00', '23.59', '01.05']);

// ───────────── Koridor kos ─────────────
{
  const s = boot('lampu-koridor', 'koridor');
  const w = s.world.logic as KoridorWorld;
  run(s, 0.1);
  check('koridor: senja awal masih terang (LDR > 600)', w.ldrValue() > 600, true, () => `${w.ldrValue()}`);
  check('koridor: cahaya dunia dipakai LDR rangkaian', s.world.light, w.ldrLight);
  run(s, 300);
  check('koridor: 5 menit tanpa orang dalam gelap (sketsa bawaan)', w.incidents, 0, () => events(w));
  check('koridor: matahari terbenam tercatat', has(w, 'info', 'matahari terbenam'), true, () => events(w));
  check('koridor: malam → LDR < 400', w.ldrValue() < 400, true);
  check('koridor: lampu menyala karena ada orang', w.lampStarts >= 1, true);
  check('koridor: penghuni lalu-lalang (≥ 6)', w.served >= 6, true, () => `${w.served}`);
  check('koridor: tanpa lampu menyala di siang hari', w.wasteDay, 0, () => events(w));
  check('koridor: hemat energi dibanding lampu menyala terus', w.savingPct() > 5, true, () => `${w.savingPct()}%`);
  check('koridor: tanpa peringatan rangkaian', warnings(s), '');
  s.attachWorld(null);
  check('koridor: lepas dunia → cahaya kembali ke penggeser', s.world.light, null);
}
{
  // lampu padam 3 detik setelah gerakan: penghuni yang diam di depan pintu tidak terlihat PIR
  const s = boot('lampu-koridor', 'koridor', (c) => c.replace('LAMA_NYALA = 30000', 'LAMA_NYALA = 3000'));
  const w = s.world.logic as KoridorWorld;
  run(s, 150);
  check('koridor: LAMA_NYALA 3 dtk → penghuni mencari kunci dalam gelap', has(w, 'bad', 'dalam gelap'), true, () => events(w));
}
{
  // misi 17: lampu mengikuti PIR langsung (tanpa LDR & tanpa timer)
  const s = boot('lampu-pintar-pir', 'koridor');
  const w = s.world.logic as KoridorWorld;
  run(s, 150);
  check('koridor/misi 17: lampu menyala di siang hari terdeteksi', has(w, 'warn', 'masih terang'), true, () => events(w));
  check('koridor/misi 17: lampu padam saat orang diam → gelap-gelapan', w.incidents > 0, true, () => events(w));
}
{
  // LDR dipasang dekat lampu: lampu "melihat" dirinya sendiri → berkedip
  const s = boot('lampu-koridor', 'koridor');
  const w = s.world.logic as KoridorWorld;
  s.world.act('jam'); // 19.40: sudah gelap
  run(s, 3);
  s.world.act('ldr');
  s.world.act('orang');
  run(s, 25);
  check('koridor: LDR dekat lampu → lampu berkedip', w.flickers >= 1 && has(w, 'warn', 'cahaya lampu sendiri'), true, () => events(w));
  s.world.act('ldr');
  check('koridor: tombol LDR bolak-balik', w.ldrNear, false);
}
{
  // sketsa tidak berjalan: koridor gelap tanpa lampu
  const s = boot('lampu-koridor', 'koridor');
  const w = s.world.logic as KoridorWorld;
  s.stop();
  s.world.act('jam');
  s.world.act('orang');
  run(s, 20);
  check('koridor: tanpa sketsa → penghuni berjalan dalam gelap', w.incidents >= 1, true, () => events(w));
  for (let i = 0; i < 9; i++) s.world.act('orang');
  check('koridor: jumlah orang sekaligus dibatasi', w.walkers.length <= KoridorWorld.MAX_WALKERS, true);
}

// ───────────── Halaman jemuran ─────────────
{
  const s = boot('jemuran-otomatis', 'jemuran');
  const w = s.world.logic as JemuranWorld;
  let rainOpen = 0;
  run(s, 240, () => {
    if (w.isRaining() && w.rain > 30 && w.cover < 0.85) rainOpen += 0.02;
  });
  check('jemuran: sehari tanpa kehujanan (sketsa bawaan)', w.incidents, 0, () => events(w));
  check('jemuran: 3 kali hujan (lebat, gerimis, lebat)', w.rainSpells, 3);
  check('jemuran: atap menutup tiap hujan & terbuka lagi (≥ 6 gerakan)', w.roofMoves >= 6, true, () => `${w.roofMoves}`);
  check('jemuran: atap menutup < 2 dtk setelah tiap hujan mulai', rainOpen < 2 * 3, true, () => `${rainOpen.toFixed(1)} dtk`);
  check('jemuran: Ibu pulang mendapati cucian kering', has(w, 'ok', 'kering dan diangkat'), true, () => events(w));
  check('jemuran: ≥ 5 cucian kering diangkat', w.collected >= 5, true, () => `${w.collected}`);
  check('jemuran: senja → atap menutup (LDR gelap)', w.cover > 0.85 && !w.isRaining(), true, () => `${clockText(w.clock)} tutup ${w.cover}`);
  check('jemuran: tanpa peringatan rangkaian', warnings(s), '');
}
{
  // sensor hujan diabaikan sketsa → cucian kehujanan
  const s = boot('jemuran-otomatis', 'jemuran', (c) => c.replace('bool hujan = digitalRead(HUJAN_DO) == LOW;', 'bool hujan = false;'));
  const w = s.world.logic as JemuranWorld;
  run(s, 210);
  check('jemuran: hujan diabaikan → "Jemuran kehujanan!" tiap hujan', w.incidents, 3, () => events(w));
  check('jemuran: hujan diabaikan → cucian tidak kering saat Ibu pulang', has(w, 'bad', 'Ibu pulang: hanya'), true, () => events(w));
}
{
  // atap selalu tertutup (SUDUT_BUKA = SUDUT_TUTUP): aman dari hujan tetapi cucian lambat kering
  const s = boot('jemuran-otomatis', 'jemuran', (c) => c.replace('const int SUDUT_BUKA = 10;', 'const int SUDUT_BUKA = 160;'));
  const w = s.world.logic as JemuranWorld;
  run(s, 210);
  check('jemuran: atap tak pernah terbuka → tidak kehujanan', w.incidents, 0, () => events(w));
  check('jemuran: atap tak pernah terbuka → cucian kurang kering', w.collected < 5 && has(w, 'warn', 'Ibu pulang: hanya'), true, () => events(w));
}
{
  // hujan buatan dari HUD
  const s = boot('jemuran-otomatis', 'jemuran');
  const w = s.world.logic as JemuranWorld;
  run(s, 2);
  s.world.act('hujan');
  run(s, 4);
  check('jemuran: "Turunkan hujan" → pelat basah & atap tertutup', w.plate >= 30 && w.cover > 0.85, true, () => `pelat ${w.plate} tutup ${w.cover}`);
  check('jemuran: tanpa kehujanan untuk hujan buatan', w.incidents, 0, () => events(w));
  s.world.act('hujan');
  run(s, 20);
  check('jemuran: hujan berhenti → atap terbuka kembali', w.cover < 0.1, true, () => `${w.cover}`);
}

// ───────────── Dapur rumah ─────────────
{
  const s = boot('detektor-gas-lpg', 'dapur-lpg');
  const w = s.world.logic as DapurWorld;
  let maxSent = 0;
  run(s, 170, () => {
    maxSent = Math.max(maxSent, Number(s.world.overrides.get('gas')?.ppm ?? 0));
  });
  check('dapur: tanpa kebakaran (sketsa bawaan)', w.incidents, 0, () => events(w));
  check('dapur: gas tidak pernah ≥ 1000 ppm (kipas exhaust bekerja)', w.dangerT, 0, () => `puncak ${w.peak.toFixed(0)}`);
  check('dapur: dua kebocoran terjadi', w.leaks, 2);
  check('dapur: Ibu dua kali datang karena sirene', count(w, 'ok', 'Ibu mendengar sirene'), 2, () => events(w));
  check('dapur: sirene berbunyi di sekitar ambang 480 ppm', has(w, 'info', 'Sirene berbunyi pada 4'), true, () => events(w));
  check('dapur: kipas exhaust ikut berputar', has(w, 'info', 'Kipas exhaust berputar'), true, () => events(w));
  check('dapur: Ibu memasak dengan aman', has(w, 'ok', 'Kompor menyala aman'), true, () => events(w));
  check('dapur: kadar gas dikirim ke MQ-2 (override ppm)', maxSent > 450, true, () => `${maxSent}`);
  check('dapur: centang "Kebocoran" inspektor dinonaktifkan dunia', s.world.overrides.get('gas')?.leak, false);
  check('dapur: tanpa peringatan rangkaian', warnings(s), '');
}
{
  // ambang terlalu tinggi: sirene tak berbunyi, Ibu menyalakan kompor di dapur penuh gas
  const s = boot('detektor-gas-lpg', 'dapur-lpg', (c) => c.replace('BATAS_BAHAYA = 400', 'BATAS_BAHAYA = 900'));
  const w = s.world.logic as DapurWorld;
  run(s, 80);
  check('dapur: BATAS_BAHAYA 900 → api menyambar', has(w, 'bad', 'Api menyambar'), true, () => events(w));
  check('dapur: kebakaran tercatat', w.incidents, 1);
}
{
  // kipas exhaust tidak pernah dinyalakan: gas lebih lama hilang, sempat berbahaya
  const s = boot('detektor-gas-lpg', 'dapur-lpg', (c) => c.replace('  kipas(bahaya);', '  kipas(false);'));
  const w = s.world.logic as DapurWorld;
  run(s, 170);
  check('dapur: tanpa kipas → tetap tanpa kebakaran (sirene bekerja)', w.incidents, 0, () => events(w));
  check('dapur: tanpa kipas → gas sempat ≥ 1000 ppm', w.dangerT > 0, true, () => `puncak ${w.peak.toFixed(0)}`);
  const cook = w.events.find((e) => e.text.includes('Kompor menyala aman'));
  check('dapur: tanpa kipas → Ibu menunggu sirene berhenti sebelum memasak', !!cook && cook.t > 60, true, () => events(w));
}
{
  // sketsa berhenti: tidak ada detektor sama sekali
  const s = boot('detektor-gas-lpg', 'dapur-lpg');
  const w = s.world.logic as DapurWorld;
  s.stop();
  run(s, 60);
  check('dapur: tanpa sketsa → kebakaran saat jam memasak', w.incidents, 1, () => events(w));
}
{
  // aksi HUD: bocor, nyalakan kompor saat gas pekat
  const s = boot('detektor-gas-lpg', 'dapur-lpg');
  const w = s.world.logic as DapurWorld;
  s.stop();
  s.world.act('bocor');
  run(s, 25);
  check('dapur: "Bocorkan gas" menaikkan kadar', w.gas > KITCHEN.danger, true, () => `${w.gas}`);
  s.world.act('kompor');
  check('dapur: menyalakan kompor di dapur penuh gas → api', w.incidents, 1);
  s.world.act('regulator');
  check('dapur: "Tutup regulator" menghentikan bocor', w.leak, 0);
}

// ───────────── Kamar Dina (tirai) ─────────────
{
  const s = boot('tirai-otomatis', 'kamar-tirai');
  const w = s.world.logic as TiraiWorld;
  const at: Record<string, number> = {};
  run(s, 500, () => {
    const c = clockText(w.clock);
    if (c === '10.00' && at.pagi === undefined) at.pagi = w.open;
    if (c === '14.30' && at.siang === undefined) at.siang = w.open;
    if (c === '16.00' && at.sore === undefined) at.sore = w.open;
    if (c === '20.00' && at.lampu === undefined) at.lampu = w.lampOn ? 1 : 0;
  });
  check('tirai: privasi aman sepanjang hari (sketsa bawaan)', w.privacy, 0, () => events(w));
  check('tirai: tanpa lampu siang terbuang', w.wasteWh < 0.5, true, () => `${w.wasteWh} Wh | ${events(w)}`);
  check('tirai: pagi terang → tirai terbuka penuh', at.pagi > 0.95, true, () => `${at.pagi}`);
  check('tirai: cahaya pagi tercatat', has(w, 'ok', 'cahaya pagi'), true, () => events(w));
  check('tirai: tidur siang → tombol TUTUP menutup tirai', at.siang < 0.1, true, () => `${at.siang}`);
  check('tirai: bangun → tombol BUKA membuka lagi', at.sore > 0.95, true, () => `${at.sore}`);
  check('tirai: dua tombol ditekan Dina', w.presses, 2);
  check('tirai: malam → tirai tertutup', w.open < 0.05, true, () => `${w.open}`);
  check('tirai: lampu kamar menyala pukul 20.00, padam saat Dina tidur', [at.lampu, w.lampOn], [1, false]);
  check('tirai: tanpa peringatan rangkaian', warnings(s), '');
}
{
  // ambang tertukar: tirai menutup saat terang dan membuka saat gelap
  const s = boot('tirai-otomatis', 'kamar-tirai', (c) =>
    c
      .replace('if (cahaya > BATAS_TERANG) target = POSISI_TERBUKA;', 'if (cahaya > BATAS_TERANG) target = 0;')
      .replace('else if (cahaya < BATAS_GELAP) target = 0;', 'else if (cahaya < BATAS_GELAP) target = POSISI_TERBUKA;'),
  );
  const w = s.world.logic as TiraiWorld;
  run(s, 500);
  check('tirai: terbalik → privasi bocor di malam hari', w.privacy >= 1 && has(w, 'bad', 'bisa melihat ke dalam'), true, () => events(w));
  check('tirai: terbalik → lampu siang terbuang', w.wasteWh > 5 && has(w, 'warn', 'terpaksa menyalakan lampu'), true, () => `${w.wasteWh}`);
}
{
  // tombol dari HUD menahan tirai (mode manual)
  const s = boot('tirai-otomatis', 'kamar-tirai');
  const w = s.world.logic as TiraiWorld;
  s.world.act('jam');
  s.world.act('jam'); // 09.00
  run(s, 12);
  check('tirai: jam 09 terbuka', w.open > 0.95, true, () => `${w.open}`);
  s.world.act('tutup');
  run(s, 12);
  check('tirai: "Tekan TUTUP" menutup walau terang', w.open < 0.05, true, () => `${w.open}`);
  check('tirai: tombol dilepas lagi setelah ditekan', s.world.overrides.get('tutup')?.pressed, false);
}

// ───────────── Kamar kos panas (kipas) ─────────────
check('kipas: suhu luar terpanas pukul 14, terdingin pukul 02', outdoorTemp(14 * 60) > outdoorTemp(2 * 60) + 7, true);
{
  const s = boot('kipas-termostat', 'kamar-kipas');
  const w = s.world.logic as KipasWorld;
  const at: Record<string, number> = {};
  run(s, 480, () => {
    const c = clockText(w.clock);
    if (c === '14.00' && at.siang === undefined) at.siang = w.fan;
    if (c === '02.00' && at.malam === undefined) at.malam = w.fan;
  });
  check('kipas: tanpa insiden sehari semalam (sketsa bawaan)', w.incidents, 0, () => events(w));
  check('kipas: siang panas → kipas berputar > 50%', at.siang > 0.5, true, () => `${at.siang}`);
  check('kipas: dini hari sejuk → kipas mati', at.malam, 0);
  check('kipas: kipas berhenti tercatat', has(w, 'info', 'Kipas berhenti'), true, () => events(w));
  check('kipas: suhu dunia dikirim ke DHT11', s.world.overrides.get('dht')?.temp, Math.round(w.temp * 10) / 10);
  check('kipas: mode termal bawaan dimatikan', s.world.overrides.get('dht')?.thermal, false);
  check('kipas: LCD sketsa terbaca dunia', w.lcd[0].startsWith('Suhu'), true, () => JSON.stringify(w.lcd));
  check('kipas: energi kipas tercatat', w.energyWh > 50, true, () => `${w.energyWh}`);
  check('kipas: tanpa peringatan rangkaian', warnings(s), '');
}
{
  const s = boot('kipas-termostat', 'kamar-kipas', (c) => c.replace('analogWrite(ENA, map(persen, 0, 100, 0, 255));', 'analogWrite(ENA, 0);'));
  const w = s.world.logic as KipasWorld;
  run(s, 120);
  check('kipas: kipas tak pernah berputar → Raka kepanasan', has(w, 'bad', 'kepanasan'), true, () => events(w));
}
{
  const s = boot('kipas-termostat', 'kamar-kipas', (c) => c.replace('analogWrite(ENA, map(persen, 0, 100, 0, 255));', 'analogWrite(ENA, 255);'));
  const w = s.world.logic as KipasWorld;
  run(s, 300);
  check('kipas: kipas selalu penuh → kedinginan saat tidur', has(w, 'warn', 'kedinginan'), true, () => events(w));
  check('kipas: kipas selalu penuh → tanpa kepanasan', count(w, 'bad'), 0, () => events(w));
}
{
  // teman datang & jendela ditutup menaikkan suhu
  const s = boot('kipas-termostat', 'kamar-kipas');
  const w = s.world.logic as KipasWorld;
  run(s, 30);
  const base = w.equilibrium();
  s.world.act('teman');
  s.world.act('jendela');
  check('kipas: teman datang + jendela tertutup → kamar lebih panas', w.equilibrium() > base + 2, true, () => `${base} → ${w.equilibrium()}`);
  check('kipas: tombol jendela', w.windowOpen, false);
  check('kipas: penurunan suhu terasa maksimal sesuai HEAT.fanChill', Math.abs(w.temp - w.felt() - HEAT.fanChill * Math.sqrt(w.fan)) < 1e-9, true);
}

console.log(`\n${pass} lulus, ${fail} gagal`);
process.exit(fail ? 1 : 0);

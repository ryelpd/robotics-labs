// Uji Mode Dunia "Persimpangan jalan" (misi 02 & 35) dan "Garasi parkir" (misi 07), headless
// bersama sketsa misinya — sketsa bawaan harus aman, sketsa rusak harus tertangkap.
// npx tsx scripts/world-a-test.ts
import { createSimulation, type SimulationSession } from '../src/core';
import { MISSIONS } from '../src/lab/missions';
import type { WorldDef, WorldPart } from '../src/sim/world';
import { worldForMission } from '../src/sim/worlds';
import { GARAGE, GARASI, GarasiWorld } from '../src/sim/worlds/garasi';
import { findStreetParts, PERSIMPANGAN, PersimpanganWorld, STREET } from '../src/sim/worlds/persimpangan';

let pass = 0;
let fail = 0;
function check(name: string, got: unknown, want: unknown, extra?: () => string) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (ok) pass++;
  else fail++;
  console.log(`${ok ? '  ok ' : 'GAGAL'} ${name}${ok ? '' : `\n      dapat: ${JSON.stringify(got)}\n      harap: ${JSON.stringify(want)}${extra ? `\n      ${extra()}` : ''}`}`);
}

function boot(missionId: string, def: WorldDef, code?: (c: string) => string): SimulationSession {
  const m = MISSIONS.find((x) => x.id === missionId)!;
  const s = createSimulation({ mission: m, autoWire: true, seed: 5 });
  if (code) {
    const next = code(m.code);
    if (next === m.code) throw new Error(`${missionId}: pengganti kode tidak mengenai apa pun`);
    s.setCode(next);
  }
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
const hasEvent = (w: { events: { tone: string; text: string }[] }, tone: string, re: RegExp) => w.events.some((e) => e.tone === tone && re.test(e.text));
const partsOf = (id: string): WorldPart[] => MISSIONS.find((x) => x.id === id)!.parts.map((p) => ({ id: p.id, type: p.type, props: p.props ?? {} }));

// ───────────── Persimpangan jalan ─────────────

{
  // pengenalan komponen
  const a = findStreetParts(partsOf('lampu-lalu-lintas'));
  check('persimpangan: misi 02 dikenali (lampu mobil saja)', a, { red: 'merah', yellow: 'kuning', green: 'hijau' });
  const b = findStreetParts(partsOf('penyeberangan-tunanetra'));
  check('persimpangan: misi 35 dikenali (mobil + pejalan + tombol + buzzer)', b, {
    red: 'mobilMerah', yellow: 'mobilKuning', green: 'mobilHijau', pedRed: 'jalanMerah', pedGreen: 'jalanHijau', button: 'tombol', buzzer: 'buzzer',
  });
  check('persimpangan: cocok untuk misi 02', worldForMission('lampu-lalu-lintas', partsOf('lampu-lalu-lintas'))?.id, 'persimpangan');
  check('persimpangan: cocok untuk misi 35', worldForMission('penyeberangan-tunanetra', partsOf('penyeberangan-tunanetra'))?.id, 'persimpangan');
  check('persimpangan: LED berwarna tanpa nama juga dikenali', findStreetParts([
    { id: 'led1', type: 'led', props: { color: 'red' } },
    { id: 'led2', type: 'led', props: { color: 'green' } },
  ]), { red: 'led1', green: 'led2' });
  check('persimpangan: satu LED saja tidak cocok', PERSIMPANGAN.fits([{ id: 'led1', type: 'led', props: { color: 'green' } }]), false);
}

{
  // misi 02, sketsa bawaan: mobil berhenti di merah, jalan di hijau, tanpa insiden
  const s = boot('lampu-lalu-lintas', PERSIMPANGAN);
  const w = s.world.logic as PersimpanganWorld;
  let redCross = 0;
  let overlap = 0;
  const prevS = new Map<number, number>();
  const phases = new Set<string>();
  run(s, 90_000, () => {
    phases.add(w.phase);
    for (const c of w.cars) {
      const sf = c.s + STREET.carLen / 2;
      const before = prevS.get(c.id);
      // bemper depan melewati garis berhenti saat merah tanpa sudah memutuskan terus di kuning
      if (before !== undefined && before <= STREET.stopS && sf > STREET.stopS + 0.01 && w.phase === 'MERAH' && c.yellow !== 'go') redCross++;
      prevS.set(c.id, sf);
      for (const o of w.cars) if (o !== c && o.dir === c.dir && o.s > c.s && o.s - c.s < STREET.carLen) overlap++;
    }
  });
  check('02: ketiga fase lampu terbaca', ['MERAH', 'KUNING', 'HIJAU'].every((p) => phases.has(p)), true, () => [...phases].join(','));
  check('02: ≥ 15 mobil lewat dalam 90 dtk', w.carsPassed >= 15, true, () => `lewat ${w.carsPassed}`);
  check('02: tanpa insiden dengan sketsa bawaan', w.incidents, 0, () => events(w));
  check('02: tanpa peringatan dengan sketsa bawaan', w.warnings, 0, () => events(w));
  check('02: tidak ada mobil menerobos merah', redCross, 0);
  check('02: mobil tidak saling tumpang-tindih (jaga jarak)', overlap, 0);
  check('02: tanpa pejalan kaki (tidak ada lampu pejalan)', w.peds.length + w.pedsCrossed, 0);
  check('02: aksi hanya kepadatan lalu lintas', w.actions().map((a) => a.id), ['padat']);
}

{
  // misi 02, lalu lintas ramai: antrean terbentuk saat merah lalu terurai
  const s = boot('lampu-lalu-lintas', PERSIMPANGAN);
  const w = s.world.logic as PersimpanganWorld;
  s.world.act('padat');
  let maxQ = 0;
  run(s, 60_000, () => { maxQ = Math.max(maxQ, w.queue()); });
  check('02 ramai: antrean terbentuk (≥ 3 mobil)', maxQ >= 3, true, () => `antrean maks ${maxQ}`);
  check('02 ramai: tetap tanpa insiden', w.incidents, 0, () => events(w));
  check('02 ramai: ≥ 15 mobil lewat', w.carsPassed >= 15, true, () => `lewat ${w.carsPassed}`);
}

{
  // misi 02 rusak: lampu tidak pernah dipadamkan → hijau bersama merah/kuning
  const s = boot('lampu-lalu-lintas', PERSIMPANGAN, (c) => c.replace('  digitalWrite(pin, LOW);\n', ''));
  const w = s.world.logic as PersimpanganWorld;
  run(s, 15_000);
  check('02 rusak (lampu tak dipadamkan): peringatan dua lampu', hasEvent(w, 'warn', /Dua lampu mobil/), true, () => events(w));
}

{
  // misi 02 rusak: LED di pin yang salah → tidak ada lampu menyala
  const s = boot('lampu-lalu-lintas', PERSIMPANGAN, (c) => c.replace('MERAH = 12', 'MERAH = 5').replace('KUNING = 11', 'KUNING = 4').replace('HIJAU = 10', 'HIJAU = 3'));
  const w = s.world.logic as PersimpanganWorld;
  run(s, 40_000);
  check('02 rusak (pin salah): peringatan lampu mati', hasEvent(w, 'warn', /Tidak ada lampu mobil/), true, () => events(w));
  check('02 rusak (pin salah): mobil tetap lewat pelan-pelan', w.carsPassed > 0, true);
}

{
  // misi 35, sketsa bawaan: pejalan menekan tombol, menyeberang saat hijau; tunanetra menunggu tik cepat
  const s = boot('penyeberangan-tunanetra', PERSIMPANGAN);
  const w = s.world.logic as PersimpanganWorld;
  let pressedSeen = 0;
  let crossWhileCarGreen = 0;
  let blindStartNoTick = 0;
  let blindStartBlink = 0;
  const prevState = new Map<number, string>();
  run(s, 90_000, () => {
    if (s.snapshot().parts.tombol?.pressed) pressedSeen++;
    for (const p of w.peds) {
      const before = prevState.get(p.id);
      if (before === 'tunggu' && p.state === 'seberang') {
        if (w.phase !== 'MERAH') crossWhileCarGreen++;
        if (p.blind && !w.fastTicking()) blindStartNoTick++;
        if (w.pedBlink()) blindStartBlink++;
      }
      prevState.set(p.id, p.state);
    }
  });
  const serial = s.snapshot().serial;
  check('35: tombol ditekan oleh pejalan kaki (terbaca rangkaian)', pressedSeen > 0, true);
  check('35: sketsa menerima permintaan menyeberang', /Permintaan menyeberang diterima/.test(serial), true);
  check('35: ≥ 3 pejalan menyeberang dalam 90 dtk', w.pedsCrossed >= 3, true, () => `menyeberang ${w.pedsCrossed}`);
  check('35: pejalan tunanetra ikut menyeberang', w.blindCrossed >= 1, true, () => events(w));
  check('35: ≥ 10 mobil lewat', w.carsPassed >= 10, true, () => `lewat ${w.carsPassed}`);
  check('35: tanpa insiden dengan sketsa bawaan', w.incidents, 0, () => events(w));
  check('35: tanpa peringatan dengan sketsa bawaan', w.warnings, 0, () => events(w));
  check('35: pejalan hanya mulai saat lampu mobil merah', crossWhileCarGreen, 0);
  check('35: tunanetra hanya mulai saat terdengar tik cepat', blindStartNoTick, 0);
  check('35: tidak ada yang mulai menyeberang saat hijau berkedip', blindStartBlink, 0);
  check('35: aksi lengkap', w.actions().map((a) => a.id), ['padat', 'pejalan', 'tunanetra']);
  const st = w.stats().map((x) => x.label);
  check('35: statistik lengkap', st, ['Lampu mobil', 'Lampu pejalan', 'Mobil lewat', 'Penyeberang', 'Rata-rata tunggu', 'Antrean mobil', 'Insiden']);
}

{
  // determinisme: dua sesi identik menghasilkan dunia identik
  const a = boot('penyeberangan-tunanetra', PERSIMPANGAN);
  const b = boot('penyeberangan-tunanetra', PERSIMPANGAN);
  run(a, 40_000);
  run(b, 40_000);
  const wa = a.world.logic as PersimpanganWorld;
  const wb = b.world.logic as PersimpanganWorld;
  check('35: deterministik (statistik sama)', JSON.stringify(wa.stats()), JSON.stringify(wb.stats()));
}

{
  // aksi "Datangkan pejalan kaki"
  const s = boot('penyeberangan-tunanetra', PERSIMPANGAN);
  const w = s.world.logic as PersimpanganWorld;
  const n0 = w.peds.length;
  s.world.act('pejalan');
  check('35: aksi datangkan pejalan kaki menambah pejalan', w.peds.length, n0 + 1);
  s.world.act('tunanetra');
  check('35: aksi tunanetra mematikan pejalan tunanetra', w.blindOn, false);
}

{
  // misi 35 rusak: lampu mobil hijau bersamaan dengan lampu pejalan kaki hijau
  const s = boot('penyeberangan-tunanetra', PERSIMPANGAN, (c) => c.replace('case JALAN:\n      lampu(HIGH, LOW, LOW, LOW, HIGH);', 'case JALAN:\n      lampu(LOW, LOW, HIGH, LOW, HIGH);'));
  const w = s.world.logic as PersimpanganWorld;
  run(s, 60_000);
  check('35 rusak (hijau bersamaan): konflik lampu terdeteksi', hasEvent(w, 'bad', /Konflik lampu/), true, () => events(w));
  check('35 rusak (hijau bersamaan): insiden > 0', w.incidents > 0, true);
}

{
  // misi 35 rusak: waktu menyeberang terlalu singkat, tanpa kedip & tanpa semua-merah
  const s = boot('penyeberangan-tunanetra', PERSIMPANGAN, (c) =>
    c.replace('LAMA_JALAN = 6000', 'LAMA_JALAN = 1500').replace('LAMA_KEDIP = 4000', 'LAMA_KEDIP = 0').replace('LAMA_AMAN = 1000', 'LAMA_AMAN = 0'));
  const w = s.world.logic as PersimpanganWorld;
  run(s, 60_000);
  check('35 rusak (fase pejalan singkat): mobil hijau saat pejalan di zebra', hasEvent(w, 'bad', /masih ada pejalan kaki di zebra/), true, () => events(w));
}

{
  // misi 35 rusak: tik "boleh menyeberang" bernada rendah → tunanetra tidak berani menyeberang
  const s = boot('penyeberangan-tunanetra', PERSIMPANGAN, (c) => c.replace('tone(BUZZER, 1600, 25)', 'tone(BUZZER, 500, 25)'));
  const w = s.world.logic as PersimpanganWorld;
  run(s, 90_000);
  check('35 tanpa tik cepat: tunanetra tidak menyeberang', w.blindCrossed, 0);
  check('35 tanpa tik cepat: pejalan awas tetap menyeberang', w.pedsCrossed >= 2, true, () => `menyeberang ${w.pedsCrossed}`);
  check('35 tanpa tik cepat: peringatan tunanetra', hasEvent(w, 'warn', /tunanetra tidak berani/), true, () => events(w));
}

{
  // tanpa sketsa berjalan: lampu mati, tidak ada pejalan baru, tidak ada peringatan (papan mati)
  const s = boot('penyeberangan-tunanetra', PERSIMPANGAN);
  s.stop();
  const w = s.world.logic as PersimpanganWorld;
  run(s, 10_000);
  check('35 tanpa daya: lampu MATI', w.phase, 'MATI');
  check('35 tanpa daya: tidak ada pejalan muncul', w.peds.length, 0);
  check('35 tanpa daya: tanpa peringatan', w.warnings + w.incidents, 0, () => events(w));
}

{
  // frame lambat di peramban (langkah 50 ms): tetap aman & tunanetra tetap mendengar tik
  for (const id of ['lampu-lalu-lintas', 'penyeberangan-tunanetra']) {
    const s = boot(id, PERSIMPANGAN);
    const w = s.world.logic as PersimpanganWorld;
    for (let i = 0; i < 1800; i++) s.step(0.05);
    check(`${id} @50 ms: tanpa insiden & peringatan`, w.incidents + w.warnings, 0, () => events(w));
    check(`${id} @50 ms: mobil lewat`, w.carsPassed >= 10, true, () => `lewat ${w.carsPassed}`);
    if (w.hasPed) check(`${id} @50 ms: pejalan (termasuk tunanetra) menyeberang`, w.pedsCrossed >= 3 && w.blindCrossed >= 1, true, () => `${w.pedsCrossed}/${w.blindCrossed}`);
  }
}

// ───────────── Garasi parkir ─────────────

check('garasi: cocok untuk misi 07', worldForMission('sensor-parkir', partsOf('sensor-parkir'))?.id, 'garasi');
check('garasi: tanpa buzzer tidak cocok', GARASI.fits(partsOf('sensor-parkir').filter((p) => p.type !== 'buzzer')), false);

{
  // sketsa bawaan: parkir otomatis berhenti 2–15 cm dari dinding, berulang, tanpa tabrakan
  const s = boot('sensor-parkir', GARASI);
  const w = s.world.logic as GarasiWorld;
  let minGap = Infinity;
  const buzzSeen = new Set<string>();
  let readOk = 0;
  let reads = 0;
  run(s, 90_000, () => {
    minGap = Math.min(minGap, w.gap);
    buzzSeen.add(w.buzz);
  });
  // sonar rangkaian membaca celah dari dunia (Serial: "jarak = N cm")
  const m = [...s.snapshot().serial.matchAll(/jarak = (\d+) cm/g)].map((x) => Number(x[1]));
  reads = m.length;
  readOk = m.length ? Math.abs(m[m.length - 1] - Math.floor(w.sonar)) : 99;
  check('07: tanpa tabrakan dengan sketsa bawaan', w.incidents, 0, () => events(w));
  check('07: parkir rapi ≥ 2 kali dalam 90 dtk', w.parks >= 2, true, () => events(w));
  check('07: parkir terbaik dalam 2–15 cm', w.best !== null && w.best >= GARAGE.okMin && w.best <= GARAGE.okMax, true, () => `terbaik ${w.best}`);
  check('07: celah terkecil tetap ≥ 2 cm', minGap >= 2, true, () => `min ${minGap.toFixed(2)}`);
  check('07: buzzer terdengar DIAM, BIP dan TERUS', ['DIAM', 'BIP', 'TERUS'].every((x) => buzzSeen.has(x)), true, () => [...buzzSeen].join(','));
  check('07: sketsa membaca jarak dari dunia', reads > 20 && readOk <= 2, true, () => `bacaan ${reads}, selisih ${readOk}`);
  check('07: kejadian bip & parkir rapi tercatat', hasEvent(w, 'warn', /Bip peringatan/) && hasEvent(w, 'ok', /Parkir rapi/), true, () => events(w));
}

{
  // sketsa rusak: buzzer tidak pernah berbunyi → mobil menabrak dinding
  const s = boot('sensor-parkir', GARASI, (c) => c.replace('tone(BUZZER, 1000);', 'noTone(BUZZER);').replace('tone(BUZZER, 1000, 60);', 'noTone(BUZZER);'));
  const w = s.world.logic as GarasiWorld;
  run(s, 30_000);
  check('07 rusak (buzzer bisu): bemper menabrak dinding', hasEvent(w, 'bad', /Bemper menabrak dinding!/), true, () => events(w));
  check('07 rusak (buzzer bisu): insiden > 0, tanpa parkir rapi', [w.incidents > 0, w.parks], [true, 0]);
}

{
  // sketsa rusak: peringatan terlambat (bip mulai di 8 cm) → pengemudi tidak sempat berhenti rapi
  const s = boot('sensor-parkir', GARASI, (c) => c.replace('jarak < 50', 'jarak < 8').replace('jarak < 5', 'jarak < 4'));
  const w = s.world.logic as GarasiWorld;
  run(s, 30_000);
  check('07 rusak (bip di 8 cm): tidak ada parkir rapi', w.parks, 0, () => events(w));
  check('07 rusak (bip di 8 cm): terlalu mepet atau menabrak', w.incidents > 0 || hasEvent(w, 'warn', /Terlalu mepet/), true, () => events(w));
}
{
  // sketsa rusak: peringatan sangat terlambat (bip mulai di 4 cm) → menabrak
  const s = boot('sensor-parkir', GARASI, (c) => c.replace('jarak < 50', 'jarak < 4').replace('jarak < 5', 'jarak < 2'));
  const w = s.world.logic as GarasiWorld;
  run(s, 30_000);
  check('07 rusak (bip di 4 cm): tabrakan terdeteksi', w.incidents > 0, true, () => events(w));
}

{
  // manual: tahan Mundur → mobil mundur, lepas → berhenti; Maju → keluar lagi
  const s = boot('sensor-parkir', GARASI);
  const w = s.world.logic as GarasiWorld;
  s.world.act('mundur', true);
  check('07 manual: tombol tahan mengalihkan ke mode manual', [w.auto, w.phase], [false, 'manual']);
  run(s, 5_000);
  const g1 = w.gap;
  check('07 manual: tahan Mundur → mobil mendekati dinding', g1 < GARAGE.startGap - 30, true, () => `celah ${g1}`);
  check('07 manual: lampu mundur menyala', w.reversing(), true);
  s.world.act('mundur', false);
  run(s, 2_000);
  check('07 manual: lepas → berhenti', Math.abs(w.v) < 0.01, true, () => `v ${w.v}`);
  s.world.act('maju', true);
  run(s, 2_000);
  s.world.act('maju', false);
  run(s, 1_500);
  check('07 manual: Maju menjauh dari dinding', w.gap > g1 + 5, true, () => `celah ${w.gap}`);
  // mundur terus sampai menabrak
  s.world.act('mundur', true);
  run(s, 25_000);
  s.world.act('mundur', false);
  check('07 manual: mundur terus → menabrak dinding', [w.gap, w.incidents > 0], [0, true]);
  s.world.act('ulang');
  check('07: Ulangi parkir mengembalikan mobil', w.gap, GARAGE.startGap);
}

for (const dt of [0.016, 0.033, 0.05]) {
  // frame peramban beragam: parkir tetap rapi
  const s = boot('sensor-parkir', GARASI);
  const w = s.world.logic as GarasiWorld;
  for (let t = 0; t < 90; t += dt) s.step(dt);
  check(`07 @${Math.round(dt * 1000)} ms: parkir rapi tanpa tabrakan`, [w.parks >= 2, w.incidents], [true, 0], () => events(w));
}

{
  // tanpa sketsa berjalan: pengemudi otomatis tidak mulai mundur
  const s = boot('sensor-parkir', GARASI);
  s.stop();
  const w = s.world.logic as GarasiWorld;
  run(s, 6_000);
  check('07 tanpa daya: mobil menunggu di depan garasi', [w.phase, w.gap], ['siap', GARAGE.startGap]);
}

console.log(`\n${pass} lulus, ${fail} gagal`);
process.exit(fail ? 1 : 0);

// Uji perangkat guru: data kurikulum misi, filter beranda, link tugas Mode Kelas, kode hasil siswa,
// dan rekap kelas. Jalankan: npx tsx scripts/guru-test.ts
import { CHALLENGES } from '../src/lab/challenges';
import { CURRICULUM, type Fase } from '../src/lab/curriculum';
import { CUR_BASE } from '../src/lab/curriculum-base';
import {
  FASE_OF,
  MAPEL_LIST,
  b64urlDecode,
  b64urlEncode,
  countJenjang,
  crc32,
  decodeHasil,
  decodeTugas,
  encodeHasil,
  encodeTugas,
  hasilFromProgress,
  lewatTenggat,
  mapelOptions,
  matchesSchool,
  parseHasilBatch,
  readTugasHash,
  rekapCsv,
  rekapRows,
  sanitizeTugas,
  sortRows,
  tugasLink,
  type HasilSiswa,
  type KnownIds,
  type Tugas,
} from '../src/lab/guru';
import { MISSIONS } from '../src/lab/missions';

let pass = 0;
let fail = 0;
function check(name: string, got: unknown, want: unknown) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (ok) pass++;
  else fail++;
  if (!ok) console.log(`GAGAL ${name}\n      dapat: ${JSON.stringify(got)}\n      harap: ${JSON.stringify(want)}`);
}
function ok(name: string, cond: boolean, detail = '') {
  check(name + (cond || !detail ? '' : ` (${detail})`), cond, true);
}

// ── 1. data kurikulum misi yang sudah ada ──
// Misi dasar (missions.ts + extra, c, iot, esp2, p3) — semuanya punya data di CUR_BASE, kecuali mode bebas.
const BASE_IDS = MISSIONS.filter((m) => m.level !== 'Bebas' && Number(m.no) >= 1 && Number(m.no) <= 56).map((m) => m.id);
check('jumlah misi dasar 01–56', BASE_IDS.length, 56);
for (const id of BASE_IDS) ok(`kurikulum ada: ${id}`, !!CUR_BASE[id]);
check('CUR_BASE tidak memuat id asing', Object.keys(CUR_BASE).filter((id) => !MISSIONS.some((m) => m.id === id)), []);
check('mode bebas tanpa data (masuk "Lainnya")', CURRICULUM.bebas, undefined);

const MAPEL = new Set<string>(MAPEL_LIST);
const FASE_ALL: Fase[] = ['B', 'C', 'D', 'E', 'F'];
let nQuiz = 0;
for (const [id, c] of Object.entries(CURRICULUM)) {
  const tag = `[${id}]`;
  ok(`${tag} jenjang 1–3`, c.jenjang.length >= 1 && c.jenjang.length <= 3 && c.jenjang.every((j) => j in FASE_OF));
  ok(`${tag} mapel sah`, c.mapel.length >= 1 && c.mapel.every((m) => MAPEL.has(m)));
  const fase = c.fase ?? [];
  ok(`${tag} fase sah`, fase.every((f) => FASE_ALL.includes(f)));
  ok(`${tag} fase cocok jenjang`, fase.every((f) => c.jenjang.some((j) => FASE_OF[j].includes(f))), fase.join());
  ok(`${tag} tiap jenjang punya fase`, !fase.length || c.jenjang.every((j) => fase.some((f) => FASE_OF[j].includes(f))));
  ok(`${tag} tujuan 1–3 tidak kosong`, c.tujuan.length >= 1 && c.tujuan.length <= 3 && c.tujuan.every((t) => t.trim().length > 15));
  ok(`${tag} tujuan "Peserta didik dapat"`, c.tujuan.every((t) => t.startsWith('Peserta didik dapat')));
  if (c.tabel) ok(`${tag} tabel`, c.tabel.kolom.length >= 2 && c.tabel.kolom.length <= 6 && c.tabel.baris >= 3 && c.tabel.baris <= 12 && c.tabel.kolom.every((k) => k.trim()));
  if (c.pertanyaan) ok(`${tag} pertanyaan 2–4`, c.pertanyaan.length >= 2 && c.pertanyaan.length <= 4 && c.pertanyaan.every((p) => p.trim()));
  const kuis = c.kuis ?? [];
  if (CUR_BASE[id]) {
    ok(`${tag} kuis 3–5 soal`, kuis.length >= 3 && kuis.length <= 5, String(kuis.length));
    ok(`${tag} tabel & pertanyaan ada`, !!c.tabel && !!c.pertanyaan);
  } else if (kuis.length) {
    ok(`${tag} kuis 3–5 soal`, kuis.length >= 3 && kuis.length <= 5, String(kuis.length));
  }
  kuis.forEach((k, i) => {
    nQuiz++;
    ok(`${tag} soal ${i + 1} teks`, k.q.trim().length > 5);
    ok(`${tag} soal ${i + 1} pilihan 2–6 unik`, k.pilihan.length >= 2 && k.pilihan.length <= 6 && new Set(k.pilihan).size === k.pilihan.length && k.pilihan.every((p) => p.trim()));
    ok(`${tag} soal ${i + 1} indeks jawaban`, Number.isInteger(k.benar) && k.benar >= 0 && k.benar < k.pilihan.length, String(k.benar));
    if (k.alasan !== undefined) ok(`${tag} soal ${i + 1} alasan`, k.alasan.trim().length > 5);
  });
  // jawaban benar tidak selalu di posisi yang sama dalam satu misi
  if (CUR_BASE[id] && kuis.length >= 3) ok(`${tag} posisi jawaban bervariasi`, new Set(kuis.map((k) => k.benar)).size > 1);
}
ok('total soal kuis misi dasar ≥ 168', nQuiz >= 168, String(nQuiz));

// ── 2. filter beranda ──
const ids = MISSIONS.map((m) => m.id);
check('semua/semua meloloskan semua', ids.filter((id) => matchesSchool(id, CURRICULUM, 'semua', 'semua')).length, ids.length);
check('tanpa data kurikulum: semua tetap lolos', matchesSchool('bebas', null, 'semua', 'semua'), true);
check('lainnya = misi tanpa data', ids.filter((id) => matchesSchool(id, CURRICULUM, 'lainnya', 'semua')), ids.filter((id) => !CURRICULUM[id]));
check('bebas masuk Lainnya', matchesSchool('bebas', CURRICULUM, 'lainnya', 'semua'), true);
check('bebas tidak masuk SD', matchesSchool('bebas', CURRICULUM, 'SD', 'semua'), false);
check('bebas tidak masuk mapel IPA', matchesSchool('bebas', CURRICULUM, 'semua', 'IPA'), false);
check('halo-led masuk SD', matchesSchool('halo-led', CURRICULUM, 'SD', 'semua'), true);
for (const j of ['SD', 'SMP', 'SMA'] as const) {
  const got = ids.filter((id) => matchesSchool(id, CURRICULUM, j, 'semua'));
  check(`filter ${j} = misi berjenjang ${j}`, got, ids.filter((id) => CURRICULUM[id]?.jenjang.includes(j)));
  ok(`filter ${j} tidak kosong`, got.length > 0);
}
const fake = {
  a: { jenjang: ['SD'], mapel: ['IPA'], tujuan: ['x'] },
  b: { jenjang: ['SMA'], mapel: ['Fisika', 'Informatika'], tujuan: ['x'] },
} as typeof CURRICULUM;
check('kombinasi jenjang+mapel', ['a', 'b', 'c'].filter((id) => matchesSchool(id, fake, 'SMA', 'Informatika')), ['b']);
check('mapel saja', ['a', 'b', 'c'].filter((id) => matchesSchool(id, fake, 'semua', 'IPA')), ['a']);
check('lainnya + mapel tidak pernah cocok', ['a', 'b', 'c'].filter((id) => matchesSchool(id, fake, 'lainnya', 'IPA')), []);
check('mapelOptions urut & unik', mapelOptions(['b', 'a', 'c'], fake), ['IPA', 'Fisika', 'Informatika']);
check('mapelOptions tanpa data', mapelOptions(['a'], null), []);
check('countJenjang', countJenjang(['a', 'b', 'c'], fake), { semua: 3, SD: 1, SMP: 0, SMA: 1, lainnya: 1 });

// ── 3. base64url & crc32 ──
const bytes = new Uint8Array([0, 1, 2, 250, 251, 252, 253, 254, 255, 62, 63]);
for (let n = 0; n <= bytes.length; n++) check(`b64url pulang-pergi ${n} byte`, [...(b64urlDecode(b64urlEncode(bytes.slice(0, n))) ?? [])], [...bytes.slice(0, n)]);
check('b64url karakter asing ditolak', b64urlDecode('ab+c'), null);
check('crc32("123456789")', crc32('123456789').toString(16), 'cbf43926');

// ── 4. link tugas ──
const known: KnownIds = {
  missions: new Set(MISSIONS.map((m) => m.id)),
  quizzes: new Set(Object.keys(CURRICULUM).filter((id) => CURRICULUM[id].kuis?.length)),
  challenges: new Set(CHALLENGES.map((c) => c.id)),
};
const tugas: Tugas = {
  v: 1,
  id: 'k7f3q2',
  judul: 'Praktikum LED & sensor — “Bab 3”',
  kelas: 'VIII-B',
  tenggat: '2026-12-20',
  item: [
    { k: 'm', id: 'halo-led' },
    { k: 'q', id: 'halo-led' },
    { k: 'm', id: 'lampu-malam' },
    { k: 'c', id: CHALLENGES[0].id },
  ],
};
async function tugasTests() {
  const code = await encodeTugas(tugas);
  ok('kode tugas aman untuk URL', /^[zj][A-Za-z0-9_-]+$/.test(code), code);
  ok('kode tugas dikompres (z) di Node', code[0] === 'z');
  const back = await decodeTugas(code, known);
  check('tugas pulang-pergi', back, { tugas, dropped: 0 });
  const link = tugasLink('https://dev-io.example/lab?x=1#lama', code);
  check('link memakai hash', link, `https://dev-io.example/lab?x=1#tugas=${code}`);
  check('readTugasHash', readTugasHash(new URL(link).hash), code);
  check('readTugasHash tanpa tugas', readTugasHash('#lain=1'), null);
  check('kode rusak ditolak', await decodeTugas(code.slice(0, -6) + 'AAAAAA', known), null);
  check('awalan asing ditolak', await decodeTugas('x' + code.slice(1), known), null);
  // format polos (fallback tanpa CompressionStream) tetap terbaca
  const plain = 'j' + b64urlEncode(new TextEncoder().encode(JSON.stringify({ v: 1, id: 'abc123', j: 'T', k: '', i: ['m:halo-led'] })));
  check('format j terbaca', (await decodeTugas(plain, known))?.tugas.item, [{ k: 'm', id: 'halo-led' }]);
  // butir tak dikenal dibuang, sisanya tetap
  const mixed = sanitizeTugas({ v: 1, id: 'abc123', j: 'T', k: 'X', i: ['m:halo-led', 'm:tidak-ada', 'q:bebas', 'z:halo-led', 'm:halo-led', 5] }, known);
  check('butir asing/ganda dibuang', mixed && { item: mixed.tugas.item, dropped: mixed.dropped }, { item: [{ k: 'm', id: 'halo-led' }], dropped: 5 });
  check('tanpa judul ditolak', sanitizeTugas({ v: 1, id: 'abc123', j: '  ', i: ['m:halo-led'] }), null);
  check('id tugas aneh ditolak', sanitizeTugas({ v: 1, id: '../x', j: 'T', i: ['m:halo-led'] }), null);
  check('tenggat salah format dibuang', sanitizeTugas({ v: 1, id: 'abc123', j: 'T', d: 'besok', i: ['m:halo-led'] })?.tugas.tenggat, undefined);
  check('teks dipangkas & tanpa karakter kendali', sanitizeTugas({ v: 1, id: 'abc123', j: ' a\nb\t c ', i: ['m:halo-led'] })?.tugas.judul, 'a b c');
  check('lewat tenggat', [lewatTenggat('2026-12-01', new Date(2026, 11, 2)), lewatTenggat('2026-12-01', new Date(2026, 11, 1)), lewatTenggat(undefined)], [true, false, false]);
}

// ── 5. kode hasil siswa ──
function hasilTests() {
  const progres = { 'm:halo-led': 100, 'q:halo-led': 75, [`c:${CHALLENGES[0].id}`]: 88.6 };
  const now = Date.UTC(2026, 11, 5, 3, 30);
  const h = hasilFromProgress(tugas, '  Budi  Santoso ', progres, now);
  check('hasil dari progres', h, { a: 'k7f3q2', n: 'Budi Santoso', t: Math.floor(now / 60000), k: 'mqmc', r: [100, 75, -1, 89] });
  const code = encodeHasil(h);
  ok('kode hasil ringkas & tanpa spasi', /^DV1\.[A-Za-z0-9_-]+\.[0-9a-z]{6}$/.test(code) && code.length < 120, `${code.length}: ${code}`);
  check('kode hasil pulang-pergi', decodeHasil(code), { ok: true, hasil: h });
  check('spasi di tepi diabaikan', decodeHasil(`  ${code}\n`).ok, true);
  // ubah satu karakter di setiap posisi payload → harus ditolak
  const [, payload] = code.split('.');
  let caught = 0;
  for (let i = 0; i < payload.length; i++) {
    const c = payload[i] === 'A' ? 'B' : 'A';
    const t = `DV1.${payload.slice(0, i)}${c}${payload.slice(i + 1)}.${code.split('.')[2]}`;
    if (!decodeHasil(t).ok) caught++;
  }
  check('checksum menolak semua ubahan 1 karakter', caught, payload.length);
  // ganti nilai tanpa memperbarui checksum → ditolak
  const forged = { ...h, r: [100, 100, 100, 100] };
  const forgedPayload = encodeHasil(forged).split('.')[1];
  check('nilai diubah tanpa checksum baru ditolak', decodeHasil(`DV1.${forgedPayload}.${code.split('.')[2]}`), { ok: false, error: 'Checksum tidak cocok (kode terpotong atau salah salin)' });
  check('kode terpotong ditolak', decodeHasil(code.slice(0, -1)).ok, false);
  check('checksum diubah ditolak', decodeHasil(code.slice(0, -1) + (code.endsWith('0') ? '1' : '0')).ok, false);
  check('bukan kode DEV-IO', decodeHasil('halo dunia'), { ok: false, error: 'Bukan kode hasil DEV-IO' });
  check('nama non-ASCII', decodeHasil(encodeHasil({ ...h, n: 'Ñoman Ayu “Dewi”' })).ok && (decodeHasil(encodeHasil({ ...h, n: 'Ñoman Ayu “Dewi”' })) as { hasil: HasilSiswa }).hasil.n, 'Ñoman Ayu “Dewi”');
  // nilai di luar 0–100 atau jumlah tidak cocok → ditolak walau checksum benar
  check('nilai >100 ditolak', decodeHasil(encodeHasil({ ...h, r: [101, 0, 0, 0] })).ok, false);
  check('jumlah nilai ≠ jumlah butir ditolak', decodeHasil(encodeHasil({ ...h, r: [1, 2] })).ok, false);

  // ── 6. tempel banyak kode + rekap ──
  const c2 = encodeHasil({ ...h, n: 'Ani', r: [100, 100, 100, 100], t: h.t + 5 });
  const c3old = encodeHasil({ ...h, n: 'ani ', r: [-1, 50, -1, -1], t: h.t - 30 });
  const cOther = encodeHasil({ ...h, a: 'zzzz99', n: 'Cici' });
  const batch = parseHasilBatch(`${code}\n${c2}, ${c3old}; "${cOther}"\n\nsampah DV1.abc.123456 ${code}`);
  check('batch: kode sah', batch.ok.length, 4);
  check('batch: kode ditolak', batch.bad.map((b) => b.code), ['sampah', 'DV1.abc.123456']);
  const rows = rekapRows(batch.ok, 'k7f3q2');
  check('rekap: per siswa, kode terbaru menang', rows.map((r) => [r.nama, r.hasil.r, r.ganda]), [
    ['Budi Santoso', [100, 75, -1, 89], 0],
    ['Ani', [100, 100, 100, 100], 1],
  ]);
  check('rekap: selesai & rata-rata (belum = 0)', rows.map((r) => [r.selesai, r.rata]), [
    [3, 66],
    [4, 100],
  ]);
  check('rekap: tanpa filter tugas memuat tugas lain', rekapRows(batch.ok, null).length, 3);
  check('urut nama naik', sortRows(rows, 'nama', 'asc').map((r) => r.nama), ['Ani', 'Budi Santoso']);
  check('urut rata-rata turun', sortRows(rows, 'rata', 'desc').map((r) => r.nama), ['Ani', 'Budi Santoso']);
  check('urut butir 2 naik', sortRows(rows, 1, 'asc').map((r) => r.nama), ['Budi Santoso', 'Ani']);
  check('urut waktu naik', sortRows(rows, 'waktu', 'asc').map((r) => r.nama), ['Budi Santoso', 'Ani']);
  const csv = rekapCsv(sortRows(rows, 'nama', 'asc'), ['Misi #01', 'Kuis #01', 'Misi #06', 'Tantangan T1'], 'VIII-B');
  const lines = csv.replace(/^﻿/, '').trimEnd().split('\r\n');
  check('CSV: BOM', csv.charCodeAt(0), 0xfeff);
  check('CSV: kepala', lines[0], 'Nama,Kelas,Misi #01,Kuis #01,Misi #06,Tantangan T1,Selesai,Rata-rata (belum = 0),Waktu kode');
  ok('CSV: baris Budi', lines[2].startsWith('Budi Santoso,VIII-B,100,75,belum,89,3/4,66,'), lines[2]);
  ok('CSV: kutip untuk koma/kutip', rekapCsv([{ ...rows[0], nama: 'Budi, "B"' }], ['X', 'Y', 'Z', 'W']).split('\r\n')[1].startsWith('"Budi, ""B""",,100,'));
}

(async () => {
  await tugasTests();
  hasilTests();
  console.log(`\nguru: ${pass} lulus, ${fail} gagal`);
  if (fail) process.exit(1);
})();

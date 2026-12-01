// Uji penilai tantangan: solusi acuan 100%, kode awal gagal, varian salah gagal di kriteria yang tepat.
// npx tsx scripts/challenges-test.ts
import { createSimulation } from '../src/core';
import { gradeChallenge, type GradeResult, type Submission } from '../src/core/grade';
import { CHALLENGES } from '../src/lab/challenges';
import { MISSIONS } from '../src/lab/missions';

let pass = 0;
let fail = 0;
function check(name: string, got: unknown, want: unknown, extra?: () => string) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (ok) pass++;
  else fail++;
  console.log(`${ok ? '  ok ' : 'GAGAL'} ${name}${ok ? '' : `\n      dapat: ${JSON.stringify(got)}\n      harap: ${JSON.stringify(want)}${extra ? `\n      ${extra()}` : ''}`}`);
}

const benches = new Map<string, Omit<Submission, 'code'>>();
function bench(missionId: string): Omit<Submission, 'code'> {
  let b = benches.get(missionId);
  if (!b) {
    const m = MISSIONS.find((x) => x.id === missionId)!;
    const s = createSimulation({ mission: m });
    b = { parts: m.parts, wires: s.autoWire() };
    benches.set(missionId, b);
  }
  return b;
}
const failed = (r: GradeResult) => r.results.filter((x) => !x.pass).map((x) => x.id);
const explain = (r: GradeResult) => () =>
  `${r.error ?? ''} ${r.results.map((x) => `${x.id}:${x.pass ? 'ok' : 'x'}(${x.detail})`).join(' | ')}`;

check('jumlah tantangan', CHALLENGES.length, 12);
check('id tantangan unik', new Set(CHALLENGES.map((c) => c.id)).size, CHALLENGES.length);
for (const c of CHALLENGES) {
  check(`${c.id}: misi dasar ada`, MISSIONS.some((m) => m.id === c.mission), true);
  check(`${c.id}: kriteria unik & berbobot`, new Set(c.criteria.map((x) => x.id)).size === c.criteria.length && c.criteria.every((x) => x.points > 0), true);

  const sol = gradeChallenge(c, { ...bench(c.mission), code: c.solution });
  check(`${c.id}: solusi acuan 100%`, sol.percent, 100, explain(sol));
  check(`${c.id}: solusi acuan tanpa galat`, sol.error, null);

  const start = gradeChallenge(c, { ...bench(c.mission), code: c.starterCode });
  check(`${c.id}: kode awal terkompilasi`, start.error, null, explain(start));
  check(`${c.id}: kode awal belum lulus (< 40%)`, start.percent < 40, true, explain(start));
}

// varian salah: hanya kriteria tertentu yang gagal
const variant = (id: string, from: string | RegExp, to: string) => {
  const c = CHALLENGES.find((x) => x.id === id)!;
  const code = c.solution.replace(from, to);
  if (code === c.solution) throw new Error(`varian ${id} tidak mengubah kode`);
  return gradeChallenge(c, { ...bench(c.mission), code });
};
{
  const r = variant('kedip-2hz', /delay\(250\);\n  digitalWrite\(LED, LOW\);\n  delay\(250\);/, 'delay(500);\n  digitalWrite(LED, LOW);\n  delay(500);');
  check('T1 varian 1 Hz: hanya frekuensi gagal', failed(r), ['frekuensi'], explain(r));
  const r2 = variant('kedip-2hz', /delay\(250\);\n  digitalWrite\(LED, LOW\);\n  delay\(250\);/, 'delay(400);\n  digitalWrite(LED, LOW);\n  delay(100);');
  check('T1 varian duty 80%: hanya duty gagal', failed(r2), ['duty'], explain(r2));
}
{
  const r = variant('sos-morse', 'delay(1500);', 'delay(100);');
  check('T2 tanpa jeda panjang: jeda gagal', failed(r).includes('jeda'), true, explain(r));
  const r2 = variant('sos-morse', /for \(int i = 0; i < 3; i\+\+\) kedip\(600\);/, 'for (int i = 0; i < 3; i++) kedip(200);');
  check('T2 tanpa garis: garis & urutan gagal', ['garis', 'urutan'].every((x) => failed(r2).includes(x)), true, explain(r2));
}
{
  const r = variant('lalu-lintas-waktu', 'nyala(HIJAU, 4000);', 'nyala(HIJAU, 2000);');
  check('T3 hijau 2 s: hanya hijau gagal', failed(r), ['hijau'], explain(r));
  const r2 = variant('lalu-lintas-waktu', `digitalWrite(MERAH, pin == MERAH ? HIGH : LOW);`, `digitalWrite(MERAH, HIGH);`);
  check('T3 merah selalu nyala: "satu" gagal', failed(r2).includes('satu'), true, explain(r2));
}
{
  const r = variant('peredup-terbalik', 'map(nilai, 0, 1023, 255, 0)', 'map(nilai, 0, 1023, 0, 255)');
  check('T4 arah biasa: min/max/halus gagal', ['min', 'max', 'halus'].every((x) => failed(r).includes(x)), true, explain(r));
  const r2 = variant('peredup-terbalik', 'analogWrite(LED, map(nilai, 0, 1023, 255, 0));', 'digitalWrite(LED, nilai < 512 ? HIGH : LOW);');
  check('T4 digitalWrite: tengah gagal', failed(r2).includes('tengah'), true, explain(r2));
}
{
  const r = variant('parkir-3-zona', 'delay(map(cm, 10, 50, 80, 500));', 'delay(300);');
  check('T5 jeda tetap: hanya "cepat" gagal', failed(r), ['cepat'], explain(r));
  const r2 = variant('parkir-3-zona', /\} else \{\n    noTone\(BUZZER\);\n    delay\(60\);\n  \}/, '} else {\n    tone(BUZZER, 2000);\n    delay(60);\n  }');
  check('T5 bunyi saat aman: aman gagal', failed(r2).includes('aman'), true, explain(r2));
}
{
  const r = variant('termometer-alarm', 'lcd.print(suhu, 1);', 'lcd.print(28);');
  check('T6 suhu tetap: ikut gagal', failed(r).includes('ikut'), true, explain(r));
  // tanpa lcd.clear() kursor tertinggal di baris 2 → baris 1 tidak pernah diperbarui
  const r2 = variant('termometer-alarm', 'lcd.clear();\n', '');
  check('T6 tanpa clear: baris 1 tidak diperbarui (ikut gagal)', failed(r2).includes('ikut'), true, explain(r2));
}
{
  const r = variant('hitung-tombol', 'if (sekarang && !sebelumnya) {', 'if (sekarang) {');
  check('T7 tanpa deteksi tepi: hitung & sekali gagal', ['hitung', 'sekali'].every((x) => failed(r).includes(x)), true, explain(r));
}
{
  const r = variant('servo-sapu', /delay\(8\); \}\n  for \(int a = 180; a >= 0; a--\) \{ lengan.write\(a\); delay\(8\); \}/, 'delay(2); }\n  for (int a = 180; a >= 0; a--) { lengan.write(a); delay(2); }');
  check('T8 terlalu cepat: periode gagal', failed(r).includes('periode'), true, explain(r));
  const r2 = variant('servo-sapu', 'a <= 180; a++', 'a <= 90; a++');
  check('T8 hanya sampai 90°: jangkau gagal', failed(r2).includes('jangkau'), true, explain(r2));
}
{
  const r = variant('iot-kirim-suhu', '>= 5000', '>= 2000');
  check('T9 tiap 2 detik: hanya interval gagal', failed(r), ['interval'], explain(r));
  const r2 = variant('iot-kirim-suhu', '"{\\"suhu\\":"', '"{suhu:"');
  check('T9 JSON rusak: json gagal', failed(r2).includes('json'), true, explain(r2));
}
{
  const r = variant('sensor-tidur-nyenyak', 'RTC_DATA_ATTR int bootKe', 'int bootKe');
  check('T10 tanpa RTC_DATA_ATTR: hanya hitung gagal', failed(r), ['hitung'], explain(r));
  const r2 = variant('sensor-tidur-nyenyak', '#define DETIK_TIDUR 5', '#define DETIK_TIDUR 10');
  check('T10 tidur 10 detik: hanya interval gagal', failed(r2), ['interval'], explain(r2));
  const r3 = variant('sensor-tidur-nyenyak', '  esp_sleep_enable_ext0_wakeup(GPIO_NUM_33, 1);\n', '');
  check('T10 tanpa ext0: hanya tombol gagal', failed(r3), ['tombol'], explain(r3));
  const r4 = variant('sensor-tidur-nyenyak', 'Serial.print(suhu, 1);', 'Serial.print(27.0, 1);');
  check('T10 suhu tetap: hanya suhu gagal', failed(r4), ['suhu'], explain(r4));
  // menunggu dengan delay() di loop(), bukan deep sleep
  const r5 = variant(
    'sensor-tidur-nyenyak',
    /RTC_DATA_ATTR int bootKe = 0;\nvoid setup\(\) \{\n  Serial.begin\(115200\);\n  dht.begin\(\);\n([\s\S]*)  esp_sleep_enable_timer_wakeup[\s\S]*\}\nvoid loop\(\) \{\}/,
    'int bootKe = 0;\nvoid setup() {\n  Serial.begin(115200);\n  dht.begin();\n}\nvoid loop() {\n$1  delay(DETIK_TIDUR * 1000);\n}',
  );
  check('T10 delay() bukan deep sleep: tidur/interval/tombol gagal', failed(r5), ['tidur', 'interval', 'tombol'], explain(r5));
}
{
  const r = variant('lampu-sentuh-pintar', 'if (disentuh && !tadiDisentuh) {', 'if (disentuh) {');
  check('T11 tanpa deteksi tepi: tepi gagal', failed(r).includes('tepi'), true, explain(r));
  const r2 = variant('lampu-sentuh-pintar', 'const int AMBANG = 30;', 'const int AMBANG = 71;');
  check('T11 ambang 71 (terkena derau): diam gagal', failed(r2).includes('diam'), true, explain(r2));
  const r3 = variant('lampu-sentuh-pintar', '    prefs.putInt("tingkat", tingkat);\n', '');
  check('T11 tanpa Preferences: hanya ingat gagal', failed(r3), ['ingat'], explain(r3));
  const r4 = variant('lampu-sentuh-pintar', 'ledcAttach(LAMPU, 5000, 8);', 'ledcAttach(LAMPU, 5000, 10);');
  check('T11 resolusi 10-bit dengan duty 8-bit: hanya duty gagal', failed(r4), ['duty'], explain(r4));
  // menyimpan duty di setiap langkah peredupan → flash ditulis puluhan kali per sentuhan
  const r5 = variant(
    'lampu-sentuh-pintar',
    '    ledcWrite(LAMPU, TERANG[tingkat]);\n    prefs.putInt("tingkat", tingkat);',
    '    for (int d = 0; d < TERANG[tingkat]; d += 8) {\n      ledcWrite(LAMPU, d);\n      prefs.putInt("terang", d);\n      delay(5);\n    }\n    ledcWrite(LAMPU, TERANG[tingkat]);\n    prefs.putInt("tingkat", tingkat);',
  );
  check('T11 simpan duty tiap langkah pudar: hanya hemat gagal', failed(r5), ['hemat'], explain(r5));
}
{
  const r = variant('lampu-teras-ntp', 'configTime(WIB, 0,', 'configTime(0, 0,');
  check('T12 zona waktu UTC: zona/malam/pagi/tengah gagal', failed(r), ['zona', 'malam', 'pagi', 'tengah'], explain(r));
  const r2 = variant('lampu-teras-ntp', 't.tm_hour >= 18 || t.tm_hour < 5', 't.tm_hour >= 18 && t.tm_hour < 5');
  check('T12 && bukan ||: lampu tak pernah menyala', failed(r2), ['malam', 'pagi', 'tengah', 'siang'], explain(r2));
  const r3 = variant('lampu-teras-ntp', 't.tm_hour >= 18 ||', 't.tm_hour > 18 ||');
  check('T12 jam > 18: hanya malam gagal', failed(r3), ['malam'], explain(r3));
  const r4 = variant('lampu-teras-ntp', '|| t.tm_hour < 5', '|| t.tm_hour <= 5');
  check('T12 jam <= 5: hanya pagi gagal', failed(r4), ['pagi'], explain(r4));
  const r6 = variant('lampu-teras-ntp', 'delay(1000);', 'delay(5000);');
  check('T12 cek jam tiap 5 detik: malam & pagi gagal (terlambat > 2 dtk)', failed(r6), ['malam', 'pagi'], explain(r6));
  // jam awal pilihan Inspector diabaikan: penilai memakai jam server
  const c = CHALLENGES.find((x) => x.id === 'lampu-teras-ntp')!;
  const b = bench(c.mission);
  const parts = b.parts.map((p) => (p.type === 'esp32' ? { ...p, props: { ...p.props, ntpTime: '18:30:00' } } : p));
  const r5 = gradeChallenge(c, { parts, wires: b.wires, code: c.solution });
  check('T12 ntpTime di Inspector tidak memengaruhi nilai', r5.percent, 100, explain(r5));
}
// jam NTP dipatok lewat SimConfig.epoch
{
  const s = createSimulation({
    parts: [{ id: 'esp32', type: 'esp32' }],
    wires: [],
    epoch: 1767225600 + 3723,
    code: `#include <WiFi.h>\nvoid setup(){ Serial.begin(115200); WiFi.begin("a","b"); configTime(7 * 3600, 0, "pool.ntp.org"); struct tm t; getLocalTime(&t, 10000); Serial.println(&t, "%H:%M:%S"); }\nvoid loop(){}`,
  });
  s.start();
  s.runFor(3000);
  check('SimConfig.epoch mematok jam NTP', s.snapshot().serial.trim(), '08:02:03');
}

// galat kompilasi dilaporkan, bukan dilempar
{
  const c = CHALLENGES[0];
  const r = gradeChallenge(c, { ...bench(c.mission), code: 'void setup() {\n  int x = \n}\nvoid loop(){}' });
  check('galat kompilasi → error berisi baris', /baris \d+/.test(r.error ?? ''), true, explain(r));
  check('galat kompilasi → nilai 0', r.percent, 0);
}
// rangkaian belum lengkap → catatan
{
  const c = CHALLENGES[0];
  const r = gradeChallenge(c, { parts: bench(c.mission).parts, wires: [], code: c.solution });
  check('tanpa kabel → catatan rangkaian belum lengkap', r.notes.some((n) => n.includes('belum lengkap')), true, explain(r));
  check('tanpa kabel → tidak lulus', r.percent < 100, true);
}
// loop tanpa henti yang berat tetap dihentikan dengan aman
{
  const c = CHALLENGES[0];
  const t0 = Date.now();
  const r = gradeChallenge(c, { ...bench(c.mission), code: 'void setup(){}\nvoid loop(){ for (long i = 0; i < 100000000; i++) {} }' });
  check('sketsa berat: penilaian selesai < 12 dtk', Date.now() - t0 < 12000, true);
  check('sketsa berat: nilai < 100', r.percent < 100, true, explain(r));
}

console.log(`\n${pass} lulus, ${fail} gagal`);
process.exit(fail ? 1 : 0);

// Tantangan: tugas pemrograman bernilai otomatis di atas meja kerja misi dasar.
import type { Tester } from '../core/grade';
import { segments, type Sample } from '../core/signal';
import type { Mission } from './missions';

export interface Criterion {
  id: string;
  label: string;
  points: number;
  /** petunjuk saat kriteria gagal */
  hint: string;
}

export interface Challenge {
  id: string;
  no: string;
  level: Mission['level'];
  minutes: number;
  title: string;
  tagline: string;
  /** soal lengkap yang dibaca siswa */
  brief: string;
  /** misi dasar: komponen & kabel di meja */
  mission: string;
  starterCode: string;
  /** solusi acuan (dipakai test; tidak ditampilkan ke siswa) */
  solution: string;
  criteria: Criterion[];
  grade(t: Tester): void;
}

const median = (xs: number[]) => {
  if (!xs.length) return NaN;
  const a = [...xs].sort((p, q) => p - q);
  const m = a.length >> 1;
  return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
};
const fmt = (ms: number) => (Number.isFinite(ms) ? `${Math.round(ms)} ms` : '—');
const highs = (s: Sample[], thr = 0.5) => segments(s, thr).filter((x) => x.level === 1).map((x) => x.ms);
const lows = (s: Sample[], thr = 0.5) => segments(s, thr).filter((x) => x.level === 0).map((x) => x.ms);
const onFraction = (s: Sample[], thr = 0.5) => (s.length ? s.filter((x) => x.v > thr).length / s.length : 0);
const lastNumber = (text: string, re: RegExp) => {
  const all = [...text.matchAll(new RegExp(re.source, 'g'))];
  return all.length ? Number(all[all.length - 1][1]) : NaN;
};

const UKUR_JARAK = `long ukurJarak() {
  digitalWrite(TRIG, LOW);
  delayMicroseconds(2);
  digitalWrite(TRIG, HIGH);
  delayMicroseconds(10);
  digitalWrite(TRIG, LOW);
  long durasi = pulseIn(ECHO, HIGH);
  return durasi * 0.0343 / 2;
}`;

/** hari uji tantangan NTP: Kamis 1 Jan 2026 00:00:00 UTC */
const HARI_UJI = 1767225600;
const WIB = 7 * 3600;
/** detik epoch UTC untuk jam WIB tertentu pada hari uji */
const jamWib = (h: number, m: number, s: number) => HARI_UJI + h * 3600 + m * 60 + s - WIB;
/** 'HH:MM:SS' dari detik sejak tengah malam */
const hms = (sec: number) => {
  if (!Number.isFinite(sec)) return '—';
  const d = ((Math.round(sec) % 86400) + 86400) % 86400;
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(Math.floor(d / 3600))}:${p(Math.floor(d / 60) % 60)}:${p(d % 60)}`;
};

export const CHALLENGES: Challenge[] = [
  // ───────────────────────── T1 ─────────────────────────
  {
    id: 'kedip-2hz',
    no: 'T1',
    level: 'Pemula',
    minutes: 5,
    title: 'Kedipan tepat 2 Hz',
    tagline: 'Buat LED berkedip tepat dua kali per detik, nyala dan mati sama lama.',
    brief:
      'LED di pin 13 harus berkedip dengan frekuensi 2 Hz: satu siklus nyala + mati berlangsung 500 ms, dan lama nyala sama dengan lama mati.',
    mission: 'halo-led',
    starterCode: `// Tantangan T1 — Kedipan tepat 2 Hz
const int LED = 13;

void setup() {
  pinMode(LED, OUTPUT);
}

void loop() {
  // tulis kodemu di sini
}
`,
    solution: `const int LED = 13;
void setup() { pinMode(LED, OUTPUT); }
void loop() {
  digitalWrite(LED, HIGH);
  delay(250);
  digitalWrite(LED, LOW);
  delay(250);
}
`,
    criteria: [
      { id: 'kedip', label: 'LED berkedip', points: 2, hint: 'Nyalakan dengan digitalWrite(LED, HIGH), tunggu, lalu matikan dengan LOW di dalam loop().' },
      { id: 'frekuensi', label: 'Satu siklus 500 ms (±10%)', points: 2, hint: '2 Hz berarti 2 siklus per detik: total jeda nyala + mati = 500 ms.' },
      { id: 'duty', label: 'Nyala dan mati sama lama', points: 1, hint: 'Pakai jeda yang sama untuk HIGH dan LOW, mis. delay(250) dan delay(250).' },
    ],
    grade(t) {
      t.run(300);
      const s = t.sample(3000, (x) => x.led('led1'));
      const h = highs(s);
      const l = lows(s);
      t.check('kedip', h.length >= 2 && l.length >= 2, 'LED tidak terlihat berkedip dalam 3 detik.', `${h.length} kali nyala dalam 3 detik`);
      const period = median(h) + median(l);
      t.check('frekuensi', period >= 450 && period <= 550, `Satu siklus terukur ${fmt(period)} — seharusnya 500 ms.`, `siklus ${fmt(period)}`);
      const duty = onFraction(s);
      t.check('duty', h.length >= 2 && duty >= 0.4 && duty <= 0.6, `LED menyala ${Math.round(duty * 100)}% dari waktu — seharusnya ±50%.`, `nyala ${Math.round(duty * 100)}%`);
    },
  },
  // ───────────────────────── T2 ─────────────────────────
  {
    id: 'sos-morse',
    no: 'T2',
    level: 'Pemula',
    minutes: 8,
    title: 'Sinyal darurat SOS',
    tagline: 'Kirim kode Morse SOS (··· ––– ···) dengan LED, berulang.',
    brief:
      'Kedipkan SOS: tiga titik (nyala ±200 ms), tiga garis (nyala ±600 ms), lalu tiga titik lagi. Antar-kedipan mati ±200 ms. Setelah satu SOS selesai, LED mati minimal 1 detik sebelum mengulang.',
    mission: 'halo-led',
    starterCode: `// Tantangan T2 — Sinyal darurat SOS
const int LED = 13;

void setup() {
  pinMode(LED, OUTPUT);
}

void loop() {
  // titik = nyala 200 ms, garis = nyala 600 ms
}
`,
    solution: `const int LED = 13;
void kedip(int lama) {
  digitalWrite(LED, HIGH);
  delay(lama);
  digitalWrite(LED, LOW);
  delay(200);
}
void setup() { pinMode(LED, OUTPUT); }
void loop() {
  for (int i = 0; i < 3; i++) kedip(200);
  delay(300);
  for (int i = 0; i < 3; i++) kedip(600);
  delay(300);
  for (int i = 0; i < 3; i++) kedip(200);
  delay(1500);
}
`,
    criteria: [
      { id: 'titik', label: 'Titik menyala ±200 ms', points: 1, hint: 'Titik = digitalWrite HIGH, delay(200), LOW.' },
      { id: 'garis', label: 'Garis menyala ±600 ms', points: 1, hint: 'Garis tiga kali lebih lama dari titik: delay(600).' },
      { id: 'urutan', label: 'Urutan ··· ––– ···', points: 2, hint: 'Tiga pendek, tiga panjang, tiga pendek — buat fungsi kedip(lama) agar rapi.' },
      { id: 'jeda', label: 'Jeda ≥ 1 detik antar-SOS', points: 1, hint: 'Tambahkan delay panjang (mis. 1500 ms) di akhir loop().' },
    ],
    grade(t) {
      t.run(200);
      const s = t.sample(14000, (x) => x.led('led1'), 5);
      const segs = segments(s);
      const on = segs.filter((x) => x.level === 1).map((x) => x.ms);
      const dots = on.filter((ms) => ms < 400);
      const dashes = on.filter((ms) => ms >= 400);
      t.check('titik', dots.length >= 3 && Math.abs(median(dots) - 200) <= 60, `Titik terukur ${fmt(median(dots))} — seharusnya ±200 ms.`, `titik ${fmt(median(dots))}`);
      t.check('garis', dashes.length >= 3 && Math.abs(median(dashes) - 600) <= 120, `Garis terukur ${fmt(median(dashes))} — seharusnya ±600 ms.`, `garis ${fmt(median(dashes))}`);
      const code = on.map((ms) => (ms < 400 ? '.' : '-')).join('');
      t.check('urutan', code.includes('...---...'), `Urutan terbaca "${code.slice(0, 18) || 'tidak ada kedipan'}" — belum ··· ––– ···.`, 'SOS terbaca');
      const longGaps = segs.filter((x) => x.level === 0 && x.ms >= 1000).length;
      t.check('jeda', longGaps >= 1 && code.includes('...---...'), 'Tidak ada jeda mati ≥ 1 detik di antara pengulangan SOS.', 'jeda antar-SOS ada');
    },
  },
  // ───────────────────────── T3 ─────────────────────────
  {
    id: 'lalu-lintas-waktu',
    no: 'T3',
    level: 'Pemula',
    minutes: 8,
    title: 'Jadwal lampu lalu lintas',
    tagline: 'Merah 5 detik, hijau 4 detik, kuning 1 detik — tepat waktu dan bergantian.',
    brief:
      'Atur lampu lalu lintas dengan urutan MERAH (5 s) → HIJAU (4 s) → KUNING (1 s) → kembali ke MERAH. Pada setiap saat hanya satu lampu yang menyala.',
    mission: 'lampu-lalu-lintas',
    starterCode: `// Tantangan T3 — Jadwal lampu lalu lintas
const int MERAH = 12;
const int KUNING = 11;
const int HIJAU = 10;

void setup() {
  pinMode(MERAH, OUTPUT);
  pinMode(KUNING, OUTPUT);
  pinMode(HIJAU, OUTPUT);
}

void loop() {
  // merah 5 s -> hijau 4 s -> kuning 1 s
}
`,
    solution: `const int MERAH = 12;
const int KUNING = 11;
const int HIJAU = 10;
void nyala(int pin, int lama) {
  digitalWrite(MERAH, pin == MERAH ? HIGH : LOW);
  digitalWrite(KUNING, pin == KUNING ? HIGH : LOW);
  digitalWrite(HIJAU, pin == HIJAU ? HIGH : LOW);
  delay(lama);
}
void setup() {
  pinMode(MERAH, OUTPUT);
  pinMode(KUNING, OUTPUT);
  pinMode(HIJAU, OUTPUT);
}
void loop() {
  nyala(MERAH, 5000);
  nyala(HIJAU, 4000);
  nyala(KUNING, 1000);
}
`,
    criteria: [
      { id: 'urutan', label: 'Urutan merah → hijau → kuning', points: 2, hint: 'Setelah merah harus hijau, setelah hijau kuning, lalu kembali merah.' },
      { id: 'merah', label: 'Merah 5 detik (±10%)', points: 1, hint: 'Merah menyala delay(5000).' },
      { id: 'hijau', label: 'Hijau 4 detik (±10%)', points: 1, hint: 'Hijau menyala delay(4000).' },
      { id: 'kuning', label: 'Kuning 1 detik (±10%)', points: 1, hint: 'Kuning menyala delay(1000).' },
      { id: 'satu', label: 'Hanya satu lampu menyala', points: 2, hint: 'Matikan dua lampu lainnya setiap kali menyalakan satu lampu.' },
    ],
    grade(t) {
      t.run(100);
      const s = t.sample(
        24000,
        (x) => (x.led('merah') > 0.5 ? 1 : 0) | (x.led('hijau') > 0.5 ? 2 : 0) | (x.led('kuning') > 0.5 ? 4 : 0),
        10,
      );
      const bad = s.filter((x) => x.v !== 1 && x.v !== 2 && x.v !== 4).length;
      t.check('satu', bad / s.length < 0.01, `Selama ${Math.round((bad / s.length) * 100)}% waktu, jumlah lampu menyala bukan satu.`, 'selalu satu lampu');
      // potongan keadaan
      const runs: { v: number; ms: number }[] = [];
      let cur = s[0]?.v ?? 0;
      let start = s[0]?.t ?? 0;
      for (const x of s) {
        if (x.v !== cur) {
          runs.push({ v: cur, ms: x.t - start });
          cur = x.v;
          start = x.t;
        }
      }
      const full = runs.slice(1); // potongan pertama mungkin terpotong
      const dur = (v: number) => median(full.filter((r) => r.v === v).map((r) => r.ms));
      const near = (ms: number, want: number) => Math.abs(ms - want) <= want * 0.1;
      t.check('merah', near(dur(1), 5000), `Merah terukur ${fmt(dur(1))}.`, `merah ${fmt(dur(1))}`);
      t.check('hijau', near(dur(2), 4000), `Hijau terukur ${fmt(dur(2))}.`, `hijau ${fmt(dur(2))}`);
      t.check('kuning', near(dur(4), 1000), `Kuning terukur ${fmt(dur(4))}.`, `kuning ${fmt(dur(4))}`);
      const seq = full.filter((r) => r.v === 1 || r.v === 2 || r.v === 4).map((r) => ({ 1: 'M', 2: 'H', 4: 'K' } as Record<number, string>)[r.v]).join('');
      t.check('urutan', seq.length >= 3 && /^(MHK)+M?H?K?$|^(HKM)+H?K?M?$|^(KMH)+K?M?H?$/.test(seq), `Urutan terbaca ${seq || '—'} — seharusnya M→H→K berulang.`, 'urutan benar');
    },
  },
  // ───────────────────────── T4 ─────────────────────────
  {
    id: 'peredup-terbalik',
    no: 'T4',
    level: 'Pemula',
    minutes: 6,
    title: 'Peredup terbalik',
    tagline: 'Putar kenop ke kanan untuk meredupkan LED — kebalikan dari biasanya.',
    brief:
      'Kenop di A0 mengatur kecerahan LED di pin 9 (PWM), tetapi terbalik: kenop di posisi minimum → LED paling terang, kenop maksimum → LED padam, dan di tengah LED setengah terang.',
    mission: 'peredup',
    starterCode: `// Tantangan T4 — Peredup terbalik
const int KENOP = A0;
const int LED = 9;

void setup() {
  pinMode(LED, OUTPUT);
}

void loop() {
  // baca kenop, lalu atur kecerahan LED secara terbalik
}
`,
    solution: `const int KENOP = A0;
const int LED = 9;
void setup() { pinMode(LED, OUTPUT); }
void loop() {
  int nilai = analogRead(KENOP);
  analogWrite(LED, map(nilai, 0, 1023, 255, 0));
  delay(10);
}
`,
    criteria: [
      { id: 'min', label: 'Kenop minimum → LED terang penuh', points: 1, hint: 'Saat analogRead = 0, tulis analogWrite(LED, 255).' },
      { id: 'max', label: 'Kenop maksimum → LED padam', points: 1, hint: 'Saat analogRead = 1023, tulis analogWrite(LED, 0).' },
      { id: 'tengah', label: 'Kecerahan sebanding posisi kenop', points: 2, hint: 'Pakai PWM (analogWrite) dan map(nilai, 0, 1023, 255, 0), bukan digitalWrite.' },
      { id: 'halus', label: 'Makin diputar makin redup', points: 1, hint: 'Kecerahan harus turun terus seiring kenop diputar.' },
    ],
    grade(t) {
      const level = (v: number) => {
        t.set('kenop', 'value', v);
        t.run(150);
        return median(t.sample(100, (x) => x.led('led1'), 5).map((x) => x.v));
      };
      t.run(100);
      const pts = [0, 0.25, 0.5, 0.75, 1].map(level);
      t.check('min', pts[0] > 0.9, `Kecerahan di kenop minimum ${Math.round(pts[0] * 100)}%.`, `${Math.round(pts[0] * 100)}%`);
      t.check('max', pts[4] < 0.1, `Kecerahan di kenop maksimum ${Math.round(pts[4] * 100)}%.`, `${Math.round(pts[4] * 100)}%`);
      // kenop 25/50/75% → kecerahan ±75/50/25% (PWM bertingkat, bukan nyala-mati)
      const prop = [0.75, 0.5, 0.25].every((want, i) => Math.abs(pts[i + 1] - want) <= 0.15);
      t.check(
        'tengah',
        prop,
        `Kecerahan di kenop 25/50/75%: ${pts.slice(1, 4).map((v) => Math.round(v * 100) + '%').join(', ')} — seharusnya ±75%, 50%, 25%.`,
        pts.slice(1, 4).map((v) => Math.round(v * 100) + '%').join(' / '),
      );
      const mono = pts.every((v, i) => i === 0 || v <= pts[i - 1] + 0.02) && pts[0] - pts[4] > 0.5;
      t.check('halus', mono, `Kecerahan per posisi: ${pts.map((v) => Math.round(v * 100) + '%').join(' → ')}.`, 'turun bertahap');
    },
  },
  // ───────────────────────── T5 ─────────────────────────
  {
    id: 'parkir-3-zona',
    no: 'T5',
    level: 'Menengah',
    minutes: 10,
    title: 'Sensor parkir 3 zona',
    tagline: 'Diam saat aman, bip makin cepat saat mendekat, bunyi terus saat hampir menabrak.',
    brief:
      'Pakai HC-SR04 dan buzzer: jarak > 50 cm buzzer diam; 10–50 cm buzzer berbunyi putus-putus dan makin cepat saat makin dekat; < 10 cm buzzer berbunyi terus tanpa jeda.',
    mission: 'sensor-parkir',
    starterCode: `// Tantangan T5 — Sensor parkir 3 zona
const int TRIG = 9;
const int ECHO = 10;
const int BUZZER = 8;

${UKUR_JARAK}

void setup() {
  pinMode(TRIG, OUTPUT);
  pinMode(ECHO, INPUT);
  pinMode(BUZZER, OUTPUT);
}

void loop() {
  long cm = ukurJarak();
  // aman (> 50), waspada (10–50), bahaya (< 10)
}
`,
    solution: `const int TRIG = 9;
const int ECHO = 10;
const int BUZZER = 8;
${UKUR_JARAK}
void setup() {
  pinMode(TRIG, OUTPUT);
  pinMode(ECHO, INPUT);
  pinMode(BUZZER, OUTPUT);
}
void loop() {
  long cm = ukurJarak();
  if (cm < 10) {
    tone(BUZZER, 2000);
    delay(60);
  } else if (cm <= 50) {
    tone(BUZZER, 2000);
    delay(80);
    noTone(BUZZER);
    delay(map(cm, 10, 50, 80, 500));
  } else {
    noTone(BUZZER);
    delay(60);
  }
}
`,
    criteria: [
      { id: 'aman', label: '> 50 cm: buzzer diam', points: 1, hint: 'Panggil noTone(BUZZER) saat jarak lebih dari 50 cm.' },
      { id: 'waspada', label: '10–50 cm: bunyi putus-putus', points: 2, hint: 'Bunyikan sebentar, noTone, lalu beri jeda — ulangi.' },
      { id: 'cepat', label: 'Makin dekat makin cepat', points: 2, hint: 'Hitung jeda dari jarak, mis. map(cm, 10, 50, 80, 500).' },
      { id: 'bahaya', label: '< 10 cm: bunyi terus', points: 1, hint: 'Saat sangat dekat panggil tone() tanpa noTone().' },
    ],
    grade(t) {
      const zone = (cm: number, ms: number) => {
        t.set('sonar', 'distance', cm);
        t.run(400);
        return t.sample(ms, (x) => (x.tone('buzzer') > 0 ? 1 : 0), 5);
      };
      const far = zone(80, 1500);
      t.check('aman', onFraction(far) < 0.02, `Buzzer berbunyi ${Math.round(onFraction(far) * 100)}% waktu di jarak 80 cm.`, 'diam');
      const mid = zone(45, 3000);
      const beeps45 = highs(mid).length;
      t.check('waspada', beeps45 >= 2 && onFraction(mid) < 0.9, `Di 45 cm terukur ${beeps45} bip dalam 3 detik.`, `${beeps45} bip/3 s di 45 cm`);
      const near = zone(20, 3000);
      const beeps20 = highs(near).length;
      t.check('cepat', beeps20 > beeps45 * 1.3 && beeps45 >= 2, `Di 20 cm ${beeps20} bip vs ${beeps45} bip di 45 cm — belum makin cepat.`, `${beeps20} bip di 20 cm`);
      const crash = zone(6, 1500);
      t.check('bahaya', onFraction(crash) > 0.95, `Di 6 cm buzzer hanya berbunyi ${Math.round(onFraction(crash) * 100)}% waktu.`, 'bunyi terus');
    },
  },
  // ───────────────────────── T6 ─────────────────────────
  {
    id: 'termometer-alarm',
    no: 'T6',
    level: 'Menengah',
    minutes: 8,
    title: 'Termometer dengan peringatan panas',
    tagline: 'Tampilkan suhu satu desimal di LCD dan tulis PANAS! saat lebih dari 35 °C.',
    brief:
      'Baris 1 LCD menampilkan suhu DHT11 dengan satu angka desimal (mis. "Suhu: 28.0 C") dan diperbarui tiap ±1 detik. Baris 2 menampilkan "PANAS!" bila suhu > 35 °C, dan "Normal" selain itu.',
    mission: 'termometer-lcd',
    starterCode: `// Tantangan T6 — Termometer dengan peringatan panas
#include <DHT.h>
#include <LiquidCrystal_I2C.h>

DHT dht(2, DHT11);
LiquidCrystal_I2C lcd(0x27, 16, 2);

void setup() {
  dht.begin();
  lcd.init();
  lcd.backlight();
}

void loop() {
  // baca suhu, tampilkan di baris 1, status di baris 2
}
`,
    solution: `#include <DHT.h>
#include <LiquidCrystal_I2C.h>
DHT dht(2, DHT11);
LiquidCrystal_I2C lcd(0x27, 16, 2);
void setup() {
  dht.begin();
  lcd.init();
  lcd.backlight();
}
void loop() {
  float suhu = dht.readTemperature();
  lcd.clear();
  lcd.print("Suhu: ");
  lcd.print(suhu, 1);
  lcd.print(" C");
  lcd.setCursor(0, 1);
  lcd.print(suhu > 35 ? "PANAS!" : "Normal");
  delay(1000);
}
`,
    criteria: [
      { id: 'suhu', label: 'Baris 1 menampilkan suhu (1 desimal)', points: 2, hint: 'lcd.print(suhu, 1) mencetak satu angka di belakang koma.' },
      { id: 'ikut', label: 'Suhu diperbarui saat berubah', points: 1, hint: 'Baca dht.readTemperature() ulang di setiap loop().' },
      { id: 'panas', label: '> 35 °C: baris 2 "PANAS!"', points: 2, hint: 'Gunakan if (suhu > 35) lalu cetak PANAS! di baris kedua (setCursor(0, 1)).' },
      { id: 'normal', label: 'Kembali "Normal" saat dingin', points: 1, hint: 'Hapus layar (lcd.clear()) atau timpa teks agar PANAS! tidak tertinggal.' },
    ],
    grade(t) {
      const read = () => {
        const m = /(-?\d+\.\d)/.exec(t.lcd()[0]);
        return m ? Number(m[1]) : NaN;
      };
      t.set('dht', 'temp', 28);
      t.run(2500);
      const v1 = read();
      t.check('suhu', Math.abs(v1 - 28) <= 0.6, `Baris 1 terbaca "${t.lcd()[0].trim()}" — harus memuat 28.x.`, `"${t.lcd()[0].trim()}"`);
      t.set('dht', 'temp', 31.5);
      t.run(2500);
      const v2 = read();
      t.check('ikut', Math.abs(v2 - 31.5) <= 0.6, `Setelah suhu 31.5 °C, LCD masih "${t.lcd()[0].trim()}".`, `"${t.lcd()[0].trim()}"`);
      t.set('dht', 'temp', 38);
      t.run(2500);
      t.check('panas', /PANAS/i.test(t.lcd()[1]), `Pada 38 °C baris 2 berisi "${t.lcd()[1].trim()}".`, 'PANAS! tampil');
      t.set('dht', 'temp', 25);
      t.run(2500);
      t.check('normal', /normal/i.test(t.lcd()[1]) && !/PANAS/i.test(t.lcd()[1]), `Pada 25 °C baris 2 berisi "${t.lcd()[1].trim()}".`, 'Normal tampil');
    },
  },
  // ───────────────────────── T7 ─────────────────────────
  {
    id: 'hitung-tombol',
    no: 'T7',
    level: 'Menengah',
    minutes: 8,
    title: 'Penghitung tekanan tombol',
    tagline: 'Hitung tiap tekanan sekali saja, cetak jumlahnya, dan ubah LED setiap tekan.',
    brief:
      'Setiap kali tombol ditekan, tambah 1 ke penghitung dan cetak "Jumlah: N" ke Serial. Menahan tombol hanya dihitung satu kali. LED di pin 13 berganti keadaan (nyala ↔ mati) setiap tekanan.',
    mission: 'tombol-led',
    starterCode: `// Tantangan T7 — Penghitung tekanan tombol
const int TOMBOL = 2;
const int LED = 13;

void setup() {
  Serial.begin(9600);
  pinMode(TOMBOL, INPUT);
  pinMode(LED, OUTPUT);
}

void loop() {
  // deteksi saat tombol BARU ditekan (LOW -> HIGH)
}
`,
    solution: `const int TOMBOL = 2;
const int LED = 13;
int jumlah = 0;
bool sebelumnya = false;
bool ledNyala = false;
void setup() {
  Serial.begin(9600);
  pinMode(TOMBOL, INPUT);
  pinMode(LED, OUTPUT);
}
void loop() {
  bool sekarang = digitalRead(TOMBOL) == HIGH;
  if (sekarang && !sebelumnya) {
    jumlah++;
    ledNyala = !ledNyala;
    digitalWrite(LED, ledNyala ? HIGH : LOW);
    Serial.print("Jumlah: ");
    Serial.println(jumlah);
  }
  sebelumnya = sekarang;
  delay(10);
}
`,
    criteria: [
      { id: 'hitung', label: '5 tekanan → "Jumlah: 5"', points: 2, hint: 'Tambah jumlah++ lalu Serial.print("Jumlah: ") dan Serial.println(jumlah).' },
      { id: 'sekali', label: 'Ditahan lama tetap dihitung sekali', points: 2, hint: 'Simpan keadaan tombol sebelumnya dan hitung hanya saat berubah dari tidak ditekan ke ditekan.' },
      { id: 'led', label: 'LED berganti tiap tekanan', points: 1, hint: 'Simpan bool ledNyala dan balik nilainya: ledNyala = !ledNyala.' },
    ],
    grade(t) {
      const press = (holdMs = 150) => {
        t.set('tombol', 'pressed', true);
        t.run(holdMs);
        t.set('tombol', 'pressed', false);
        t.run(150);
      };
      t.run(300);
      const ledStates: boolean[] = [];
      for (let i = 0; i < 5; i++) {
        press();
        ledStates.push(t.led('led1') > 0.5);
      }
      const n5 = lastNumber(t.serial(), /Jumlah:\s*(\d+)/);
      t.check('hitung', n5 === 5, `Setelah 5 tekanan Serial menulis ${Number.isNaN(n5) ? 'tidak ada "Jumlah: N"' : `"Jumlah: ${n5}"`}.`, '"Jumlah: 5"');
      press(1500);
      const n6 = lastNumber(t.serial(), /Jumlah:\s*(\d+)/);
      t.check('sekali', n5 === 5 && n6 === 6, `Menahan tombol 1,5 detik menaikkan jumlah ke ${Number.isNaN(n6) ? '—' : n6} (seharusnya 6).`, 'ditahan = 1 hitungan');
      const alternating = ledStates.every((v, i) => v === (i % 2 === 0));
      t.check('led', alternating, `Keadaan LED tiap tekanan: ${ledStates.map((v) => (v ? 'nyala' : 'mati')).join(', ')}.`, 'bergantian');
    },
  },
  // ───────────────────────── T8 ─────────────────────────
  {
    id: 'servo-sapu',
    no: 'T8',
    level: 'Menengah',
    minutes: 6,
    title: 'Servo penyapu otomatis',
    tagline: 'Gerakkan servo bolak-balik 0° ↔ 180° dengan halus, tanpa kenop.',
    brief:
      'Servo di pin 9 menyapu terus-menerus dari 0° ke 180° lalu kembali ke 0°. Satu siklus penuh (pergi-pulang) berlangsung 2–4 detik. Kenop diabaikan.',
    mission: 'servo-kenop',
    starterCode: `// Tantangan T8 — Servo penyapu otomatis
#include <Servo.h>

Servo lengan;

void setup() {
  lengan.attach(9);
}

void loop() {
  // sapu 0 -> 180 -> 0
}
`,
    solution: `#include <Servo.h>
Servo lengan;
void setup() { lengan.attach(9); }
void loop() {
  for (int a = 0; a <= 180; a++) { lengan.write(a); delay(8); }
  for (int a = 180; a >= 0; a--) { lengan.write(a); delay(8); }
}
`,
    criteria: [
      { id: 'jangkau', label: 'Mencapai 0° dan 180°', points: 2, hint: 'Pastikan perulangan sampai a <= 180 dan turun sampai a >= 0.' },
      { id: 'bolak', label: 'Bolak-balik terus-menerus', points: 1, hint: 'Buat dua perulangan for: naik lalu turun, di dalam loop().' },
      { id: 'periode', label: 'Satu siklus 2–4 detik', points: 2, hint: 'Atur delay di tiap derajat: 181 langkah × 2 arah × 8 ms ≈ 2,9 detik.' },
    ],
    grade(t) {
      t.run(500);
      const s = t.sample(9000, (x) => Number(x.out('servo').angle ?? 90), 10);
      const vals = s.map((x) => x.v);
      const lo = Math.min(...vals);
      const hi = Math.max(...vals);
      t.check('jangkau', lo <= 10 && hi >= 170, `Rentang gerak ${Math.round(lo)}°–${Math.round(hi)}°.`, `${Math.round(lo)}°–${Math.round(hi)}°`);
      // titik balik: arah gerak berubah setelah bergerak cukup jauh
      const turns: number[] = [];
      let dir = 0;
      let ext = vals[0];
      for (const x of s) {
        if (dir >= 0 && x.v < ext - 20) { if (dir > 0) turns.push(x.t); dir = -1; ext = x.v; }
        else if (dir <= 0 && x.v > ext + 20) { if (dir < 0) turns.push(x.t); dir = 1; ext = x.v; }
        else if ((dir > 0 && x.v > ext) || (dir < 0 && x.v < ext)) ext = x.v;
      }
      t.check('bolak', turns.length >= 2, `Servo berbalik arah ${turns.length} kali dalam 9 detik.`, `${turns.length} kali berbalik`);
      const gaps = turns.slice(1).map((v, i) => v - turns[i]);
      const cycle = median(gaps) * 2;
      t.check('periode', cycle >= 2000 && cycle <= 4000, `Satu siklus terukur ${fmt(cycle)}.`, `siklus ${fmt(cycle)}`);
    },
  },
  // ───────────────────────── T9 ─────────────────────────
  {
    id: 'iot-kirim-suhu',
    no: 'T9',
    level: 'Lanjut',
    minutes: 12,
    title: 'Kirim data cuaca ke server',
    tagline: 'ESP32 tersambung WiFi dan mengirim JSON suhu & kelembapan tiap 5 detik.',
    brief:
      'Sambungkan ESP32 ke WiFi "LabRobotika-WiFi" (sandi "iot-2026"), lalu setiap 5 detik kirim HTTP POST berisi JSON {"suhu": <°C>, "kelembapan": <%>} ke https://iot.labrobotika.id/api/cuaca. Jangan memblokir loop dengan delay panjang — pakai millis().',
    mission: 'stasiun-cuaca-esp32',
    starterCode: `// Tantangan T9 — Kirim data cuaca ke server
#include <WiFi.h>
#include <HTTPClient.h>
#include <DHT.h>

DHT dht(4, DHT11);

void setup() {
  Serial.begin(115200);
  dht.begin();
  // sambungkan WiFi di sini
}

void loop() {
  // setiap 5 detik: baca DHT, susun JSON, kirim POST
}
`,
    solution: `#include <WiFi.h>
#include <HTTPClient.h>
#include <DHT.h>
DHT dht(4, DHT11);
unsigned long terakhir = 0;
void setup() {
  Serial.begin(115200);
  dht.begin();
  WiFi.begin("LabRobotika-WiFi", "iot-2026");
  while (WiFi.status() != WL_CONNECTED) delay(200);
}
void loop() {
  if (millis() - terakhir >= 5000) {
    terakhir = millis();
    float suhu = dht.readTemperature();
    float lembap = dht.readHumidity();
    String json = "{\\"suhu\\":" + String(suhu, 1) + ",\\"kelembapan\\":" + String(lembap, 0) + "}";
    HTTPClient http;
    http.begin("https://iot.labrobotika.id/api/cuaca");
    http.addHeader("Content-Type", "application/json");
    int kode = http.POST(json);
    Serial.println(kode);
    http.end();
  }
}
`,
    criteria: [
      { id: 'wifi', label: 'Tersambung ke WiFi', points: 1, hint: 'WiFi.begin(SSID, sandi) lalu tunggu sampai WiFi.status() == WL_CONNECTED.' },
      { id: 'kirim', label: 'Mengirim data berulang', points: 1, hint: 'Panggil http.POST(json) di loop(), bukan hanya sekali di setup().' },
      { id: 'interval', label: 'Interval 5 detik (±10%)', points: 2, hint: 'Pakai if (millis() - terakhir >= 5000) agar tepat dan tidak memblokir.' },
      { id: 'json', label: 'JSON berisi suhu & kelembapan yang benar', points: 2, hint: 'Susun teks {"suhu":29.0,"kelembapan":68} — kutip ganda ditulis \\" di C++.' },
      { id: 'ikut', label: 'Nilai terbaru yang dikirim', points: 1, hint: 'Baca DHT ulang tepat sebelum mengirim.' },
    ],
    grade(t) {
      t.set('dht', 'temp', 29);
      t.set('dht', 'hum', 68);
      const tx: { t: number; payload: string }[] = [];
      let last = t.wifi().txCount;
      const watch = (ms: number) =>
        t.sample(ms, (x) => {
          const w = x.wifi();
          if (w.txCount !== last) {
            last = w.txCount;
            tx.push({ t: x.timeMs, payload: w.lastPayload });
          }
          return w.status;
        }, 20);
      const st = watch(17000);
      t.check('wifi', st.some((x) => x.v === 3), 'ESP32 tidak pernah tersambung ke WiFi.', 'tersambung');
      t.check('kirim', tx.length >= 3, `Hanya ${tx.length} pengiriman dalam 17 detik.`, `${tx.length} kiriman`);
      const gaps = tx.slice(1).map((x, i) => x.t - tx[i].t);
      const gap = median(gaps);
      t.check('interval', gaps.length >= 2 && Math.abs(gap - 5000) <= 500, `Jarak antar-kiriman ${fmt(gap)}.`, `tiap ${fmt(gap)}`);
      const parse = (p: string) => {
        try {
          const o = JSON.parse(p);
          return o && typeof o === 'object' ? o : null;
        } catch {
          return null;
        }
      };
      const lastObj = tx.length ? parse(tx[tx.length - 1].payload) : null;
      const okJson = !!lastObj && Math.abs(Number(lastObj.suhu) - 29) <= 1 && Math.abs(Number(lastObj.kelembapan) - 68) <= 3;
      t.check('json', okJson, `Isi kiriman terakhir: ${tx.length ? tx[tx.length - 1].payload.slice(0, 60) : '—'}.`, tx.length ? tx[tx.length - 1].payload : '');
      t.set('dht', 'temp', 33);
      const before = tx.length;
      watch(7000);
      const after = tx.slice(before).map((x) => parse(x.payload));
      const okNew = after.some((o) => o && Math.abs(Number(o.suhu) - 33) <= 1);
      t.check('ikut', okNew, 'Setelah suhu berubah ke 33 °C, kiriman berikutnya tidak memuat suhu baru.', 'suhu baru terkirim');
    },
  },
  // ───────────────────────── T10 ─────────────────────────
  {
    id: 'sensor-tidur-nyenyak',
    no: 'T10',
    level: 'Lanjut',
    minutes: 12,
    title: 'Sensor hemat baterai',
    tagline: 'Bangun tiap 5 detik, catat suhu & nomor boot, lalu deep sleep lagi — tombol bisa membangunkan lebih cepat.',
    brief:
      'Setiap kali ESP32 bangun: tambah penghitung boot yang bertahan saat tidur (RTC_DATA_ATTR), baca suhu DHT11 di GPIO4, cetak "Boot ke-N: suhu X C" ke Serial, lalu deep sleep 5 detik. Tombol di GPIO33 (HIGH saat ditekan) harus bisa membangunkan ESP32 lebih cepat. Jangan memakai delay() untuk menunggu — ESP32 harus benar-benar tidur.',
    mission: 'sensor-hemat-baterai',
    starterCode: `// Tantangan T10 — Sensor hemat baterai
#include <DHT.h>

DHT dht(4, DHT11);

void setup() {
  Serial.begin(115200);
  dht.begin();
  // 1. tambah penghitung boot (harus selamat saat deep sleep)
  // 2. baca suhu, cetak "Boot ke-N: suhu X C"
  // 3. atur sumber bangun (timer 5 detik + tombol GPIO33), lalu tidur
}

void loop() {
  // setelah deep sleep ESP32 mulai lagi dari setup()
}
`,
    solution: `#include <DHT.h>
#define DETIK_TIDUR 5
DHT dht(4, DHT11);
RTC_DATA_ATTR int bootKe = 0;
void setup() {
  Serial.begin(115200);
  dht.begin();
  bootKe++;
  float suhu = dht.readTemperature();
  Serial.print("Boot ke-");
  Serial.print(bootKe);
  Serial.print(": suhu ");
  Serial.print(suhu, 1);
  Serial.println(" C");
  esp_sleep_enable_timer_wakeup(DETIK_TIDUR * 1000000ULL);
  esp_sleep_enable_ext0_wakeup(GPIO_NUM_33, 1);
  esp_deep_sleep_start();
}
void loop() {}
`,
    criteria: [
      { id: 'tidur', label: 'Benar-benar deep sleep (bukan delay)', points: 2, hint: 'Akhiri setup() dengan esp_deep_sleep_start(); delay() tetap memakan baterai penuh.' },
      { id: 'interval', label: 'Tidur 5 detik (±10%)', points: 2, hint: 'Timer bangun dalam mikrodetik: esp_sleep_enable_timer_wakeup(5 * 1000000ULL).' },
      { id: 'hitung', label: 'Nomor boot bertambah 1, 2, 3, …', points: 2, hint: 'Variabel biasa terhapus saat deep sleep — tulis RTC_DATA_ATTR int bootKe = 0; lalu bootKe++ di setup().' },
      { id: 'suhu', label: 'Suhu terbaru tercetak tiap bangun', points: 1, hint: 'Baca dht.readTemperature() setiap bangun dan cetak "Boot ke-N: suhu X C".' },
      { id: 'tombol', label: 'Tombol GPIO33 bisa membangunkan', points: 2, hint: 'Sebelum tidur panggil esp_sleep_enable_ext0_wakeup(GPIO_NUM_33, 1) — 1 karena tombol bernilai HIGH saat ditekan.' },
    ],
    grade(t) {
      // tiap masa tidur dicatat sekali: lama tidur terjadwal & sumber bangun ext0 yang aktif
      const naps: { ms: number; ext0: { pin: number; level: number } | null }[] = [];
      let lastBoots = t.esp32().boots;
      let napOpen = false;
      const tidur = (x: Tester) => {
        const e = x.esp32();
        if (e.boots !== lastBoots) napOpen = false;
        lastBoots = e.boots;
        if (e.sleeping && !napOpen) {
          naps.push({ ms: e.napMs, ext0: e.ext0 });
          napOpen = true;
        }
        return e.sleeping ? 1 : 0;
      };
      t.set('tombol', 'pressed', false);
      t.set('dht', 'temp', 27);
      t.set('dht', 'hum', 70);
      const s1 = t.sample(12000, tidur, 10);
      const cut = t.serial().length;
      t.set('dht', 'temp', 31);
      const s2 = t.sample(10000, tidur, 10);
      const s = [...s1, ...s2];
      const boots = t.esp32().boots;

      const asleep = onFraction(s);
      t.check(
        'tidur',
        naps.length >= 2 && boots >= 3 && asleep >= 0.7,
        naps.length ? `ESP32 tidur ${Math.round(asleep * 100)}% waktu dan menyala ${boots} kali dalam 22 detik.` : 'ESP32 tidak pernah masuk deep sleep dalam 22 detik.',
        `tidur ${Math.round(asleep * 100)}% waktu, ${boots} kali bangun`,
      );
      const nap = median(naps.map((n) => n.ms));
      t.check(
        'interval',
        naps.length >= 1 && Math.abs(nap - 5000) <= 500,
        !naps.length ? 'ESP32 tidak pernah tidur.' : Number.isFinite(nap) ? `Lama tidur ${fmt(nap)} — seharusnya 5000 ms.` : 'ESP32 tidur tanpa timer bangun.',
        `tidur ${fmt(nap)}`,
      );

      const rows = (text: string) =>
        text
          .split('\n')
          .map((l) => ({ boot: /boot\D{0,6}?(\d+)/i.exec(l), suhu: /suhu\D{0,4}?(-?\d+(?:\.\d+)?)/i.exec(l) }))
          .filter((r) => r.boot)
          .map((r) => ({ boot: Number(r.boot![1]), suhu: r.suhu ? Number(r.suhu[1]) : NaN }));
      const all = rows(t.serial());
      const nums = all.map((r) => r.boot);
      const naik = nums.length >= 3 && nums[0] === 1 && nums.every((n, i) => i === 0 || n === nums[i - 1] + 1);
      t.check('hitung', naik, nums.length ? `Nomor boot tercetak: ${nums.slice(0, 8).join(', ')}.` : 'Serial tidak mencetak "Boot ke-N".', `boot ${nums.join(', ')}`);

      const before = rows(t.serial().slice(0, cut));
      const after = rows(t.serial().slice(cut));
      const okSuhu = before.some((r) => Math.abs(r.suhu - 27) <= 0.6) && after.some((r) => Math.abs(r.suhu - 31) <= 0.6);
      const lastSuhu = (after.length ? after : before).slice(-1)[0]?.suhu;
      t.check('suhu', okSuhu, `Setelah suhu diubah ke 31 °C, suhu tercetak ${Number.isFinite(lastSuhu) ? lastSuhu : '—'}.`, '27 → 31 °C');

      // tombol: setiap kali tidur, GPIO33 = HIGH harus terpasang sebagai sumber bangun ext0
      // (diperiksa dari sumber bangun yang aktif — menekan tombol sungguhan saat sketsa langsung
      // tidur lagi belum aman di simulator)
      const armed = naps.filter((n) => n.ext0?.pin === 33 && n.ext0.level === 1).length;
      const wrong = naps.find((n) => n.ext0 && !(n.ext0.pin === 33 && n.ext0.level === 1))?.ext0;
      t.check(
        'tombol',
        naps.length >= 1 && armed === naps.length,
        !naps.length
          ? 'ESP32 tidak pernah tidur, jadi tombol tidak bisa membangunkannya.'
          : wrong
            ? `Sumber bangun ext0 di GPIO${wrong.pin} level ${wrong.level ? 'HIGH' : 'LOW'} — seharusnya GPIO33 level HIGH (1).`
            : `Tombol GPIO33 hanya disiapkan membangunkan pada ${armed} dari ${naps.length} kali tidur.`,
        'GPIO33 HIGH membangunkan',
      );
    },
  },
  // ───────────────────────── T11 ─────────────────────────
  {
    id: 'lampu-sentuh-pintar',
    no: 'T11',
    level: 'Menengah',
    minutes: 12,
    title: 'Lampu sentuh pintar',
    tagline: 'Sentuh pelat untuk mengganti terang lampu 4 tingkat — dan lampu tetap ingat setelah listrik padam.',
    brief:
      'Setiap sentuhan pada pelat T0 (GPIO4) mengganti tingkat lampu di GPIO18: mati (0%) → redup (25%) → sedang (50%) → terang (100%) → mati lagi. Pakai PWM ledc 8-bit (duty 0, 64, 128, 255). Sentuhan yang ditahan lama tetap dihitung satu kali, dan lampu tidak boleh berubah sendiri saat tidak disentuh. Simpan tingkat dengan Preferences agar setelah daya dicabut lampu kembali ke tingkat terakhir — tetapi tulis flash hanya saat tingkatnya berubah.',
    mission: 'lampu-sentuh',
    starterCode: `// Tantangan T11 — Lampu sentuh pintar
#include <Preferences.h>

const int LAMPU = 18;
const int AMBANG = 30;   // touchRead(T0): ±70 dilepas, ±12 disentuh

Preferences prefs;
int tingkat = 0;

void setup() {
  Serial.begin(115200);
  ledcAttach(LAMPU, 5000, 8);
  prefs.begin("lampu", false);
  // muat tingkat yang tersimpan, lalu nyalakan lampu
}

void loop() {
  // deteksi sentuhan BARU, ganti tingkat, terapkan, simpan
}
`,
    solution: `#include <Preferences.h>
const int LAMPU = 18;
const int AMBANG = 30;
const int TERANG[] = {0, 64, 128, 255};
Preferences prefs;
int tingkat = 0;
bool tadiDisentuh = false;
void setup() {
  Serial.begin(115200);
  ledcAttach(LAMPU, 5000, 8);
  prefs.begin("lampu", false);
  tingkat = prefs.getInt("tingkat", 0);
  ledcWrite(LAMPU, TERANG[tingkat]);
}
void loop() {
  bool disentuh = touchRead(T0) < AMBANG;
  if (disentuh && !tadiDisentuh) {
    tingkat = (tingkat + 1) % 4;
    ledcWrite(LAMPU, TERANG[tingkat]);
    prefs.putInt("tingkat", tingkat);
  }
  tadiDisentuh = disentuh;
  delay(50);
}
`,
    criteria: [
      { id: 'sentuh', label: 'Tiap sentuhan mengganti tingkat', points: 2, hint: 'Saat disentuh: tingkat = (tingkat + 1) % 4, lalu ledcWrite(LAMPU, TERANG[tingkat]).' },
      { id: 'duty', label: 'Terang 0% / 25% / 50% / 100%', points: 2, hint: 'Dengan resolusi 8-bit (ledcAttach(LAMPU, 5000, 8)) duty-nya 0, 64, 128, 255.' },
      { id: 'tepi', label: 'Disentuh lama tetap satu langkah', points: 1, hint: 'Simpan keadaan sentuhan sebelumnya; ganti tingkat hanya saat berubah dari dilepas ke disentuh.' },
      { id: 'diam', label: 'Tanpa sentuhan lampu tidak berubah', points: 1, hint: 'touchRead() berderau ±3 di sekitar 70 — pilih ambang di tengah, mis. 30, bukan dekat 70.' },
      { id: 'ingat', label: 'Tingkat kembali setelah daya dicabut', points: 2, hint: 'Simpan dengan prefs.putInt("tingkat", tingkat) dan muat di setup() dengan prefs.getInt("tingkat", 0).' },
      { id: 'hemat', label: 'Flash ditulis hanya saat tingkat berubah', points: 1, hint: 'Panggil prefs.putInt() sekali per sentuhan — jangan di setiap langkah peredupan atau di setiap loop().' },
    ],
    grade(t) {
      const terang = (x: Tester) => x.led('lampu');
      const settle = () => {
        t.run(450);
        return median(t.sample(100, terang, 10).map((x) => x.v));
      };
      const sentuh = (ms = 200) => {
        t.set('pad', 'touched', true);
        t.run(ms);
        t.set('pad', 'touched', false);
        return settle();
      };
      const pct = (v: number) => `${Math.round(v * 100)}%`;
      t.set('pad', 'touched', false);
      t.run(300);
      const w0 = t.esp32().nvsWrites;
      const b0 = settle();
      const idle = t.sample(3000, terang, 20).map((x) => x.v);
      const idleWrites = t.esp32().nvsWrites - w0;
      const idleSpread = Math.max(...idle) - Math.min(...idle);

      const seq = [sentuh(), sentuh(), sentuh(), sentuh()];
      const responded = seq.some((v) => Math.abs(v - b0) > 0.03);
      const naik = seq[0] > b0 + 0.03 && seq[1] > seq[0] + 0.03 && seq[2] > seq[1] + 0.03 && seq[3] < 0.05;
      const urut = [b0, ...seq].map(pct).join(' → ');
      t.check('sentuh', naik, responded ? `Terang per sentuhan: ${urut} — seharusnya naik 3 kali lalu mati.` : 'Lampu tidak berubah saat pelat disentuh.', urut);
      const want = [0, 0.25, 0.5, 1, 0];
      const okDuty = [b0, ...seq].every((v, i) => Math.abs(v - want[i]) <= 0.05);
      t.check('duty', okDuty, `Terang terukur ${urut} — seharusnya 0% → 25% → 50% → 100% → 0%.`, urut);
      t.check(
        'diam',
        responded && idleSpread <= 0.05,
        responded ? `Tanpa disentuh, terang lampu berubah-ubah (${pct(Math.min(...idle))}–${pct(Math.max(...idle))}).` : 'Lampu tidak bereaksi terhadap sentuhan.',
        'stabil tanpa sentuhan',
      );

      // tahan 1,5 detik dari tingkat mati: hanya boleh naik satu langkah
      t.set('pad', 'touched', true);
      const held = t.sample(1500, terang, 20).map((x) => x.v);
      t.set('pad', 'touched', false);
      const afterHold = settle();
      const steady = held.every((v, i) => v <= seq[0] + 0.05 && (i === 0 || v >= held[i - 1] - 0.05));
      t.check(
        'tepi',
        responded && seq[0] > 0.03 && steady && Math.abs(afterHold - seq[0]) <= 0.05,
        !responded || seq[0] <= 0.03
          ? 'Lampu tidak naik satu tingkat saat pelat disentuh.'
          : `Ditahan 1,5 detik: terang berakhir di ${pct(afterHold)}${steady ? '' : ' setelah berganti-ganti'} — seharusnya satu langkah (${pct(seq[0])}).`,
        'satu langkah',
      );

      // cabut daya di tingkat sedang, lalu di tingkat terang
      const lvl2 = sentuh();
      t.run(300);
      t.powerCycle();
      const pc2 = settle();
      const lvl3 = sentuh();
      t.run(300);
      t.powerCycle();
      const pc3 = settle();
      const okIngat = lvl2 > 0.03 && Math.abs(pc2 - lvl2) <= 0.05 && Math.abs(pc3 - lvl3) <= 0.05 && Math.abs(lvl3 - lvl2) > 0.03;
      t.check('ingat', okIngat, `Sebelum daya dicabut ${pct(lvl2)} dan ${pct(lvl3)}; setelah dinyalakan lagi ${pct(pc2)} dan ${pct(pc3)}.`, `${pct(pc2)} & ${pct(pc3)} kembali`);

      const changes = 7;
      const writes = t.esp32().nvsWrites - w0;
      t.check(
        'hemat',
        responded && idleWrites === 0 && writes <= changes * 2,
        !responded
          ? 'Lampu tidak bereaksi terhadap sentuhan.'
          : idleWrites
            ? `Flash ditulis ${idleWrites} kali selama 3 detik tanpa sentuhan.`
            : `Flash ditulis ${writes} kali untuk ${changes} pergantian tingkat.`,
        `${writes} kali tulis untuk ${changes} pergantian`,
      );
    },
  },
  // ───────────────────────── T12 ─────────────────────────
  {
    id: 'lampu-teras-ntp',
    no: 'T12',
    level: 'Lanjut',
    minutes: 12,
    title: 'Jadwal lampu teras (NTP)',
    tagline: 'Ambil jam dari internet dan nyalakan lampu teras tepat pukul 18:00 sampai 05:00 WIB.',
    brief:
      'Sambungkan ESP32 ke WiFi "Rumah-WiFi" (sandi "rahasia123"), ambil jam dari server NTP dengan zona waktu WIB (UTC+7), lalu nyalakan lampu teras di GPIO18 dari pukul 18:00:00 sampai sebelum 05:00:00 dan padamkan di luar jam itu. Cek jam minimal tiap detik dan cetak jamnya ("HH:MM:SS") ke Serial. Penilai mengatur jam server mendekati pukul 18:00 dan 05:00.',
    mission: 'saklar-web-esp32',
    starterCode: `// Tantangan T12 — Jadwal lampu teras (NTP)
#include <WiFi.h>
#include <time.h>

const int LAMPU = 18;

void setup() {
  Serial.begin(115200);
  pinMode(LAMPU, OUTPUT);
  WiFi.begin("Rumah-WiFi", "rahasia123");
  while (WiFi.status() != WL_CONNECTED) delay(250);
  // atur jam internet (NTP) dengan zona waktu WIB di sini
}

void loop() {
  // ambil jam dengan getLocalTime(), nyalakan lampu pukul 18:00–05:00
}
`,
    solution: `#include <WiFi.h>
#include <time.h>
const int LAMPU = 18;
const long WIB = 7 * 3600;
void setup() {
  Serial.begin(115200);
  pinMode(LAMPU, OUTPUT);
  WiFi.begin("Rumah-WiFi", "rahasia123");
  while (WiFi.status() != WL_CONNECTED) delay(250);
  configTime(WIB, 0, "pool.ntp.org");
}
void loop() {
  struct tm t;
  if (getLocalTime(&t)) {
    bool malam = t.tm_hour >= 18 || t.tm_hour < 5;
    digitalWrite(LAMPU, malam ? HIGH : LOW);
    Serial.println(&t, "%H:%M:%S");
  }
  delay(1000);
}
`,
    criteria: [
      { id: 'ntp', label: 'Jam diambil dari internet (NTP)', points: 1, hint: 'Setelah WiFi tersambung panggil configTime(7 * 3600, 0, "pool.ntp.org"), lalu getLocalTime(&t) di loop().' },
      { id: 'zona', label: 'Jam WIB tercetak di Serial', points: 1, hint: 'WIB = UTC+7: offset configTime dalam DETIK, yaitu 7 * 3600. Cetak dengan Serial.println(&t, "%H:%M:%S").' },
      { id: 'malam', label: 'Menyala pukul 18:00 (±2 dtk)', points: 2, hint: 'Lampu menyala saat t.tm_hour >= 18 — bukan > 18 — dan tetap padam sebelumnya.' },
      { id: 'pagi', label: 'Padam pukul 05:00 (±2 dtk)', points: 2, hint: 'Lampu masih menyala saat t.tm_hour < 5 dan padam mulai pukul 05:00.' },
      { id: 'tengah', label: 'Tetap menyala lewat tengah malam', points: 1, hint: 'Rentang 18:00–05:00 melewati pukul 00:00: pakai ATAU (||), bukan DAN (&&).' },
      { id: 'siang', label: 'Padam di siang hari', points: 1, hint: 'Di luar 18:00–05:00 tulis digitalWrite(LAMPU, LOW).' },
    ],
    grade(t) {
      t.set('esp32', 'ntpTime', ''); // abaikan jam awal pilihan Inspector: penilai memakai jam server
      const nyala = (x: Tester) => (x.led('teras') > 0.5 ? 1 : 0);
      /** jam WIB sebenarnya (detik sejak tengah malam hari uji) menurut jam server */
      const wibNow = () => t.sim.rt.clock.base + t.sim.peek().clockUs / 1e6 + WIB - HARI_UJI;
      /** nyalakan ulang dengan jam server pada `epoch`, tunggu sinkron NTP, lalu rekam lampu `ms` */
      const fase = (epoch: number, ms: number) => {
        t.setWallClock(epoch);
        t.powerCycle();
        if (t.waitUntil((x) => x.esp32().ntpSynced, 8000, 20) < 0) return null;
        const t0 = t.timeMs;
        const w0 = wibNow();
        const s = t.sample(ms, nyala, 50).map((x) => ({ t: w0 + (x.t - t0) / 1000, v: x.v }));
        return { s, end: wibNow(), serial: t.serial() };
      };
      const from = (s: Sample[], sec: number) => s.filter((x) => x.t >= sec);

      // senja: jam server 17:59:47,5 WIB — setengah detik agar loop() yang memeriksa jam lebih
      // jarang dari tiap 2 detik tidak kebetulan tepat jatuh di 18:00:00
      const senja = fase(jamWib(17, 59, 47.5), 16000);
      t.check('ntp', !!senja, 'Jam tidak pernah tersinkron dari server NTP dalam 8 detik.', 'tersinkron');
      if (!senja) {
        for (const id of ['zona', 'malam', 'pagi', 'tengah', 'siang']) t.fail(id, 'Jam belum diambil dari NTP — lampu tidak bisa dijadwalkan.');
        return;
      }
      const jam = [...senja.serial.matchAll(/(\d{1,2}):(\d{2}):(\d{2})/g)].pop();
      const printed = jam ? Number(jam[1]) * 3600 + Number(jam[2]) * 60 + Number(jam[3]) : NaN;
      const selisih = Math.abs(((((printed - senja.end) % 86400) + 86400 + 43200) % 86400) - 43200);
      t.check('zona', selisih <= 3, jam ? `Serial mencetak ${jam[0]} saat jam WIB ${hms(senja.end)}.` : 'Serial tidak mencetak jam "HH:MM:SS".', `${jam?.[0]} WIB`);
      const H18 = 18 * 3600;
      const firstOn = senja.s.find((x) => x.v === 1)?.t ?? NaN;
      const okMalam = Math.abs(firstOn - H18) <= 2 && from(senja.s, H18 + 2).every((x) => x.v === 1);
      t.check(
        'malam',
        okMalam,
        Number.isNaN(firstOn) ? `Lampu tidak menyala sampai pukul ${hms(senja.end)}.` : `Lampu menyala pukul ${hms(firstOn)} — seharusnya 18:00:00.`,
        `menyala ${hms(firstOn)}`,
      );

      // fajar: jam server 04:59:47,5 WIB
      const fajar = fase(jamWib(4, 59, 47.5), 16000);
      const H5 = 5 * 3600;
      let okPagi = false;
      let pagiMsg = 'Jam tidak tersinkron.';
      if (fajar) {
        const before = fajar.s.filter((x) => x.t >= fajar.s[0].t + 1.5 && x.t < H5 - 2);
        const firstOff = from(fajar.s, H5 - 2).find((x) => x.v === 0)?.t ?? NaN;
        const onBefore = before.length > 0 && before.every((x) => x.v === 1);
        okPagi = onBefore && Math.abs(firstOff - H5) <= 2 && from(fajar.s, H5 + 2).every((x) => x.v === 0);
        pagiMsg = !onBefore
          ? 'Pukul 04:59 lampu sudah padam — seharusnya masih menyala.'
          : Number.isNaN(firstOff)
            ? `Lampu masih menyala pukul ${hms(fajar.end)}.`
            : `Lampu padam pukul ${hms(firstOff)} — seharusnya 05:00:00.`;
      }
      t.check('pagi', okPagi, pagiMsg, 'padam 05:00');

      // lewat tengah malam (00:30) dan siang (12:00); 1,5 detik pertama untuk loop() bereaksi
      const tengah = fase(jamWib(0, 30, 0), 4500);
      const tengahOn = tengah ? onFraction(tengah.s.slice(30)) : 0;
      t.check('tengah', tengahOn > 0.95, `Pukul 00:30 lampu menyala ${Math.round(tengahOn * 100)}% waktu.`, 'menyala 00:30');
      const siang = fase(jamWib(12, 0, 0), 4500);
      const siangOn = siang ? onFraction(siang.s.slice(30)) : 1;
      const pernahNyala = senja.s.some((x) => x.v === 1) || !!fajar?.s.some((x) => x.v === 1) || tengahOn > 0;
      t.check(
        'siang',
        pernahNyala && siangOn < 0.05,
        pernahNyala ? `Pukul 12:00 lampu menyala ${Math.round(siangOn * 100)}% waktu.` : 'Lampu tidak pernah menyala sama sekali.',
        'padam 12:00',
      );
    },
  },
];

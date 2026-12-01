// Model fisika & kimia murni untuk paket sekolah: sensor pH, TDS, detak jantung (PPG), suara, panel surya, RTC.
// Tanpa keadaan global — dipakai circuit.ts (perilaku modul) dan diuji langsung oleh scripts/p5-test.ts.

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);

// ───────────────────────── pH (modul PH-4502C + probe kaca) ─────────────────────────
/** penguatan op-amp modul: 3 × kemiringan Nernst probe */
export const PH_GAIN = 3;
/** tegangan keluaran Po saat pH 7 setelah trimpot offset disetel (V) */
export const PH_V7 = 2.5;

/** kemiringan Nernst probe kaca (V per satuan pH) pada suhu tC: 59,16 mV/pH pada 25 °C */
export const nernst = (tC: number) => 0.000198416 * (tC + 273.15);

/** tegangan Po modul pH untuk larutan ber-pH `pH` pada suhu tC; `offset` = galat trimpot (V) */
export function phToVolt(pH: number, tC = 25, offset = 0): number {
  return PH_V7 + offset + (7 - pH) * PH_GAIN * nernst(tC);
}

/** kebalikan phToVolt dengan konstanta ideal (dipakai test & Inspector) */
export function voltToPh(v: number, tC = 25, offset = 0): number {
  return 7 - (v - PH_V7 - offset) / (PH_GAIN * nernst(tC));
}

/** komposisi larutan dalam mmol + volume (mL) */
export interface Solution {
  /** volume awal (mL) */
  vol: number;
  /** asam kuat bersih (mmol); negatif = basa kuat */
  strong: number;
  /** asam lemah (mmol) dengan pKa */
  weak: number;
  pKa: number;
  /** buffer kedua (mis. fosfat nutrisi), mmol & pKa */
  weak2?: number;
  pKa2?: number;
  /** padatan terlarut (mg) — untuk TDS */
  tdsMg: number;
}

const KW = 1e-14;

/**
 * pH dari neraca muatan: [H+] + [Na+] = [OH−] + [A−] + [A2−] + [Cl−]  (asam kuat bersih = Cl− − Na+).
 * `baseMmol` = NaOH/KOH yang ditambahkan, `addMl` = volume tambahan (titran, nutrisi).
 */
export function solutionPh(s: Solution, baseMmol = 0, addMl = 0, extraStrong = 0, extraWeak2 = 0): number {
  const V = Math.max(1e-6, (s.vol + addMl) / 1000); // L
  const cs = (s.strong + extraStrong - baseMmol) / 1000 / V; // M (asam kuat bersih)
  const ca = s.weak / 1000 / V;
  const ka = 10 ** -s.pKa;
  const ca2 = ((s.weak2 ?? 0) + extraWeak2) / 1000 / V;
  const ka2 = 10 ** -(s.pKa2 ?? 7.2);
  // f(pH) menurun monoton terhadap pH → bagi dua
  const f = (pH: number) => {
    const h = 10 ** -pH;
    return h - KW / h - (ca * ka) / (ka + h) - (ca2 * ka2) / (ka2 + h) - cs;
  };
  let lo = -1;
  let hi = 15;
  for (let i = 0; i < 60; i++) {
    const mid = (lo + hi) / 2;
    if (f(mid) > 0) lo = mid;
    else hi = mid;
  }
  return clamp((lo + hi) / 2, 0, 14);
}

/** buat larutan alami ber-pH `pH` dengan kapasitas buffer `buf` (M asam lemah ber-pKa) */
function natural(pH: number, vol: number, buf: number, pKa: number, tdsPpm: number): Solution {
  const h = 10 ** -pH;
  const ka = 10 ** -pKa;
  // asam kuat bersih yang membuat neraca muatan tepat di pH target
  const cs = h - KW / h - (buf * ka) / (ka + h);
  return { vol, strong: cs * vol, weak: buf * vol, pKa, tdsMg: (tdsPpm * vol) / 1000 };
}

export interface SamplePreset {
  id: string;
  name: string;
  /** keterangan singkat untuk Inspector */
  note: string;
  make: () => Solution;
  /** titrasi: larutan di gelas kimia, titran NaOH 0,1 M */
  titration?: boolean;
}

/** larutan contoh untuk sensor pH & TDS (pH pada 25 °C; TDS mg/L) */
export const SAMPLES: SamplePreset[] = [
  { id: 'jeruk-nipis', name: 'Air jeruk nipis', note: 'asam sitrat — sangat asam', make: () => natural(2.2, 100, 0.12, 3.13, 1800) },
  { id: 'cuka', name: 'Cuka dapur (encer)', note: 'asam asetat ±0,1 M', make: () => ({ vol: 100, strong: 0, weak: 10, pKa: 4.76, tdsMg: 50 }) },
  { id: 'jeruk', name: 'Air jeruk manis', note: 'asam sitrat encer', make: () => natural(3.7, 100, 0.03, 3.13, 1200) },
  { id: 'teh', name: 'Teh manis', note: 'sedikit asam', make: () => natural(5.4, 200, 0.002, 4.5, 900) },
  { id: 'hujan', name: 'Air hujan', note: 'CO₂ udara terlarut', make: () => natural(5.6, 500, 0.00002, 6.35, 12) },
  { id: 'aquades', name: 'Air suling (aquades)', note: 'nyaris tanpa ion', make: () => natural(7.0, 500, 0.000005, 6.35, 2) },
  { id: 'mineral', name: 'Air mineral kemasan', note: 'layak minum', make: () => natural(7.4, 600, 0.0008, 6.35, 95) },
  { id: 'ledeng', name: 'Air ledeng (PDAM)', note: 'kaporit & mineral', make: () => natural(7.3, 1000, 0.0015, 6.35, 180) },
  { id: 'sumur', name: 'Air sumur bor', note: 'mineral tinggi', make: () => natural(6.8, 1000, 0.004, 6.35, 420) },
  { id: 'gambut', name: 'Air rawa gambut', note: 'asam humat, cokelat', make: () => natural(4.6, 1000, 0.0006, 4.5, 60) },
  { id: 'sabun', name: 'Air sabun', note: 'basa lemah', make: () => natural(9.6, 200, 0.004, 10.3, 1100) },
  { id: 'kapur', name: 'Air kapur sirih', note: 'Ca(OH)₂ — sangat basa', make: () => natural(12.3, 100, 0, 7, 1600) },
  { id: 'buffer4', name: 'Larutan buffer pH 4,01', note: 'untuk kalibrasi', make: () => natural(4.01, 50, 0.05, 4.0, 5000) },
  { id: 'buffer686', name: 'Larutan buffer pH 6,86', note: 'untuk kalibrasi', make: () => natural(6.86, 50, 0.05, 6.86, 5000) },
  { id: 'buffer918', name: 'Larutan buffer pH 9,18', note: 'untuk kalibrasi', make: () => natural(9.18, 50, 0.05, 9.2, 5000) },
  {
    id: 'hidroponik', name: 'Bak nutrisi hidroponik 5 L', note: 'air baku sebelum diberi nutrisi AB mix',
    make: () => natural(7.2, 5000, 0.0012, 6.35, 150),
  },
  {
    id: 'titrasi-hcl', name: 'Titrasi: HCl 0,1 M 25 mL', note: 'dititrasi NaOH 0,1 M — titik ekuivalen 25 mL, pH 7',
    make: () => ({ vol: 25, strong: 2.5, weak: 0, pKa: 4.76, tdsMg: 90 }), titration: true,
  },
  {
    id: 'titrasi-cuka', name: 'Titrasi: CH₃COOH 0,1 M 25 mL', note: 'dititrasi NaOH 0,1 M — titik ekuivalen 25 mL, pH ±8,7',
    make: () => ({ vol: 25, strong: 0, weak: 2.5, pKa: 4.76, tdsMg: 150 }), titration: true,
  },
];
export const sampleById = (id: string) => SAMPLES.find((s) => s.id === id) ?? SAMPLES[7];

/** titran NaOH 0,1 M: 0,1 mmol per mL; satu tetes buret = 0,05 mL */
export const TITRANT_M = 0.1;
export const DROP_ML = 0.05;

/** larutan stok nutrisi AB mix: per mL menambah padatan & sedikit asam fosfat (menurunkan pH) */
export const AB_MIX = { mgPerMl: 110, strongPerMl: 0.08, weak2PerMl: 0.06 };
/** larutan pH-up (KOH ±0,5 M) & pH-down (H₃PO₄ encer ±0,5 M asam kuat setara) per mL */
export const PH_UP_MMOL = 0.5;
export const PH_DOWN_MMOL = 0.5;

// ───────────────────────── TDS (DFRobot Gravity SEN0244) ─────────────────────────
/** rumus pabrik: TDS (ppm) dari tegangan terkompensasi suhu */
export function tdsFromVolt(vComp: number): number {
  const v = vComp;
  return (133.42 * v * v * v - 255.86 * v * v + 857.39 * v) * 0.5;
}
/** batas keluaran modul (V) */
export const TDS_VMAX = 2.3;

/**
 * Tegangan pin A modul TDS untuk air ber-TDS `ppm` (setara 25 °C) bersuhu tC.
 * Konduktivitas naik ±2 %/°C, sehingga tegangan mentah lebih tinggi di air hangat — sketsa wajib mengompensasi.
 */
export function tdsToVolt(ppm: number, tC = 25): number {
  const target = Math.max(0, ppm);
  let lo = 0;
  let hi = 3;
  for (let i = 0; i < 50; i++) {
    const mid = (lo + hi) / 2;
    if (tdsFromVolt(mid) < target) lo = mid;
    else hi = mid;
  }
  const vComp = (lo + hi) / 2;
  return clamp(vComp * (1 + 0.02 * (tC - 25)), 0, TDS_VMAX);
}

// ───────────────────────── Sensor detak jantung (Pulse Sensor, PPG) ─────────────────────────
const g = (x: number, mu: number, s: number) => Math.exp(-((x - mu) ** 2) / (2 * s * s));

/** bentuk gelombang PPG satu detak (fase 0..1): puncak sistolik, takik dikrotik, puncak diastolik */
export function ppgShape(phase: number): number {
  const p = phase - Math.floor(phase);
  return g(p, 0.14, 0.055) + 0.34 * g(p, 0.42, 0.075) + 0.05 * g(p, 1.0, 0.1) + 0.05 * g(p, 0, 0.1);
}

/** fraksi VCC di pin S: pusat VCC/2, puncak sistolik ±650/1023 */
export function ppgFrac(phase: number, amp = 1): number {
  return 0.455 + 0.18 * amp * ppgShape(phase);
}

/** BPM saat pemulihan setelah olahraga: turun eksponensial (τ ≈ 60 dtk) menuju denyut istirahat */
export function recoveryBpm(rest: number, peak: number, tSec: number): number {
  return rest + (peak - rest) * Math.exp(-Math.max(0, tSec) / 60);
}

// ───────────────────────── Sensor suara (KY-038 / MAX4466) ─────────────────────────
/** tingkat bunyi acuan kalibrasi: 94 dB SPL (tekanan 1 Pa) menghasilkan 4,8 Vpp di AO (VCC 5 V) */
export const MIC_REF_DB = 94;
/** amplitudo sinyal AO (V puncak, di atas bias VCC/2) untuk tingkat bunyi `db` dB SPL; terpotong di dekat rel */
export function soundAmp(db: number, vcc = 5): number {
  return Math.min(vcc / 2 - 0.02, 2.4 * 10 ** ((db - MIC_REF_DB) / 20) * (vcc / 5));
}
/** kebalikan soundAmp: dB dari amplitudo puncak-ke-puncak (V) */
export function soundDb(p2pVolt: number, vcc = 5): number {
  return MIC_REF_DB + 20 * Math.log10(Math.max(1e-6, p2pVolt / 2 / (2.4 * (vcc / 5))));
}

// ───────────────────────── Panel surya mini 6 V 1 W ─────────────────────────
export const SOLAR = {
  /** jumlah sel seri */
  cells: 12,
  /** arus hubung singkat pada 1000 W/m² (A) */
  isc: 0.19,
  /** faktor idealitas dioda */
  n: 1.3,
  /** arus jenuh per sel (A) → Voc ±7,2 V */
  i0: 3e-9,
  /** luas permukaan sel 110 × 60 mm (m²) */
  area: 0.0066,
  /** pembagi tegangan modul sensor (30 kΩ / 7,5 kΩ) */
  divider: 5,
};
const VT = 0.025852; // kT/q pada 27 °C

/** iradiasi (W/m²) dari cahaya lingkungan 0..1 dan sudut datang sinar (derajat dari tegak lurus panel) */
export function irradiance(light: number, angleDeg: number): number {
  const direct = Math.max(0, Math.cos((clamp(angleDeg, 0, 90) * Math.PI) / 180));
  // 12 % cahaya hambur tetap sampai walau panel tidak menghadap sumber cahaya
  return 1000 * clamp(light, 0, 1) * (0.88 * direct + 0.12);
}

/** titik kerja panel ber-beban resistor `ohm` (V, A) dengan model satu dioda */
export function solarPoint(irr: number, ohm: number): { v: number; i: number; voc: number; isc: number } {
  const isc = (SOLAR.isc * irr) / 1000;
  const nvt = SOLAR.n * VT * SOLAR.cells;
  const cur = (v: number) => isc - SOLAR.i0 * (Math.exp(v / nvt) - 1);
  const voc = isc > 0 ? nvt * Math.log(isc / SOLAR.i0 + 1) : 0;
  if (isc <= 0) return { v: 0, i: 0, voc: 0, isc: 0 };
  if (!(ohm > 0) || ohm > 1e6) return { v: voc, i: 0, voc, isc };
  // cari v sehingga v/R = I(v)
  let lo = 0;
  let hi = voc;
  for (let k = 0; k < 60; k++) {
    const mid = (lo + hi) / 2;
    if (cur(mid) - mid / ohm > 0) lo = mid;
    else hi = mid;
  }
  const v = (lo + hi) / 2;
  return { v, i: v / ohm, voc, isc };
}

// ───────────────────────── RTC DS3231 ─────────────────────────
/** 1 Januari 2000 00:00:00 — isi register DS3231 setelah kehilangan daya total */
export const RTC_RESET_EPOCH = 946684800;

/** "2026-07-17T06:59:50" (waktu lokal tanpa zona) → detik epoch "naif" (diperlakukan sebagai UTC) */
export function parseLocalIso(s: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?$/.exec(String(s ?? '').trim());
  if (!m) return null;
  const t = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +(m[6] ?? 0)) / 1000;
  return Number.isFinite(t) ? t : null;
}

const p2 = (n: number) => String(n).padStart(2, '0');
/** detik epoch naif → "YYYY-MM-DDThh:mm:ss" */
export function fmtLocalIso(epoch: number): string {
  const d = new Date(Math.floor(epoch) * 1000);
  return `${d.getUTCFullYear()}-${p2(d.getUTCMonth() + 1)}-${p2(d.getUTCDate())}T${p2(d.getUTCHours())}:${p2(d.getUTCMinutes())}:${p2(d.getUTCSeconds())}`;
}

export const HARI = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];

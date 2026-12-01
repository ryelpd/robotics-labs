// Penilai otomatis tantangan: jalankan sketsa siswa di sesi headless dengan skenario uji,
// lalu nilai tiap kriteria. Murni TypeScript — bisa dipakai di browser (Web Worker), Node, atau LMS.
import { MISSIONS, type MissionPart } from '../lab/missions';
import type { WireLike } from '../sim/circuit';
import { CHALLENGES, type Challenge } from '../lab/challenges';
import { computeStepsDone, createSimulation, type SimulationSession } from './session';
import type { Sample } from './signal';

export { segments, type Sample } from './signal';

/** apa yang dikumpulkan siswa: rangkaian di meja + kode */
export interface Submission {
  parts: MissionPart[];
  wires: WireLike[];
  code: string;
}

export interface CriterionResult {
  id: string;
  label: string;
  points: number;
  pass: boolean;
  /** penjelasan singkat: angka terukur atau petunjuk perbaikan */
  detail: string;
}

export interface GradeResult {
  challengeId: string;
  score: number;
  max: number;
  /** 0–100 */
  percent: number;
  results: CriterionResult[];
  /** galat kompilasi / rangkaian yang membuat skenario tidak bisa berjalan */
  error: string | null;
  /** catatan tambahan (mis. rangkaian belum lengkap, peringatan simulator) */
  notes: string[];
  /** waktu simulasi yang dijalankan (ms) */
  simulatedMs: number;
}

const median = (xs: number[]) => {
  if (!xs.length) return NaN;
  const a = [...xs].sort((p, q) => p - q);
  const m = a.length >> 1;
  return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
};

/** API yang dipakai skrip penilaian tiap tantangan */
export class Tester {
  readonly results = new Map<string, { pass: boolean; detail: string }>();
  private elapsed = 0;

  constructor(readonly sim: SimulationSession, private readonly deadlineMs: number) {}

  get timeMs(): number {
    return this.elapsed;
  }

  private stepFor(ms: number, stepMs: number, each?: () => void) {
    let left = Math.max(0, ms);
    while (left > 0) {
      if (Date.now() > this.deadlineMs) throw new GradeTimeout();
      const d = Math.min(stepMs, left);
      this.sim.step(d / 1000);
      this.elapsed += d;
      left -= d;
      each?.();
      if (!this.sim.peek().running) throw new SketchStopped(this.lastError());
    }
  }

  private lastError(): string {
    const w = this.sim.snapshot().warnings;
    return [...w].reverse().find((x) => x.startsWith('Baris')) ?? 'simulasi berhenti';
  }

  /** majukan waktu simulasi */
  run(ms: number, stepMs = 10) {
    this.stepFor(ms, stepMs);
  }

  /** ambil sampel nilai keluaran selama `ms` */
  sample(ms: number, read: (t: Tester) => number, stepMs = 2): Sample[] {
    const out: Sample[] = [];
    this.stepFor(ms, stepMs, () => out.push({ t: this.elapsed, v: read(this) }));
    return out;
  }

  /** jalankan sampai kondisi terpenuhi; mengembalikan waktu tunggu (ms) atau -1 bila habis */
  waitUntil(cond: (t: Tester) => boolean, maxMs: number, stepMs = 5): number {
    const t0 = this.elapsed;
    try {
      this.stepFor(maxMs, stepMs, () => {
        if (cond(this)) throw new Found();
      });
    } catch (e) {
      if (e instanceof Found) return this.elapsed - t0;
      throw e;
    }
    return -1;
  }

  set(partId: string, key: string, value: any) {
    this.sim.setPartProp(partId, key, value);
  }

  light(v: number) {
    this.sim.setLight(v);
  }

  out(partId: string): Readonly<Record<string, any>> {
    return this.sim.peek().parts[partId] ?? {};
  }

  /** kecerahan LED 0..1 */
  led(partId: string): number {
    return Number(this.out(partId).b ?? 0);
  }

  /** frekuensi buzzer (Hz) bila berbunyi, 0 bila diam */
  tone(partId: string): number {
    const o = this.out(partId);
    return (o.vol ?? 0) > 0 ? Number(o.hz ?? 0) : 0;
  }

  lcd(): [string, string] {
    const l = this.sim.peek().board.lcd;
    return [l.rows[0] ?? '', l.rows[1] ?? ''];
  }

  serial(): string {
    return this.sim.peek().serial;
  }

  wifi() {
    return this.sim.peek().board.wifi;
  }

  /**
   * keadaan ESP32 Paket 2: deep sleep (lama tidur terjadwal & sumber bangun ext0 selama tidur),
   * jumlah boot, sinkron NTP, dan jumlah tulis flash NVS
   */
  esp32(): {
    sleeping: boolean;
    /** lama tidur terjadwal timer (ms) untuk tidur saat ini; Infinity bila tanpa timer, 0 bila tidak tidur */
    napMs: number;
    ext0: { pin: number; level: number } | null;
    boots: number;
    wakeCause: number;
    ntpSynced: boolean;
    nvsWrites: number;
  } {
    const rt = this.sim.rt;
    const sl = rt.sleep;
    return {
      sleeping: sl.active,
      napMs: sl.active ? (sl.until - sl.sleptAt) / 1000 : 0,
      ext0: sl.ext0 ? { ...sl.ext0 } : null,
      boots: sl.boots,
      wakeCause: sl.cause,
      ntpSynced: rt.clock.synced,
      nvsWrites: rt.nvsVersion,
    };
  }

  /** patok jam dunia (detik epoch UTC) yang dijawab server NTP pada sinkron berikutnya */
  setWallClock(epochSec: number) {
    this.sim.rt.wallClock = () => epochSec;
  }

  /** cabut lalu sambungkan lagi daya papan: sketsa mulai dari awal, flash NVS tetap */
  powerCycle() {
    this.sim.stop();
    const r = this.sim.start();
    if (!r.ok) throw new SketchStopped(r.error ? `Baris ${r.error.line}: ${r.error.msg}` : 'rangkaian bermasalah');
  }

  pass(id: string, detail = '') {
    this.results.set(id, { pass: true, detail });
  }

  fail(id: string, detail: string) {
    this.results.set(id, { pass: false, detail });
  }

  check(id: string, ok: boolean, failDetail: string, passDetail = '') {
    if (ok) this.pass(id, passDetail);
    else this.fail(id, failDetail);
  }

  static median = median;
}

class Found extends Error {}
class GradeTimeout extends Error {}
class SketchStopped extends Error {
  constructor(public why: string) {
    super(why);
  }
}

export function challengeById(id: string): Challenge | undefined {
  return CHALLENGES.find((c) => c.id === id);
}

/** batas waktu nyata penilaian (ms) — melindungi dari sketsa yang sangat berat */
const WALL_LIMIT_MS = 8000;
/** jam dunia baku penilaian (Kamis 1 Jan 2026 00:00:00 UTC) agar hasil NTP selalu sama */
export const GRADE_EPOCH = 1767225600;

export function gradeChallenge(challengeOrId: Challenge | string, sub: Submission): GradeResult {
  const ch = typeof challengeOrId === 'string' ? challengeById(challengeOrId) : challengeOrId;
  if (!ch) throw new Error(`Tantangan tidak dikenal: "${String(challengeOrId)}"`);
  const max = ch.criteria.reduce((a, c) => a + c.points, 0);
  const notes: string[] = [];
  const finish = (results: Map<string, { pass: boolean; detail: string }>, error: string | null, ms: number): GradeResult => {
    const rows: CriterionResult[] = ch.criteria.map((c) => {
      const r = results.get(c.id);
      return {
        id: c.id,
        label: c.label,
        points: c.points,
        pass: !!r?.pass,
        detail: r ? r.detail || (r.pass ? '' : c.hint) : error ? 'tidak bisa diuji' : 'tidak sempat diuji',
      };
    });
    const score = rows.reduce((a, r) => a + (r.pass ? r.points : 0), 0);
    return { challengeId: ch.id, score, max, percent: max ? Math.round((score / max) * 100) : 0, results: rows, error, notes, simulatedMs: ms };
  };

  let sim: SimulationSession;
  try {
    sim = createSimulation({ parts: sub.parts, wires: sub.wires, code: sub.code, seed: 1234, light: 0.8, epoch: GRADE_EPOCH });
  } catch (e) {
    return finish(new Map(), `Rangkaian tidak valid: ${(e as Error).message}`, 0);
  }

  // kelengkapan kabel dibanding misi dasar (hanya catatan; perilaku yang menentukan nilai)
  const baseMission = MISSIONS.find((m) => m.id === ch.mission);
  if (baseMission?.wires.length) {
    const done = computeStepsDone(baseMission, sub.parts.map((p) => ({ id: p.id, type: p.type, props: p.props ?? {} })), sub.wires);
    const n = done.filter(Boolean).length;
    if (n < done.length) notes.push(`Rangkaian belum lengkap: ${n}/${done.length} sambungan misi dasar terpasang.`);
  }

  const r = sim.start();
  if (!r.ok) {
    const err = r.error
      ? `Sketsa gagal dikompilasi — baris ${r.error.line}: ${r.error.msg}`
      : `Rangkaian bermasalah: ${(r.circuitErrors ?? []).join('; ')}`;
    return finish(new Map(), err, 0);
  }
  for (const w of r.warnings) notes.push(w);

  const t = new Tester(sim, Date.now() + WALL_LIMIT_MS);
  let error: string | null = null;
  try {
    ch.grade(t);
  } catch (e) {
    if (e instanceof GradeTimeout) error = 'Penilaian dihentikan: sketsa terlalu berat untuk diuji (melewati batas waktu).';
    else if (e instanceof SketchStopped) error = `Sketsa berhenti saat diuji — ${e.why}`;
    else throw e;
  }
  for (const w of sim.snapshot().warnings) if (!notes.includes(w) && !w.startsWith('Baris')) notes.push(w);
  sim.stop();
  return finish(t.results, error, t.timeMs);
}

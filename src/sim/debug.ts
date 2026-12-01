// Debugger langkah-demi-langkah untuk sketsa: titik henti (breakpoint), langkah, dan jeda.
//
// Cara kerja: saat debugger aktif (ada titik henti / sedang berhenti / sedang melangkah), semua pernyataan
// sketsa dipaksa lewat jalur generator interpreter (bl = true) sehingga Interp.execG() bisa bertanya ke
// debugger di awal tiap pernyataan. Bila harus berhenti, generator menyerah (yield) berulang selama
// `paused` — pengendali frame (Sim.frame / SimulationSession.step) melihat `paused` lalu berhenti memajukan
// jam simulasi tanpa memanggil generator lagi (tidak ada perulangan sibuk). Saat tidak aktif, Interp.dbg
// bernilai null dan AST kembali ke tanda bl aslinya: tidak ada biaya tambahan.
// Panel variabel (pemformatan nilai) ada di debug-view.ts agar tidak masuk bundel utama.
import type { Node } from './parser';
import type { DebugHook, Interp, Program } from './interp';

export type DebugReason = 'breakpoint' | 'step' | 'pause';

export interface DebugStop {
  /** baris sketsa (penomoran program yang sedang berjalan) */
  line: number;
  reason: DebugReason;
  /** fungsi tempat berhenti (null = inisialisasi variabel global) */
  fn: string | null;
  /** nama tugas FreeRTOS ('loopTask' untuk setup()/loop()) */
  task: string;
  taskId: number;
  /** berhenti di dalam ISR / callback interupsi */
  isr: boolean;
  /** jam simulasi saat berhenti (µs) */
  clockUs: number;
  depth: number;
}

type Mode = 'run' | 'step' | 'over' | 'out' | 'pause';

/** kunjungi semua pernyataan program yang bisa menjadi tempat berhenti (tanpa s.init milik for) */
function eachStmt(prog: Program, fn: (s: Node) => void) {
  const walk = (s: Node | undefined) => {
    if (!s) return;
    fn(s);
    switch (s.k) {
      case 'block':
        for (const x of s.body) walk(x);
        break;
      case 'if':
        walk(s.a);
        walk(s.b);
        break;
      case 'while':
      case 'do':
      case 'for':
        walk(s.body);
        break;
      case 'switch':
        for (const c of s.cases) for (const x of c.body) walk(x);
        break;
    }
  };
  for (const s of prog.inits) walk(s);
  for (const f of prog.funcs.values()) for (const s of f.body.body) walk(s);
}

/**
 * Tanda bl asli tiap pernyataan, disimpan di luar node: menambah properti ke node AST mengubah bentuk
 * objeknya dan bisa memperlambat interpreter (inline cache V8) bahkan setelah debugger dimatikan.
 */
const origBl = new WeakMap<Program, Map<Node, boolean>>();

/** paksa (on) / kembalikan jalur generator untuk semua pernyataan program */
function setDebugAst(prog: Program, on: boolean) {
  let orig = origBl.get(prog);
  if (!orig) {
    const m = new Map<Node, boolean>();
    eachStmt(prog, (s) => {
      if (s.k !== 'empty') m.set(s, !!s.bl);
    });
    origBl.set(prog, m);
    orig = m;
  }
  for (const [s, bl] of orig) s.bl = on || bl;
}

/**
 * Pengendali debugger satu papan. Bertahan antar-unggahan (titik henti tetap), dipasang ke Interp baru
 * lewat attach() setiap kali sketsa mulai berjalan.
 */
export class SketchDebugger implements DebugHook {
  paused = false;
  /** keterangan tempat berhenti (null = sedang berjalan) */
  stop: DebugStop | null = null;
  /** naik setiap sketsa baru dipasang (editor mengatur ulang pemetaan baris) */
  runId = 0;
  /** naik setiap keadaan berubah (untuk useSyncExternalStore) */
  version = 0;

  private it: Interp | null = null;
  private mode: Mode = 'run';
  /** titik henti dari pengguna (baris program) */
  private bps = new Set<number>();
  /** titik henti setelah digeser ke baris pernyataan terdekat */
  private eff = new Set<number>();
  /** baris yang memuat awal pernyataan, urut naik */
  private lines: number[] = [];
  private active = false;
  /** posisi saat terakhir berhenti (acuan langkah) */
  private from: { node: Node | null; line: number; depth: number; task: number; irq: number } = {
    node: null, line: 0, depth: 0, task: 0, irq: 0,
  };
  private listeners = new Set<() => void>();

  /** pasang ke interpreter sketsa yang baru dimulai */
  attach(it: Interp) {
    this.it = it;
    this.active = false;
    this.paused = false;
    this.stop = null;
    this.mode = 'run';
    this.from = { node: null, line: 0, depth: 0, task: 0, irq: 0 };
    const lines = new Set<number>();
    eachStmt(it.prog, (s) => {
      if (s.k !== 'block' && s.k !== 'empty') lines.add(s.line);
    });
    this.lines = [...lines].sort((a, b) => a - b);
    this.runId++;
    this.snap();
    this.sync();
    this.emit();
  }

  /** lepas dari interpreter (sketsa berhenti / daya mati) */
  detach() {
    if (!this.it) return;
    if (this.active) setDebugAst(this.it.prog, false);
    this.it.dbg = null;
    this.it = null;
    this.active = false;
    this.paused = false;
    this.stop = null;
    this.mode = 'run';
    this.emit();
  }

  /** interpreter yang sedang dipasang (untuk panel variabel) */
  get interp(): Interp | null {
    return this.it;
  }

  get attached(): boolean {
    return this.it !== null;
  }

  /** debugger sedang memeriksa tiap pernyataan (sketsa berjalan lebih lambat) */
  get isActive(): boolean {
    return this.active;
  }

  get breakpoints(): number[] {
    return [...this.bps].sort((a, b) => a - b);
  }

  /** baris tempat titik henti benar-benar berhenti (sudah digeser ke pernyataan terdekat) */
  get effectiveBreakpoints(): number[] {
    return [...this.eff].sort((a, b) => a - b);
  }

  setBreakpoints(lines: Iterable<number>) {
    const next = new Set<number>();
    for (const l of lines) if (Number.isInteger(l) && l > 0) next.add(l);
    if (next.size === this.bps.size && [...next].every((l) => this.bps.has(l))) return;
    this.bps = next;
    this.snap();
    this.sync();
    this.emit();
  }

  /** Lanjut: jalan terus sampai titik henti berikutnya */
  resume() {
    this.leave('run');
  }
  /** Langkah: ke pernyataan berikutnya, masuk ke fungsi sketsa yang dipanggil */
  step() {
    this.leave(this.from.node ? 'step' : 'pause');
  }
  /** Langkah lewati: ke pernyataan berikutnya di fungsi yang sama (panggilan fungsi dijalankan utuh) */
  stepOver() {
    this.leave(this.from.node ? 'over' : 'pause');
  }
  /** Langkah keluar: jalankan sampai fungsi ini selesai (di setup()/loop(): seperti Langkah lewati) */
  stepOut() {
    if (!this.from.node) return this.leave('pause');
    this.leave(this.from.depth <= 1 ? 'over' : 'out');
  }

  /** Jeda: bekukan papan sekarang juga (Langkah berikutnya berhenti di pernyataan pertama yang dijalankan) */
  pause() {
    const it = this.it;
    if (!it || this.paused) return;
    const task = it.cur ? it.cur.id : 0;
    this.from = { node: null, line: it.line, depth: it.depth, task, irq: it.irqLevel };
    this.mode = 'run';
    this.paused = true;
    this.stop = this.makeStop(it, it.line, 'pause', task);
    this.sync();
    this.emit();
  }

  /**
   * Baris tempat titik henti di baris `l` akan berhenti: baris pernyataan pertama ≥ l di fungsi yang sama
   * (null = tidak ada pernyataan, mis. '}' terakhir fungsi). Tanpa sketsa berjalan, baris dikembalikan apa adanya.
   */
  resolve(l: number): number | null {
    if (!this.it) return l;
    const funcs = this.it.prog.vars?.funcs ?? [];
    const f = funcs.find((x) => l >= x.from && l <= x.to);
    const hit = this.lines.find((x) => x >= l);
    if (hit === undefined) return null;
    if (f) return hit <= f.to ? hit : null;
    // di luar fungsi: hanya inisialisasi variabel global (bukan isi fungsi berikutnya)
    return funcs.some((x) => hit >= x.from && hit <= x.to) ? null : hit;
  }

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  }

  // ───── dipanggil Interp di awal tiap pernyataan (hanya saat aktif) ─────
  at(s: Node, it: Interp): boolean {
    if (s.k === 'block' || s.k === 'empty') return false;
    const f = this.from;
    const task = it.cur ? it.cur.id : 0;
    // masih di baris yang sama (pernyataan lain di baris itu): jangan berhenti lagi
    let same = false;
    if (f.node !== null && task === f.task) {
      if (s.line === f.line && s !== f.node && it.depth === f.depth) same = true;
      else f.node = null;
    }
    let reason: DebugReason | null = null;
    switch (this.mode) {
      case 'pause':
        // Langkah setelah Jeda: berhenti di pernyataan pertama yang dijalankan (tugas mana pun)
        reason = 'step';
        break;
      case 'step':
        if (!same && task === f.task && it.irqLevel <= f.irq) reason = 'step';
        break;
      case 'over':
        if (!same && task === f.task && it.irqLevel <= f.irq && it.depth <= f.depth) reason = 'step';
        break;
      case 'out':
        if (task === f.task && it.irqLevel <= f.irq && it.depth < f.depth) reason = 'step';
        break;
    }
    if (reason === null) {
      if (same || !this.eff.has(s.line)) return false;
      reason = 'breakpoint';
    }
    it.line = s.line;
    this.from = { node: s, line: s.line, depth: it.depth, task, irq: it.irqLevel };
    this.mode = 'run';
    this.paused = true;
    this.stop = this.makeStop(it, s.line, reason, task);
    this.emit();
    return true;
  }

  // ───── internal ─────
  private makeStop(it: Interp, line: number, reason: DebugReason, taskId: number): DebugStop {
    const fn = it.prog.vars?.funcs.find((f) => line >= f.from && line <= f.to)?.name ?? null;
    return {
      line,
      reason,
      fn,
      task: it.cur ? it.cur.name : 'loopTask',
      taskId,
      isr: it.irqLevel > 0,
      clockUs: it.clock,
      depth: it.depth,
    };
  }

  private leave(mode: Mode) {
    if (!this.paused) return;
    this.mode = mode;
    this.paused = false;
    this.stop = null;
    this.sync();
    this.emit();
  }

  /** titik henti di baris kosong/komentar/kurung digeser ke pernyataan berikutnya (seperti gdb) */
  private snap() {
    this.eff = new Set();
    for (const l of this.bps) {
      const hit = this.resolve(l);
      if (hit !== null) this.eff.add(hit);
    }
  }

  /** nyalakan/matikan pemeriksaan per pernyataan sesuai kebutuhan */
  private sync() {
    const it = this.it;
    if (!it) return;
    const want = this.bps.size > 0 || this.paused || this.mode !== 'run';
    if (want !== this.active) {
      setDebugAst(it.prog, want);
      this.active = want;
    }
    it.dbg = want ? this : null;
  }

  private emit() {
    this.version++;
    for (const l of this.listeners) l();
  }
}

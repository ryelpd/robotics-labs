// Resolver (tipe statis + slot variabel) dan interpreter berbasis generator.
// Generator dipakai supaya delay()/loop tak berujung bisa dijeda tiap frame
// tanpa membekukan browser. Jam simulasi (µs) maju lewat biaya tiap pernyataan.
import { parse, type Node, type ProgramAst } from './parser';
import { SketchError } from './lexer';

export type RT = 'int' | 'float' | 'char' | 'bool' | 'str' | 'obj' | 'arr' | 'void' | 'fn';

export interface Builtin {
  ret: RT | 'same' | 'num';
  /** tipe C hasil (mis. 'ulong' untuk millis()) bila berbeda dari 'int' biasa */
  ct?: string;
  fn: (a: any[], it: Interp, n: Node) => any;
  /** bisa memajukan jam jauh (delay, pulseIn…) → jalur generator */
  bl?: boolean;
  argc?: [number, number];
  /** fn adalah generator (boleh memanggil fungsi sketsa lewat it.invoke) */
  gen?: boolean;
  /** menerima nilai JSON apa adanya (tanpa konversi implisit) */
  json?: boolean;
  /** argumen yang harus berupa nama fungsi callback */
  cb?: CallbackSpec;
  /** kelas objek hasil (ret 'obj') */
  cls?: string;
}
/** bentuk fungsi callback: jenis tiap parameter ('str' teks, 'arr' larik, 'num' angka; 'a|b' = salah satu) */
export interface CallbackSpec {
  /** indeks argumen; -1 = argumen terakhir */
  arg: number;
  params: string[];
  /** contoh bentuk yang benar untuk pesan galat */
  sig: string;
}
/** operasi nilai dinamis (JsonVariant ArduinoJson) yang disediakan host */
export interface VariantOps {
  /** ref[key] → ref anak */
  index(ref: any, key: any): any;
  /** ref = nilai (ty: tipe statis nilai) */
  set(ref: any, v: any, ty: RT): void;
  /** konversi implisit ke tipe penyimpanan st ('float', 'int', 'bool', 'String', …, 'dyn') */
  conv(ref: any, st: string, wide: boolean): any;
  /** ref | bawaan */
  orDefault(ref: any, d: any, ty: RT, st: string, wide: boolean): any;
}
export interface Method {
  ret: RT | 'same';
  /** tipe C hasil (mis. 'uint' untuk String.length()) */
  ct?: string;
  fn: (self: any, a: any[], it: Interp, n: Node) => any;
  bl?: boolean;
  /** fn adalah generator (boleh memanggil fungsi sketsa lewat it.invoke) */
  gen?: boolean;
  /** tipe hasil diambil dari argumen template: .as<float>() */
  tret?: boolean;
  /** menerima argumen template tanpa mengubah tipe hasil: .is<int>() */
  tmpl?: boolean;
  cb?: CallbackSpec;
  /** mengubah String di tempat: hasil ditulis balik ke variabel */
  mut?: boolean;
  argc?: [number, number];
  /** data anggota (dibaca tanpa kurung, mis. `kartu.uid.size`) */
  field?: boolean;
  /** data anggota yang boleh diisi: `peer.channel = 0;` */
  set?: (self: any, v: any, it: Interp) => void;
  /** kelas objek hasil (ret 'obj') */
  cls?: string;
  /** tipe elemen & dimensi larik hasil (ret 'arr') */
  st?: string;
  dims?: number;
}
export interface ClassDef {
  header: string;
  /** boleh dipakai sebagai tipe tanpa #include (mis. struct tm dari time.h bawaan) */
  builtinType?: boolean;
  make: (a: any[], it: Interp) => any;
  methods: Record<string, Method>;
  /** objek nilai/referensi: boleh diisi dengan '=' (JsonArray arr = ..., DeserializationError err = ...) */
  assign?: boolean;
  /** nilai JSON dinamis: bisa diindeks doc["k"] dan diubah otomatis ke angka/teks */
  json?: boolean;
}
export interface Host {
  fns: Record<string, Builtin>;
  consts: Record<string, { v: any; ty: RT }>;
  classes: Record<string, ClassDef>;
  objects: Record<string, { cls: string; inst: any }>;
  warn: (msg: string, key: string) => void;
  /** jenis papan: 'uno' (int 16-bit, bawaan) atau 'esp32' (int 32-bit) */
  kind?: string;
  /** pesan khusus untuk nama yang tidak dikenal (mis. A1 di ESP32) */
  idHints?: Record<string, string>;
  /** operasi nilai JSON (ArduinoJson) */
  variant?: VariantOps;
  /** interupsi: periksa tepi pin & jalankan ISR (dipanggil tiap kali interpreter berhenti sejenak) */
  irq?: (it: Interp) => Generator<void, void, void>;
  /** ESP32 deep sleep: jalankan masa tidur sampai bangun (dipanggil setelah DeepSleepSignal) */
  deepSleep?: (it: Interp) => Generator<void, void, void>;
}

/** dilempar esp_deep_sleep_start(): papan tidur lalu menjalankan ulang sketsa dari awal */
export class DeepSleepSignal {
  readonly deepSleep = true;
}

/** dilempar vTaskDelete(NULL): tugas FreeRTOS yang sedang berjalan berhenti */
export class TaskExit {
  readonly taskExit = true;
}

/** tugas FreeRTOS (loop() juga berjalan sebagai tugas "loopTask") */
export interface Task {
  id: number;
  name: string;
  gen: Generator<void, any, void>;
  core: number;
  done: boolean;
  suspended: boolean;
  frame: any[];
  depth: number;
  ret: any;
  line: number;
  clock: number;
}

export interface FuncInfo {
  name: string;
  ret: string;
  params: { st: string; dims: number; def?: Node }[];
  minArgs: number;
  nslots: number;
  body: Node;
  line: number;
}
export interface Program {
  funcs: Map<string, FuncInfo>;
  inits: Node[];
  nGlobals: number;
  includes: string[];
  /** peringatan saat kompilasi (dikirim lewat host.warn ketika sketsa mulai berjalan) */
  warnings: string[];
  /** slot global RTC_DATA_ATTR (bertahan saat bangun dari deep sleep) */
  rtc?: number[];
  /** nama variabel per slot (panel variabel debugger) */
  vars?: DebugInfo;
}

/** keterangan satu variabel untuk debugger: slot, tipe, dan rentang baris cakupannya */
export interface VarMeta {
  name: string;
  slot: number;
  st: string;
  cls?: string;
  dims: number;
  /** larik char (char buf[N]) */
  carr?: boolean;
  isConst?: boolean;
  /** variabel static lokal: nama fungsinya */
  fn?: string;
  /** baris deklarasi … baris '}' penutup cakupan */
  from: number;
  to: number;
}
export interface DebugInfo {
  globals: VarMeta[];
  funcs: { name: string; from: number; to: number; locals: VarMeta[] }[];
}

/** penghubung debugger: null di Interp.dbg = tidak aktif (tanpa biaya) */
export interface DebugHook {
  paused: boolean;
  /** dipanggil di awal tiap pernyataan saat mode debug; true = berhenti di sini (paused sudah diset) */
  at(s: Node, it: Interp): boolean;
}

const ST_RT: Record<string, RT> = {
  bool: 'bool', char: 'char', byte: 'int', int: 'int', uint: 'int', long: 'int', ulong: 'int',
  float: 'float', String: 'str', obj: 'obj', void: 'void',
};
const ST_SIZE: Record<string, number> = {
  bool: 1, char: 1, byte: 1, int: 2, uint: 2, long: 4, ulong: 4, float: 4, String: 6, obj: 2,
};
/** sizeof tipe; di ESP32 int/unsigned int 4 byte */
const stSize = (st: string, wide: boolean): number | undefined =>
  wide && (st === 'int' || st === 'uint') ? 4 : wide && st === 'obj' ? 4 : ST_SIZE[st];

const STMT_US = 4;
const LOOP_US = 2;
const CALL_US = 6;

/** batas elemen per array (RAM papan sungguhan jauh lebih kecil) */
export const MAX_ARRAY_ELEMS = 16384;
/** batas panjang String agar tab browser tidak kehabisan memori */
export const MAX_STR_LEN = 8192;

/**
 * Tipe aritmetika setelah promosi C: i16/u16 (int/unsigned int Uno), i32/u32 (long, atau int di ESP32), f (float).
 */
export type AT = 'i16' | 'u16' | 'i32' | 'u32' | 'f';
const AT_RANK: Record<AT, number> = { i16: 0, u16: 1, i32: 2, u32: 3, f: 4 };
const AT_CT: Record<AT, string> = { i16: 'int', u16: 'uint', i32: 'long', u32: 'ulong', f: 'float' };

export function atOf(ct: string, wide: boolean): AT {
  switch (ct) {
    case 'float': return 'f';
    case 'uint': return wide ? 'u32' : 'u16';
    case 'long': return 'i32';
    case 'ulong': return 'u32';
    default: return wide ? 'i32' : 'i16'; // bool, char, byte, int → int
  }
}
/** "usual arithmetic conversions": tipe bersama dua operand */
const commonAt = (a: AT, b: AT): AT => (AT_RANK[a] >= AT_RANK[b] ? a : b);
/** promosi integer: bool/char/byte → int */
const promoteCt = (ct: string): string => (ct === 'bool' || ct === 'char' || ct === 'byte' ? 'int' : ct);

/** bungkus nilai ke lebar tipe aritmetika (overflow berputar seperti di mikrokontroler) */
export function wrapAt(at: AT, v: number): number {
  switch (at) {
    case 'i16': return (v << 16) >> 16;
    case 'u16': return v & 0xffff;
    case 'i32': return v | 0;
    case 'u32': return v >>> 0;
    default: return v;
  }
}

/** potong teks larik char di karakter NUL pertama (seperti strlen) */
export const cstr = (v: string): string => {
  const i = v.indexOf('\0');
  return i < 0 ? v : v.slice(0, i);
};

/**
 * Paksa nilai ke lebar tipe penyimpanan. Bawaan: Arduino Uno (int = 16 bit, long = 32 bit);
 * wide = true untuk ESP32 (int = long = 32 bit).
 */
export function coerce(st: string, v: any, wide = false): any {
  switch (st) {
    case 'int': return wide ? v | 0 : (v << 16) >> 16;
    case 'uint': return wide ? v >>> 0 : v & 0xffff;
    case 'byte': return v & 0xff;
    case 'char': return typeof v === 'string' ? v.charCodeAt(0) || 0 : (v << 24) >> 24;
    case 'long': return v | 0;
    case 'ulong': return v >>> 0;
    case 'bool': return v ? 1 : 0;
    case 'float': return typeof v === 'number' ? v : Number(v) || 0;
    default: return v;
  }
}

export function fmtFloat(v: number, digits = 2): string {
  if (Number.isNaN(v)) return 'nan';
  if (!Number.isFinite(v)) return v > 0 ? 'inf' : '-inf';
  if (Math.abs(v) > 4294967040) return 'ovf';
  return v.toFixed(Math.max(0, Math.min(10, digits | 0)));
}

export function toStr(v: any, ty: RT): string {
  switch (ty) {
    case 'str': return v;
    case 'char': return String.fromCharCode(v & 0xff);
    case 'float': return fmtFloat(v, 2);
    default: return typeof v === 'number' ? String(v) : String(v ?? '');
  }
}

/** objek pustaka boleh menentukan nilai kebenarannya sendiri (if (err), if (doc["ok"])) */
const truthy = (v: any): boolean =>
  typeof v === 'number' ? v !== 0
  : typeof v === 'string' ? v.length > 0
  : v !== null && typeof v === 'object' && typeof v.toBool === 'function' ? v.toBool()
  : !!v;

/** larik byte (byte* payload) → teks sampai NUL */
export function bytesToStr(a: any[], len = a.length): string {
  let s = '';
  for (let i = 0; i < len && i < a.length; i++) {
    const c = a[i] & 0xff;
    if (c === 0) break;
    s += String.fromCharCode(c);
  }
  return s;
}

const argS = (v: any, n: Node, i: number): string => toStr(v, n.args[i]?.ty ?? 'str');

const STR_METHODS: Record<string, Method> = {
  length: { ret: 'int', ct: 'uint', fn: (s) => s.length },
  charAt: { ret: 'char', fn: (s, a) => s.charCodeAt(a[0]) || 0 },
  indexOf: {
    ret: 'int', argc: [1, 2],
    fn: (s, a, _it, n) => {
      // fromIndex bertipe unsigned di Arduino: negatif = sangat besar → tidak ditemukan
      if (a.length > 1 && (a[1] < 0 || a[1] >= s.length)) return -1;
      return s.indexOf(argS(a[0], n, 0), a.length > 1 ? a[1] | 0 : 0);
    },
  },
  lastIndexOf: {
    ret: 'int', argc: [1, 2],
    fn: (s, a, _it, n) => {
      const needle = argS(a[0], n, 0);
      if (!s.length || !needle.length || needle.length > s.length) return -1;
      if (a.length < 2) return s.lastIndexOf(needle);
      const from = a[1] < 0 ? Infinity : Math.trunc(a[1]);
      // lastIndexOf(char, from): from di luar teks → -1; lastIndexOf(String, from): from dibatasi ke akhir teks
      if (n.args[0]?.ty !== 'str') return from >= s.length ? -1 : s.lastIndexOf(needle, from);
      return s.lastIndexOf(needle, Math.min(from, s.length - 1));
    },
  },
  substring: { ret: 'str', fn: (s, a) => (a[1] === undefined ? s.substring(a[0]) : s.substring(a[0], a[1])) },
  toInt: { ret: 'int', fn: (s) => parseInt(s, 10) || 0 },
  toFloat: { ret: 'float', fn: (s) => parseFloat(s) || 0 },
  toDouble: { ret: 'float', fn: (s) => parseFloat(s) || 0 },
  equals: { ret: 'bool', fn: (s, a) => (s === a[0] ? 1 : 0) },
  equalsIgnoreCase: { ret: 'bool', fn: (s, a) => (s.toLowerCase() === String(a[0]).toLowerCase() ? 1 : 0) },
  startsWith: { ret: 'bool', fn: (s, a) => (s.startsWith(a[0]) ? 1 : 0) },
  endsWith: { ret: 'bool', fn: (s, a) => (s.endsWith(a[0]) ? 1 : 0) },
  compareTo: { ret: 'int', fn: (s, a) => (s < a[0] ? -1 : s > a[0] ? 1 : 0) },
  isEmpty: { ret: 'bool', fn: (s) => (s.length ? 0 : 1) },
  c_str: { ret: 'str', fn: (s) => s },
  trim: { ret: 'void', mut: true, fn: (s) => s.trim() },
  toUpperCase: { ret: 'void', mut: true, fn: (s) => s.toUpperCase() },
  toLowerCase: { ret: 'void', mut: true, fn: (s) => s.toLowerCase() },
  concat: { ret: 'void', mut: true, fn: (s, a, it, n) => it.capStr(s + argS(a[0], n, 0)) },
  replace: {
    ret: 'void', mut: true,
    fn: (s, a, it, n) => {
      const find = argS(a[0], n, 0);
      return find.length ? it.capStr(s.split(find).join(argS(a[1], n, 1))) : s;
    },
  },
  remove: {
    ret: 'void', mut: true,
    fn: (s, a) => (a[1] === undefined ? s.substring(0, a[0]) : s.substring(0, a[0]) + s.substring(a[0] + a[1])),
  },
  setCharAt: {
    ret: 'void', mut: true,
    fn: (s, a) => (a[0] >= 0 && a[0] < s.length ? s.substring(0, a[0]) + String.fromCharCode(a[1] & 0xff) + s.substring(a[0] + 1) : s),
  },
};
// IPAddress.toString() — WiFi.localIP() sudah berupa teks
const STR_TO_STRING: Method = { ret: 'str', argc: [0, 0], fn: (s) => s };
Object.defineProperty(STR_METHODS, 'toString', { value: STR_TO_STRING, enumerable: true });

// ───────────────────────── Resolver ─────────────────────────

interface VarInfo {
  g: boolean;
  idx: number;
  st: string;
  cls?: string;
  dims: number;
  isConst: boolean;
  /** larik char (char buf[N]) disimpan sebagai teks sepanjang kapasitas, diakhiri NUL */
  carr?: boolean;
}

const isNum = (t: RT) => t === 'int' || t === 'float' || t === 'char' || t === 'bool';

/** baris terakhir sebuah pernyataan (perkiraan untuk badan tanpa kurung kurawal) */
function lastLine(s: Node): number {
  switch (s.k) {
    case 'block':
    case 'switch':
      return s.end ?? s.line;
    case 'if':
      return lastLine(s.b ?? s.a);
    case 'while':
    case 'for':
      return lastLine(s.body);
    case 'do':
      return lastLine(s.body) + 1;
    default:
      return s.line;
  }
}

class Resolver {
  scopes: Map<string, VarInfo>[] = [new Map()];
  funcs = new Map<string, FuncInfo>();
  nGlobals = 0;
  nLocals = 0;
  inFunc: FuncInfo | null = null;
  loops = 0;
  switches = 0;
  staticInits: Node[] = [];
  warnings: string[] = [];
  rtcSlots: number[] = [];
  /** baris akhir tiap cakupan (sejajar dengan scopes) — untuk panel variabel debugger */
  scopeEnds: number[] = [Infinity];
  dbgGlobals: VarMeta[] = [];
  dbgLocals: VarMeta[] = [];
  dbgFuncs: DebugInfo['funcs'] = [];
  /** ESP32: int 32-bit */
  wide: boolean;

  constructor(private host: Host) {
    this.wide = host.kind === 'esp32';
  }

  warn(msg: string) {
    if (!this.warnings.includes(msg)) this.warnings.push(msg);
  }

  /** tipe C statis sebuah ekspresi (bool char byte int uint long ulong float str …) */
  ctOf(n: Node): string {
    if (n.ct) return n.ct;
    switch (n.ty) {
      case 'float': return 'float';
      case 'char': return 'char';
      case 'bool': return 'bool';
      case 'int': return 'int';
      default: return n.ty;
    }
  }
  atOfNode(n: Node): AT {
    return atOf(promoteCt(this.ctOf(n)), this.wide);
  }

  /** tipe literal bilangan bulat menurut aturan C++ (akhiran U/L, desimal vs heksa/oktal) */
  litCt(n: Node): string {
    if (n.ty !== 'int' || typeof n.lit !== 'string') return this.ctOf(n);
    const t = n.lit.toLowerCase();
    const suf = /[ul]*$/.exec(t)![0];
    const u = suf.includes('u');
    const l = suf.includes('l');
    const dec = !(t.startsWith('0x') || t.startsWith('0b') || (t.length - suf.length > 1 && t[0] === '0'));
    const m = Math.abs(n.mag ?? n.v);
    const intMax = this.wide ? 0x7fffffff : 0x7fff;
    const uintMax = this.wide ? 0xffffffff : 0xffff;
    const fits: Record<string, boolean> = {
      int: m <= intMax, uint: m <= uintMax, long: m <= 0x7fffffff, ulong: true,
    };
    const cands = u ? (l ? ['ulong'] : ['uint', 'ulong'])
      : l ? (dec ? ['long', 'ulong'] : ['long', 'ulong'])
      : dec ? ['int', 'long', 'ulong'] : ['int', 'uint', 'long', 'ulong'];
    return cands.find((c) => fits[c])!;
  }

  /** nilai JSON dinamis (JsonDocument / JsonVariant / JsonObject / JsonArray) */
  isJson(n: Node | undefined): boolean {
    return !!n && n.ty === 'obj' && !!n.cls && !!this.host.classes[n.cls]?.json;
  }
  /** konversi implisit nilai JSON ke tipe penyimpanan st ('dyn' = angka/teks apa adanya) */
  jconv(e: Node, st: string): Node {
    const ty: RT = st === 'dyn' ? 'obj' : ST_RT[st] ?? 'int';
    return { k: 'jconv', e, st, ty, ct: st === 'dyn' ? 'obj' : st === 'String' ? 'str' : st, bl: e.bl, line: e.line };
  }
  /** argumen pustaka (bukan pustaka JSON) menerima angka/teks biasa */
  plainArgs(args: Node[]) {
    for (let i = 0; i < args.length; i++) if (this.isJson(args[i])) args[i] = this.jconv(args[i], 'dyn');
  }
  /** periksa bentuk fungsi callback yang diberikan ke pustaka */
  checkCallback(spec: CallbackSpec, args: Node[], what: string, line: number) {
    const i = spec.arg < 0 ? args.length - 1 : spec.arg;
    const a = args[i];
    if (!a) return;
    if (a.ty !== 'fn') this.err(`Argumen ke-${i + 1} ${what} harus nama fungsi, contoh: ${spec.sig}`, line);
    const f: FuncInfo = a.cv;
    const kind = (p: { st: string; dims: number }) => (p.dims > 0 ? 'arr' : p.st === 'String' ? 'str' : p.st === 'obj' ? 'obj' : 'num');
    const ok = f.params.length === spec.params.length && f.params.every((p, k) => spec.params[k].split('|').includes(kind(p)));
    if (!ok) {
      this.err(`Fungsi '${f.name}' tidak cocok untuk ${what} — bentuknya harus: ${spec.sig.replace('NAMA', f.name)}`, line);
    }
  }

  /** bungkus ekspresi dengan konversi ke String (sesuai tipenya: char → "A", float → "2.50") */
  toStringNode(e: Node): Node {
    return { k: 'cast', type: { base: 'String', isConst: false, isStatic: false }, st: 'String', from: e.ty, ty: 'str', ct: 'str', e, bl: e.bl, line: e.line };
  }

  err(msg: string, line: number): never {
    throw new SketchError(msg, line);
  }

  run(ast: ProgramAst): Program {
    for (const f of ast.funcs) {
      if (this.funcs.has(f.name)) this.err(`Fungsi '${f.name}' didefinisikan lebih dari sekali`, f.line);
      const params = f.params.map((p: Node) => ({ st: p.type.base, dims: p.dims, def: p.def }));
      let minArgs = params.length;
      while (minArgs > 0 && params[minArgs - 1].def) minArgs--;
      this.funcs.set(f.name, { name: f.name, ret: f.ret.base, params, minArgs, nslots: 0, body: f.body, line: f.line });
    }
    for (const d of ast.decls) this.rs(d);
    for (const f of ast.funcs) for (const p of f.params) if (p.def) this.rx(p.def);
    for (const f of ast.funcs) this.rfunc(f);
    for (const name of ['setup', 'loop']) {
      const f = this.funcs.get(name);
      if (!f) this.err(`Fungsi ${name}() tidak ditemukan — setiap sketsa butuh  void ${name}() { }`, 1);
      if (f.params.length) this.err(`Fungsi ${name}() tidak boleh punya parameter`, f.line);
    }
    return {
      funcs: this.funcs,
      inits: [...ast.decls, ...this.staticInits],
      nGlobals: this.nGlobals,
      includes: ast.includes,
      warnings: this.warnings,
      rtc: this.rtcSlots,
      vars: { globals: this.dbgGlobals, funcs: this.dbgFuncs },
    };
  }

  rfunc(f: Node) {
    const info = this.funcs.get(f.name)!;
    this.inFunc = info;
    this.nLocals = 0;
    const scope = new Map<string, VarInfo>();
    this.scopes.push(scope);
    const end: number = f.body.end ?? f.line;
    this.scopeEnds.push(end);
    this.dbgLocals = [];
    for (const p of f.params) {
      const idx = this.nLocals++;
      scope.set(p.name, {
        g: false, idx, st: p.type.base, cls: p.type.cls, dims: p.dims, isConst: p.type.isConst,
      });
      this.dbgLocals.push({ name: p.name, slot: idx, st: p.type.base, cls: p.type.cls, dims: p.dims, from: f.line, to: end });
    }
    for (const s of f.body.body) this.rs(s);
    f.body.bl = f.body.body.some((s: Node) => s.bl);
    this.scopes.pop();
    this.scopeEnds.pop();
    this.dbgFuncs.push({ name: f.name, from: f.line, to: end, locals: this.dbgLocals });
    info.nslots = this.nLocals;
    this.inFunc = null;
  }

  lookup(name: string): VarInfo | undefined {
    for (let i = this.scopes.length - 1; i >= 0; i--) {
      const v = this.scopes[i].get(name);
      if (v) return v;
    }
    return undefined;
  }

  suggest(name: string): string {
    const low = name.toLowerCase();
    const pool: string[] = [];
    for (const s of this.scopes) pool.push(...s.keys());
    pool.push(...Object.keys(this.host.consts), ...Object.keys(this.host.fns), ...Object.keys(this.host.objects), ...this.funcs.keys());
    const hit = pool.find((p) => p.toLowerCase() === low && p !== name);
    return hit ? ` — maksudmu '${hit}'? (huruf besar/kecil berpengaruh)` : '';
  }

  declare(d: Node, isStatic: boolean) {
    const st: string = d.type.base;
    // esp_now_peer_info_t peer = {};  → objek kosong biasa
    if (st === 'obj' && d.init && d.init.k === 'initlist' && !d.init.items.length && !d.dims.length) d.init = undefined;
    if (st === 'obj' && d.init && d.init.k === 'call' && d.init.name === d.type.cls) {
      d.ctor = d.init.args;
      d.init = undefined;
    }
    for (const dim of d.dims) if (dim) this.rx(dim);
    if (d.cdim) this.rx(d.cdim);
    let bl = d.dims.some((x: Node | null) => x && x.bl);
    if (d.init) {
      this.rinit(d.init);
      bl = bl || d.init.bl;
    }
    if (d.ctor) {
      for (const a of d.ctor) { this.rx(a); bl = bl || a.bl; }
    }
    const scope = this.scopes[this.scopes.length - 1];
    if (scope.has(d.name)) this.err(`Variabel '${d.name}' sudah dideklarasikan sebelumnya`, d.line);
    const g = this.scopes.length === 1 || isStatic;
    if (st === 'obj' && d.init) {
      const cd = this.host.classes[d.type.cls];
      if (!cd?.assign || d.init.k === 'initlist') this.err(`Objek '${d.name}' tidak bisa diisi dengan '='`, d.line);
      if (d.init.ty !== 'obj' || (!cd.json && d.init.cls !== d.type.cls) || (cd.json && !this.isJson(d.init))) {
        this.err(`'${d.name}' bertipe ${d.type.cls}, tidak bisa diisi dengan nilai ini`, d.line);
      }
      d.oinit = true;
    } else if (d.init && d.init.k !== 'initlist' && this.isJson(d.init) && !d.dims.length) {
      d.init = this.jconv(d.init, st); // float t = doc["suhu"];
    }
    if (d.ctor && st !== 'obj') {
      // int x(5);  → sama dengan int x = 5;
      if (d.ctor.length === 1) d.init = d.ctor[0];
      d.ctor = undefined;
    }
    if (d.type.rtc) {
      if (!g) this.err(`RTC_DATA_ATTR hanya untuk variabel global ('${d.name}')`, d.line);
      if (this.host.kind !== 'esp32') this.err('RTC_DATA_ATTR hanya ada di ESP32 (memori RTC yang bertahan saat deep sleep)', d.line);
    }
    const info: VarInfo = {
      g, idx: g ? this.nGlobals++ : this.nLocals++, st, cls: d.type.cls, dims: d.dims.length, isConst: d.type.isConst, carr: !!d.carr,
    };
    scope.set(d.name, info);
    const meta: VarMeta = {
      name: d.name, slot: info.idx, st, cls: d.type.cls, dims: info.dims, carr: info.carr, isConst: info.isConst,
      from: d.line, to: this.scopeEnds[this.scopeEnds.length - 1],
    };
    if (g && this.inFunc) meta.fn = this.inFunc.name;
    (g ? this.dbgGlobals : this.dbgLocals).push(meta);
    if (d.type.rtc) this.rtcSlots.push(info.idx);
    d.g = g;
    d.idx = info.idx;
    d.st = st;
    d.cls = d.type.cls;
    d.bl = bl;
    if (d.init && d.init.k !== 'initlist') {
      if (d.init.ty === 'void') this.err(`Fungsi void tidak menghasilkan nilai untuk '${d.name}'`, d.line);
      if (st !== 'String' && d.init.ty === 'str') {
        this.err(`Teks (String) tidak bisa disimpan ke '${d.name}' yang bertipe angka`, d.line);
      }
    }
    if (st === 'String' && d.init && d.init.k !== 'initlist' && d.init.ty !== 'str') d.sconv = d.init.ty;
    if (d.dims.length === 0 && d.init && d.init.k === 'initlist') {
      this.err(`'${d.name}' bukan array, jadi tidak bisa diisi dengan { ... }`, d.line);
    }
    if (d.dims.length && d.init && d.init.k !== 'initlist') {
      this.err(`Array '${d.name}' harus diisi dengan daftar { ... }`, d.line);
    }
  }

  rinit(n: Node) {
    if (n.k === 'initlist') {
      n.bl = false;
      for (const it of n.items) { this.rinit(it); n.bl = n.bl || it.bl; }
    } else this.rx(n);
  }

  // ----- pernyataan -----
  rs(s: Node) {
    switch (s.k) {
      case 'block':
        this.scopes.push(new Map());
        this.scopeEnds.push(s.end ?? s.line);
        for (const x of s.body) this.rs(x);
        this.scopes.pop();
        this.scopeEnds.pop();
        s.bl = s.body.some((x: Node) => x.bl);
        break;
      case 'decl':
        for (const d of s.decls) this.declare(d, s.isStatic && !!this.inFunc);
        if (s.isStatic && this.inFunc) {
          this.staticInits.push({ ...s });
          s.k = 'empty';
          s.bl = false;
        } else s.bl = s.decls.some((d: Node) => d.bl);
        break;
      case 'expr':
        this.rx(s.e);
        s.bl = s.e.bl;
        break;
      case 'if':
        this.rx(s.c);
        this.rs(s.a);
        if (s.b) this.rs(s.b);
        s.bl = s.c.bl || s.a.bl || !!(s.b && s.b.bl);
        break;
      case 'while':
      case 'do':
        this.rx(s.c);
        this.loops++;
        this.rs(s.body);
        this.loops--;
        s.bl = true;
        break;
      case 'for':
        this.scopes.push(new Map());
        this.scopeEnds.push(lastLine(s));
        if (s.init) this.rs(s.init);
        if (s.c) this.rx(s.c);
        if (s.step) this.rx(s.step);
        this.loops++;
        this.rs(s.body);
        this.loops--;
        this.scopes.pop();
        this.scopeEnds.pop();
        s.bl = true;
        break;
      case 'switch': {
        this.rx(s.e);
        let bl = s.e.bl;
        this.scopes.push(new Map());
        this.scopeEnds.push(s.end ?? s.line);
        this.switches++;
        for (const c of s.cases) {
          if (c.test) this.rx(c.test);
          for (const x of c.body) { this.rs(x); bl = bl || x.bl; }
        }
        this.switches--;
        this.scopes.pop();
        this.scopeEnds.pop();
        s.bl = bl;
        break;
      }
      case 'return': {
        const f = this.inFunc;
        if (!f) this.err("'return' hanya boleh di dalam fungsi", s.line);
        if (s.e) {
          this.rx(s.e);
          if (this.isJson(s.e) && f.ret !== 'obj' && f.ret !== 'void') s.e = this.jconv(s.e, f.ret);
          if (f.ret === 'String' && s.e.ty !== 'str' && s.e.ty !== 'void' && s.e.ty !== 'arr' && s.e.ty !== 'obj') {
            s.e = this.toStringNode(s.e);
          } else if (f.ret !== 'String' && f.ret !== 'void' && f.ret !== 'obj' && s.e.ty === 'str') {
            this.err(`Fungsi ${f.name}() bertipe angka, tidak bisa mengembalikan teks (String)`, s.line);
          }
        }
        s.bl = !!(s.e && s.e.bl);
        break;
      }
      case 'break':
        if (!this.loops && !this.switches) this.err("'break' hanya boleh di dalam loop atau switch", s.line);
        s.bl = false;
        break;
      case 'continue':
        if (!this.loops) this.err("'continue' hanya boleh di dalam loop", s.line);
        s.bl = false;
        break;
      default:
        s.bl = false;
    }
  }

  /** "teks" + angka: di C++ ini aritmetika pointer, bukan penggabungan teks */
  ptrArith(l: Node, r: Node, line: number) {
    const cs = (x: Node) => x.k === 'str' || (x.k === 'id' && x.cz);
    const p = cs(l) && isNum(r.ty) ? l : cs(r) && isNum(l.ty) ? r : null;
    if (!p) return;
    const txt = p.k === 'str' ? (p.v.length > 24 ? p.v.slice(0, 24) + '…' : p.v).replace(/\n/g, '\\n') : p.name;
    const q = p.k === 'str' ? `"${txt}"` : txt;
    this.warn(
      `Peringatan baris ${line}: ${q} + angka di C++ adalah aritmetika pointer, bukan penggabungan String. Gunakan String(${q}) + angka.`,
    );
  }

  binInfo(op: string, l: Node, r: Node, line: number): Node {
    const lt: RT = l.ty;
    const rt: RT = r.ty;
    switch (op) {
      case '+':
        if (lt === 'str' || rt === 'str') {
          this.ptrArith(l, r, line);
          return { op, m: 's', lt, rt, ty: 'str', ct: 'str' };
        }
      // eslint-disable-next-line no-fallthrough
      case '-': case '*': case '/': case '%': {
        if (!isNum(lt) || !isNum(rt)) this.err(`Operator '${op}' tidak bisa dipakai pada nilai bertipe ini`, line);
        const at = commonAt(this.atOfNode(l), this.atOfNode(r));
        return { op, m: at === 'f' ? 'f' : 'i', at, lt, rt, ty: at === 'f' ? 'float' : 'int', ct: AT_CT[at] };
      }
      case '==': case '!=': case '<': case '>': case '<=': case '>=': {
        const at = isNum(lt) && isNum(rt) ? commonAt(this.atOfNode(l), this.atOfNode(r)) : undefined;
        return { op, m: 'c', at, lt, rt, ty: 'bool', ct: 'bool' };
      }
      case '<<': case '>>': {
        if (!isNum(lt) || !isNum(rt) || lt === 'float' || rt === 'float') this.err(`Operator '${op}' hanya untuk bilangan bulat`, line);
        const at = this.atOfNode(l); // hasil geser bertipe operand kiri (setelah promosi)
        return { op, m: 'i', at, lt, rt, ty: 'int', ct: AT_CT[at] };
      }
      default: {
        if (!isNum(lt) || !isNum(rt) || lt === 'float' || rt === 'float') this.err(`Operator '${op}' hanya untuk bilangan bulat`, line);
        const at = commonAt(this.atOfNode(l), this.atOfNode(r));
        return { op, m: 'i', at, lt, rt, ty: 'int', ct: AT_CT[at] };
      }
    }
  }

  checkLvalue(t: Node, line: number) {
    if (t.k === 'id') {
      if (t.rk > 1) this.err(`'${t.name}' bukan variabel, nilainya tidak bisa diubah`, line);
      if (t.isConst) this.err(`'${t.name}' dideklarasikan const, nilainya tidak bisa diubah`, line);
      if (t.ty === 'arr') this.err(`Array '${t.name}' harus diisi per elemen, contoh ${t.name}[0] = ...`, line);
      if (t.ty === 'obj' && !this.host.classes[t.cls]?.assign) this.err(`Objek '${t.name}' tidak bisa diisi dengan '='`, line);
      return;
    }
    if (t.k === 'method' && t.field) {
      if (!t.m?.set) this.err(`'.${t.name}' hanya bisa dibaca, tidak bisa diisi`, line);
      return;
    }
    if (t.k === 'index') {
      if (t.sidx && (t.obj.k !== 'id' || t.obj.rk > 1)) this.err('Karakter String hanya bisa diubah lewat variabelnya', line);
      if (t.ty === 'arr') this.err('Elemen ini masih berupa array; tambahkan indeks lagi', line);
      let base = t.obj;
      while (base.k === 'index') base = base.obj;
      if (base.k === 'id' && base.isConst) this.err(`'${base.name}' dideklarasikan const, isinya tidak bisa diubah`, line);
      return;
    }
    this.err("Sisi kiri harus berupa variabel (contoh: x = 5)", line);
  }

  // ----- ekspresi -----
  rx(n: Node) {
    n.bl = false;
    switch (n.k) {
      case 'num':
        n.ct = this.litCt(n);
        if (n.ty === 'int' && n.ct !== 'int') n.v = wrapAt(atOf(n.ct, this.wide), n.v);
        break;
      case 'str':
        n.ty = 'str';
        break;
      case 'id': {
        const v = this.lookup(n.name);
        if (v) {
          n.rk = v.g ? 1 : 0;
          n.idx = v.idx;
          n.st = v.st;
          n.cls = v.cls;
          n.dims = v.dims;
          n.isConst = v.isConst;
          n.ty = v.dims > 0 ? 'arr' : ST_RT[v.st];
          n.ct = v.dims > 0 ? 'arr' : v.st;
          if (v.carr) n.cz = true;
          break;
        }
        const c = this.host.consts[n.name];
        if (c) { n.rk = 2; n.cv = c.v; n.ty = c.ty; break; }
        const o = this.host.objects[n.name];
        if (o) { n.rk = 2; n.cv = o.inst; n.ty = 'obj'; n.cls = o.cls; break; }
        const f = this.funcs.get(n.name);
        if (f) { n.rk = 2; n.cv = f; n.ty = 'fn'; break; }
        if (this.host.fns[n.name]) this.err(`'${n.name}' adalah fungsi — panggil dengan tanda kurung: ${n.name}(...)`, n.line);
        const hint = this.host.idHints?.[n.name];
        if (hint) this.err(hint, n.line);
        this.err(`'${n.name}' belum dideklarasikan${this.suggest(n.name)}`, n.line);
        break;
      }
      case 'un':
        this.rx(n.e);
        if (this.isJson(n.e) && n.op !== '!' && n.op !== '&') n.e = this.jconv(n.e, n.op === '~' ? 'long' : 'float');
        if (n.e.ty === 'arr' || n.e.ty === 'void') this.err(`Operator '${n.op}' tidak bisa dipakai pada nilai ini`, n.line);
        n.ty = n.op === '&' ? n.e.ty : n.op === '!' ? 'bool' : n.op === '~' ? 'int' : n.e.ty === 'float' ? 'float' : 'int';
        if (n.op === '~' && n.e.ty === 'float') this.err("Operator '~' hanya untuk bilangan bulat", n.line);
        if (n.op === '&') n.ct = this.ctOf(n.e);
        else if (n.op === '!') n.ct = 'bool';
        else if (n.ty === 'int' || n.ty === 'float') {
          n.at = this.atOfNode(n.e);
          n.ct = AT_CT[n.at as AT];
        }
        n.bl = n.e.bl;
        break;
      case 'bin': {
        this.rx(n.l);
        this.rx(n.r);
        if (n.op === '|' && this.isJson(n.l) && !this.isJson(n.r)) {
          // doc["x"] | 0  → nilai bila ada & bertipe cocok, selain itu nilai bawaan
          if (n.r.ty === 'void' || n.r.ty === 'arr' || n.r.ty === 'obj') this.err("Nilai bawaan setelah '|' harus angka atau teks", n.line);
          n.k = 'jdef';
          n.ty = n.r.ty === 'char' ? 'int' : n.r.ty;
          n.dst = n.r.ty === 'str' ? 'String' : n.r.ty === 'float' ? 'float' : n.r.ty === 'bool' ? 'bool' : promoteCt(this.ctOf(n.r));
          n.ct = n.dst === 'String' ? 'str' : n.dst;
          n.bl = n.l.bl || n.r.bl;
          break;
        }
        if (this.isJson(n.l) || this.isJson(n.r)) {
          const other = this.isJson(n.l) ? n.r : n.l;
          const st = this.isJson(other) ? 'dyn' : other.ty === 'str' ? 'String' : 'float';
          if (this.isJson(n.l)) n.l = this.jconv(n.l, st);
          if (this.isJson(n.r)) n.r = this.jconv(n.r, st);
        }
        if (n.l.ty === 'void' || n.r.ty === 'void') this.err('Fungsi void tidak menghasilkan nilai untuk dihitung', n.line);
        const info = this.binInfo(n.op, n.l, n.r, n.line);
        n.m = info.m;
        n.at = info.at;
        n.lt = info.lt;
        n.rt = info.rt;
        n.ty = info.ty;
        n.ct = info.ct;
        n.bl = n.l.bl || n.r.bl;
        break;
      }
      case 'and':
      case 'or':
        this.rx(n.l);
        this.rx(n.r);
        n.ty = 'bool';
        n.bl = n.l.bl || n.r.bl;
        break;
      case 'assign': {
        this.rx(n.t);
        this.rx(n.v);
        if (n.t.k === 'index' && n.t.jidx) {
          // doc["k"] = nilai
          if (n.op !== '=') this.err(`Operator '${n.op}' belum didukung pada nilai JSON — tulis doc["k"] = doc["k"].as<int>() + ...`, n.line);
          if (n.v.ty === 'void' || n.v.ty === 'fn') this.err('Nilai ini tidak bisa disimpan ke dokumen JSON', n.line);
          if (n.v.ty === 'obj' && !this.isJson(n.v)) this.err('Objek ini tidak bisa disimpan ke dokumen JSON', n.line);
          n.jset = true;
          n.ty = 'obj';
          n.cls = 'JsonVariant';
          n.bl = n.t.bl || n.v.bl;
          break;
        }
        if (this.isJson(n.v) && n.t.ty !== 'obj') n.v = this.jconv(n.v, n.t.st ?? 'dyn');
        this.checkLvalue(n.t, n.line);
        if (n.t.k === 'method') {
          if (n.op !== '=') this.err(`Operator '${n.op}' belum didukung untuk data objek — tulis ${n.t.name} = ...`, n.line);
          if (n.v.ty === 'void' || n.v.ty === 'obj' || n.v.ty === 'arr') this.err(`'.${n.t.name}' tidak bisa diisi dengan nilai ini`, n.line);
          n.fset = true;
          n.ty = n.t.ty;
          n.bl = n.t.obj.bl || n.v.bl;
          break;
        }
        if (n.t.ty === 'obj') {
          if (n.op !== '=' || n.v.ty !== 'obj' || (this.isJson(n.t) !== this.isJson(n.v)) || (!this.isJson(n.t) && n.v.cls !== n.t.cls)) {
            this.err(`'${n.t.name}' bertipe ${n.t.cls}, tidak bisa diisi dengan nilai ini`, n.line);
          }
          n.oset = true;
          n.ty = 'obj';
          n.cls = n.t.cls;
          n.bl = n.t.bl || n.v.bl;
          break;
        }
        if (n.v.ty === 'void') this.err('Fungsi void tidak menghasilkan nilai untuk disimpan', n.line);
        n.ty = n.t.ty;
        n.st = n.t.st;
        n.ct = this.ctOf(n.t);
        // target larik char: simpan teks dengan kapasitas tetap
        if (n.t.k === 'id' && n.t.cz) n.carr = true;
        let vt: RT = n.v.ty;
        if (n.op !== '=') {
          n.bin = this.binInfo(n.op.slice(0, -1), n.t, n.v, n.line);
          vt = n.bin.ty;
        }
        if (n.st === 'String' && vt !== 'str') n.sconv = vt;
        if (n.st !== 'String' && vt === 'str') this.err('Teks (String) tidak bisa disimpan ke variabel angka', n.line);
        n.bl = n.t.bl || n.v.bl;
        break;
      }
      case 'incdec':
        this.rx(n.t);
        this.checkLvalue(n.t, n.line);
        if (!isNum(n.t.ty)) this.err(`'${n.op}' hanya untuk variabel angka`, n.line);
        n.ty = n.t.ty;
        n.st = n.t.st;
        n.ct = this.ctOf(n.t);
        n.bl = n.t.bl;
        break;
      case 'cond':
        this.rx(n.c);
        this.rx(n.a);
        this.rx(n.b);
        if (this.isJson(n.a) !== this.isJson(n.b)) {
          if (this.isJson(n.a)) n.a = this.jconv(n.a, n.b.ty === 'str' ? 'String' : 'dyn');
          if (this.isJson(n.b)) n.b = this.jconv(n.b, n.a.ty === 'str' ? 'String' : 'dyn');
        }
        n.ty = n.a.ty === n.b.ty ? n.a.ty
          : n.a.ty === 'str' || n.b.ty === 'str' ? 'str'
          : n.a.ty === 'float' || n.b.ty === 'float' ? 'float' : 'int';
        if (n.a.ty !== n.b.ty && isNum(n.a.ty) && isNum(n.b.ty)) n.ct = AT_CT[commonAt(this.atOfNode(n.a), this.atOfNode(n.b))];
        else if (n.a.ty === n.b.ty && isNum(n.a.ty)) n.ct = this.ctOf(n.a) === this.ctOf(n.b) ? this.ctOf(n.a) : AT_CT[commonAt(this.atOfNode(n.a), this.atOfNode(n.b))];
        n.bl = n.c.bl || n.a.bl || n.b.bl;
        break;
      case 'call': {
        let bl = false;
        for (const a of n.args) { this.rx(a); bl = bl || a.bl; }
        const f = this.funcs.get(n.name);
        if (f) {
          if (n.args.length > f.params.length || n.args.length < f.minArgs) {
            this.err(`Fungsi ${n.name}() butuh ${f.params.length} argumen, tetapi diberi ${n.args.length}`, n.line);
          }
          for (let i = n.args.length; i < f.params.length; i++) n.args.push(f.params[i].def);
          for (let i = 0; i < n.args.length; i++) {
            const p = f.params[i];
            if (this.isJson(n.args[i]) && p.st !== 'obj' && p.dims === 0) n.args[i] = this.jconv(n.args[i], p.st);
            const a = n.args[i];
            if (p.dims > 0 || p.st === 'obj' || a.ty === 'arr' || a.ty === 'obj') continue;
            if (a.ty === 'void') this.err(`Fungsi void tidak menghasilkan nilai untuk argumen ke-${i + 1} ${n.name}()`, n.line);
            if (p.st === 'String') {
              if (a.ty !== 'str') n.args[i] = this.toStringNode(a);
            } else if (a.ty === 'str') {
              this.err(`Argumen ke-${i + 1} untuk ${n.name}() harus berupa angka (${p.st}), tetapi diberi teks (String)`, n.line);
            }
          }
          n.fn = f;
          n.ty = ST_RT[f.ret];
          n.ct = f.ret;
          n.bl = true;
          break;
        }
        const b = this.host.fns[n.name];
        if (!b) this.err(`Fungsi '${n.name}()' tidak dikenal${this.suggest(n.name)}`, n.line);
        if (b.argc && (n.args.length < b.argc[0] || n.args.length > b.argc[1])) {
          const want = b.argc[0] === b.argc[1] ? `${b.argc[0]}` : `${b.argc[0]}–${b.argc[1]}`;
          this.err(`${n.name}() butuh ${want} argumen, tetapi diberi ${n.args.length}`, n.line);
        }
        if (!b.json) this.plainArgs(n.args);
        if (b.cb) this.checkCallback(b.cb, n.args, `${n.name}()`, n.line);
        n.b = b;
        if (b.ret === 'obj' && b.cls) n.cls = b.cls;
        n.ty = b.ret === 'same' ? n.args[0]?.ty ?? 'int'
          : b.ret === 'num' ? (n.args.some((a: Node) => a.ty === 'float') ? 'float' : 'int')
          : b.ret;
        if (n.ty === 'char' || n.ty === 'bool') n.ty = b.ret === 'same' || b.ret === 'num' ? 'int' : n.ty;
        if (b.ct) n.ct = b.ct;
        else if ((b.ret === 'same' || b.ret === 'num') && n.args.length && n.args.every((a: Node) => isNum(a.ty))) {
          n.ct = AT_CT[n.args.map((a: Node) => this.atOfNode(a)).reduce(commonAt)];
        }
        n.bl = bl || !!b.bl;
        break;
      }
      case 'method': {
        this.rx(n.obj);
        let bl = n.obj.bl;
        for (const a of n.args) { this.rx(a); bl = bl || a.bl; }
        let m: Method | undefined;
        if (n.obj.ty === 'str') {
          m = Object.prototype.hasOwnProperty.call(STR_METHODS, n.name) ? STR_METHODS[n.name] : undefined;
          if (!m) this.err(`String tidak punya fungsi .${n.name}()`, n.line);
          if (m.mut) {
            if (n.obj.k !== 'id' || n.obj.rk > 1) this.err(`.${n.name}() hanya bisa dipanggil pada variabel String`, n.line);
            if (n.obj.isConst) this.err(`'${n.obj.name}' const, tidak bisa diubah dengan .${n.name}()`, n.line);
            n.wb = true;
          }
        } else if (n.obj.ty === 'obj') {
          const ms = this.host.classes[n.obj.cls]?.methods;
          m = ms && Object.prototype.hasOwnProperty.call(ms, n.name) ? ms[n.name] : undefined;
          if (!m) {
            const what = n.field ? `data .${n.name}` : `fungsi .${n.name}()`;
            this.err(`${n.obj.cls} tidak punya ${what}${this.suggestMethod(n.obj.cls, n.name)}`, n.line);
          }
        } else {
          this.err(`.${n.name}${n.field ? '' : '()'} tidak bisa dipakai pada nilai ini`, n.line);
        }
        if (n.field && !m.field) this.err(`'.${n.name}' harus dipanggil dengan tanda kurung: .${n.name}()`, n.line);
        if (!n.field && m.field) this.err(`'.${n.name}' adalah data, bukan fungsi — tulis tanpa tanda kurung`, n.line);
        if (m.argc && (n.args.length < m.argc[0] || n.args.length > m.argc[1])) {
          this.err(`.${n.name}() diberi ${n.args.length} argumen — jumlahnya tidak sesuai`, n.line);
        }
        if (!(n.obj.ty === 'obj' && this.host.classes[n.obj.cls]?.json)) this.plainArgs(n.args);
        if (m.cb) this.checkCallback(m.cb, n.args, `.${n.name}()`, n.line);
        if (n.targ && !m.tret && !m.tmpl) this.err(`.${n.name}<...>() tidak memakai argumen template`, n.line);
        n.m = m;
        n.ty = m.ret === 'same' ? n.args[0]?.ty ?? 'int' : m.ret;
        if (m.ct) n.ct = m.ct;
        if (m.tret && n.targ) {
          if (n.targ.cls) {
            n.ty = 'obj';
            n.cls = n.targ.cls;
          } else {
            n.ty = ST_RT[n.targ.base] ?? 'int';
            n.ct = n.targ.base === 'String' ? 'str' : n.targ.base;
          }
        }
        if (m.ret === 'obj' && m.cls) n.cls = m.cls;
        if (m.ret === 'arr') {
          n.st = m.st ?? 'byte';
          n.dims = m.dims ?? 1;
        }
        if (n.wb && n.obj.cz) n.carr = true;
        n.bl = bl || !!m.bl;
        break;
      }
      case 'index':
        this.rx(n.obj);
        this.rx(n.idx);
        // larik char: indeks bekerja pada seluruh kapasitas (termasuk NUL)
        if (n.obj.k === 'id' && n.obj.cz) {
          n.obj.cz = false;
          n.carr = true;
        }
        if (this.isJson(n.obj)) {
          // doc["kunci"] / arr[0] → JsonVariant
          if (this.isJson(n.idx)) n.idx = this.jconv(n.idx, 'dyn');
          else if (n.idx.ty !== 'str' && !isNum(n.idx.ty)) this.err('Kunci JSON harus berupa teks atau angka', n.line);
          n.jidx = true;
          n.ty = 'obj';
          n.cls = 'JsonVariant';
          n.st = 'obj';
          n.dims = 0;
          n.ct = 'obj';
          n.bl = n.obj.bl || n.idx.bl;
          break;
        }
        if (n.obj.ty === 'arr') {
          n.st = n.obj.st;
          n.cls = n.obj.cls;
          n.dims = n.obj.dims - 1;
          n.ty = n.dims > 0 ? 'arr' : ST_RT[n.st];
        } else if (n.obj.ty === 'str') {
          n.ty = 'char';
          n.st = 'char';
          n.dims = 0;
          n.sidx = true;
        } else this.err('Tanda [ ] hanya untuk array atau String', n.line);
        n.ct = n.dims > 0 ? 'arr' : n.st;
        if (!isNum(n.idx.ty)) this.err('Indeks array harus berupa angka', n.line);
        n.bl = n.obj.bl || n.idx.bl;
        break;
      case 'cast':
        this.rx(n.e);
        if (n.type.ptr) {
          // (uint8_t *) data, (const char*) teks: cast pointer tidak mengubah nilai
          n.pcast = true;
          n.ty = n.e.ty;
          n.st = n.e.st;
          n.dims = n.e.dims;
          n.cls = n.e.cls;
          n.ct = n.e.ct;
          n.bl = n.e.bl;
          break;
        }
        if (this.isJson(n.e)) n.e = this.jconv(n.e, n.type.base === 'obj' ? 'dyn' : n.type.base);
        n.st = n.type.base;
        n.from = n.e.ty;
        n.ty = ST_RT[n.st] ?? 'int';
        n.ct = n.st === 'String' ? 'str' : n.st;
        n.bl = n.e.bl;
        break;
      case 'sizeof':
        if (n.type) {
          n.k = 'num';
          n.v = stSize(n.type.base, this.wide) ?? 2;
          n.ty = 'int';
        } else {
          this.rx(n.e);
          if (n.e.k === 'id' && n.e.cz) {
            n.e.cz = false;
            n.carr = true;
          }
          n.ty = 'int';
        }
        n.ct = 'uint'; // size_t
        break;
      case 'comma':
        for (const x of n.list) { this.rx(x); n.bl = n.bl || x.bl; }
        n.ty = n.list[n.list.length - 1].ty;
        n.ct = this.ctOf(n.list[n.list.length - 1]);
        break;
      default:
        this.err('Ekspresi ini tidak didukung', n.line);
    }
  }

  suggestMethod(cls: string, name: string): string {
    const ms = Object.keys(this.host.classes[cls]?.methods ?? {});
    const hit = ms.find((m) => m.toLowerCase() === name.toLowerCase());
    return hit ? ` — maksudmu .${hit}()?` : '';
  }
}

export function compile(src: string, host: Host): Program {
  const classes: Record<string, string> = {};
  for (const [name, c] of Object.entries(host.classes)) if (c.header || c.builtinType) classes[name] = c.header;
  const ast = parse(src, classes, host.kind);
  return new Resolver(host).run(ast);
}

// ───────────────────────── Interpreter ─────────────────────────

type G<T> = Generator<void, T, void>;

export class Interp {
  /** jam simulasi (µs) */
  clock = 0;
  /** batas jam untuk frame ini */
  deadline = 0;
  /** jatah iterasi sebelum wajib jeda */
  budget = 0;
  line = 0;
  globals: any[];
  frame: any[] = [];
  ret: any = 0;
  depth = 0;
  /** jam saat boot terakhir (deep sleep mengulang millis() dari 0) */
  bootClock = 0;
  /** ESP32: int 32-bit; Uno: int 16-bit */
  wide: boolean;
  /** debugger aktif (null = mode biasa, tanpa pemeriksaan per pernyataan) */
  dbg: DebugHook | null = null;
  /** kedalaman interupsi/callback asinkron yang sedang berjalan (0 = kode biasa) */
  irqLevel = 0;

  constructor(public prog: Program, public host: Host) {
    this.globals = new Array(prog.nGlobals).fill(0);
    this.wide = host.kind === 'esp32';
  }

  rte(msg: string): SketchError {
    return new SketchError(msg, this.line);
  }

  /** batasi panjang String (memori papan terbatas); peringatan sekali */
  capStr(s: string): string {
    if (s.length <= MAX_STR_LEN) return s;
    this.host.warn(
      `Baris ${this.line}: String terlalu panjang (lebih dari ${MAX_STR_LEN} karakter) — teks dipotong. Di papan asli memori akan habis.`,
      'strcap',
    );
    return s.slice(0, MAX_STR_LEN);
  }

  *main(): G<void> {
    for (const w of this.prog.warnings ?? []) this.host.warn(w, 'compile:' + w);
    let kept: any[] | null = null;
    for (;;) {
      for (const s of this.prog.inits) {
        if (s.bl) yield* this.execG(s);
        else this.execS(s);
      }
      // bangun dari deep sleep: variabel RTC_DATA_ATTR tidak diinisialisasi ulang
      if (kept) (this.prog.rtc ?? []).forEach((slot, i) => { this.globals[slot] = kept![i]; });
      try {
        yield* this.schedule();
        return;
      } catch (e) {
        if (!(e instanceof DeepSleepSignal) || !this.host.deepSleep) throw e;
        kept = (this.prog.rtc ?? []).map((slot) => this.globals[slot]);
        this.tasks = [];
        this.frame = [];
        this.depth = 0;
        this.ret = 0;
        yield* this.host.deepSleep(this);
        this.globals.fill(0);
        this.bootClock = this.clock;
        // bangun seketika (mis. tombol ext0 sudah aktif): tetap beri jeda agar tidak berputar tanpa henti
        if (this.clock >= this.deadline || --this.budget < 0) yield;
      }
    }
  }

  // ----- tugas FreeRTOS -----
  /** tugas lain selain loopTask */
  tasks: Task[] = [];
  /** tugas yang sedang berjalan */
  cur: Task | null = null;
  private loaded = false;
  private nextTaskId = 1;

  /** banyak tugas aktif: delay() menyerahkan CPU ke tugas lain */
  get multitask(): boolean {
    return this.tasks.length > 0;
  }

  private *loopTask(): G<void> {
    yield* this.callG(this.prog.funcs.get('setup')!, []);
    const loop = this.prog.funcs.get('loop')!;
    for (;;) {
      yield* this.callG(loop, []);
      this.clock += LOOP_US;
      if (this.clock >= this.deadline || --this.budget < 0) yield* this.tick();
    }
  }

  private save(t: Task) {
    t.frame = this.frame;
    t.depth = this.depth;
    t.ret = this.ret;
    t.line = this.line;
    t.clock = this.clock;
  }

  private load(t: Task) {
    this.frame = t.frame;
    this.depth = t.depth;
    this.ret = t.ret;
    this.line = t.line;
    this.clock = t.clock;
  }

  /** buat tugas baru; berjalan mulai jam saat ini */
  spawnTask(f: FuncInfo, name: string, param: any, core: number): number {
    const id = this.nextTaskId++;
    const t: Task = { id, name, gen: null as any, core, done: false, suspended: false, frame: [], depth: 0, ret: 0, line: f.line, clock: this.clock };
    const self = this;
    t.gen = (function* () {
      try {
        yield* self.callG(f, [param]);
        self.host.warn(`Tugas "${name}" selesai tanpa vTaskDelete(NULL) — di ESP32 asli ini membuat papan crash. Akhiri tugas dengan for (;;) { … } atau vTaskDelete(NULL).`, 'task-return:' + name);
      } catch (e) {
        if (!(e instanceof TaskExit)) throw e;
      }
    })();
    this.tasks.push(t);
    return id;
  }

  /** hentikan tugas lain (vTaskDelete(handle)) */
  killTask(id: number): boolean {
    const t = this.tasks.find((x) => x.id === id && !x.done);
    if (!t) return false;
    if (t === this.cur) throw new TaskExit();
    t.done = true;
    t.gen.return(undefined);
    return true;
  }

  suspendTask(id: number, on: boolean): boolean {
    const t = id === 0 ? this.cur : this.tasks.find((x) => x.id === id) ?? null;
    if (!t) return false;
    t.suspended = on;
    return true;
  }

  /** penjadwal: tugas dengan jam paling awal berjalan lebih dulu (seakan semua berjalan bersamaan) */
  private *schedule(): G<void> {
    const main: Task = { id: 0, name: 'loopTask', gen: this.loopTask(), core: 1, done: false, suspended: false, frame: this.frame, depth: this.depth, ret: this.ret, line: this.line, clock: this.clock };
    this.tasks = [];
    this.cur = main;
    this.loaded = true;
    for (;;) {
      if (!this.tasks.length) {
        // jalur cepat tanpa tugas tambahan
        if (this.cur !== main) { this.load(main); this.cur = main; this.loaded = true; }
        if (main.done) return;
        let r: IteratorResult<void, any>;
        try {
          r = main.gen.next();
        } catch (e) {
          if (!(e instanceof TaskExit)) throw e;
          main.done = true;
          return;
        }
        if (r.done) return;
        if (!this.tasks.length) yield;
        continue;
      }
      this.tasks = this.tasks.filter((t) => !t.done);
      const all = main.done ? this.tasks : [main, ...this.tasks];
      if (!all.length) return;
      // jam tiap tugas: tugas aktif membawa jamnya di this.clock
      let pick: Task | null = null;
      let pc = Infinity;
      for (const t of all) {
        if (t.suspended) continue;
        const c = t === this.cur && this.loaded ? this.clock : t.clock;
        if (c < pc) { pc = c; pick = t; }
      }
      if (!pick) {
        // semua tugas ditangguhkan: jam tetap berjalan
        if (this.loaded && this.cur) this.save(this.cur);
        this.loaded = false;
        this.clock = Math.max(this.clock, this.deadline);
        yield;
        continue;
      }
      if (pc >= this.deadline || this.budget < 0) {
        if (this.loaded && this.cur) this.save(this.cur);
        this.loaded = false;
        this.clock = pc;
        yield;
        if (this.host.irq) {
          // interupsi di batas frame berjalan atas nama tugas paling awal
          this.load(pick);
          this.cur = pick;
          this.loaded = true;
          yield* this.runIrq(this.host.irq);
        }
        continue;
      }
      if (this.cur !== pick || !this.loaded) {
        if (this.loaded && this.cur) this.save(this.cur);
        this.load(pick);
        this.cur = pick;
        this.loaded = true;
      }
      let r: IteratorResult<void, any>;
      try {
        r = pick.gen.next();
      } catch (e) {
        if (!(e instanceof TaskExit)) throw e;
        r = { done: true, value: undefined };
      }
      if (r.done) {
        pick.done = true;
        this.save(pick);
        this.loaded = false;
        this.clock = pick.clock;
      }
      // debugger berhenti di tugas ini: seluruh papan ikut berhenti (jangan jalankan tugas lain)
      if (this.dbg !== null && this.dbg.paused) yield;
    }
  }

  // ----- operator -----
  binop(n: Node, a: any, b: any): any {
    if (n.m === 's') {
      if (n.op === '+') return this.capStr(toStr(a, n.lt) + toStr(b, n.rt));
    }
    const at: AT | undefined = n.at;
    if (!at && n.m === 'c') {
      // objek pustaka yang bisa dibandingkan (err == DeserializationError::Ok)
      if (a !== null && typeof a === 'object' && typeof a.toCmp === 'function') a = a.toCmp();
      if (b !== null && typeof b === 'object' && typeof b.toCmp === 'function') b = b.toCmp();
    }
    // "usual arithmetic conversions": kedua operand diubah ke tipe bersama
    if (at && at !== 'f') {
      a = wrapAt(at, a);
      if (n.op !== '<<' && n.op !== '>>') b = wrapAt(at, b);
      else b = Math.trunc(b);
    }
    switch (n.op) {
      case '+': return at ? wrapAt(at, a + b) : a + b;
      case '-': return at ? wrapAt(at, a - b) : a - b;
      case '*':
        if (at === 'i32' || at === 'u32') return wrapAt(at, Math.imul(a, b));
        return at ? wrapAt(at, a * b) : a * b;
      case '/':
        if (n.m === 'f') return a / b;
        if (b === 0) { this.host.warn(`Baris ${this.line}: pembagian dengan nol (hasil dianggap 0)`, 'div0'); return 0; }
        return at ? wrapAt(at, Math.trunc(a / b)) : Math.trunc(a / b);
      case '%':
        if (b === 0 && n.m !== 'f') { this.host.warn(`Baris ${this.line}: sisa bagi dengan nol (hasil dianggap 0)`, 'mod0'); return 0; }
        return at && at !== 'f' ? wrapAt(at, a % b) : a % b;
      case '==': return a === b ? 1 : 0;
      case '!=': return a !== b ? 1 : 0;
      case '<': return a < b ? 1 : 0;
      case '>': return a > b ? 1 : 0;
      case '<=': return a <= b ? 1 : 0;
      case '>=': return a >= b ? 1 : 0;
      case '&': return at ? wrapAt(at, a & b) : a & b;
      case '|': return at ? wrapAt(at, a | b) : a | b;
      case '^': return at ? wrapAt(at, a ^ b) : a ^ b;
      case '<<': {
        const bits = at === 'i16' || at === 'u16' ? 16 : 32;
        if (b < 0 || b >= bits) return 0;
        return at ? wrapAt(at, a << b) : a << b;
      }
      case '>>': {
        const bits = at === 'i16' || at === 'u16' ? 16 : 32;
        const uns = at === 'u16' || at === 'u32';
        if (b < 0 || b >= bits) return uns || a >= 0 ? 0 : -1;
        if (at === 'u32') return a >>> b; // geser logis untuk unsigned
        return a >> b;
      }
    }
    throw this.rte(`Operator '${n.op}' tidak didukung`);
  }

  unop(n: Node, v: any): any {
    switch (n.op) {
      case '&': return v;
      case '-': return n.at && n.at !== 'f' ? wrapAt(n.at, -v) : -v;
      case '+': return +v;
      case '!': return truthy(v) ? 0 : 1;
      default: return n.at && n.at !== 'f' ? wrapAt(n.at, ~v) : ~v;
    }
  }

  cast(n: Node, v: any): any {
    if (n.pcast) return v;
    if (n.st === 'String') return Array.isArray(v) ? bytesToStr(v) : toStr(v, n.from);
    if (n.from === 'str') return coerce(n.st, parseFloat(v) || 0, this.wide);
    return coerce(n.st, v, this.wide);
  }

  bounds(arr: any, idx: number) {
    if (!Array.isArray(arr)) throw this.rte('Nilai ini bukan array');
    if (!(idx >= 0 && idx < arr.length)) {
      throw this.rte(`Indeks array di luar batas: indeks ${idx}, padahal ukuran array ${arr.length} (indeks 0–${arr.length - 1})`);
    }
  }

  /** larik char: indeks harus di dalam kapasitas */
  cbounds(s: string, idx: number) {
    if (!(idx >= 0 && idx < s.length)) {
      throw this.rte(`Indeks array di luar batas: indeks ${idx}, padahal ukuran larik char ${s.length} (indeks 0–${s.length - 1})`);
    }
  }

  /** tulis teks ke larik char berkapasitas tetap (sisa diisi NUL, selalu ada ruang untuk NUL penutup) */
  fitCarr(v: string, cap: number): string {
    const s = v.length >= cap ? v.slice(0, Math.max(0, cap - 1)) : v;
    return s + '\0'.repeat(cap - s.length);
  }

  variant(): VariantOps {
    const v = this.host.variant;
    if (!v) throw this.rte('Nilai JSON tidak didukung di papan ini');
    return v;
  }

  /**
   * Panggil fungsi sketsa sebagai callback dari dalam pustaka (server.handleClient(), client.loop()…).
   * Dipakai dari Builtin/Method bertanda gen: `yield* it.invoke(f, args)`.
   */
  *invoke(f: FuncInfo, args: any[]): G<any> {
    const line = this.line;
    const r = yield* this.callG(f, args);
    this.line = line;
    return r;
  }

  /** tulis ke argumen keluaran (String json; serializeJson(doc, json)) — variabel String atau larik char */
  assignTo(target: Node, v: string): boolean {
    if (target.k !== 'id' || target.rk > 1 || target.ty !== 'str') return false;
    if (target.isConst) throw this.rte(`'${target.name}' dideklarasikan const, isinya tidak bisa diubah`);
    const cur = this.getVar(target);
    if (target.cz) this.setVar(target, this.fitCarr(v, (cur as string).length));
    else this.setVar(target, this.capStr(v));
    return true;
  }

  /** titik jeda: serahkan ke frame berikutnya, lalu layani interupsi yang tertunda */
  *tick(): G<void> {
    yield;
    const h = this.host.irq;
    if (h) yield* this.runIrq(h);
  }

  /** jalankan pemeriksa interupsi host; irqLevel menandai kode ISR untuk debugger */
  private *runIrq(h: (it: Interp) => Generator<void, void, void>): G<void> {
    this.irqLevel++;
    try {
      yield* h(this);
    } finally {
      this.irqLevel--;
    }
  }

  /** jalankan generator pustaka sampai selesai (jalur sinkron; titik jeda diabaikan) */
  drain(g: Generator<any, any, any>): any {
    for (;;) {
      const x = g.next();
      if (x.done) return x.value;
    }
  }

  loadIndex(n: Node, arr: any, idx: number): any {
    if (n.jidx) return this.variant().index(arr, idx);
    idx = idx | 0;
    if (n.sidx) {
      if (n.carr) this.cbounds(arr, idx);
      return idx >= 0 && idx < arr.length ? arr.charCodeAt(idx) : 0;
    }
    this.bounds(arr, idx);
    return arr[idx];
  }

  getVar(t: Node): any {
    return t.rk === 0 ? this.frame[t.idx] : this.globals[t.idx];
  }

  setVar(t: Node, v: any) {
    if (t.rk === 0) this.frame[t.idx] = v;
    else this.globals[t.idx] = v;
  }

  /** simpan ke target assignment (id atau index), kembalikan nilai tersimpan */
  store(n: Node, arr: any, idx: number, v: any): any {
    const t = n.t;
    if (n.jset) {
      const ref = this.variant().index(arr, idx);
      this.variant().set(ref, v, n.v.ty);
      return ref;
    }
    if (n.oset) {
      this.setVar(t, v);
      return v;
    }
    if (t.k === 'id') {
      if (n.carr) {
        const cur: string = this.getVar(t);
        if (n.bin) v = this.binop(n.bin, cstr(cur), v);
        v = n.sconv ? toStr(v, n.sconv) : String(v);
        this.setVar(t, this.fitCarr(v, cur.length));
        return cstr(this.getVar(t));
      }
      if (n.bin) v = this.binop(n.bin, this.getVar(t), v);
      v = n.sconv ? toStr(v, n.sconv) : coerce(n.st, v, this.wide);
      this.setVar(t, v);
      return v;
    }
    idx = idx | 0;
    if (t.sidx) {
      const s: string = arr;
      if (t.carr) this.cbounds(s, idx);
      else if (idx < 0 || idx >= s.length) return 0;
      if (n.bin) v = this.binop(n.bin, s.charCodeAt(idx), v);
      v = coerce('char', v) & 0xff;
      this.setVar(t.obj, s.substring(0, idx) + String.fromCharCode(v) + s.substring(idx + 1));
      return v;
    }
    this.bounds(arr, idx);
    if (n.bin) v = this.binop(n.bin, arr[idx], v);
    v = n.sconv ? toStr(v, n.sconv) : coerce(n.st, v, this.wide);
    arr[idx] = v;
    return v;
  }

  incdec(n: Node, arr: any, idx: number): any {
    const t = n.t;
    const d = n.op === '++' ? 1 : -1;
    if (t.k === 'id') {
      const old = this.getVar(t);
      const nv = coerce(n.st, old + d, this.wide);
      this.setVar(t, nv);
      return n.prefix ? nv : old;
    }
    idx = idx | 0;
    if (t.sidx) {
      if (!t.carr) throw this.rte('++/-- pada karakter String tidak didukung');
      const s: string = arr;
      this.cbounds(s, idx);
      const old = s.charCodeAt(idx);
      const nv = coerce('char', old + d) & 0xff;
      this.setVar(t.obj, s.substring(0, idx) + String.fromCharCode(nv) + s.substring(idx + 1));
      return n.prefix ? coerce('char', nv) : coerce('char', old);
    }
    this.bounds(arr, idx);
    const old = arr[idx];
    const nv = coerce(n.st, old + d, this.wide);
    arr[idx] = nv;
    return n.prefix ? nv : old;
  }

  sizeOf(n: Node): number {
    const v = this.ev(n.e);
    const unit = stSize(n.e.st, this.wide) ?? (n.e.ty === 'float' ? 4 : this.wide ? 4 : 2);
    if (Array.isArray(v)) {
      let count = 1;
      let a: any = v;
      while (Array.isArray(a)) { count *= a.length; a = a[0]; }
      return count * unit;
    }
    if (typeof v === 'string') return n.carr ? v.length : v.length + 1;
    return unit;
  }

  callMethod(n: Node, self: any, args: any[]): any {
    const r = n.m.fn(self, args, this, n);
    if (n.wb) {
      this.setVar(n.obj, n.carr ? this.fitCarr(r, (this.getVar(n.obj) as string).length) : r);
      return undefined;
    }
    return r;
  }

  // ----- evaluasi sinkron (tanpa titik jeda) -----
  ev(n: Node): any {
    switch (n.k) {
      case 'num':
      case 'str':
        return n.v;
      case 'id': {
        const v = n.rk === 0 ? this.frame[n.idx] : n.rk === 1 ? this.globals[n.idx] : n.cv;
        return n.cz ? cstr(v) : v;
      }
      case 'bin':
        return this.binop(n, this.ev(n.l), this.ev(n.r));
      case 'and':
        return truthy(this.ev(n.l)) && truthy(this.ev(n.r)) ? 1 : 0;
      case 'or':
        return truthy(this.ev(n.l)) || truthy(this.ev(n.r)) ? 1 : 0;
      case 'un':
        return this.unop(n, this.ev(n.e));
      case 'assign': {
        if (n.fset) {
          const self = this.ev(n.t.obj);
          const v = this.ev(n.v);
          n.t.m.set(self, v, this);
          return v;
        }
        if (n.t.k === 'id') return this.store(n, null, 0, this.ev(n.v));
        const arr = this.ev(n.t.obj);
        const idx = this.ev(n.t.idx);
        return this.store(n, arr, idx, this.ev(n.v));
      }
      case 'incdec':
        if (n.t.k === 'id') return this.incdec(n, null, 0);
        return this.incdec(n, this.ev(n.t.obj), this.ev(n.t.idx));
      case 'cond':
        return truthy(this.ev(n.c)) ? this.ev(n.a) : this.ev(n.b);
      case 'call': {
        const a = n.args;
        const args = new Array(a.length);
        for (let i = 0; i < a.length; i++) args[i] = this.ev(a[i]);
        return n.b.gen ? this.drain(n.b.fn(args, this, n)) : n.b.fn(args, this, n);
      }
      case 'method': {
        const self = this.ev(n.obj);
        const a = n.args;
        const args = new Array(a.length);
        for (let i = 0; i < a.length; i++) args[i] = this.ev(a[i]);
        if (n.m.gen) return this.drain(n.m.fn(self, args, this, n));
        return this.callMethod(n, self, args);
      }
      case 'jconv':
        return this.variant().conv(this.ev(n.e), n.st, this.wide);
      case 'jdef':
        return this.variant().orDefault(this.ev(n.l), this.ev(n.r), n.r.ty, n.dst, this.wide);
      case 'index':
        return this.loadIndex(n, this.ev(n.obj), this.ev(n.idx));
      case 'cast':
        return this.cast(n, this.ev(n.e));
      case 'comma': {
        let v: any;
        for (const x of n.list) v = this.ev(x);
        return v;
      }
      case 'sizeof':
        return this.sizeOf(n);
    }
    throw this.rte('Ekspresi tidak dikenal');
  }

  // ----- evaluasi generator (boleh jeda) -----
  *evg(n: Node): G<any> {
    if (!n.bl) return this.ev(n);
    switch (n.k) {
      case 'call': {
        const a = n.args;
        const args = new Array(a.length);
        for (let i = 0; i < a.length; i++) args[i] = a[i].bl ? yield* this.evg(a[i]) : this.ev(a[i]);
        if (n.fn) {
          const r = yield* this.callG(n.fn, args);
          this.line = n.line;
          return r;
        }
        const r = n.b.gen ? yield* n.b.fn(args, this, n) : n.b.fn(args, this, n);
        if (this.clock >= this.deadline) yield* this.tick();
        return r;
      }
      case 'method': {
        const self = n.obj.bl ? yield* this.evg(n.obj) : this.ev(n.obj);
        const a = n.args;
        const args = new Array(a.length);
        for (let i = 0; i < a.length; i++) args[i] = a[i].bl ? yield* this.evg(a[i]) : this.ev(a[i]);
        const r = n.m.gen ? yield* n.m.fn(self, args, this, n) : this.callMethod(n, self, args);
        if (this.clock >= this.deadline) yield* this.tick();
        return r;
      }
      case 'jconv':
        return this.variant().conv(yield* this.evg(n.e), n.st, this.wide);
      case 'jdef': {
        const l = n.l.bl ? yield* this.evg(n.l) : this.ev(n.l);
        const r = n.r.bl ? yield* this.evg(n.r) : this.ev(n.r);
        return this.variant().orDefault(l, r, n.r.ty, n.dst, this.wide);
      }
      case 'bin': {
        const l = n.l.bl ? yield* this.evg(n.l) : this.ev(n.l);
        const r = n.r.bl ? yield* this.evg(n.r) : this.ev(n.r);
        return this.binop(n, l, r);
      }
      case 'and': {
        const l = n.l.bl ? yield* this.evg(n.l) : this.ev(n.l);
        if (!truthy(l)) return 0;
        const r = n.r.bl ? yield* this.evg(n.r) : this.ev(n.r);
        return truthy(r) ? 1 : 0;
      }
      case 'or': {
        const l = n.l.bl ? yield* this.evg(n.l) : this.ev(n.l);
        if (truthy(l)) return 1;
        const r = n.r.bl ? yield* this.evg(n.r) : this.ev(n.r);
        return truthy(r) ? 1 : 0;
      }
      case 'un':
        return this.unop(n, yield* this.evg(n.e));
      case 'assign': {
        if (n.fset) {
          const self = n.t.obj.bl ? yield* this.evg(n.t.obj) : this.ev(n.t.obj);
          const v = n.v.bl ? yield* this.evg(n.v) : this.ev(n.v);
          n.t.m.set(self, v, this);
          return v;
        }
        if (n.t.k === 'id') return this.store(n, null, 0, yield* this.evg(n.v));
        const arr = n.t.obj.bl ? yield* this.evg(n.t.obj) : this.ev(n.t.obj);
        const idx = n.t.idx.bl ? yield* this.evg(n.t.idx) : this.ev(n.t.idx);
        const v = n.v.bl ? yield* this.evg(n.v) : this.ev(n.v);
        return this.store(n, arr, idx, v);
      }
      case 'incdec': {
        if (n.t.k === 'id') return this.incdec(n, null, 0);
        const arr = n.t.obj.bl ? yield* this.evg(n.t.obj) : this.ev(n.t.obj);
        const idx = n.t.idx.bl ? yield* this.evg(n.t.idx) : this.ev(n.t.idx);
        return this.incdec(n, arr, idx);
      }
      case 'cond': {
        const c = n.c.bl ? yield* this.evg(n.c) : this.ev(n.c);
        const x = truthy(c) ? n.a : n.b;
        return x.bl ? yield* this.evg(x) : this.ev(x);
      }
      case 'index': {
        const arr = n.obj.bl ? yield* this.evg(n.obj) : this.ev(n.obj);
        const idx = n.idx.bl ? yield* this.evg(n.idx) : this.ev(n.idx);
        return this.loadIndex(n, arr, idx);
      }
      case 'cast':
        return this.cast(n, yield* this.evg(n.e));
      case 'comma': {
        let v: any;
        for (const x of n.list) v = x.bl ? yield* this.evg(x) : this.ev(x);
        return v;
      }
    }
    return this.ev(n);
  }

  // ----- deklarasi -----
  evList(n: Node): any {
    if (n.k !== 'initlist') return this.ev(n);
    return n.items.map((x: Node) => this.evList(x));
  }
  *evListG(n: Node): G<any> {
    if (n.k !== 'initlist') return n.bl ? yield* this.evg(n) : this.ev(n);
    const out: any[] = [];
    for (const x of n.items) out.push(yield* this.evListG(x));
    return out;
  }

  makeArray(sizes: (number | null)[], level: number, d: Node, init: any[] | undefined): any[] {
    let n = sizes[level];
    if (n == null) n = init ? init.length : 0;
    if (!(n >= 0) || n > MAX_ARRAY_ELEMS) throw this.rte(`Ukuran array '${d.name}' tidak valid (${n})`);
    if (init && init.length > n) throw this.rte(`Array '${d.name}' berukuran ${n} tetapi diisi ${init.length} nilai`);
    const a = new Array(n);
    const last = level === sizes.length - 1;
    for (let i = 0; i < n; i++) {
      const iv = init ? init[i] : undefined;
      if (!last) a[i] = this.makeArray(sizes, level + 1, d, Array.isArray(iv) ? iv : undefined);
      else if (d.st === 'obj') a[i] = this.host.classes[d.cls].make([], this);
      else if (d.st === 'String') a[i] = iv === undefined ? '' : String(iv);
      else a[i] = coerce(d.st, iv ?? 0, this.wide);
    }
    return a;
  }

  /** batas jumlah elemen (seperti RAM papan) — cegah tab membeku karena array raksasa */
  checkAlloc(d: Node, total: number, unit: number) {
    if (!(total <= MAX_ARRAY_ELEMS)) {
      throw this.rte(
        `Array '${d.name}' terlalu besar (${total} elemen) — simulator membatasi ${MAX_ARRAY_ELEMS} elemen per array. RAM Arduino Uno hanya 2 KB (2048 byte).`,
      );
    }
    const bytes = total * unit;
    if (!this.wide && bytes > 2048) {
      this.host.warn(
        `Baris ${this.line}: array '${d.name}' memakai ${bytes} byte — lebih besar dari RAM Arduino Uno (2048 byte). Di papan asli sketsa ini akan macet/reset.`,
        'ram:' + d.name,
      );
    }
  }

  storeDecl(d: Node, dims: (number | null)[] | null, init: any, ctor: any[] | undefined) {
    let val: any;
    if (dims) {
      if (dims[0] == null && !Array.isArray(init)) throw this.rte(`Ukuran array '${d.name}' belum ditentukan`);
      let total = 1;
      for (let i = 0; i < dims.length; i++) {
        const k = dims[i] ?? (i === 0 && Array.isArray(init) ? init.length : 1);
        if (!(k >= 0)) throw this.rte(`Ukuran array '${d.name}' tidak valid (${k})`);
        total *= k;
      }
      this.checkAlloc(d, total, d.st === 'String' ? 6 : stSize(d.st, this.wide) ?? 2);
      val = this.makeArray(dims, 0, d, Array.isArray(init) ? init : undefined);
    } else if (d.carr) {
      // char buf[N]: teks sepanjang kapasitas, sisa diisi NUL
      const txt = init === undefined ? '' : String(init);
      const cap = d.cdim ? this.ev(d.cdim) | 0 : init === undefined ? -1 : txt.length + 1;
      if (cap < 0) throw this.rte(`Ukuran array '${d.name}' belum ditentukan`);
      if (cap === 0 && !d.cdim) throw this.rte(`Ukuran array '${d.name}' tidak valid (0)`);
      this.checkAlloc(d, cap, 1);
      if (txt.length + 1 > cap) {
        throw this.rte(`Teks "${txt.length > 20 ? txt.slice(0, 20) + '…' : txt}" butuh ${txt.length + 1} karakter (termasuk NUL penutup), tetapi '${d.name}' hanya berukuran ${cap}`);
      }
      val = txt + '\0'.repeat(cap - txt.length);
    } else if (d.st === 'obj') {
      val = d.oinit ? init : this.host.classes[d.cls].make(ctor ?? [], this);
    } else if (d.st === 'String') {
      val = init === undefined ? '' : d.sconv ? toStr(init, d.sconv) : init;
    } else {
      val = init === undefined ? 0 : coerce(d.st, init, this.wide);
    }
    if (d.g) this.globals[d.idx] = val;
    else this.frame[d.idx] = val;
  }

  declS(s: Node) {
    for (const d of s.decls) {
      const dims = d.dims.length ? d.dims.map((x: Node | null) => (x ? this.ev(x) | 0 : null)) : null;
      const init = d.init ? this.evList(d.init) : undefined;
      const ctor = d.ctor ? d.ctor.map((a: Node) => this.ev(a)) : undefined;
      this.storeDecl(d, dims, init, ctor);
    }
  }

  *declG(s: Node): G<void> {
    for (const d of s.decls) {
      let dims: (number | null)[] | null = null;
      if (d.dims.length) {
        dims = [];
        for (const x of d.dims) dims.push(x ? (x.bl ? yield* this.evg(x) : this.ev(x)) | 0 : null);
      }
      const init = d.init ? yield* this.evListG(d.init) : undefined;
      let ctor: any[] | undefined;
      if (d.ctor) {
        ctor = [];
        for (const a of d.ctor) ctor.push(a.bl ? yield* this.evg(a) : this.ev(a));
      }
      this.storeDecl(d, dims, init, ctor);
    }
  }

  // ----- pernyataan: kode selesai 0 normal · 1 break · 2 continue · 3 return -----
  execS(s: Node): number {
    this.line = s.line;
    this.clock += STMT_US;
    switch (s.k) {
      case 'expr':
        this.ev(s.e);
        return 0;
      case 'decl':
        this.declS(s);
        return 0;
      case 'block': {
        const b = s.body;
        for (let i = 0; i < b.length; i++) {
          const c = this.execS(b[i]);
          if (c) return c;
        }
        return 0;
      }
      case 'if':
        if (truthy(this.ev(s.c))) return this.execS(s.a);
        return s.b ? this.execS(s.b) : 0;
      case 'switch': {
        const v = this.ev(s.e);
        const start = this.pickCase(s, v);
        if (start < 0) return 0;
        for (let i = start; i < s.cases.length; i++) {
          for (const x of s.cases[i].body) {
            const c = this.execS(x);
            if (c === 1) return 0;
            if (c) return c;
          }
        }
        return 0;
      }
      case 'return':
        this.ret = s.e ? this.ev(s.e) : 0;
        return 3;
      case 'break':
        return 1;
      case 'continue':
        return 2;
    }
    return 0;
  }

  pickCase(s: Node, v: any): number {
    let def = -1;
    for (let i = 0; i < s.cases.length; i++) {
      const c = s.cases[i];
      if (!c.test) { def = i; continue; }
      if (this.ev(c.test) === v) return i;
    }
    return def;
  }

  *execG(s: Node): G<number> {
    if (this.dbg !== null && this.dbg.at(s, this)) {
      // titik henti/langkah: jam simulasi membeku sampai debugger melanjutkan
      while (this.dbg !== null && this.dbg.paused) yield;
    }
    if (!s.bl) return this.execS(s);
    this.line = s.line;
    this.clock += STMT_US;
    switch (s.k) {
      case 'expr':
        yield* this.evg(s.e);
        return 0;
      case 'decl':
        yield* this.declG(s);
        return 0;
      case 'block': {
        const b = s.body;
        for (let i = 0; i < b.length; i++) {
          const x = b[i];
          const c = x.bl ? yield* this.execG(x) : this.execS(x);
          if (c) return c;
        }
        return 0;
      }
      case 'if': {
        const c = s.c.bl ? yield* this.evg(s.c) : this.ev(s.c);
        const br = truthy(c) ? s.a : s.b;
        if (!br) return 0;
        return br.bl ? yield* this.execG(br) : this.execS(br);
      }
      case 'while':
        for (;;) {
          const c = s.c.bl ? yield* this.evg(s.c) : this.ev(s.c);
          if (!truthy(c)) return 0;
          const r = s.body.bl ? yield* this.execG(s.body) : this.execS(s.body);
          if (r === 1) return 0;
          if (r === 3) return 3;
          this.clock += LOOP_US;
          if (this.clock >= this.deadline || --this.budget < 0) yield* this.tick();
        }
      case 'do':
        for (;;) {
          const r = s.body.bl ? yield* this.execG(s.body) : this.execS(s.body);
          if (r === 1) return 0;
          if (r === 3) return 3;
          const c = s.c.bl ? yield* this.evg(s.c) : this.ev(s.c);
          if (!truthy(c)) return 0;
          this.clock += LOOP_US;
          if (this.clock >= this.deadline || --this.budget < 0) yield* this.tick();
        }
      case 'for': {
        if (s.init) {
          if (s.init.bl) yield* this.execG(s.init);
          else this.execS(s.init);
        }
        for (;;) {
          if (s.c) {
            const c = s.c.bl ? yield* this.evg(s.c) : this.ev(s.c);
            if (!truthy(c)) return 0;
          }
          const r = s.body.bl ? yield* this.execG(s.body) : this.execS(s.body);
          if (r === 1) return 0;
          if (r === 3) return 3;
          if (s.step) {
            if (s.step.bl) yield* this.evg(s.step);
            else this.ev(s.step);
          }
          this.clock += LOOP_US;
          if (this.clock >= this.deadline || --this.budget < 0) yield* this.tick();
        }
      }
      case 'switch': {
        const v = s.e.bl ? yield* this.evg(s.e) : this.ev(s.e);
        const start = this.pickCase(s, v);
        if (start < 0) return 0;
        for (let i = start; i < s.cases.length; i++) {
          for (const x of s.cases[i].body) {
            const c = x.bl ? yield* this.execG(x) : this.execS(x);
            if (c === 1) return 0;
            if (c) return c;
          }
        }
        return 0;
      }
      case 'return':
        this.ret = s.e ? yield* this.evg(s.e) : 0;
        return 3;
      // hanya lewat jalur ini saat mode debug (break/continue biasanya bl = false)
      case 'break':
        return 1;
      case 'continue':
        return 2;
    }
    return this.execS(s);
  }

  *callG(f: FuncInfo, args: any[]): G<any> {
    if (++this.depth > 120) {
      throw this.rte(`Rekursi terlalu dalam di ${f.name}() — memori Arduino habis (stack overflow)`);
    }
    const saved = this.frame;
    const fr = new Array(f.nslots);
    const ps = f.params;
    for (let i = 0; i < ps.length; i++) {
      const p = ps[i];
      const v = args[i];
      fr[i] = p.dims > 0 || p.st === 'obj' ? v
        : p.st === 'String' ? (typeof v === 'string' ? v : String(v))
        : coerce(p.st, v, this.wide);
    }
    this.frame = fr;
    this.ret = f.ret === 'String' ? '' : 0;
    this.clock += CALL_US;
    const body = f.body.body;
    for (let i = 0; i < body.length; i++) {
      const s = body[i];
      const c = s.bl ? yield* this.execG(s) : this.execS(s);
      if (c) break;
    }
    this.frame = saved;
    this.depth--;
    const r = this.ret;
    if (this.clock >= this.deadline || --this.budget < 0) yield* this.tick();
    if (f.ret === 'void') return undefined;
    if (f.ret === 'String') return typeof r === 'string' ? r : String(r);
    return coerce(f.ret, r, this.wide);
  }
}

// Panel variabel debugger: nama, tipe, dan nilai variabel global & lokal saat sketsa berhenti.
// Terpisah dari debug.ts agar hanya dimuat bersama editor kode (dan API headless).
import { cstr, fmtFloat, type VarMeta } from './interp';
import type { DebugStop, SketchDebugger } from './debug';

export interface DebugVar {
  name: string;
  /** tipe C, mis. "int", "unsigned long", "float[4]", "char[16]", "Servo" */
  type: string;
  /** nilai ringkas untuk ditampilkan */
  value: string;
  /** nilai lebih lengkap (untuk tooltip) bila ringkasan dipotong */
  full?: string;
  /** variabel static di dalam fungsi */
  fn?: string;
}

export interface DebugView extends DebugStop {
  globals: DebugVar[];
  locals: DebugVar[];
  consts: DebugVar[];
}

const TYPE_NAME: Record<string, string> = {
  uint: 'unsigned int',
  ulong: 'unsigned long',
};

const MAX_TEXT = 40;
const MAX_ITEMS = 8;
const MAX_FULL_ITEMS = 64;

function quote(s: string, max: number): string {
  const esc = (x: string) =>
    x.replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/\r/g, '\\r').replace(/\t/g, '\\t').replace(/\0/g, '\\0').replace(/"/g, '\\"');
  return s.length > max ? `"${esc(s.slice(0, max))}…"` : `"${esc(s)}"`;
}

function fmtScalar(v: any, st: string, cls: string | undefined, max: number): string {
  if (v === undefined || v === null) return '—';
  switch (st) {
    case 'String':
      return typeof v === 'string' ? quote(v, max) : String(v);
    case 'float': {
      if (typeof v !== 'number') return String(v);
      if (!Number.isFinite(v) || Math.abs(v) > 4294967040) return fmtFloat(v);
      const t = String(Number(v.toFixed(6)));
      return /[.e]/.test(t) ? t : t + '.0';
    }
    case 'bool':
      return v ? 'true' : 'false';
    case 'char': {
      const c = typeof v === 'number' ? v : 0;
      const u = c & 0xff;
      return u >= 32 && u < 127 ? `${c} '${String.fromCharCode(u)}'` : String(c);
    }
    case 'obj':
      if (v && typeof v === 'object' && typeof v.toCmp === 'function') {
        try {
          return String(v.toCmp());
        } catch {
          /* abaikan */
        }
      }
      return `‹${cls ?? 'objek'}›`;
    default:
      return String(v);
  }
}

function fmtArray(a: any, st: string, cls: string | undefined, limit: number): string {
  if (!Array.isArray(a)) return fmtScalar(a, st, cls, MAX_TEXT);
  const n = Math.min(a.length, limit);
  const parts: string[] = [];
  for (let i = 0; i < n; i++) {
    parts.push(Array.isArray(a[i]) ? fmtArray(a[i], st, cls, Math.max(2, limit >> 2)) : fmtScalar(a[i], st, cls, 16));
  }
  return `{${parts.join(', ')}${a.length > n ? ', …' : ''}}`;
}

function arrayDims(a: any, dims: number): string {
  let out = '';
  let x = a;
  for (let i = 0; i < dims; i++) {
    out += `[${Array.isArray(x) ? x.length : ''}]`;
    x = Array.isArray(x) ? x[0] : undefined;
  }
  return out;
}

/** ubah nilai variabel menjadi teks ringkas untuk panel */
export function formatVar(m: VarMeta, v: any, name = m.name): DebugVar {
  const base = m.st === 'obj' ? m.cls ?? 'objek' : TYPE_NAME[m.st] ?? m.st;
  if (m.dims > 0) {
    const value = fmtArray(v, m.st, m.cls, MAX_ITEMS);
    const full = fmtArray(v, m.st, m.cls, MAX_FULL_ITEMS);
    return { name, type: base + arrayDims(v, m.dims), value, full: full !== value ? full : undefined };
  }
  if (m.carr) {
    const s = typeof v === 'string' ? v : '';
    const txt = cstr(s);
    return { name, type: `char[${s.length}]`, value: quote(txt, MAX_TEXT), full: txt.length > MAX_TEXT ? quote(txt, 2000) : undefined };
  }
  const value = fmtScalar(v, m.st, m.cls, MAX_TEXT);
  const full = m.st === 'String' && typeof v === 'string' && v.length > MAX_TEXT ? quote(v, 2000) : undefined;
  return { name, type: base, value, full };
}

/** keadaan lengkap saat debugger berhenti: tempat + variabel global & lokal (null = tidak berhenti) */
export function debugView(d: SketchDebugger): DebugView | null {
  const it = d.interp;
  const st = d.stop;
  if (!it || !st) return null;
  const info = it.prog.vars;
  const globals: DebugVar[] = [];
  const consts: DebugVar[] = [];
  const locals: DebugVar[] = [];
  if (info) {
    for (const m of info.globals) {
      const v = formatVar(m, it.globals[m.slot], m.fn ? `${m.fn}()::${m.name}` : m.name);
      if (m.fn) v.fn = m.fn;
      if (m.isConst && !m.fn) consts.push(v);
      else globals.push(v);
    }
    const f = st.fn ? info.funcs.find((x) => x.name === st.fn) : undefined;
    if (f) {
      const frame = it.frame;
      const seen = new Map<string, number>();
      for (const m of f.locals) {
        if (st.line < m.from || st.line > m.to) continue;
        const v = formatVar(m, frame[m.slot]);
        // nama sama di cakupan dalam menutupi yang luar: tampilkan yang paling dalam saja
        const prev = seen.get(m.name);
        if (prev !== undefined) locals[prev] = v;
        else {
          seen.set(m.name, locals.length);
          locals.push(v);
        }
      }
    }
  }
  return { ...st, globals, locals, consts };
}

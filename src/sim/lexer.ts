// Tokenizer + mini-preprocessor untuk subset Arduino C++.

export type TokType = 'num' | 'str' | 'chr' | 'id' | 'op' | 'eof';

export interface Tok {
  t: TokType;
  v: string;
  /** nilai numerik (num/chr) */
  n: number;
  /** literal pecahan */
  f: boolean;
  line: number;
}

export class SketchError extends Error {
  line: number;
  constructor(message: string, line = 0) {
    super(message);
    this.name = 'SketchError';
    this.line = line;
  }
}

interface Macro {
  params: string[] | null;
  body: Tok[];
}

export interface LexResult {
  toks: Tok[];
  includes: string[];
}

const OPS3 = ['<<=', '>>='];
const OPS2 = [
  '++', '--', '->', '<<', '>>', '<=', '>=', '==', '!=', '&&', '||',
  '+=', '-=', '*=', '/=', '%=', '&=', '|=', '^=', '::',
];
const OPS1 = '+-*/%=<>!~&|^?:;,.()[]{}';

const ESC: Record<string, string> = {
  n: '\n', t: '\t', r: '\r', '\\': '\\', "'": "'", '"': '"',
  a: '\x07', b: '\b', f: '\f', v: '\v', e: '\x1b',
};

const isDigit = (c: string) => c >= '0' && c <= '9';
const isHex = (c: string) => isDigit(c) || (c >= 'a' && c <= 'f') || (c >= 'A' && c <= 'F');
const isIdStart = (c: string) => (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || c === '_';
const isIdPart = (c: string) => isIdStart(c) || isDigit(c);

function readEscape(src: string, i: number): [string, number] {
  const c = src[i];
  if (c >= '0' && c <= '7') {
    // escape oktal: \0, \101, \377 (maksimal 3 digit)
    let j = i;
    let o = '';
    while (j < src.length && o.length < 3 && src[j] >= '0' && src[j] <= '7') o += src[j++];
    return [String.fromCharCode(parseInt(o, 8) & 0xff), j];
  }
  if (c === 'x') {
    let j = i + 1;
    let h = '';
    while (j < src.length && isHex(src[j]) && h.length < 2) h += src[j++];
    return [String.fromCharCode(parseInt(h || '0', 16)), j];
  }
  if (c in ESC) return [ESC[c], i + 1];
  return [c, i + 1];
}

interface Cond {
  /** cabang ini sedang aktif */
  active: boolean;
  /** salah satu cabang #if/#elif sudah dipilih */
  taken: boolean;
  sawElse: boolean;
  line: number;
}

function tokenize(
  src: string,
  startLine: number,
  macros: Map<string, Macro>,
  includes: string[],
  directives: boolean,
  conds: Cond[] = [],
): Tok[] {
  const out: Tok[] = [];
  const n = src.length;
  let i = 0;
  let line = startLine;
  let lineStart = true;
  const active = () => conds.every((c) => c.active);

  while (i < n) {
    const c = src[i];
    if (c === '\n') { line++; i++; lineStart = true; continue; }
    if (c === ' ' || c === '\t' || c === '\r') { i++; continue; }
    if (c === '/' && src[i + 1] === '/') {
      while (i < n && src[i] !== '\n') i++;
      continue;
    }
    if (c === '/' && src[i + 1] === '*') {
      const open = line;
      i += 2;
      while (i < n && !(src[i] === '*' && src[i + 1] === '/')) {
        if (src[i] === '\n') line++;
        i++;
      }
      if (i >= n) throw new SketchError('Komentar /* ... */ tidak ditutup', open);
      i += 2;
      continue;
    }
    if (c === '#' && lineStart && directives) {
      const dirLine = line;
      let text = '';
      while (i < n && src[i] !== '\n') {
        if (src[i] === '\\' && (src[i + 1] === '\n' || (src[i + 1] === '\r' && src[i + 2] === '\n'))) {
          i += src[i + 1] === '\r' ? 3 : 2;
          line++;
          text += ' ';
          continue;
        }
        text += src[i++];
      }
      directive(text, dirLine, macros, includes, conds);
      continue;
    }
    lineStart = false;
    // bagian yang dimatikan oleh #if/#ifdef: lewati sampai direktif berikutnya
    if (!active()) { i++; continue; }

    // angka
    if (isDigit(c) || (c === '.' && isDigit(src[i + 1] ?? ''))) {
      let j = i;
      let isFloat = false;
      let val: number;
      if (c === '0' && (src[i + 1] === 'x' || src[i + 1] === 'X')) {
        j = i + 2;
        while (j < n && isHex(src[j])) j++;
        val = parseInt(src.slice(i + 2, j) || '0', 16);
      } else if (c === '0' && (src[i + 1] === 'b' || src[i + 1] === 'B') && (src[i + 2] === '0' || src[i + 2] === '1')) {
        j = i + 2;
        while (j < n && (src[j] === '0' || src[j] === '1')) j++;
        val = parseInt(src.slice(i + 2, j), 2);
      } else {
        while (j < n && isDigit(src[j])) j++;
        if (src[j] === '.' ) {
          isFloat = true;
          j++;
          while (j < n && isDigit(src[j])) j++;
        }
        if (src[j] === 'e' || src[j] === 'E') {
          const k = j + 1 + (src[j + 1] === '+' || src[j + 1] === '-' ? 1 : 0);
          if (isDigit(src[k] ?? '')) {
            isFloat = true;
            j = k;
            while (j < n && isDigit(src[j])) j++;
          }
        }
        val = parseFloat(src.slice(i, j));
        if (!isFloat && c === '0' && j - i > 1) {
          // literal oktal: 010 == 8
          const digits = src.slice(i + 1, j);
          if (/[89]/.test(digits)) throw new SketchError(`Angka '${src.slice(i, j)}' tidak valid: awalan 0 berarti bilangan oktal (digit 0–7 saja)`, line);
          val = parseInt(digits, 8);
        }
        while (j < n && 'uUlLfF'.includes(src[j])) {
          if (src[j] === 'f' || src[j] === 'F') isFloat = true;
          j++;
        }
      }
      while (j < n && 'uUlL'.includes(src[j])) j++;
      out.push({ t: 'num', v: src.slice(i, j), n: val, f: isFloat, line });
      i = j;
      continue;
    }

    // identifier
    if (isIdStart(c)) {
      let j = i + 1;
      while (j < n && isIdPart(src[j])) j++;
      out.push({ t: 'id', v: src.slice(i, j), n: 0, f: false, line });
      i = j;
      continue;
    }

    // string
    if (c === '"') {
      let j = i + 1;
      let s = '';
      for (;;) {
        if (j >= n || src[j] === '\n') throw new SketchError('Teks (string) tidak ditutup dengan tanda "', line);
        if (src[j] === '"') break;
        if (src[j] === '\\') {
          const [ch, nj] = readEscape(src, j + 1);
          s += ch;
          j = nj;
        } else s += src[j++];
      }
      out.push({ t: 'str', v: s, n: 0, f: false, line });
      i = j + 1;
      continue;
    }

    // char
    if (c === "'") {
      let j = i + 1;
      let ch: string;
      if (src[j] === '\\') {
        [ch, j] = readEscape(src, j + 1);
      } else {
        ch = src[j] ?? '';
        j++;
      }
      if (src[j] !== "'") throw new SketchError("Karakter harus diapit tanda petik tunggal, contoh 'A'", line);
      out.push({ t: 'chr', v: ch, n: ch.charCodeAt(0) || 0, f: false, line });
      i = j + 1;
      continue;
    }

    // operator
    const three = src.substr(i, 3);
    const two = src.substr(i, 2);
    if (OPS3.includes(three)) { out.push({ t: 'op', v: three, n: 0, f: false, line }); i += 3; continue; }
    if (OPS2.includes(two)) { out.push({ t: 'op', v: two, n: 0, f: false, line }); i += 2; continue; }
    if (OPS1.includes(c)) { out.push({ t: 'op', v: c, n: 0, f: false, line }); i++; continue; }

    throw new SketchError(`Karakter '${c}' tidak dikenal`, line);
  }
  return out;
}

function directive(text: string, line: number, macros: Map<string, Macro>, includes: string[], conds: Cond[]) {
  const m = /^#\s*(\w*)\s*([\s\S]*)$/.exec(text.trim());
  if (!m) return;
  const name = m[1];
  const rest = m[2];
  const live = conds.every((c) => c.active);
  // argumen direktif bersyarat tanpa komentar
  const arg = () => rest.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/\/\/.*$/, '').trim();
  switch (name) {
    case 'if':
    case 'ifdef':
    case 'ifndef': {
      let on = false;
      if (live) {
        if (name === 'if') on = ppEval(arg(), line, macros, includes);
        else {
          const id = /^[A-Za-z_]\w*/.exec(arg());
          if (!id) throw new SketchError(`#${name} butuh sebuah nama makro`, line);
          on = macros.has(id[0]) === (name === 'ifdef');
        }
      }
      // bila induknya mati, seluruh cabang dianggap sudah "diambil" supaya #else tidak menyala
      conds.push({ active: live && on, taken: !live || on, sawElse: false, line });
      return;
    }
    case 'elif':
    case 'else': {
      const c = conds[conds.length - 1];
      if (!c) throw new SketchError(`#${name} tanpa #if sebelumnya`, line);
      if (c.sawElse) throw new SketchError(`#${name} setelah #else`, line);
      if (name === 'else') c.sawElse = true;
      if (c.taken) { c.active = false; return; }
      const parentLive = conds.slice(0, -1).every((x) => x.active);
      const on = name === 'else' ? true : parentLive && ppEval(arg(), line, macros, includes);
      c.active = on;
      c.taken = on;
      return;
    }
    case 'endif':
      if (!conds.length) throw new SketchError('#endif tanpa #if sebelumnya', line);
      conds.pop();
      return;
  }
  if (!live) return;
  if (name === 'include') {
    const inc = /[<"]([^>"]+)[>"]/.exec(rest);
    if (inc) includes.push(inc[1].trim());
    return;
  }
  if (name === 'define') {
    const dm = /^([A-Za-z_]\w*)(\(([^)]*)\))?\s*([\s\S]*)$/.exec(rest);
    if (!dm) throw new SketchError('#define butuh sebuah nama', line);
    const params = dm[2] ? dm[3].split(',').map((s) => s.trim()).filter(Boolean) : null;
    const body = tokenize(dm[4], line, macros, includes, false);
    macros.set(dm[1], { params, body });
    return;
  }
  if (name === 'undef') {
    macros.delete(arg());
    return;
  }
  if (name === 'error') {
    throw new SketchError(`#error ${rest.trim()}`, line);
  }
  // #pragma, #warning, … diabaikan
}

/** Evaluasi ekspresi #if / #elif: defined(X), angka, ! && || == != < > <= >= + - * / % & | ^ ~ << >> ? : */
function ppEval(text: string, line: number, macros: Map<string, Macro>, includes: string[]): boolean {
  if (!text) throw new SketchError('#if butuh sebuah syarat', line);
  const raw = tokenize(text, line, macros, includes, false);
  // ganti defined X / defined(X) sebelum makro diekspansi
  const pre: Tok[] = [];
  for (let i = 0; i < raw.length; i++) {
    const t = raw[i];
    if (t.t === 'id' && t.v === 'defined') {
      let j = i + 1;
      const paren = raw[j]?.t === 'op' && raw[j].v === '(';
      if (paren) j++;
      const id = raw[j];
      if (!id || id.t !== 'id') throw new SketchError("defined butuh nama makro, contoh: #if defined(ESP32)", line);
      if (paren) {
        j++;
        if (!(raw[j]?.t === 'op' && raw[j].v === ')')) throw new SketchError("defined( ... ) tidak ditutup dengan ')'", line);
      }
      pre.push({ t: 'num', v: '', n: macros.has(id.v) ? 1 : 0, f: false, line });
      i = j;
      continue;
    }
    pre.push(t);
  }
  const toks = expand(pre, macros, 0);
  let k = 0;
  const peekOp = (v: string) => toks[k]?.t === 'op' && toks[k].v === v;
  const fail = (): never => {
    const t = toks[k];
    throw new SketchError(`Syarat #if tidak valid${t ? ` di dekat '${t.v}'` : ''}`, line);
  };
  const BIN: Record<string, number> = {
    '||': 1, '&&': 2, '|': 3, '^': 4, '&': 5, '==': 6, '!=': 6, '<': 7, '>': 7, '<=': 7, '>=': 7,
    '<<': 8, '>>': 8, '+': 9, '-': 9, '*': 10, '/': 10, '%': 10,
  };
  const unary = (): number => {
    const t = toks[k];
    if (!t) return fail();
    if (t.t === 'op') {
      if (t.v === '(') {
        k++;
        const v = cond();
        if (!peekOp(')')) fail();
        k++;
        return v;
      }
      if (t.v === '!') { k++; return unary() ? 0 : 1; }
      if (t.v === '-') { k++; return -unary(); }
      if (t.v === '+') { k++; return unary(); }
      if (t.v === '~') { k++; return ~unary(); }
      return fail();
    }
    k++;
    if (t.t === 'num' || t.t === 'chr') {
      if (t.f) throw new SketchError('Syarat #if harus berupa bilangan bulat', line);
      return t.n;
    }
    if (t.t === 'id') return t.v === 'true' ? 1 : 0; // nama yang tidak didefinisikan bernilai 0
    return fail();
  };
  const bin = (min: number): number => {
    let l = unary();
    for (;;) {
      const t = toks[k];
      if (!t || t.t !== 'op') break;
      const p = BIN[t.v];
      if (p === undefined || p < min) break;
      k++;
      const r = bin(p + 1);
      switch (t.v) {
        case '||': l = l || r ? 1 : 0; break;
        case '&&': l = l && r ? 1 : 0; break;
        case '|': l |= r; break;
        case '^': l ^= r; break;
        case '&': l &= r; break;
        case '==': l = l === r ? 1 : 0; break;
        case '!=': l = l !== r ? 1 : 0; break;
        case '<': l = l < r ? 1 : 0; break;
        case '>': l = l > r ? 1 : 0; break;
        case '<=': l = l <= r ? 1 : 0; break;
        case '>=': l = l >= r ? 1 : 0; break;
        case '<<': l <<= r; break;
        case '>>': l >>= r; break;
        case '+': l += r; break;
        case '-': l -= r; break;
        case '*': l *= r; break;
        case '/': if (!r) throw new SketchError('Pembagian dengan nol di syarat #if', line); l = Math.trunc(l / r); break;
        case '%': if (!r) throw new SketchError('Pembagian dengan nol di syarat #if', line); l %= r; break;
      }
    }
    return l;
  };
  function cond(): number {
    const c = bin(1);
    if (!peekOp('?')) return c;
    k++;
    const a = cond();
    if (!peekOp(':')) fail();
    k++;
    const b = cond();
    return c ? a : b;
  }
  const v = cond();
  if (k < toks.length) fail();
  return v !== 0;
}

function expand(toks: Tok[], macros: Map<string, Macro>, depth: number): Tok[] {
  if (macros.size === 0) return toks;
  const out: Tok[] = [];
  for (let i = 0; i < toks.length; i++) {
    const t = toks[i];
    const m = t.t === 'id' ? macros.get(t.v) : undefined;
    if (!m || depth > 12) { out.push(t); continue; }
    if (m.params === null) {
      const body = m.body.map((b) => ({ ...b, line: t.line }));
      out.push(...expand(body, macros, depth + 1));
      continue;
    }
    const nx = toks[i + 1];
    if (!nx || nx.t !== 'op' || nx.v !== '(') { out.push(t); continue; }
    let j = i + 2;
    let d = 1;
    const args: Tok[][] = [[]];
    for (; j < toks.length; j++) {
      const x = toks[j];
      if (x.t === 'op' && x.v === '(') d++;
      else if (x.t === 'op' && x.v === ')') { d--; if (d === 0) break; }
      if (x.t === 'op' && x.v === ',' && d === 1) args.push([]);
      else args[args.length - 1].push(x);
    }
    if (j >= toks.length) throw new SketchError(`Makro ${t.v}(...) tidak ditutup dengan ')'`, t.line);
    const params = m.params;
    const body: Tok[] = [];
    for (const b of m.body) {
      const pi = b.t === 'id' ? params.indexOf(b.v) : -1;
      if (pi >= 0) body.push(...(args[pi] ?? []).map((a) => ({ ...a, line: t.line })));
      else body.push({ ...b, line: t.line });
    }
    out.push(...expand(body, macros, depth + 1));
    i = j;
  }
  return out;
}

/** Makro bawaan papan, seperti yang didefinisikan oleh Arduino IDE. */
function boardMacros(board: string | undefined): Record<string, number> {
  const m: Record<string, number> = { ARDUINO: 10819 };
  if (board === 'esp32') {
    Object.assign(m, { ESP32: 1, ARDUINO_ARCH_ESP32: 1, ARDUINO_ESP32_DEV: 1 });
  } else {
    Object.assign(m, { ARDUINO_AVR_UNO: 1, ARDUINO_ARCH_AVR: 1, __AVR__: 1, __AVR_ATmega328P__: 1 });
  }
  return m;
}

/** jam "kompilasi" untuk __DATE__ / __TIME__ (test boleh menggantinya agar hasil tetap) */
export const compileClock = { now: (): Date => new Date() };

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** __DATE__ = "Dec  1 2026", __TIME__ = "16:09:16" — waktu lokal komputer saat sketsa diunggah */
function dateMacros(): Record<string, string> {
  const d = compileClock.now();
  const p2 = (n: number) => String(n).padStart(2, '0');
  return {
    __DATE__: `${MON[d.getMonth()]} ${String(d.getDate()).padStart(2, ' ')} ${d.getFullYear()}`,
    __TIME__: `${p2(d.getHours())}:${p2(d.getMinutes())}:${p2(d.getSeconds())}`,
  };
}

export function lex(src: string, board?: string): LexResult {
  const macros = new Map<string, Macro>();
  for (const [k, v] of Object.entries(boardMacros(board))) {
    macros.set(k, { params: null, body: [{ t: 'num', v: String(v), n: v, f: false, line: 0 }] });
  }
  for (const [k, v] of Object.entries(dateMacros())) {
    macros.set(k, { params: null, body: [{ t: 'str', v, n: 0, f: false, line: 0 }] });
  }
  const includes: string[] = [];
  const conds: Cond[] = [];
  const raw = tokenize(src, 1, macros, includes, true, conds);
  if (conds.length) throw new SketchError(`#if di baris ${conds[conds.length - 1].line} tidak ditutup dengan #endif`, conds[conds.length - 1].line);
  const toks = expand(raw, macros, 0);
  const lastLine = raw.length ? raw[raw.length - 1].line : 1;
  toks.push({ t: 'eof', v: '<akhir sketsa>', n: 0, f: false, line: lastLine });
  return { toks, includes };
}

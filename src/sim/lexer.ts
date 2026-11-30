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
  n: '\n', t: '\t', r: '\r', '0': '\0', '\\': '\\', "'": "'", '"': '"',
  a: '\x07', b: '\b', f: '\f', v: '\v', e: '\x1b',
};

const isDigit = (c: string) => c >= '0' && c <= '9';
const isHex = (c: string) => isDigit(c) || (c >= 'a' && c <= 'f') || (c >= 'A' && c <= 'F');
const isIdStart = (c: string) => (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || c === '_';
const isIdPart = (c: string) => isIdStart(c) || isDigit(c);

function readEscape(src: string, i: number): [string, number] {
  const c = src[i];
  if (c === 'x') {
    let j = i + 1;
    let h = '';
    while (j < src.length && isHex(src[j]) && h.length < 2) h += src[j++];
    return [String.fromCharCode(parseInt(h || '0', 16)), j];
  }
  if (c in ESC) return [ESC[c], i + 1];
  return [c, i + 1];
}

function tokenize(
  src: string,
  startLine: number,
  macros: Map<string, Macro>,
  includes: string[],
  directives: boolean,
): Tok[] {
  const out: Tok[] = [];
  const n = src.length;
  let i = 0;
  let line = startLine;
  let lineStart = true;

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
      directive(text, dirLine, macros, includes);
      continue;
    }
    lineStart = false;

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

function directive(text: string, line: number, macros: Map<string, Macro>, includes: string[]) {
  const m = /^#\s*(\w+)\s*(.*)$/.exec(text.trim());
  if (!m) return;
  const rest = m[2];
  if (m[1] === 'include') {
    const inc = /[<"]([^>"]+)[>"]/.exec(rest);
    if (inc) includes.push(inc[1].trim());
    return;
  }
  if (m[1] === 'define') {
    const dm = /^([A-Za-z_]\w*)(\(([^)]*)\))?\s*([\s\S]*)$/.exec(rest);
    if (!dm) throw new SketchError('#define butuh sebuah nama', line);
    const params = dm[2] ? dm[3].split(',').map((s) => s.trim()).filter(Boolean) : null;
    const body = tokenize(dm[4], line, macros, includes, false);
    macros.set(dm[1], { params, body });
    return;
  }
  if (m[1] === 'undef') {
    macros.delete(rest.trim());
  }
  // #ifdef / #ifndef / #endif / #pragma … diabaikan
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

export function lex(src: string): LexResult {
  const macros = new Map<string, Macro>();
  const includes: string[] = [];
  const raw = tokenize(src, 1, macros, includes, true);
  const toks = expand(raw, macros, 0);
  const lastLine = raw.length ? raw[raw.length - 1].line : 1;
  toks.push({ t: 'eof', v: '<akhir sketsa>', n: 0, f: false, line: lastLine });
  return { toks, includes };
}

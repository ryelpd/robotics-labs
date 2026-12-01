// Parser recursive-descent untuk subset Arduino C++ → AST.
import { lex, SketchError, type Tok } from './lexer';

export interface TypeSpec {
  /** tipe penyimpanan: void bool char byte int uint long ulong float String obj */
  base: string;
  cls?: string;
  isConst: boolean;
  isStatic: boolean;
  /** RTC_DATA_ATTR: nilai bertahan saat ESP32 bangun dari deep sleep */
  rtc?: boolean;
  /** jumlah * pada parameter (byte* payload → larik) */
  ptr?: number;
}

// AST dibuat longgar (any) supaya resolver bisa menempelkan anotasi.
export type Node = any;

export interface ProgramAst {
  decls: Node[]; // deklarasi global (k:'decl')
  funcs: Node[]; // k:'func'
  includes: string[];
}

const QUALS = new Set(['const', 'static', 'volatile', 'extern', 'register', 'inline', 'constexpr', 'PROGMEM', 'RTC_DATA_ATTR', 'RTC_NOINIT_ATTR', 'IRAM_ATTR', 'ICACHE_RAM_ATTR']);
const TYPE_WORDS = new Set([
  'void', 'bool', 'boolean', 'char', 'byte', 'int', 'short', 'long', 'float', 'double', 'word',
  'unsigned', 'signed', 'uint8_t', 'int8_t', 'uint16_t', 'int16_t', 'uint32_t', 'int32_t', 'size_t', 'String',
  // ESP32: 64-bit disimpan 32-bit di simulator; tipe enum IDF diperlakukan sebagai int
  'uint64_t', 'int64_t', 'time_t', 'esp_sleep_wakeup_cause_t', 'touch_pad_t', 'gpio_num_t',
  'esp_now_send_status_t', 'esp_err_t', 'BaseType_t', 'UBaseType_t', 'TickType_t',
  'TaskHandle_t', 'SemaphoreHandle_t', 'QueueHandle_t',
]);
const RESERVED = new Set([
  'if', 'else', 'for', 'while', 'do', 'switch', 'case', 'default', 'break', 'continue', 'return',
  'goto', 'struct', 'class', 'enum', 'typedef', 'template', 'namespace', 'using', 'new', 'delete', 'sizeof',
]);
const UNSUPPORTED = new Set(['struct', 'class', 'typedef', 'template', 'namespace', 'using', 'union']);

const BIN_PREC: Record<string, number> = {
  '||': 1, '&&': 2, '|': 3, '^': 4, '&': 5, '==': 6, '!=': 6,
  '<': 7, '>': 7, '<=': 7, '>=': 7, '<<': 8, '>>': 8, '+': 9, '-': 9, '*': 10, '/': 10, '%': 10,
};
const ASSIGN_OPS = new Set(['=', '+=', '-=', '*=', '/=', '%=', '&=', '|=', '^=', '<<=', '>>=']);

function normalizeType(words: string[]): string {
  const has = (w: string) => words.includes(w);
  if (has('String')) return 'String';
  if (has('void')) return 'void';
  if (has('bool') || has('boolean')) return 'bool';
  if (has('float') || has('double')) return 'float';
  if (has('uint8_t') || has('byte')) return 'byte';
  if (has('int8_t')) return 'char';
  if (has('uint16_t') || has('word')) return 'uint';
  if (has('int16_t')) return 'int';
  if (has('uint32_t') || has('size_t') || has('uint64_t')) return 'ulong';
  if (has('int32_t') || has('int64_t') || has('time_t')) return 'long';
  if (has('unsigned')) {
    if (has('long')) return 'ulong';
    if (has('char')) return 'byte';
    return 'uint';
  }
  if (has('long')) return 'long';
  if (has('char')) return 'char';
  return 'int';
}

class Parser {
  i = 0;
  enumTypes = new Set<string>();
  /** sedang membaca daftar parameter: pointer angka (byte* payload) boleh, diperlakukan sebagai larik */
  inParams = false;
  /** sedang membaca tipe cast: (uint8_t *) data → cast pointer tanpa efek */
  inCast = false;

  constructor(
    private toks: Tok[],
    /** nama kelas → header yang dibutuhkan */
    private classes: Record<string, string>,
    private includes: string[],
  ) {}

  get tk(): Tok { return this.toks[this.i]; }
  peek(o = 1): Tok { return this.toks[Math.min(this.i + o, this.toks.length - 1)]; }
  isOp(v: string, t: Tok = this.tk) { return t.t === 'op' && t.v === v; }
  isId(v: string, t: Tok = this.tk) { return t.t === 'id' && t.v === v; }
  next(): Tok { return this.toks[this.i++]; }
  eat(v: string) { if (this.isOp(v)) { this.i++; return true; } return false; }
  prevLine() { return this.toks[Math.max(0, this.i - 1)].line; }

  fail(msg: string, line: number = this.tk.line): never {
    throw new SketchError(msg, line);
  }
  expect(v: string, what?: string) {
    if (this.eat(v)) return;
    const got = this.tk.t === 'eof' ? 'akhir sketsa' : `'${this.tk.v}'`;
    this.fail(`Diharapkan '${v}'${what ? ' ' + what : ''}, tetapi ditemukan ${got}`, this.tk.t === 'eof' ? this.prevLine() : this.tk.line);
  }
  semi() {
    if (this.eat(';')) return;
    this.fail("Titik koma ';' hilang di akhir pernyataan", this.prevLine());
  }
  ident(what: string): Tok {
    const t = this.tk;
    if (t.t !== 'id' || RESERVED.has(t.v) || TYPE_WORDS.has(t.v)) {
      this.fail(`Diharapkan ${what}, tetapi ditemukan '${t.v}'`);
    }
    this.i++;
    return t;
  }

  isTypeStart(t: Tok): boolean {
    if (t.t !== 'id') return false;
    return QUALS.has(t.v) || TYPE_WORDS.has(t.v) || this.enumTypes.has(t.v) || t.v in this.classes;
  }

  parseType(): TypeSpec {
    let isConst = false;
    let isStatic = false;
    let rtc = false;
    const words: string[] = [];
    let cls: string | undefined;
    const line = this.tk.line;
    for (;;) {
      const t = this.tk;
      if (t.t !== 'id') break;
      if (QUALS.has(t.v)) {
        if (t.v === 'const' || t.v === 'constexpr') isConst = true;
        if (t.v === 'static') isStatic = true;
        if (t.v === 'RTC_DATA_ATTR' || t.v === 'RTC_NOINIT_ATTR') rtc = true;
        this.i++;
        continue;
      }
      if (cls) break;
      if (TYPE_WORDS.has(t.v)) { words.push(t.v); this.i++; continue; }
      if (words.length === 0 && this.enumTypes.has(t.v)) { words.push('int'); this.i++; continue; }
      if (words.length === 0 && t.v in this.classes) {
        const header = this.classes[t.v];
        if (header && !this.includes.includes(header)) {
          this.fail(`'${t.v}' butuh pustaka: tambahkan  #include <${header}>  di baris paling atas`);
        }
        cls = t.v;
        this.i++;
        // argumen template diabaikan: StaticJsonDocument<256>
        if (this.isOp('<')) {
          let depth = 0;
          do {
            if (this.tk.t === 'eof') this.fail(`Tanda '<' pada tipe ${t.v}<...> tidak ditutup dengan '>'`, line);
            if (this.isOp('<')) depth++;
            else if (this.isOp('>')) depth--;
            else if (this.isOp('>>')) depth -= 2;
            this.i++;
          } while (depth > 0);
        }
        continue;
      }
      break;
    }
    if (!words.length && !cls) this.fail(`Diharapkan nama tipe data, tetapi ditemukan '${this.tk.v}'`, line);
    let base = cls ? 'obj' : normalizeType(words);
    let ptr = 0;
    while (this.isOp('*')) { this.i++; ptr++; while (this.isId('const')) this.i++; }
    if (ptr) {
      if (base === 'char' && ptr === 1) base = 'String';
      else if (this.inCast && ptr === 1) {
        return { base, cls, isConst, isStatic, ptr: 1, rtc };
      } else if (this.inParams && ptr === 1 && base === 'void') {
        // void *parameter (tugas FreeRTOS): diperlakukan sebagai angka
        return { base: 'long', cls, isConst, isStatic, rtc };
      } else if (this.inParams && ptr === 1 && base !== 'obj' && base !== 'void' && base !== 'String') {
        return { base, cls, isConst, isStatic, ptr: 1, rtc };
      } else this.fail('Pointer (*) belum didukung di simulator ini', line);
    }
    return { base, cls, isConst, isStatic, rtc };
  }

  // ---------- program ----------
  program(): ProgramAst {
    const decls: Node[] = [];
    const funcs: Node[] = [];
    while (this.tk.t !== 'eof') {
      if (this.eat(';')) continue;
      const t = this.tk;
      if (t.t === 'id' && UNSUPPORTED.has(t.v)) this.fail(`'${t.v}' belum didukung di simulator ini`);
      if (this.isId('enum')) { decls.push(this.parseEnum()); continue; }
      if (!this.isTypeStart(t)) {
        if (t.t === 'id' && this.peek().t === 'id') this.fail(`Tipe data '${t.v}' tidak dikenal`);
        this.fail(`Diharapkan deklarasi variabel atau fungsi, tetapi ditemukan '${t.v}'`);
      }
      const line = t.line;
      const type = this.parseType();
      const name = this.ident('nama variabel atau fungsi');
      if (this.isOp('(') && this.looksLikeParams()) {
        const params = this.parseParams();
        if (this.eat(';')) continue; // prototipe
        if (!this.isOp('{')) this.fail("Diharapkan '{' untuk memulai isi fungsi");
        const body = this.parseBlock();
        funcs.push({ k: 'func', name: name.v, ret: type, params, body, line });
        continue;
      }
      const list: Node[] = [this.parseDeclarator(type, name)];
      while (this.eat(',')) list.push(this.parseDeclarator(type, this.ident('nama variabel')));
      this.semi();
      decls.push({ k: 'decl', decls: list, line, isStatic: false });
    }
    return { decls, funcs, includes: this.includes };
  }

  looksLikeParams(): boolean {
    const t = this.peek(1);
    if (t.t === 'op' && t.v === ')') return true;
    return this.isTypeStart(t);
  }

  parseParams(): Node[] {
    this.expect('(');
    const params: Node[] = [];
    if (this.eat(')')) return params;
    if (this.isId('void') && this.isOp(')', this.peek())) { this.i += 2; return params; }
    do {
      this.inParams = true;
      let type: TypeSpec;
      try {
        type = this.parseType();
      } finally {
        this.inParams = false;
      }
      if (this.eat('&') && type.base !== 'obj' && type.base !== 'String') {
        this.fail('Parameter referensi (&) belum didukung untuk tipe angka');
      }
      const name = this.tk.t === 'id' && !RESERVED.has(this.tk.v) ? this.next().v : `_p${params.length}`;
      let dims = type.ptr ?? 0;
      while (this.eat('[')) {
        if (!this.isOp(']')) this.parseAssign();
        this.expect(']');
        dims++;
      }
      let def: Node | undefined;
      if (this.eat('=')) def = this.parseAssign();
      // char s[]  sebagai parameter → teks (sama seperti char *s)
      if (type.base === 'char' && dims === 1) params.push({ type: { ...type, base: 'String' }, name, dims: 0, def });
      else params.push({ type, name, dims, def });
    } while (this.eat(','));
    this.expect(')', 'setelah daftar parameter');
    return params;
  }

  parseEnum(): Node {
    const line = this.tk.line;
    this.i++; // enum
    if (this.isId('class')) this.i++;
    if (this.tk.t === 'id' && !this.isOp('{')) this.enumTypes.add(this.next().v);
    this.expect('{');
    const list: Node[] = [];
    let prev: string | null = null;
    while (!this.isOp('}')) {
      const name = this.ident('nama anggota enum');
      let init: Node;
      if (this.eat('=')) init = this.parseCond();
      else if (prev === null) init = { k: 'num', v: 0, ty: 'int', line: name.line };
      else {
        init = {
          k: 'bin', op: '+', line: name.line,
          l: { k: 'id', name: prev, line: name.line },
          r: { k: 'num', v: 1, ty: 'int', line: name.line },
        };
      }
      list.push({
        k: 'var', name: name.v, dims: [], init, line: name.line,
        type: { base: 'int', isConst: true, isStatic: false },
      });
      prev = name.v;
      if (!this.eat(',')) break;
    }
    this.expect('}');
    this.semi();
    return { k: 'decl', decls: list, line, isStatic: false };
  }

  parseDeclarator(type: TypeSpec, name: Tok): Node {
    const d: Node = { k: 'var', type, name: name.v, dims: [] as (Node | null)[], line: name.line };
    while (this.eat('[')) {
      if (this.isOp(']')) d.dims.push(null);
      else d.dims.push(this.parseAssign());
      this.expect(']');
    }
    if (type.base === 'void') this.fail(`Variabel '${name.v}' tidak boleh bertipe void`, name.line);
    if (this.eat('=')) {
      d.init = this.isOp('{') ? this.parseInitList() : this.parseAssign();
    } else if (this.isOp('(')) {
      this.i++;
      d.ctor = this.parseArgs();
    } else if (this.isOp('{')) {
      const il = this.parseInitList();
      if (d.dims.length) d.init = il;
      else if (il.items.length === 1) d.init = il.items[0];
    }
    // char teks[N] / char teks[] = "..."  → larik karakter berakhiran NUL, disimpan sebagai teks
    // sepanjang kapasitasnya (lihat Interp: carr)
    if (type.base === 'char' && d.dims.length === 1 && (!d.init || d.init.k === 'str')) {
      d.type = { ...type, base: 'String' };
      d.carr = true;
      d.cdim = d.dims[0];
      d.dims = [];
    }
    return d;
  }

  parseInitList(): Node {
    const line = this.tk.line;
    this.expect('{');
    const items: Node[] = [];
    while (!this.isOp('}')) {
      items.push(this.isOp('{') ? this.parseInitList() : this.parseAssign());
      if (!this.eat(',')) break;
    }
    this.expect('}', 'untuk menutup daftar nilai');
    return { k: 'initlist', items, line };
  }

  // ---------- pernyataan ----------
  parseBlock(): Node {
    const line = this.tk.line;
    this.expect('{');
    const body: Node[] = [];
    while (!this.isOp('}')) {
      if (this.tk.t === 'eof') this.fail("Kurung kurawal '{' tidak ditutup dengan '}'", line);
      body.push(this.parseStmt());
    }
    // baris '}' penutup: batas cakupan variabel lokal (panel variabel debugger)
    const end = this.tk.line;
    this.i++;
    return { k: 'block', body, line, end };
  }

  parseDeclStmt(): Node {
    const line = this.tk.line;
    const type = this.parseType();
    const list: Node[] = [];
    do {
      list.push(this.parseDeclarator(type, this.ident('nama variabel')));
    } while (this.eat(','));
    this.semi();
    return { k: 'decl', decls: list, line, isStatic: type.isStatic };
  }

  parseStmt(): Node {
    const t = this.tk;
    const line = t.line;
    if (t.t === 'op') {
      if (t.v === '{') return this.parseBlock();
      if (t.v === ';') { this.i++; return { k: 'empty', line }; }
    }
    if (t.t === 'id') {
      switch (t.v) {
        case 'if': {
          this.i++;
          this.expect('(', "setelah 'if'");
          const c = this.parseExprList();
          this.expect(')', "untuk menutup syarat 'if'");
          const a = this.parseStmt();
          let b: Node | undefined;
          if (this.isId('else')) { this.i++; b = this.parseStmt(); }
          return { k: 'if', c, a, b, line };
        }
        case 'else': this.fail("'else' tanpa 'if' sebelumnya");
        // eslint-disable-next-line no-fallthrough
        case 'while': {
          this.i++;
          this.expect('(', "setelah 'while'");
          const c = this.parseExprList();
          this.expect(')', "untuk menutup syarat 'while'");
          return { k: 'while', c, body: this.parseStmt(), line };
        }
        case 'do': {
          this.i++;
          const body = this.parseStmt();
          if (!this.isId('while')) this.fail("Diharapkan 'while' setelah blok 'do'");
          this.i++;
          this.expect('(');
          const c = this.parseExprList();
          this.expect(')');
          this.semi();
          return { k: 'do', c, body, line };
        }
        case 'for': {
          this.i++;
          this.expect('(', "setelah 'for'");
          // for (JsonVariant v : arr) — perulangan rentang C++11
          for (let k = this.i, d = 0, q = 0; k < this.toks.length; k++) {
            const x = this.toks[k];
            if (x.t === 'eof' || (x.t === 'op' && x.v === ';')) break;
            if (x.t === 'op' && x.v === '?') { q++; continue; }
            if (x.t === 'op' && x.v === ':' && q > 0) { q--; continue; }
            if (x.t === 'op' && (x.v === '(' || x.v === '[')) d++;
            else if (x.t === 'op' && (x.v === ')' || x.v === ']')) { if (d-- === 0) break; }
            else if (x.t === 'op' && x.v === ':' && d === 0) {
              this.fail('Perulangan for (x : daftar) belum didukung — pakai indeks, contoh: for (int i = 0; i < arr.size(); i++) { ... arr[i] ... }');
            }
          }
          let init: Node | undefined;
          if (this.isOp(';')) this.i++;
          else if (this.isTypeStart(this.tk)) init = this.parseDeclStmt();
          else { init = { k: 'expr', e: this.parseExprList(), line }; this.semi(); }
          let c: Node | undefined;
          if (!this.isOp(';')) c = this.parseExprList();
          this.semi();
          let step: Node | undefined;
          if (!this.isOp(')')) step = this.parseExprList();
          this.expect(')', "untuk menutup 'for'");
          return { k: 'for', init, c, step, body: this.parseStmt(), line };
        }
        case 'switch': {
          this.i++;
          this.expect('(', "setelah 'switch'");
          const e = this.parseExprList();
          this.expect(')');
          this.expect('{');
          const cases: { test: Node | null; body: Node[] }[] = [];
          while (!this.isOp('}')) {
            if (this.tk.t === 'eof') this.fail("'switch' tidak ditutup dengan '}'", line);
            if (this.isId('case')) {
              this.i++;
              const test = this.parseCond();
              this.expect(':', "setelah nilai 'case'");
              cases.push({ test, body: [] });
            } else if (this.isId('default')) {
              this.i++;
              this.expect(':', "setelah 'default'");
              cases.push({ test: null, body: [] });
            } else {
              if (!cases.length) this.fail("Diharapkan 'case' di dalam 'switch'");
              cases[cases.length - 1].body.push(this.parseStmt());
            }
          }
          const end = this.tk.line;
          this.i++;
          return { k: 'switch', e, cases, line, end };
        }
        case 'break': this.i++; this.semi(); return { k: 'break', line };
        case 'continue': this.i++; this.semi(); return { k: 'continue', line };
        case 'return': {
          this.i++;
          let e: Node | undefined;
          if (!this.isOp(';')) e = this.parseExprList();
          this.semi();
          return { k: 'return', e, line };
        }
        case 'enum': return this.parseEnum();
        case 'goto': this.fail("'goto' tidak didukung");
        // eslint-disable-next-line no-fallthrough
        default:
          if (UNSUPPORTED.has(t.v)) this.fail(`'${t.v}' belum didukung di simulator ini`);
      }
      // deklarasi lokal (bukan cast gaya fungsi seperti String(x))
      if (this.isTypeStart(t) && !(TYPE_WORDS.has(t.v) && this.isOp('(', this.peek()))) {
        return this.parseDeclStmt();
      }
      if (this.peek().t === 'id' && !RESERVED.has(t.v) && !RESERVED.has(this.peek().v)) {
        this.fail(`Tipe data '${t.v}' tidak dikenal`);
      }
    }
    const e = this.parseExprList();
    this.semi();
    return { k: 'expr', e, line };
  }

  // ---------- ekspresi ----------
  parseExprList(): Node {
    const first = this.parseAssign();
    if (!this.isOp(',')) return first;
    const list = [first];
    while (this.eat(',')) list.push(this.parseAssign());
    return { k: 'comma', list, line: first.line };
  }

  parseArgs(): Node[] {
    const args: Node[] = [];
    if (this.eat(')')) return args;
    do {
      args.push(this.parseAssign());
    } while (this.eat(','));
    this.expect(')', 'untuk menutup daftar argumen');
    return args;
  }

  parseAssign(): Node {
    const left = this.parseCond();
    const t = this.tk;
    if (t.t === 'op' && ASSIGN_OPS.has(t.v)) {
      this.i++;
      const v = this.parseAssign();
      return { k: 'assign', op: t.v, t: left, v, line: t.line };
    }
    return left;
  }

  parseCond(): Node {
    const c = this.parseBin(1);
    if (this.isOp('?')) {
      const line = this.tk.line;
      this.i++;
      const a = this.parseAssign();
      this.expect(':', "pada operator '? :'");
      const b = this.parseAssign();
      return { k: 'cond', c, a, b, line };
    }
    return c;
  }

  parseBin(minPrec: number): Node {
    let left = this.parseUnary();
    for (;;) {
      const t = this.tk;
      if (t.t !== 'op') break;
      const prec = BIN_PREC[t.v];
      if (prec === undefined || prec < minPrec) break;
      this.i++;
      const right = this.parseBin(prec + 1);
      if (t.v === '&&') left = { k: 'and', l: left, r: right, line: t.line };
      else if (t.v === '||') left = { k: 'or', l: left, r: right, line: t.line };
      else left = { k: 'bin', op: t.v, l: left, r: right, line: t.line };
    }
    return left;
  }

  parseUnary(): Node {
    const t = this.tk;
    const line = t.line;
    if (t.t === 'op') {
      if (t.v === '!' || t.v === '~' || t.v === '-' || t.v === '+') {
        this.i++;
        const e = this.parseUnary();
        if (e.k === 'num' && (t.v === '-' || t.v === '+') && e.ty !== 'bool') {
          return { ...e, v: t.v === '-' ? -e.v : e.v, ty: e.ty === 'char' ? 'int' : e.ty };
        }
        return { k: 'un', op: t.v, e, line };
      }
      if (t.v === '++' || t.v === '--') {
        this.i++;
        return { k: 'incdec', op: t.v, prefix: true, t: this.parseUnary(), line };
      }
      if (t.v === '&') {
        this.i++;
        return { k: 'un', op: '&', e: this.parseUnary(), line };
      }
      if (t.v === '*') this.fail('Pointer (*) belum didukung di simulator ini');
      if (t.v === '(' && this.isTypeStart(this.peek())) {
        const save = this.i;
        this.i++;
        this.inCast = true;
        let type: TypeSpec;
        try {
          type = this.parseType();
        } finally {
          this.inCast = false;
        }
        if (this.eat(')')) {
          const e = this.parseUnary();
          return { k: 'cast', type, e, line };
        }
        this.i = save;
      }
    }
    if (this.isId('sizeof')) {
      this.i++;
      if (this.isOp('(') && this.isTypeStart(this.peek())) {
        this.i++;
        const type = this.parseType();
        this.expect(')');
        return { k: 'sizeof', type, line };
      }
      return { k: 'sizeof', e: this.parseUnary(), line };
    }
    return this.parsePostfix();
  }

  parsePostfix(): Node {
    let e = this.parsePrimary();
    for (;;) {
      const t = this.tk;
      if (t.t !== 'op') break;
      if (t.v === '[') {
        this.i++;
        const idx = this.parseExprList();
        this.expect(']', 'untuk menutup indeks array');
        e = { k: 'index', obj: e, idx, line: t.line };
      } else if (t.v === '.') {
        this.i++;
        const name = this.tk;
        if (name.t !== 'id') this.fail("Diharapkan nama fungsi atau data setelah '.'");
        this.i++;
        // fungsi template: doc["x"].as<float>(), arr.add<JsonObject>(), v.is<int>()
        if (this.isOp('<') && this.isTypeStart(this.peek())) {
          const save = this.i;
          let targ: TypeSpec | undefined;
          try {
            this.i++;
            targ = this.parseType();
            if (!this.eat('>') || !this.isOp('(')) targ = undefined;
          } catch {
            targ = undefined;
          }
          if (targ) {
            this.i++;
            e = { k: 'method', obj: e, name: name.v, args: this.parseArgs(), targ, line: t.line };
            continue;
          }
          this.i = save;
        }
        // `.nama` tanpa kurung = membaca data anggota objek pustaka (mis. mfrc522.uid.size)
        if (this.eat('(')) e = { k: 'method', obj: e, name: name.v, args: this.parseArgs(), line: t.line };
        else e = { k: 'method', obj: e, name: name.v, args: [], field: true, line: t.line };
      } else if (t.v === '++' || t.v === '--') {
        this.i++;
        e = { k: 'incdec', op: t.v, prefix: false, t: e, line: t.line };
      } else if (t.v === '->' || t.v === '::') {
        this.fail(`Operator '${t.v}' belum didukung di simulator ini`);
      } else break;
    }
    return e;
  }

  parsePrimary(): Node {
    const t = this.tk;
    const line = t.line;
    if (t.t === 'num') {
      this.i++;
      // lit: teks literal (akhiran U/L, awalan 0x/0/0b) & mag: besarnya — tipe C ditentukan resolver
      return { k: 'num', v: t.n, ty: t.f ? 'float' : 'int', lit: t.v, mag: t.n, line };
    }
    if (t.t === 'chr') {
      this.i++;
      return { k: 'num', v: t.n, ty: 'char', line };
    }
    if (t.t === 'str') {
      let s = '';
      while (this.tk.t === 'str') s += this.next().v;
      return { k: 'str', v: s, line };
    }
    if (t.t === 'op' && t.v === '(') {
      this.i++;
      const e = this.parseExprList();
      this.expect(')', 'untuk menutup tanda kurung');
      return e;
    }
    if (t.t === 'id') {
      if (t.v === 'true') { this.i++; return { k: 'num', v: 1, ty: 'bool', line }; }
      if (t.v === 'false') { this.i++; return { k: 'num', v: 0, ty: 'bool', line }; }
      if (RESERVED.has(t.v)) this.fail(`Kata kunci '${t.v}' tidak boleh di sini`);
      if (TYPE_WORDS.has(t.v)) {
        // cast gaya fungsi: int(x), float(x), String(x)
        const type = this.parseType();
        if (!this.eat('(')) this.fail(`Deklarasi tipe '${t.v}' tidak boleh di tengah ekspresi`, line);
        const args = this.parseArgs();
        if (type.base === 'String') return { k: 'call', name: 'String', args, line };
        if (args.length !== 1) this.fail(`Konversi ${t.v}(...) butuh tepat satu nilai`, line);
        return { k: 'cast', type, e: args[0], line };
      }
      this.i++;
      // Kelas::NAMA (mis. DeserializationError::Ok) → satu nama konstanta
      if (this.isOp('::') && this.peek().t === 'id') {
        const name = `${t.v}::${this.peek().v}`;
        this.i += 2;
        return { k: 'id', name, line };
      }
      if (this.isOp('(')) {
        this.i++;
        return { k: 'call', name: t.v, args: this.parseArgs(), line };
      }
      return { k: 'id', name: t.v, line };
    }
    if (t.t === 'op' && t.v === '[') {
      this.fail('Fungsi lambda [](){ ... } belum didukung — tulis fungsi biasa lalu berikan namanya, contoh: server.on("/", handleRoot);');
    }
    if (t.t === 'eof') this.fail('Sketsa berakhir sebelum pernyataan selesai', this.prevLine());
    this.fail(`Tanda '${t.v}' tidak diharapkan di sini`);
  }
}

export function parse(src: string, classes: Record<string, string>, board?: string): ProgramAst {
  const { toks: raw, includes } = lex(src, board);
  // `struct tm t;` → `tm t;` (struct hanya didukung untuk tipe bawaan pustaka)
  const toks = raw.filter((t, i) => !(t.t === 'id' && t.v === 'struct' && raw[i + 1]?.t === 'id' && raw[i + 1].v in classes));
  return new Parser(toks, classes, includes).program();
}

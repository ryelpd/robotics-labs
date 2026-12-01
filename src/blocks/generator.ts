// Generator blok → Arduino C++ yang rapi, berkomentar, dan bisa dijalankan simulator DEV-IO.
import type * as BT from 'blockly/core';
import { Blockly } from './blockly';
import { NOTES, RGB_COLORS, registerBlocks } from './defs';
import { setBlockBoard, type BlockBoard } from './pins';

type Block = BT.Block;

/** urutan operator C++ (kecil = mengikat lebih kuat) */
export const Order = {
  ATOMIC: 0,
  CALL: 1,
  UNARY: 2,
  MULTIPLICATIVE: 3,
  ADDITIVE: 4,
  RELATIONAL: 6,
  EQUALITY: 7,
  LOGICAL_AND: 11,
  LOGICAL_OR: 12,
  CONDITIONAL: 13,
  ASSIGNMENT: 14,
  NONE: 99,
} as const;

const RESERVED = [
  // C/C++
  'auto,bool,boolean,break,case,char,const,continue,default,do,double,else,enum,extern,false,float,for,goto,if,inline,int,long,',
  'register,return,short,signed,sizeof,static,struct,switch,true,typedef,union,unsigned,void,volatile,while,class,new,delete,',
  'byte,word,String,this,public,private,namespace,template,using,',
  // Arduino
  'setup,loop,pinMode,digitalWrite,digitalRead,analogRead,analogWrite,delay,delayMicroseconds,millis,micros,tone,noTone,',
  'pulseIn,map,constrain,random,randomSeed,min,max,abs,pow,sq,sqrt,round,Serial,HIGH,LOW,INPUT,OUTPUT,INPUT_PULLUP,',
  'LED_BUILTIN,A0,A1,A2,A3,A4,A5,PI,lcd,ukurJarak,Wire,Servo,DHT,DHT11,LiquidCrystal_I2C,TM1637Display,Adafruit_NeoPixel',
].join('');

/** jenis tambahan bagian program yang dikumpulkan generator */
interface Parts {
  includes: Map<string, string>;
  consts: Map<string, string>;
  objects: Map<string, string>;
  helpers: Map<string, string>;
  /** persiapan otomatis di setup(): kunci → [peringkat urutan, baris] */
  setups: Map<string, [number, string]>;
  funcs: string[];
  setupBody: string;
  loopBody: string;
  hasMain: boolean;
}

export interface ArduinoGenerator extends BT.CodeGenerator {
  board: BlockBoard;
  parts: Parts;
  loopIdx: number;
}

const FLOAT_BLOCKS = new Set(['dv_dht']);

function newParts(): Parts {
  return {
    includes: new Map(),
    consts: new Map(),
    objects: new Map(),
    helpers: new Map(),
    setups: new Map(),
    funcs: [],
    setupBody: '',
    loopBody: '',
    hasMain: false,
  };
}

/** teks C++ ("…") dengan karakter khusus di-escape */
export function cString(s: string): string {
  return '"' + s.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n').replace(/\t/g, '\\t') + '"';
}

function fmtNum(n: number): string {
  if (!Number.isFinite(n)) return '0';
  return String(n);
}

/** nilai angka literal dari masukan (bila blok di dalamnya math_number), selain itu null */
function literal(block: Block, name: string): number | null {
  const t = block.getInputTargetBlock(name);
  if (t && t.type === 'math_number') {
    const v = Number(t.getFieldValue('NUM'));
    return Number.isFinite(v) ? v : null;
  }
  return null;
}

let gen: ArduinoGenerator | null = null;

/** generator Arduino (dibuat sekali) */
export function arduinoGenerator(): ArduinoGenerator {
  if (gen) return gen;
  registerBlocks();
  const g = new Blockly.CodeGenerator('Arduino') as unknown as ArduinoGenerator;
  g.INDENT = '  ';
  g.board = 'uno';
  g.parts = newParts();
  g.loopIdx = 0;
  g.addReservedWords(RESERVED);

  g.init = function (ws) {
    this.parts = newParts();
    this.loopIdx = 0;
    if (!this.nameDB_) this.nameDB_ = new Blockly.Names((this as any).RESERVED_WORDS_);
    else this.nameDB_.reset();
    this.nameDB_.setVariableMap(ws.getVariableMap());
    this.nameDB_.populateVariables(ws);
    this.nameDB_.populateProcedures(ws);
    this.isInitialized = true;
  };
  g.finish = function (code) {
    this.isInitialized = false;
    return code;
  };
  g.scrubNakedValue = (line) => `${line};\n`;
  (g as any).quote_ = cString;
  g.scrub_ = function (block, code, thisOnly) {
    let comment = '';
    if (!block.outputConnection || !block.outputConnection.targetConnection) {
      const c = block.getCommentText();
      if (c) comment = this.prefixLines(c, '// ') + '\n';
    }
    const next = block.nextConnection && block.nextConnection.targetBlock();
    const nextCode = thisOnly ? '' : this.blockToCode(next);
    return comment + code + nextCode;
  };

  const F = g.forBlock;
  const val = (b: Block, name: string, order: number, dflt = '0') => g.valueToCode(b, name, order) || dflt;
  const pinMode = (pin: string, mode: 'OUTPUT' | 'INPUT') => {
    const key = `pin:${pin}`;
    // satu pin satu mode; OUTPUT menang bila dipakai keduanya
    const prev = g.parts.setups.get(key);
    if (prev && mode === 'INPUT') return;
    g.parts.setups.set(key, [0, `pinMode(${pin}, ${mode});`]);
  };
  const serialBegin = () => {
    const baud = g.board === 'esp32' ? 115200 : 9600;
    g.parts.setups.set('serial', [1, `Serial.begin(${baud});`]);
  };

  // ── Mulai & Ulangi ──
  F['dv_mulai'] = (b) => {
    if (g.parts.hasMain) return '';
    g.parts.hasMain = true;
    g.parts.setupBody = g.statementToCode(b, 'SETUP');
    g.parts.loopBody = g.statementToCode(b, 'LOOP');
    return '';
  };
  F['dv_catatan'] = (b) => `// ${String(b.getFieldValue('TEXT') ?? '').replace(/\n/g, ' ')}\n`;

  // ── Pin ──
  F['dv_led'] = (b) => {
    const pin = b.getFieldValue('PIN');
    pinMode(pin, 'OUTPUT');
    return `digitalWrite(${pin}, ${b.getFieldValue('STATE')});\n`;
  };
  F['dv_led_terang'] = (b) => {
    const pin = b.getFieldValue('PIN');
    pinMode(pin, 'OUTPUT');
    return `analogWrite(${pin}, ${val(b, 'VALUE', Order.NONE)});\n`;
  };
  F['dv_rgb'] = (b) => {
    const key = b.getFieldValue('WARNA');
    const c = RGB_COLORS.find((x) => x[1] === key) ?? RGB_COLORS[0];
    const pins = ['R', 'G', 'B'].map((n) => b.getFieldValue(n) as string);
    pins.forEach((p) => pinMode(p, 'OUTPUT'));
    return (
      `// LED RGB: ${c[0]}\n` +
      `analogWrite(${pins[0]}, ${c[2]});\n` +
      `analogWrite(${pins[1]}, ${c[3]});\n` +
      `analogWrite(${pins[2]}, ${c[4]});\n`
    );
  };
  F['dv_tulis_pin'] = (b) => `digitalWrite(${val(b, 'PIN', Order.NONE)}, ${b.getFieldValue('STATE')});\n`;
  F['dv_mode_pin'] = (b) => `pinMode(${val(b, 'PIN', Order.NONE)}, ${b.getFieldValue('MODE')});\n`;
  F['dv_tombol'] = F['dv_pir'] = (b) => {
    const pin = b.getFieldValue('PIN');
    pinMode(pin, 'INPUT');
    return [`digitalRead(${pin}) == HIGH`, Order.EQUALITY];
  };
  F['dv_baca_digital'] = (b) => {
    const pin = b.getFieldValue('PIN');
    pinMode(pin, 'INPUT');
    return [`digitalRead(${pin})`, Order.CALL];
  };
  F['dv_baca_analog'] = (b) => [`analogRead(${b.getFieldValue('PIN')})`, Order.CALL];

  // ── Waktu ──
  F['dv_tunggu_ms'] = (b) => `delay(${val(b, 'MS', Order.NONE)});\n`;
  F['dv_tunggu_detik'] = (b) => {
    const lit = literal(b, 'DETIK');
    if (lit !== null) {
      const ms = Math.round(lit * 1000);
      return `delay(${ms});${' '.repeat(Math.max(1, 6 - String(ms).length))}// ${String(lit).replace('.', ',')} detik\n`;
    }
    return `delay(${val(b, 'DETIK', Order.MULTIPLICATIVE)} * 1000);\n`;
  };
  F['dv_millis'] = () => ['millis()', Order.CALL];

  // ── Logika ──
  F['controls_if'] = (b) => {
    let n = 0;
    let code = '';
    do {
      const cond = val(b, 'IF' + n, Order.NONE, 'false');
      const branch = g.statementToCode(b, 'DO' + n);
      code += (n > 0 ? ' else ' : '') + `if (${cond}) {\n${branch}}`;
      n++;
    } while (b.getInput('IF' + n));
    if (b.getInput('ELSE')) code += ` else {\n${g.statementToCode(b, 'ELSE')}}`;
    return code + '\n';
  };
  const CMP: Record<string, string> = { EQ: '==', NEQ: '!=', LT: '<', LTE: '<=', GT: '>', GTE: '>=' };
  F['logic_compare'] = (b) => {
    const op = CMP[b.getFieldValue('OP')] ?? '==';
    const order = op === '==' || op === '!=' ? Order.EQUALITY : Order.RELATIONAL;
    return [`${val(b, 'A', order)} ${op} ${val(b, 'B', order)}`, order];
  };
  F['logic_operation'] = (b) => {
    const and = b.getFieldValue('OP') === 'AND';
    const order = and ? Order.LOGICAL_AND : Order.LOGICAL_OR;
    return [`${val(b, 'A', order, 'false')} ${and ? '&&' : '||'} ${val(b, 'B', order, 'false')}`, order];
  };
  F['logic_negate'] = (b) => [`!${val(b, 'BOOL', Order.UNARY, 'true')}`, Order.UNARY];
  F['logic_boolean'] = (b) => [b.getFieldValue('BOOL') === 'TRUE' ? 'true' : 'false', Order.ATOMIC];

  // ── Perulangan ──
  F['controls_repeat_ext'] = (b) => {
    const times = val(b, 'TIMES', Order.RELATIONAL);
    const i = g.nameDB_!.getDistinctName('ulang', Blockly.Names.NameType.VARIABLE);
    return `for (int ${i} = 0; ${i} < ${times}; ${i}++) {\n${g.statementToCode(b, 'DO')}}\n`;
  };
  F['controls_whileUntil'] = (b) => {
    const until = b.getFieldValue('MODE') === 'UNTIL';
    let cond = val(b, 'BOOL', until ? Order.UNARY : Order.NONE, 'false');
    if (until) cond = `!${cond}`;
    return `while (${cond}) {\n${g.statementToCode(b, 'DO')}}\n`;
  };
  F['controls_for'] = (b) => {
    const v = g.getVariableName(b.getFieldValue('VAR'));
    const from = val(b, 'FROM', Order.ASSIGNMENT);
    const to = val(b, 'TO', Order.RELATIONAL);
    const byLit = literal(b, 'BY');
    const fromLit = literal(b, 'FROM');
    const toLit = literal(b, 'TO');
    const down = fromLit !== null && toLit !== null && fromLit > toLit;
    const step = byLit !== null ? Math.abs(byLit) || 1 : null;
    const by = step !== null ? fmtNum(step) : val(b, 'BY', Order.ASSIGNMENT, '1');
    const inc = down ? (by === '1' ? `${v}--` : `${v} -= ${by}`) : by === '1' ? `${v}++` : `${v} += ${by}`;
    return `for (${v} = ${from}; ${v} ${down ? '>=' : '<='} ${to}; ${inc}) {\n${g.statementToCode(b, 'DO')}}\n`;
  };
  F['controls_flow_statements'] = (b) => (b.getFieldValue('FLOW') === 'CONTINUE' ? 'continue;\n' : 'break;\n');

  // ── Matematika ──
  F['math_number'] = (b) => {
    const n = Number(b.getFieldValue('NUM'));
    return [fmtNum(n), n < 0 ? Order.UNARY : Order.ATOMIC];
  };
  const ARITH: Record<string, [string, number]> = {
    ADD: [' + ', Order.ADDITIVE],
    MINUS: [' - ', Order.ADDITIVE],
    MULTIPLY: [' * ', Order.MULTIPLICATIVE],
    DIVIDE: [' / ', Order.MULTIPLICATIVE],
  };
  F['math_arithmetic'] = (b) => {
    const op = b.getFieldValue('OP');
    if (op === 'POWER') return [`pow(${val(b, 'A', Order.NONE)}, ${val(b, 'B', Order.NONE)})`, Order.CALL];
    const [sym, order] = ARITH[op] ?? ARITH.ADD;
    // operand kanan dengan urutan sama perlu kurung: a - (b - c)
    return [`${val(b, 'A', order)}${sym}${val(b, 'B', order - 0.5)}`, order];
  };
  F['math_modulo'] = (b) => [`${val(b, 'DIVIDEND', Order.MULTIPLICATIVE)} % ${val(b, 'DIVISOR', Order.MULTIPLICATIVE - 0.5)}`, Order.MULTIPLICATIVE];
  F['math_random_int'] = (b) => {
    const toLit = literal(b, 'TO');
    const to = toLit !== null ? fmtNum(Math.floor(toLit) + 1) : `${val(b, 'TO', Order.ADDITIVE)} + 1`;
    return [`random(${val(b, 'FROM', Order.NONE)}, ${to})`, Order.CALL];
  };
  F['math_constrain'] = (b) => [`constrain(${val(b, 'VALUE', Order.NONE)}, ${val(b, 'LOW', Order.NONE)}, ${val(b, 'HIGH', Order.NONE)})`, Order.CALL];
  F['dv_map'] = (b) => [
    `map(${['VALUE', 'A', 'B', 'C', 'D'].map((n) => val(b, n, Order.NONE)).join(', ')})`,
    Order.CALL,
  ];

  // ── Variabel ──
  F['variables_get'] = (b) => [g.getVariableName(b.getFieldValue('VAR')), Order.ATOMIC];
  F['variables_set'] = (b) => `${g.getVariableName(b.getFieldValue('VAR'))} = ${val(b, 'VALUE', Order.ASSIGNMENT)};\n`;
  F['math_change'] = (b) => {
    const v = g.getVariableName(b.getFieldValue('VAR'));
    const lit = literal(b, 'DELTA');
    if (lit === 1) return `${v}++;\n`;
    if (lit === -1) return `${v}--;\n`;
    return `${v} += ${val(b, 'DELTA', Order.ASSIGNMENT)};\n`;
  };

  // ── Teks & Serial ──
  F['text'] = (b) => [cString(String(b.getFieldValue('TEXT') ?? '')), Order.ATOMIC];
  F['text_join'] = (b) => {
    const n = (b as any).itemCount_ ?? 0;
    const items: string[] = [];
    for (let i = 0; i < n; i++) {
      const t = b.getInputTargetBlock('ADD' + i);
      if (!t) continue;
      const code = val(b, 'ADD' + i, Order.NONE, '""');
      items.push(t.type === 'text' ? code : `String(${code})`);
    }
    if (items.length === 0) return ['""', Order.ATOMIC];
    if (items[0].startsWith('"')) items[0] = `String(${items[0]})`;
    return [items.join(' + '), Order.ADDITIVE];
  };
  F['dv_serial_tulis'] = (b) => {
    serialBegin();
    const m = b.getFieldValue('MODE') === 'print' ? 'print' : 'println';
    return `Serial.${m}(${val(b, 'TEKS', Order.NONE, '""')});\n`;
  };
  F['dv_serial_ada'] = () => {
    serialBegin();
    return ['Serial.available() > 0', Order.RELATIONAL];
  };
  F['dv_serial_angka'] = () => {
    serialBegin();
    // baca satu baris utuh (termasuk Enter) lalu ubah ke angka
    return ["Serial.readStringUntil('\\n').toInt()", Order.CALL];
  };

  // ── Suara ──
  F['dv_not'] = (b) => {
    const key = b.getFieldValue('NOT');
    const n = NOTES.find((x) => x[1] === key) ?? NOTES[0];
    g.parts.consts.set(n[1], `const int NADA_${n[1]} = ${n[2]};`);
    return [`NADA_${n[1]}`, Order.ATOMIC];
  };
  F['dv_mainkan'] = (b) => {
    const pin = b.getFieldValue('PIN');
    pinMode(pin, 'OUTPUT');
    const lama = val(b, 'LAMA', Order.NONE, '200');
    return `tone(${pin}, ${val(b, 'NADA', Order.NONE)});\ndelay(${lama});\nnoTone(${pin});\n`;
  };
  F['dv_bunyi'] = (b) => {
    const pin = b.getFieldValue('PIN');
    pinMode(pin, 'OUTPUT');
    return `tone(${pin}, ${val(b, 'HZ', Order.NONE)});\n`;
  };
  F['dv_diam'] = (b) => `noTone(${b.getFieldValue('PIN')});\n`;

  // ── Servo ──
  F['dv_servo'] = (b) => {
    const pin = b.getFieldValue('PIN');
    const name = `servo${pin}`;
    g.parts.includes.set('Servo', '#include <Servo.h>');
    g.parts.objects.set(name, `Servo ${name};${pad(name, 6)}// servo di pin ${pin}`);
    g.parts.setups.set(`servo:${pin}`, [2, `${name}.attach(${pin});`]);
    return `${name}.write(${val(b, 'SUDUT', Order.NONE, '90')});\n`;
  };

  // ── Layar ──
  const lcd = () => {
    g.parts.includes.set('LCD', '#include <LiquidCrystal_I2C.h>');
    g.parts.objects.set('lcd', 'LiquidCrystal_I2C lcd(0x27, 16, 2);  // LCD 16×2 di alamat I2C 0x27');
    g.parts.setups.set('lcd', [2, 'lcd.init();\nlcd.backlight();']);
  };
  F['dv_lcd_tulis'] = (b) => {
    lcd();
    return `lcd.setCursor(0, ${b.getFieldValue('BARIS')});\nlcd.print(${val(b, 'TEKS', Order.NONE, '""')});\n`;
  };
  F['dv_lcd_hapus'] = () => {
    lcd();
    return 'lcd.clear();\n';
  };
  const seg7 = (b: Block) => {
    const clk = b.getFieldValue('CLK');
    const dio = b.getFieldValue('DIO');
    const name = `angka${clk}`;
    g.parts.includes.set('TM1637', '#include <TM1637Display.h>');
    g.parts.objects.set(name, `TM1637Display ${name}(${clk}, ${dio});  // 7-segmen: CLK ${clk}, DIO ${dio}`);
    g.parts.setups.set(`seg7:${clk}`, [2, `${name}.setBrightness(7);`]);
    return name;
  };
  F['dv_seg7'] = (b) => `${seg7(b)}.showNumberDec(${val(b, 'ANGKA', Order.NONE)});\n`;
  F['dv_seg7_hapus'] = (b) => `${seg7(b)}.clear();\n`;

  // ── NeoPixel ──
  const neo = (b: Block) => {
    const pin = b.getFieldValue('PIN');
    const name = `cincin${pin}`;
    g.parts.includes.set('NeoPixel', '#include <Adafruit_NeoPixel.h>');
    g.parts.objects.set(name, `Adafruit_NeoPixel ${name}(12, ${pin}, NEO_GRB + NEO_KHZ800);  // cincin 12 LED di pin ${pin}`);
    g.parts.setups.set(`neo:${pin}`, [2, `${name}.begin();`]);
    return name;
  };
  F['dv_neo_warna'] = (b) => {
    const name = neo(b);
    const args = ['NO', 'R', 'G', 'B'].map((n) => val(b, n, Order.NONE));
    return `${name}.setPixelColor(${args[0]}, ${name}.Color(${args[1]}, ${args[2]}, ${args[3]}));\n`;
  };
  F['dv_neo_tampil'] = (b) => `${neo(b)}.show();\n`;
  F['dv_neo_hapus'] = (b) => {
    const name = neo(b);
    return `${name}.clear();\n${name}.show();\n`;
  };

  // ── Sensor ──
  F['dv_jarak'] = (b) => {
    const trig = b.getFieldValue('TRIG');
    const echo = b.getFieldValue('ECHO');
    pinMode(trig, 'OUTPUT');
    pinMode(echo, 'INPUT');
    g.parts.helpers.set(
      'ukurJarak',
      [
        '// Ukur jarak (cm) dengan sensor ultrasonik HC-SR04',
        'long ukurJarak(int trig, int echo) {',
        '  digitalWrite(trig, LOW);',
        '  delayMicroseconds(2);',
        '  digitalWrite(trig, HIGH);         // pulsa pemicu 10 mikrodetik',
        '  delayMicroseconds(10);',
        '  digitalWrite(trig, LOW);',
        '  long durasi = pulseIn(echo, HIGH); // lama gema pergi-pulang (µs)',
        '  return durasi * 0.0343 / 2;        // kecepatan suara -> cm',
        '}',
      ].join('\n'),
    );
    return [`ukurJarak(${trig}, ${echo})`, Order.CALL];
  };
  F['dv_dht'] = (b) => {
    const pin = b.getFieldValue('PIN');
    const name = `dht${pin}`;
    g.parts.includes.set('DHT', '#include <DHT.h>');
    g.parts.objects.set(name, `DHT ${name}(${pin}, DHT11);${pad(name + `(${pin}, DHT11)`, 14)}// sensor suhu & kelembapan di pin ${pin}`);
    g.parts.setups.set(`dht:${pin}`, [2, `${name}.begin();`]);
    return [`${name}.${b.getFieldValue('JENIS') === 'H' ? 'readHumidity' : 'readTemperature'}()`, Order.CALL];
  };

  // ── Fungsi ──
  F['procedures_defnoreturn'] = (b) => {
    const name = g.getProcedureName(b.getFieldValue('NAME'));
    const args = paramModels(b).map((v) => `long ${g.getVariableName(v.getId())}`);
    const body = g.statementToCode(b, 'STACK');
    const c = b.getCommentText();
    const head = c ? g.prefixLines(c, '// ') + '\n' : '';
    g.parts.funcs.push(`${head}void ${name}(${args.join(', ')}) {\n${body}}`);
    return null as any;
  };
  F['procedures_callnoreturn'] = (b) => {
    const name = g.getProcedureName(b.getFieldValue('NAME'));
    const n = paramModels(b).length;
    const args: string[] = [];
    for (let i = 0; i < n; i++) args.push(val(b, 'ARG' + i, Order.NONE));
    return `${name}(${args.join(', ')});\n`;
  };

  gen = g;
  return g;
}

/** variabel parameter blok fungsi (Blockly 13: getVarModels) */
function paramModels(b: Block): BT.IVariableModel<BT.IVariableState>[] {
  return (b as any).getVarModels?.() ?? [];
}

function pad(s: string, w: number) {
  return ' '.repeat(Math.max(2, w - s.length + 2));
}

/** tipe C++ tiap variabel: float bila pernah diisi pecahan / bacaan sensor DHT, selain itu long */
function variableTypes(ws: BT.Workspace): Map<string, 'long' | 'float'> {
  const types = new Map<string, 'long' | 'float'>();
  const vars = ws.getVariableMap().getAllVariables();
  for (const v of vars) types.set(v.getId(), 'long');
  const sets = ws.getAllBlocks(false).filter((b) => b.type === 'variables_set' || b.type === 'math_change');
  const isFloat = (b: Block | null): boolean => {
    if (!b) return false;
    if (FLOAT_BLOCKS.has(b.type)) return true;
    if (b.type === 'math_number') return !Number.isInteger(Number(b.getFieldValue('NUM')));
    if (b.type === 'variables_get') return types.get(b.getFieldValue('VAR')) === 'float';
    if (b.type === 'dv_map' || b.type === 'math_modulo' || b.type === 'math_random_int') return false;
    return b.getChildren(false).some((c) => c.outputConnection && isFloat(c));
  };
  // ulangi sampai stabil (variabel float bisa menular ke variabel lain)
  for (let changed = true, guard = 0; changed && guard < 10; guard++) {
    changed = false;
    for (const b of sets) {
      const id = b.getFieldValue('VAR');
      if (types.get(id) === 'float') continue;
      if (isFloat(b.getInputTargetBlock(b.type === 'variables_set' ? 'VALUE' : 'DELTA'))) {
        types.set(id, 'float');
        changed = true;
      }
    }
  }
  return types;
}

export interface GenResult {
  code: string;
  /** blok perintah yang tidak tersambung ke "saat mulai"/fungsi (diabaikan) */
  loose: number;
  /** blok "saat mulai" tidak ada */
  noMain: boolean;
}

/** ubah ruang kerja menjadi sketsa Arduino */
export function generateSketch(ws: BT.Workspace, board: BlockBoard = 'uno'): GenResult {
  const g = arduinoGenerator();
  setBlockBoard(board);
  g.board = board;
  g.init(ws);
  let loose = 0;
  const tops = ws.getTopBlocks(true);
  // fungsi dulu (urut posisi), lalu blok utama
  for (const b of tops) {
    if (!b.isEnabled()) continue;
    if (b.type === 'procedures_defnoreturn') g.blockToCode(b);
  }
  for (const b of tops) {
    // blok lepas (di editor tampil pudar) tidak dijalankan, tetapi dihitung untuk diberitahukan
    if (b.type !== 'dv_mulai' && b.type !== 'procedures_defnoreturn' && !b.outputConnection) loose++;
    else if (b.type === 'dv_mulai' && b.isEnabled()) g.blockToCode(b);
  }
  const p = g.parts;
  const vt = variableTypes(ws);
  // parameter fungsi tidak perlu jadi variabel global, kecuali dipakai juga di luar fungsinya
  const paramIds = new Set<string>();
  for (const b of tops) if (b.type === 'procedures_defnoreturn') for (const v of paramModels(b)) paramIds.add(v.getId());
  const vars = ws
    .getVariableMap()
    .getAllVariables()
    .filter((v) => !paramIds.has(v.getId()) || Blockly.Variables.getVariableUsesById(ws, v.getId()).some((u) => !u.type.startsWith('procedures_') && !isInsideProc(u)))
    .map((v) => `${vt.get(v.getId()) ?? 'long'} ${g.getVariableName(v.getId())} = 0;`);

  const out: string[] = [];
  out.push('// Program dari Mode Blok DEV-IO.');
  out.push('// Kode ini dibuat otomatis dari blok — ubah lewat blok supaya tetap sama.');
  if (p.includes.size) out.push('', ...p.includes.values());
  if (p.consts.size) out.push('', '// nada (frekuensi dalam Hz)', ...p.consts.values());
  if (p.objects.size) out.push('', ...p.objects.values());
  if (vars.length) out.push('', '// variabel', ...vars);
  if (p.helpers.size) out.push('', ...[...p.helpers.values()].join('\n\n').split('\n'));
  if (p.funcs.length) out.push('', '// fungsi buatan sendiri', ...p.funcs.join('\n\n').split('\n'));

  const setupAuto = [...p.setups.entries()]
    .sort((a, b) => a[1][0] - b[1][0])
    .flatMap(([, [, line]]) => line.split('\n'))
    .map((l) => '  ' + l);
  out.push('', 'void setup() {');
  if (setupAuto.length) {
    out.push('  // persiapan otomatis (dari blok yang dipakai)', ...setupAuto);
    if (p.setupBody) out.push('  // blok "saat mulai"');
  }
  if (p.setupBody) out.push(...p.setupBody.replace(/\n$/, '').split('\n'));
  out.push('}', '', 'void loop() {');
  if (p.loopBody) out.push(...p.loopBody.replace(/\n$/, '').split('\n'));
  out.push('}');
  if (!p.hasMain) out.push('', '// Belum ada blok "saat mulai / ulangi terus" — ambil dari kategori Mulai.');
  if (loose) out.push('', `// ${loose} tumpukan blok lepas tidak dijalankan — sambungkan ke blok "saat mulai" atau "ulangi terus".`);
  g.finish('');
  return { code: out.join('\n') + '\n', loose, noMain: !p.hasMain };
}

function isInsideProc(b: Block): boolean {
  let r: Block | null = b.getSurroundParent();
  while (r) {
    if (r.type === 'procedures_defnoreturn') return true;
    r = r.getSurroundParent();
  }
  return false;
}

/** muat JSON ruang kerja ke ruang kerja headless lalu buat kodenya (untuk uji & pratinjau) */
export function generateFromJson(json: string, board: BlockBoard = 'uno'): GenResult {
  registerBlocks();
  setBlockBoard(board);
  const ws = new Blockly.Workspace();
  try {
    Blockly.serialization.workspaces.load(JSON.parse(json), ws);
    return generateSketch(ws, board);
  } finally {
    ws.dispose();
  }
}

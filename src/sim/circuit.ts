// Model listrik sederhana: kabel membentuk "net"; tiap komponen punya perilaku modul.
import { CATALOG, pinKey, type PartDef, type PartType, type PinDef } from '../lab/catalog';
import { Board, INPUT_PULLUP, MAX_PINS, OUTPUT, pinName, type IO } from './arduino';
import { TOUCH_PINS } from './esp32x';
import { AnalogLab } from './analogLab';
import { LAB_BEHAVIOR, LAB_TIMED, LabApparatus } from './apparatus';
import { SCHOOL_BEHAVIOR, SchoolPhysics } from './sekolah-circuit';

const TOUCH_GPIO = new Set(Object.values(TOUCH_PINS));

export interface PartLike {
  id: string;
  type: PartType;
  props: Record<string, any>;
}
export interface WireLike {
  a: string;
  b: string;
}

interface NetPin {
  key: string;
  partId: string;
  type: PartType;
  def: PartDef;
  pin: PinDef;
}

export interface Net {
  id: number;
  pins: NetPin[];
  /** nomor pin Uno di net ini */
  uno: number[];
  gnd: boolean;
  v5: boolean;
  v33: boolean;
  vin: boolean;
  batP: boolean;
  batN: boolean;
}

export interface Nets {
  nets: Net[];
  netOf: Map<string, Net>;
}

/** Kelompokkan semua pin menjadi net berdasarkan kabel + sambungan dalam komponen. */
export function buildNets(parts: PartLike[], wires: WireLike[]): Nets {
  const parent = new Map<string, string>();
  const find = (k: string): string => {
    let r = k;
    while (parent.get(r) !== r) r = parent.get(r)!;
    let c = k;
    while (parent.get(c) !== r) {
      const nx = parent.get(c)!;
      parent.set(c, r);
      c = nx;
    }
    return r;
  };
  const union = (a: string, b: string) => {
    if (!parent.has(a) || !parent.has(b)) return;
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent.set(ra, rb);
  };

  const all: NetPin[] = [];
  for (const p of parts) {
    const def = CATALOG[p.type];
    for (const pin of def.pins) {
      const key = pinKey(p.id, pin.id);
      parent.set(key, key);
      all.push({ key, partId: p.id, type: p.type, def, pin });
    }
    for (const grp of def.internal ?? []) {
      for (let i = 1; i < grp.length; i++) union(pinKey(p.id, grp[0]), pinKey(p.id, grp[i]));
    }
  }
  for (const w of wires) union(w.a, w.b);

  const byRoot = new Map<string, Net>();
  const nets: Net[] = [];
  const netOf = new Map<string, Net>();
  for (const np of all) {
    const root = find(np.key);
    let net = byRoot.get(root);
    if (!net) {
      net = { id: nets.length, pins: [], uno: [], gnd: false, v5: false, v33: false, vin: false, batP: false, batN: false };
      byRoot.set(root, net);
      nets.push(net);
    }
    net.pins.push(np);
    netOf.set(np.key, net);
    const { uno, rail } = np.pin;
    if (uno !== undefined && !net.uno.includes(uno)) net.uno.push(uno);
    if (rail === 'GND') net.gnd = true;
    else if (rail === '5V') net.v5 = true;
    else if (rail === '3V3') net.v33 = true;
    else if (rail === 'VIN') net.vin = true;
    else if (rail === 'BAT+') net.batP = true;
    else if (rail === 'BAT-') net.batN = true;
  }
  return { nets, netOf };
}

export type Src = 'none' | 'rail' | 'bat' | 'pin' | 'comp' | 'pull';

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

/** Konteks satu komponen: akses tegangan pin-pinnya. */
export class Ctx {
  constructor(public c: Circuit, public id: string, public type: PartType) {}
  get props(): Record<string, any> {
    return this.c.getProps(this.id);
  }
  net(pin: string): Net {
    return this.c.netOf.get(pinKey(this.id, pin))!;
  }
  /** tegangan di pin (null = mengambang). Sumbernya ada di c.src */
  v(pin: string, avg = false): number | null {
    return this.c.volt(this.net(pin), avg);
  }
  /** tersambung ke GND papan */
  gnd(pin: string): boolean {
    return this.net(pin).gnd;
  }
  /** tersambung ke ground mana pun (papan atau baterai −) */
  ground(pin: string): boolean {
    const n = this.net(pin);
    return n.gnd || n.batN;
  }
  wired(pin: string): boolean {
    return this.net(pin).pins.length > 1;
  }
  /** pin Uno ber-mode OUTPUT yang menggerakkan pin ini, atau -1 */
  unoOut(pin: string): number {
    const b = this.c.board;
    for (const p of this.net(pin).uno) if (b.mode[p] === OUTPUT) return p;
    return -1;
  }
}

interface Behavior {
  /** tegangan yang dikeluarkan komponen pada pinnya sendiri */
  outV?(pin: string, x: Ctx, avg: boolean): number | null;
  /** hitung keadaan visual (kecerahan, sudut, rpm, …) */
  update?(x: Ctx, dt: number, o: Record<string, any>): void;
  /** peringatan struktur kabel sebelum daya dinyalakan */
  check?(x: Ctx): string[];
}

function diffLed(x: Ctx, sig: string): number {
  const vg = x.v('GND', true);
  if (vg === null) return 0;
  const vs = x.v(sig, true);
  if (vs === null) return 0;
  if (x.c.src === 'pull') return 0.035;
  return clamp01((vs - vg) / x.c.board.logicV);
}

const needs = (x: Ctx, pins: string[]) => pins.filter((p) => !x.wired(p));

const BEHAVIOR: Partial<Record<PartType, Behavior>> = {
  led: {
    update(x, _dt, o) {
      o.b = diffLed(x, 'SIG');
    },
    check(x) {
      const miss = needs(x, ['SIG', 'GND']);
      return miss.length ? [`pin ${miss.join(' dan ')} belum tersambung — arus tidak bisa mengalir`] : [];
    },
  },
  rgb: {
    update(x, _dt, o) {
      o.r = diffLed(x, 'R');
      o.g = diffLed(x, 'G');
      o.bl = diffLed(x, 'B');
    },
    check(x) {
      return x.wired('GND') ? [] : ['pin GND belum tersambung — LED tidak akan menyala'];
    },
  },
  buzzer: {
    update(x, _dt, o) {
      let hz = 0;
      let vol = 0;
      const vg = x.v('GND', true);
      if (vg !== null && vg < 1) {
        const b = x.c.board;
        const p = x.unoOut('SIG');
        if (p >= 0 && (b.toneHz[p] > 0 || b.toneLatch[p] > 0)) {
          hz = b.toneHz[p] > 0 ? b.toneHz[p] : b.toneLatch[p];
          vol = 1;
        } else if (p >= 0 && b.pwm[p]) {
          hz = b.pwmHz[p] > 0 ? Math.min(20000, b.pwmHz[p]) : p === 5 || p === 6 ? 980 : 490;
          vol = 0.8;
        } else {
          const v = x.v('SIG', false);
          if (v !== null && v > x.c.board.logicV * 0.5 && x.c.src !== 'pull') {
            hz = 2300;
            vol = 0.9;
          }
        }
      }
      o.hz = hz;
      o.vol = vol;
    },
    check(x) {
      const miss = needs(x, ['SIG', 'GND']);
      return miss.length ? [`pin ${miss.join(' dan ')} belum tersambung`] : [];
    },
  },
  button: {
    outV(pin, x) {
      if (pin !== 'OUT') return null;
      if (x.props.pressed) return x.v('VCC');
      return x.ground('GND') ? 0 : null;
    },
    update(x, _dt, o) {
      o.pressed = x.props.pressed ? 1 : 0;
    },
    check(x) {
      const out: string[] = [];
      if (!x.wired('VCC')) out.push('VCC belum tersambung ke 5V — OUT tidak akan pernah HIGH');
      if (!x.wired('GND')) out.push('GND belum tersambung — OUT mengambang saat tombol dilepas');
      if (!x.wired('OUT')) out.push('OUT belum tersambung ke pin Arduino');
      return out;
    },
  },
  pot: {
    outV(pin, x) {
      if (pin !== 'OUT') return null;
      const hi = x.v('VCC');
      const lo = x.v('GND');
      if (hi === null) return lo;
      if (lo === null) return hi;
      return lo + (hi - lo) * clamp01(x.props.value ?? 0.5);
    },
    check(x) {
      const miss = needs(x, ['VCC', 'OUT', 'GND']);
      return miss.length ? [`pin ${miss.join(', ')} belum tersambung`] : [];
    },
  },
  ldr: {
    outV(pin, x) {
      if (pin !== 'AO') return null;
      const vcc = x.v('VCC');
      if (vcc === null || vcc < 2 || !x.ground('GND')) return null;
      const light = x.c.env().light * (x.props.covered ? 0.04 : 1);
      return vcc * clamp01(0.03 + 0.95 * light);
    },
    update(x, _dt, o) {
      const vcc = x.v('VCC');
      o.on = vcc !== null && vcc >= 2 && x.ground('GND') ? 1 : 0;
    },
    check(x) {
      const miss = needs(x, ['VCC', 'AO', 'GND']);
      return miss.length ? [`pin ${miss.join(', ')} belum tersambung`] : [];
    },
  },
  ultrasonic: {
    update(x, _dt, o) {
      const vcc = x.v('VCC');
      o.on = vcc !== null && vcc >= 4.5 && x.ground('GND') ? 1 : 0;
    },
    check(x) {
      const out: string[] = [];
      const miss = needs(x, ['VCC', 'TRIG', 'ECHO', 'GND']);
      if (miss.length) out.push(`pin ${miss.join(', ')} belum tersambung`);
      if (x.wired('VCC') && !x.net('VCC').v5) out.push('VCC harus ke pin 5V — sensor ini tidak bekerja di 3,3 V');
      return out;
    },
  },
  dht: {
    update(x, _dt, o) {
      const vcc = x.v('VCC');
      o.on = vcc !== null && vcc >= 3 && x.ground('GND') ? 1 : 0;
    },
    check(x) {
      const miss = needs(x, ['VCC', 'DATA', 'GND']);
      return miss.length ? [`pin ${miss.join(', ')} belum tersambung`] : [];
    },
  },
  lcd: {
    update(x, _dt, o) {
      const vcc = x.v('VCC');
      const pwr = x.c.powered && vcc !== null && vcc >= 4.2 && x.ground('GND');
      if (!pwr) {
        o.on = 0; o.bl = 0; o.init = 0; o.r0 = ''; o.r1 = '';
        return;
      }
      o.on = 1;
      const b = x.c.board;
      const [sdaPin, sclPin] = b.i2cPins;
      const sdaOk = x.net('SDA').uno.includes(sdaPin);
      const sclOk = x.net('SCL').uno.includes(sclPin);
      if (sdaOk && sclOk && b.lcd.on) {
        o.init = 1;
        o.bl = b.lcd.backlight ? 1 : 0;
        o.r0 = b.lcd.rows[0];
        o.r1 = b.lcd.rows[1];
      } else {
        o.init = 0;
        o.bl = 1;
        o.r0 = '';
        o.r1 = '';
      }
    },
    check(x) {
      const out: string[] = [];
      const [sdaPin, sclPin] = x.c.board.i2cPins;
      const isEsp = x.c.board.kind === 'esp32';
      const miss = needs(x, ['VCC', 'GND', 'SDA', 'SCL']);
      if (miss.length) out.push(`pin ${miss.join(', ')} belum tersambung`);
      if (x.wired('SDA') && !x.net('SDA').uno.includes(sdaPin)) {
        out.push(isEsp ? 'SDA harus terhubung ke pin D21 (SDA)' : 'SDA harus terhubung ke pin A4 (SDA)');
      }
      if (x.wired('SCL') && !x.net('SCL').uno.includes(sclPin)) {
        out.push(isEsp ? 'SCL harus terhubung ke pin D22 (SCL)' : 'SCL harus terhubung ke pin A5 (SCL)');
      }
      return out;
    },
  },
  seg7: {
    update(x, _dt, o) {
      const vcc = x.v('VCC');
      const pwr = x.c.powered && vcc !== null && vcc >= 3 && x.ground('GND');
      const clk = x.net('CLK').uno[0];
      const dio = x.net('DIO').uno[0];
      const st = pwr && clk !== undefined && dio !== undefined ? x.c.board.seg7.get(`${clk}:${dio}`) : undefined;
      if (!pwr || !st) {
        o.on = 0; o.digits = null; o.colon = false; o.bright = 0;
        return;
      }
      o.on = 1;
      o.digits = st.digits;
      o.colon = st.colon;
      o.bright = st.bright;
    },
    check(x) {
      const miss = needs(x, ['CLK', 'DIO', 'VCC', 'GND']);
      return miss.length ? [`pin ${miss.join(', ')} belum tersambung`] : [];
    },
  },
  servo: {
    update(x, dt, o) {
      if (o.angle === undefined) o.angle = 90;
      o.active = 0;
      const vcc = x.v('VCC');
      if (vcc === null || vcc < 4 || !x.ground('GND')) return;
      const p = x.unoOut('SIG');
      const us = p >= 0 ? x.c.board.servoUs[p] : 0;
      if (us <= 0) return;
      const target = clamp(((us - 544) / 1856) * 180, 0, 180);
      o.target = target;
      const max = 520 * dt; // SG90 ≈ 0,11 detik per 60°
      const d = target - o.angle;
      o.angle += clamp(d, -max, max);
      o.active = Math.abs(d) > 0.4 ? 1 : 0;
    },
    check(x) {
      const miss = needs(x, ['SIG', 'VCC', 'GND']);
      return miss.length ? [`kabel ${miss.join(', ')} belum tersambung`] : [];
    },
  },
  l298n: {
    outV(pin, x, avg) {
      const a = pin === 'OUT1' || pin === 'OUT2';
      if (!a && pin !== 'OUT3' && pin !== 'OUT4') return null;
      const vs = x.v('VS');
      if (vs === null || vs < 4.5) return null;
      const g = x.net('GND');
      if (x.c.src === 'bat' ? !g.batN : !g.gnd) return null;
      if (!g.gnd) return 0; // tanpa GND bersama, sinyal IN tidak terbaca
      const vLogic = x.c.board.logicV;
      const en = a ? 'ENA' : 'ENB';
      let duty = 1; // jumper terpasang bila pin EN kosong
      if (x.wired(en)) {
        const ve = x.v(en, avg);
        duty = ve === null ? 0 : clamp01(ve / vLogic);
      }
      const vi = x.v('IN' + pin.slice(3), avg);
      const hi = vi === null ? 0 : clamp01(vi / vLogic);
      return Math.max(0, vs - 1.4) * duty * hi;
    },
    update(x, _dt, o) {
      const vs = x.v('VS');
      const src = x.c.src;
      const g = x.net('GND');
      o.on = vs !== null && vs >= 4.5 && (src === 'bat' ? g.batN : g.gnd) ? 1 : 0;
    },
    check(x) {
      const out: string[] = [];
      if (!x.wired('VS')) out.push('terminal 12V belum mendapat daya — sambungkan ke baterai (+)');
      const g = x.net('GND');
      if (!x.wired('GND')) out.push('terminal GND belum tersambung');
      else {
        if (x.net('VS').batP && !g.batN) out.push('GND belum tersambung ke baterai (−) — rangkaian daya belum tertutup');
        if (!g.gnd) out.push('GND driver belum disatukan dengan GND Arduino — sinyal IN tidak akan terbaca');
      }
      return out;
    },
  },
  motor: {
    update(x, dt, o) {
      if (o.rpm === undefined) {
        o.rpm = 0;
        o.angle = 0;
      }
      let target = 0;
      o.weak = 0;
      const va = x.v('A', true);
      const sa = x.c.src;
      const vb = x.v('B', true);
      const sb = x.c.src;
      if (va !== null && vb !== null) {
        const dv = va - vb;
        if (sa === 'pin' || sb === 'pin' || sa === 'pull' || sb === 'pull') o.weak = Math.abs(dv) > 1 ? 1 : 0;
        else if (Math.abs(dv) > 0.9) target = (Math.sign(dv) * (Math.abs(dv) - 0.6) * 210) / 5.4;
      }
      const k = target === 0 ? 3.2 : 7;
      o.rpm += (target - o.rpm) * Math.min(1, dt * k);
      if (target === 0 && Math.abs(o.rpm) < 0.4) o.rpm = 0;
      o.angle = (o.angle + (o.rpm * 6 * dt * Math.PI) / 180) % (Math.PI * 2000);
    },
    check(x) {
      const out: string[] = [];
      const miss = needs(x, ['A', 'B']);
      if (miss.length) out.push('kedua terminal motor harus tersambung');
      if (x.net('A').uno.length || x.net('B').uno.length) {
        out.push('tersambung langsung ke pin Arduino — arus pin (20 mA) tidak cukup untuk motor. Pakai driver L298N');
      }
      return out;
    },
  },
  oled: {
    update(x, _dt, o) {
      const vcc = x.v('VCC');
      const pwr = x.c.powered && vcc !== null && vcc >= 3 && x.ground('GND');
      const b = x.c.board;
      const [sdaPin, sclPin] = b.i2cPins;
      const sdaOk = x.net('SDA').uno.includes(sdaPin);
      const sclOk = x.net('SCL').uno.includes(sclPin);
      if (pwr && sdaOk && sclOk && b.oled.on) {
        o.on = 1;
        o.invert = b.oled.invert ? 1 : 0;
        o.buf = b.oled.buf;
      } else {
        o.on = 0;
        o.invert = 0;
        o.buf = null;
      }
    },
    check(x) {
      const out: string[] = [];
      const [sdaPin, sclPin] = x.c.board.i2cPins;
      const isEsp = x.c.board.kind === 'esp32';
      const miss = needs(x, ['VCC', 'GND', 'SDA', 'SCL']);
      if (miss.length) out.push(`pin ${miss.join(', ')} belum tersambung`);
      if (x.wired('SDA') && !x.net('SDA').uno.includes(sdaPin)) {
        out.push(isEsp ? 'SDA harus terhubung ke pin D21 (SDA)' : 'SDA harus terhubung ke pin A4 (SDA)');
      }
      if (x.wired('SCL') && !x.net('SCL').uno.includes(sclPin)) {
        out.push(isEsp ? 'SCL harus terhubung ke pin D22 (SCL)' : 'SCL harus terhubung ke pin A5 (SCL)');
      }
      return out;
    },
  },
  neopixel: {
    update(x, _dt, o) {
      const vcc = x.v('VCC');
      const pwr = x.c.powered && vcc !== null && vcc >= 3 && x.ground('GND');
      const din = x.net('DIN').uno[0];
      const np = pwr && din !== undefined ? x.c.board.neopixels.get(din) : undefined;
      if (!pwr || !np) {
        o.on = 0;
        o.bright = 0;
        o.pixels = null;
        return;
      }
      o.on = 1;
      o.bright = np.bright;
      const out = new Array(12).fill(0);
      for (let i = 0; i < Math.min(12, np.pixels.length); i++) out[i] = np.pixels[i];
      o.pixels = out;
    },
    check(x) {
      const miss = needs(x, ['VCC', 'DIN', 'GND']);
      return miss.length ? [`pin ${miss.join(', ')} belum tersambung`] : [];
    },
  },
  keypad: {
    update(x, _dt, o) {
      o.activeKey = x.props.activeKey || '';
    },
    check(x) {
      const rowsOk = ['R1', 'R2', 'R3', 'R4'].some((p) => x.wired(p));
      const colsOk = ['C1', 'C2', 'C3', 'C4'].some((p) => x.wired(p));
      if (!rowsOk || !colsOk) return ['pin baris (R1–R4) dan kolom (C1–C4) belum tersambung'];
      return [];
    },
  },
  pir: {
    outV(pin, x) {
      if (pin !== 'OUT') return null;
      const vcc = x.v('VCC');
      if (vcc !== null && vcc >= 3 && x.ground('GND') && x.props.motion) return x.c.board.logicV;
      return x.ground('GND') ? 0 : null;
    },
    update(x, _dt, o) {
      const vcc = x.v('VCC');
      const on = vcc !== null && vcc >= 3 && x.ground('GND') ? 1 : 0;
      o.on = on;
      o.motion = on && x.props.motion ? 1 : 0;
    },
    check(x) {
      const miss = needs(x, ['VCC', 'OUT', 'GND']);
      return miss.length ? [`pin ${miss.join(', ')} belum tersambung`] : [];
    },
  },
  relay: {
    outV(pin, x) {
      if (pin !== 'NO' && pin !== 'NC') return null;
      const vcc = x.v('VCC');
      const pwr = x.c.powered && vcc !== null && vcc >= 3 && x.ground('GND');
      const vi = pwr ? x.v('IN') : null;
      const active = pwr && vi !== null && vi >= x.c.board.logicV * 0.55;
      if (pin === 'NO') return active ? x.v('COM') : null;
      return !active ? x.v('COM') : null;
    },
    update(x, _dt, o) {
      const vcc = x.v('VCC');
      const pwr = x.c.powered && vcc !== null && vcc >= 3 && x.ground('GND');
      const vi = pwr ? x.v('IN') : null;
      o.pwr = pwr ? 1 : 0;
      o.on = pwr && vi !== null && vi >= x.c.board.logicV * 0.55 ? 1 : 0;
    },
    check(x) {
      const miss = needs(x, ['VCC', 'IN', 'GND']);
      return miss.length ? [`pin ${miss.join(', ')} belum tersambung`] : [];
    },
  },
  soil: {
    outV(pin, x) {
      if (pin !== 'AO') return null;
      const vcc = x.v('VCC');
      if (vcc === null || vcc < 2 || !x.ground('GND')) return null;
      const m = x.c.soilMoisture(x.id, Number(x.props.moisture ?? 25));
      return vcc * clamp01(0.92 - 0.80 * (m / 100));
    },
    update(x, _dt, o) {
      const vcc = x.v('VCC');
      o.on = vcc !== null && vcc >= 2 && x.ground('GND') ? 1 : 0;
      o.moisture = x.c.soilMoisture(x.id, Number(x.props.moisture ?? 25));
    },
    check(x) {
      const miss = needs(x, ['VCC', 'AO', 'GND']);
      return miss.length ? [`pin ${miss.join(', ')} belum tersambung`] : [];
    },
  },
  sr595: {
    outV(pin, x) {
      if (pin !== 'Q7S') return null;
      if (!x.c.srPowered(x)) return x.ground('GND') ? 0 : null;
      const st = x.c.srState(x.id);
      return st.shift & 0x80 ? x.v('VCC') : 0;
    },
    update(x, _dt, o) {
      const on = x.c.powered && x.c.srPowered(x);
      const st = x.c.srState(x.id);
      let bright = 1;
      if (x.wired('OE')) {
        const v = x.v('OE', true);
        bright = v === null ? 1 : clamp01(1 - v / x.c.board.logicV);
      }
      o.on = on ? 1 : 0;
      o.q = on ? st.latch : 0;
      o.b = on ? bright : 0;
    },
    check(x) {
      const out: string[] = [];
      const miss = needs(x, ['VCC', 'GND', 'DS', 'SHCP', 'STCP']);
      if (miss.length) out.push(`pin ${miss.join(', ')} belum tersambung`);
      return out;
    },
  },
  touchpad: {
    update(x, _dt, o) {
      o.touched = x.props.touched ? 1 : 0;
      o.value = x.c.touchPadValue(x.id);
    },
    check(x) {
      if (!x.wired('PAD')) return ['PAD belum tersambung ke pin sentuh ESP32'];
      const b = x.c.board;
      if (b.kind !== 'esp32') return ['pelat sentuh butuh pin sentuh kapasitif ESP32 — Arduino Uno tidak punya'];
      const gpios = x.net('PAD').uno;
      if (!gpios.some((g) => TOUCH_GPIO.has(g))) return ['PAD harus ke pin sentuh ESP32: GPIO4 (T0), 15 (T3), 13 (T4), 12 (T5), 14 (T6), 27 (T7), 33 (T8), atau 32 (T9)'];
      return [];
    },
  },
  mq2: {
    outV(pin, x) {
      const vcc = x.v('VCC');
      if (vcc === null || vcc < 4 || !x.ground('GND')) return pin === 'DO' || pin === 'AO' ? (x.ground('GND') ? 0 : null) : null;
      const ppm = x.c.gasPpm(x.id);
      if (pin === 'AO') {
        // elemen SnO2 dingin membaca terlalu tinggi selama pemanasan awal (±20 dtk di sensor asli)
        const warm = x.c.warmBias(x.id);
        const k = 0.1 + (0.85 * (Math.log10(Math.max(100, ppm)) - 2)) / 2;
        return vcc * clamp01(k + 0.3 * warm);
      }
      if (pin === 'DO') return ppm >= (Number(x.props.threshold) || 1000) ? 0 : vcc;
      return null;
    },
    update(x, _dt, o) {
      const vcc = x.v('VCC');
      const on = x.c.powered && vcc !== null && vcc >= 4 && x.ground('GND');
      o.on = on ? 1 : 0;
      o.ppm = Math.round(x.c.gasPpm(x.id));
      o.alarm = on && o.ppm >= (Number(x.props.threshold) || 1000) ? 1 : 0;
    },
    check(x) {
      const out: string[] = [];
      const miss = needs(x, ['VCC', 'GND']);
      if (miss.length) out.push(`pin ${miss.join(', ')} belum tersambung`);
      if (!x.wired('AO') && !x.wired('DO')) out.push('sambungkan AO (analog) atau DO (digital) ke papan');
      if (x.wired('VCC') && !x.net('VCC').v5 && !x.net('VCC').batP) out.push('VCC harus 5 V — pemanas sensor tidak cukup panas di 3,3 V');
      return out;
    },
  },
  rain: {
    outV(pin, x) {
      const vcc = x.v('VCC');
      if (vcc === null || vcc < 3 || !x.ground('GND')) return x.ground('GND') && (pin === 'AO' || pin === 'DO') ? 0 : null;
      const wet = clamp(Number(x.props.wet) || 0, 0, 100);
      if (pin === 'AO') return vcc * clamp01(0.95 - 0.85 * (wet / 100));
      if (pin === 'DO') return wet >= 30 ? 0 : vcc;
      return null;
    },
    update(x, _dt, o) {
      const vcc = x.v('VCC');
      const on = x.c.powered && vcc !== null && vcc >= 3 && x.ground('GND');
      o.on = on ? 1 : 0;
      o.wet = clamp(Number(x.props.wet) || 0, 0, 100);
      o.alarm = on && o.wet >= 30 ? 1 : 0;
    },
    check(x) {
      const out: string[] = [];
      const miss = needs(x, ['VCC', 'GND']);
      if (miss.length) out.push(`pin ${miss.join(', ')} belum tersambung`);
      if (!x.wired('AO') && !x.wired('DO')) out.push('sambungkan AO (analog) atau DO (digital) ke papan');
      return out;
    },
  },
  rfid: {
    update(x, _dt, o) {
      const vcc = x.v('3V3');
      const on = x.c.powered && vcc !== null && vcc >= 3 && x.ground('GND');
      o.on = on ? 1 : 0;
      o.card = on ? String(x.props.card ?? '') : '';
    },
    check(x) {
      const out: string[] = [];
      const miss = needs(x, ['3V3', 'GND', 'SDA', 'SCK', 'MOSI', 'MISO', 'RST']);
      if (miss.length) out.push(`pin ${miss.join(', ')} belum tersambung`);
      const n = x.net('3V3');
      if (x.wired('3V3') && (n.v5 || n.batP)) out.push('3.3V tersambung ke 5 V — RC522 bekerja di 3,3 V dan bisa rusak. Pakai pin 3.3V papan');
      const spi = x.c.board.kind === 'esp32' ? { SCK: 18, MOSI: 23, MISO: 19 } : { SCK: 13, MOSI: 11, MISO: 12 };
      for (const [pin, gp] of Object.entries(spi)) {
        if (x.wired(pin) && !x.net(pin).uno.includes(gp)) {
          out.push(`${pin} harus ke pin SPI ${(x.c.board.kind === "esp32" ? pinName(gp, "esp32") : "D" + pinName(gp))} papan`);
        }
      }
      return out;
    },
  },
  hx711: {
    update(x, _dt, o) {
      const vcc = x.v('VCC');
      o.on = x.c.powered && vcc !== null && vcc >= 2.7 && x.ground('GND') ? 1 : 0;
      o.grams = Math.round(x.c.massGrams(x.id) * 10) / 10;
    },
    check(x) {
      const miss = needs(x, ['VCC', 'GND', 'DT', 'SCK']);
      return miss.length ? [`pin ${miss.join(', ')} belum tersambung`] : [];
    },
  },
  stepper: {
    update(x, dt, o) {
      const st = x.c.stepperState(x.id);
      const vcc = x.v('VCC');
      o.on = x.c.powered && vcc !== null && vcc >= 4 && x.ground('GND') ? 1 : 0;
      // tampilan poros mengejar posisi langkah dengan kecepatan putar yang diatur sketsa
      const target = (st.pos / 2048) * 360;
      if (o.angle === undefined) o.angle = target;
      const max = Math.max(30, st.rpm * 6) * dt;
      o.angle += clamp(target - o.angle, -max, max);
      o.steps = st.pos;
      o.coils = o.on ? st.coils : 0;
    },
    check(x) {
      const out: string[] = [];
      const miss = needs(x, ['IN1', 'IN2', 'IN3', 'IN4', 'VCC', 'GND']);
      if (miss.length) out.push(`pin ${miss.join(', ')} belum tersambung`);
      if (x.wired('VCC') && !x.net('VCC').v5 && !x.net('VCC').batP) out.push('+5V harus ke 5 V atau baterai — motor tidak kuat di 3,3 V');
      return out;
    },
  },
  pump: {
    update(x, _dt, o) {
      const vp = x.v('P');
      const sp = x.c.src;
      const vn = x.v('N');
      const sn = x.c.src;
      const energized =
        x.c.powered &&
        vp !== null &&
        vn !== null &&
        Math.abs(vp - vn) >= 3.0 &&
        sp !== 'pin' &&
        sp !== 'pull' &&
        sn !== 'pin' &&
        sn !== 'pull';
      o.on = energized ? 1 : 0;
    },
    check(x) {
      const out: string[] = [];
      const miss = needs(x, ['P', 'N']);
      if (miss.length) out.push(`pin ${miss.join(' dan ')} belum tersambung`);
      if (x.net('P').uno.length || x.net('N').uno.length) {
        out.push('tersambung langsung ke pin mikrokontroler — arus pin tidak cukup untuk pompa. Gunakan Relay');
      }
      return out;
    },
  },
  ir: {
    outV(pin, x) {
      if (pin !== 'OUT') return null;
      const vcc = x.v('VCC');
      if (vcc !== null && vcc >= 3 && x.ground('GND')) return x.props.onLine ? x.c.board.logicV : 0;
      return x.ground('GND') ? 0 : null;
    },
    update(x, _dt, o) {
      const vcc = x.v('VCC');
      const on = vcc !== null && vcc >= 3 && x.ground('GND') ? 1 : 0;
      o.on = on;
      o.line = on && x.props.onLine ? 1 : 0;
    },
    check(x) {
      const miss = needs(x, ['VCC', 'OUT', 'GND']);
      return miss.length ? [`pin ${miss.join(', ')} belum tersambung`] : [];
    },
  },
  joystick: {
    outV(pin, x) {
      const vcc = x.v('VCC');
      if (vcc === null || vcc < 2 || !x.ground('GND')) return null;
      if (pin === 'VRX') return clamp01(0.5 + (Number(x.props.x) || 0) * 0.5) * vcc;
      if (pin === 'VRY') return clamp01(0.5 + (Number(x.props.y) || 0) * 0.5) * vcc;
      if (pin === 'SW') return x.props.sw ? 0 : null;
      return null;
    },
    update(x, _dt, o) {
      o.x = Number(x.props.x) || 0;
      o.y = Number(x.props.y) || 0;
      o.sw = x.props.sw ? 1 : 0;
    },
    check(x) {
      const out: string[] = [];
      const miss = needs(x, ['VCC', 'GND']);
      if (miss.length) out.push(`pin ${miss.join(' dan ')} belum tersambung`);
      if (!x.wired('VRX') && !x.wired('VRY') && !x.wired('SW')) {
        out.push('belum ada sinyal (VRX, VRY, atau SW) yang tersambung');
      }
      return out;
    },
  },
  // alat praktikum fisika (gerbang cahaya, jatuh bebas, bandul, bangku optik) — src/sim/apparatus.ts
  ...LAB_BEHAVIOR,
  // paket sekolah: Pulse Sensor, pH, TDS, panel surya, RTC DS3231, sensor suara
  ...SCHOOL_BEHAVIOR,
};

export interface Problems {
  errors: string[];
  warnings: string[];
}

export class Circuit implements IO {
  nets: Net[] = [];
  netOf = new Map<string, Net>();
  parts: PartLike[] = [];
  /** Lab Listrik: komponen dasar dihitung dengan penghitung rangkaian analog */
  readonly analog = new AnalogLab(this);
  /** peringatan saat berjalan (LED putus, arus pin berlebih, …); dipasang oleh pemilik rangkaian */
  alert: (msg: string, key: string) => void = () => {};
  /** alat praktikum berwaktu-tepat (keadaan direset setiap daya dinyalakan/dimatikan) */
  readonly lab = new LabApparatus((id) => this.getProps(id));
  private _powered = false;
  get powered(): boolean {
    return this._powered;
  }
  set powered(v: boolean) {
    if (v !== this._powered) this.lab.reset();
    this._powered = v;
  }
  /** sumber tegangan dari panggilan volt() terakhir */
  src: Src = 'none';
  private unoNet: (Net | null)[] = new Array(MAX_PINS).fill(null);
  private ctx = new Map<string, Ctx>();
  private visiting = new Set<string>();
  private hyst = new Uint8Array(MAX_PINS);
  private noise = new Float32Array(MAX_PINS).fill(420);
  private soilState = new Map<string, { val: number; lastProp: number }>();
  /** besaran fisik turunan per komponen (jarak air tandon, suhu, gas, massa) */
  private phys = new Map<string, { val: number; lastProp: number }>();
  /** detik sejak elemen pemanas MQ-2 menyala */
  private warmT = new Map<string, number>();
  private steppers = new Map<string, { pos: number; coils: number; rpm: number; phase: number }>();
  /** keadaan komponen paket sekolah (denyut, larutan pH/TDS, RTC, kebisingan) */
  readonly school = new SchoolPhysics(this);

  constructor(
    public board: Board,
    public getProps: (id: string) => Record<string, any>,
    public env: () => { light: number },
    private onPing: (partId: string) => void = () => {},
  ) {}

  rebuild(parts: PartLike[], wires: WireLike[]) {
    this.parts = parts;
    this.board.kind = parts.some((p) => p.type === 'esp32') ? 'esp32' : 'uno';
    const { nets, netOf } = buildNets(parts, wires);
    this.nets = nets;
    this.netOf = netOf;
    this.unoNet.fill(null);
    for (const n of nets) {
      for (const np of n.pins) {
        if (np.pin.uno !== undefined && (np.type === 'uno' || np.type === 'esp32')) this.unoNet[np.pin.uno] = n;
      }
    }
    this.ctx.clear();
    for (const p of parts) this.ctx.set(p.id, new Ctx(this, p.id, p.type));
    const ids = new Set(parts.map((p) => p.id));
    for (const id of this.soilState.keys()) if (!ids.has(id)) this.soilState.delete(id);
    for (const k of this.phys.keys()) if (!ids.has(k.slice(0, k.lastIndexOf(':')))) this.phys.delete(k);
    for (const id of this.warmT.keys()) if (!ids.has(id)) this.warmT.delete(id);
    for (const id of this.steppers.keys()) if (!ids.has(id)) this.steppers.delete(id);
    this.analog.rebuild(parts);
    this.lab.prune(ids);
    this.school.prune(ids);
  }

  /** hapus keadaan fisika turunan komponen (tinggi air, suhu, gas, massa) → kembali ke nilai props */
  physReset(id: string) {
    for (const k of [...this.phys.keys()]) if (k.slice(0, k.lastIndexOf(':')) === id) this.phys.delete(k);
  }

  /** nilai fisik `key` milik komponen `id`; kembali ke prop bila pengguna mengubah prop */
  physVal(id: string, key: string, propVal: number): number {
    const k = `${id}:${key}`;
    let s = this.phys.get(k);
    if (!s || propVal !== s.lastProp) {
      s = { val: propVal, lastProp: propVal };
      this.phys.set(k, s);
    }
    return s.val;
  }

  private physSet(id: string, key: string, propVal: number, val: number) {
    const k = `${id}:${key}`;
    const s = this.phys.get(k);
    if (s) s.val = val;
    else this.phys.set(k, { val, lastProp: propVal });
  }

  /** jarak HC-SR04 (cm); untuk tandon berubah oleh pompa */
  distanceCm(id: string): number {
    const p = this.getProps(id);
    const prop = clamp(+p.distance || 0, 2, 400);
    return p.tank ? this.physVal(id, 'dist', prop) : prop;
  }

  /** suhu DHT (°C); untuk mode termal berubah oleh pemanas/kipas */
  tempC(id: string): number {
    const p = this.getProps(id);
    const prop = +p.temp || 0;
    return p.thermal ? this.physVal(id, 'temp', prop) : prop;
  }

  gasPpm(id: string): number {
    return this.physVal(id, 'ppm', clamp(Number(this.getProps(id).ppm ?? 150), 0, 10000));
  }

  /** 1 → baru dinyalakan (dingin), 0 → sudah panas */
  warmBias(id: string): number {
    return clamp01(1 - (this.warmT.get(id) ?? 0) / 8);
  }

  massGrams(id: string): number {
    return this.physVal(id, 'g', clamp(Number(this.getProps(id).grams ?? 0), 0, 5000));
  }

  stepperState(id: string) {
    let s = this.steppers.get(id);
    if (!s) {
      s = { pos: 0, coils: 0, rpm: 10, phase: 0 };
      this.steppers.set(id, s);
    }
    return s;
  }

  /** komponen tipe `type` yang pin `pin`-nya tersambung ke pin papan `gp` */
  private partOnPin(type: PartType, pin: string, gp: number): Ctx | null {
    for (const p of this.parts) {
      if (p.type !== type) continue;
      const x = this.ctx.get(p.id);
      if (x && x.net(pin)?.uno.includes(gp)) return x;
    }
    return null;
  }

  /**
   * Pin ESP32 hanya tahan 3,3 V. Peringatkan bila pin GPIO tersambung langsung ke rel 5 V, atau
   * dikemudikan keluaran modul yang diberi daya 5 V (tombol, potensiometer, PIR, sensor DO/AO, …).
   * ECHO HC-SR04 dan pull-up backpack I²C tidak dihitung: lazim di tutorial dan masih ditoleransi chip.
   */
  esp32Overvolt(): string[] {
    const out: string[] = [];
    const DRIVE: Partial<Record<PartType, string[]>> = {
      button: ['OUT'], pot: ['OUT'], pir: ['OUT'], ir: ['OUT'], ldr: ['AO', 'DO', 'OUT'], soil: ['AO', 'DO'],
      mq2: ['AO', 'DO'], rain: ['AO', 'DO'], joystick: ['VRX', 'VRY'],
      pulse: ['SIG'], ph: ['PO'], mic: ['AO', 'DO'],
    };
    for (const n of this.nets) {
      const gpios = n.pins.filter((np) => np.type === 'esp32' && np.pin.uno !== undefined).map((np) => np.pin.label);
      if (!gpios.length) continue;
      const at = [...new Set(gpios)].join('/');
      if (n.v5) {
        out.push(`Pin ${at} ESP32 tersambung langsung ke 5 V — pin ESP32 hanya tahan 3,3 V dan bisa rusak. Pakai 3V3, atau pembagi tegangan (1 kΩ + 2 kΩ).`);
        continue;
      }
      for (const np of n.pins) {
        const pins = DRIVE[np.type];
        if (!pins?.includes(np.pin.id)) continue;
        const vcc = this.netOf.get(pinKey(np.partId, 'VCC'));
        if (!vcc?.v5) continue;
        out.push(
          `${CATALOG[np.type].short} "${np.partId}" diberi daya 5 V sehingga ${np.pin.label} mengirim 5 V ke ${at} ESP32 (maks 3,3 V). ` +
            'Sambungkan VCC modul ke 3V3, atau pakai pembagi tegangan / level shifter.',
        );
      }
    }
    return out;
  }

  /** tegangan keluaran sebuah pin modul (null = modul tidak menggerakkan pin itu) */
  partOutV(partId: string, pinId: string): number | null {
    const p = this.parts.find((x) => x.id === partId);
    const beh = p ? BEHAVIOR[p.type as PartType] : undefined;
    const key = pinKey(partId, pinId);
    if (!beh?.outV || this.visiting.has(key)) return null;
    this.visiting.add(key);
    try {
      return beh.outV(pinId, this.ctx.get(partId)!, false);
    } finally {
      this.visiting.delete(key);
    }
  }

  /** modul diberi daya dari baterai terpisah (bukan dari papan) */
  fromBattery(id: string): boolean {
    const n = this.netOf.get(pinKey(id, 'VCC'));
    return !!n && n.batP && !n.v5 && !n.v33;
  }

  /** keadaan register geser 74HC595 per modul */
  private sr = new Map<string, { shift: number; latch: number; clk: number; lat: number; mr: number }>();
  srState(id: string) {
    let st = this.sr.get(id);
    if (!st) this.sr.set(id, (st = { shift: 0, latch: 0, clk: 0, lat: 0, mr: 1 }));
    return st;
  }
  srPowered(x: Ctx): boolean {
    const v = x.v('VCC');
    return v !== null && v >= 2 && x.ground('GND');
  }
  private srLevel(x: Ctx, pin: string, dflt: number): number {
    if (!x.wired(pin)) return dflt;
    const v = x.v(pin, false);
    return v !== null && v >= this.board.logicV * 0.5 ? 1 : 0;
  }

  /**
   * Dipanggil setiap kali sketsa menulis pin digital: modul berbasis tepi (74HC595) bereaksi di sini.
   * Semua modul membaca DS lebih dulu, baru menggeser — seperti clock bersama di rangkaian berantai.
   */
  pinWritten(pin: number, clock?: number) {
    const net = this.unoNet[pin];
    if (!net) return;
    if (clock !== undefined) this.lab.seen(clock);
    for (const np of net.pins) {
      // tabung jatuh bebas: elektromagnet MAG melepas/memasang bola pada jam tulis yang tepat
      if (np.type === 'freefall' && np.pin.id === 'MAG') this.lab.magnet(np.partId, this.board.level[pin] > 0.5 ? 1 : 0, clock ?? this.lab.stamp());
    }
    const mods = this.parts.filter((p) => p.type === 'sr595');
    if (!mods.length) return;
    const shifts: [ReturnType<Circuit['srState']>, number][] = [];
    for (const m of mods) {
      const x = this.ctx.get(m.id)!;
      const st = this.srState(m.id);
      if (!this.srPowered(x)) { st.shift = 0; st.latch = 0; continue; }
      const mr = this.srLevel(x, 'MR', 1);
      if (!mr) { st.shift = 0; }
      st.mr = mr;
      const clk = this.srLevel(x, 'SHCP', 0);
      if (clk && !st.clk && mr) shifts.push([st, this.srLevel(x, 'DS', 0)]);
      st.clk = clk;
    }
    for (const [st, bit] of shifts) st.shift = ((st.shift << 1) | bit) & 0xff;
    for (const m of mods) {
      const x = this.ctx.get(m.id)!;
      const st = this.srState(m.id);
      const lat = this.srLevel(x, 'STCP', 0);
      if (lat && !st.lat) st.latch = st.shift;
      st.lat = lat;
    }
  }

  /** perangkat I²C yang tersambung benar ke SDA/SCL papan & bertenaga */
  i2cDevices(): { addr: number; type: string; id: string }[] {
    const out: { addr: number; type: string; id: string }[] = [];
    const [sda, scl] = this.board.i2cPins;
    for (const p of this.parts) {
      if (p.type !== 'lcd' && p.type !== 'oled') continue;
      const x = this.ctx.get(p.id)!;
      const vcc = x.v('VCC');
      if (vcc === null || vcc < 2.5 || !x.ground('GND')) continue;
      if (!x.net('SDA').uno.includes(sda) || !x.net('SCL').uno.includes(scl)) continue;
      const a = Number(this.getProps(p.id).addr);
      out.push({ addr: Number.isFinite(a) && a > 0 ? a : p.type === 'lcd' ? 0x27 : 0x3c, type: p.type, id: p.id });
    }
    out.push(...this.school.i2c());
    return out;
  }

  /** RTC DS3231 di bus I²C (null = tidak menjawab) */
  rtcGet() {
    return this.school.rtcGet();
  }

  rtcSet(epoch: number): boolean {
    return this.school.rtcSet(epoch);
  }

  /** touchRead(): ±70 tanpa sentuhan, ±12 saat pelat disentuh (sedikit derau seperti sensor asli) */
  touchValue(pin: number): number {
    const n = this.unoNet[pin];
    const pad = n?.pins.find((np) => np.type === 'touchpad');
    const t = this.noiseT;
    const noise = Math.sin(t * 13.7 + pin) * 1.6 + Math.sin(t * 51 + pin * 3) * 0.9;
    if (!pad) return (n && n.pins.length > 1 ? 64 : 74) + noise;
    return (this.getProps(pad.partId).touched ? 12 : 70) + noise;
  }

  /** nilai touchRead() pelat sentuh untuk tampilan Inspector */
  touchPadValue(id: string): number {
    const n = this.netOf.get(pinKey(id, 'PAD'));
    const g = n?.uno.find((p) => TOUCH_GPIO.has(p));
    return g === undefined ? 0 : Math.round(this.touchValue(g));
  }

  /** kualitas sinyal WiFi pilihan pengguna di Inspector ESP32 */
  wifiEnv(): 'kuat' | 'lemah' | 'mati' {
    const esp = this.parts.find((p) => p.type === 'esp32');
    const v = esp ? String(this.getProps(esp.id).wifiSignal ?? 'kuat') : 'kuat';
    return v === 'lemah' || v === 'mati' ? v : 'kuat';
  }

  /** jam awal NTP pilihan pengguna ('HH:MM[:SS]'), '' = jam nyata */
  ntpStart(): string {
    const esp = this.parts.find((p) => p.type === 'esp32');
    return esp ? String(this.getProps(esp.id).ntpTime ?? '') : '';
  }

  serverReply(): string | undefined {
    const esp = this.parts.find((p) => p.type === 'esp32');
    const r = esp ? this.getProps(esp.id).serverReply : undefined;
    return typeof r === 'string' ? r : undefined;
  }

  /** UID kartu di atas RC522 yang SDA-nya di `ss` (''= tidak ada kartu / tidak siap) */
  rfidCard(ss: number): string {
    if (!this.powered) return '';
    const x = this.partOnPin('rfid', 'SDA', ss);
    if (!x) return '';
    const vcc = x.v('3V3');
    if (vcc === null || vcc < 3 || !x.ground('GND')) return '';
    const spi = this.board.kind === 'esp32' ? { SCK: 18, MOSI: 23, MISO: 19 } : { SCK: 13, MOSI: 11, MISO: 12 };
    for (const [pin, gp] of Object.entries(spi)) if (!x.net(pin).uno.includes(gp)) return '';
    return String(x.props.card ?? '').trim().toUpperCase();
  }

  /** bacaan mentah 24-bit HX711 (null = modul tidak menjawab) */
  hx711Raw(dt: number, sck: number): number | null {
    if (!this.powered) return null;
    const x = this.partOnPin('hx711', 'DT', dt);
    if (!x || !x.net('SCK').uno.includes(sck)) return null;
    const vcc = x.v('VCC');
    if (vcc === null || vcc < 2.7 || !x.ground('GND')) return null;
    // offset wadah kosong + faktor kalibrasi khas load cell 1 kg (≈ 420 hitungan/gram) + derau
    return Math.round(84_000 + this.massGrams(x.id) * 420 + (Math.random() - 0.5) * 120);
  }

  /**
   * Gerakkan stepper yang IN1..IN4-nya tersambung ke `pins` (urutan argumen Stepper()).
   * Mengembalikan arah efektif: 1/−1 berputar, 0 = urutan pin salah (motor hanya bergetar),
   * null = tidak ada stepper bertenaga di pin itu.
   */
  stepperStep(pins: number[], steps: number, rpm: number): number | null {
    if (!this.powered || pins.length !== 4) return null;
    for (const p of this.parts) {
      if (p.type !== 'stepper') continue;
      const x = this.ctx.get(p.id)!;
      const coilOf = pins.map((gp) => ['IN1', 'IN2', 'IN3', 'IN4'].findIndex((n) => x.net(n).uno.includes(gp)));
      if (coilOf.some((c) => c < 0)) continue;
      const vcc = x.v('VCC');
      const st = this.stepperState(p.id);
      st.rpm = rpm;
      if (vcc === null || vcc < 4 || !x.ground('GND')) return null;
      // urutan full-step pustaka Stepper (4 kabel): 1010, 0110, 0101, 1001 untuk (p1,p2,p3,p4)
      const SEQ = [[1, 0, 1, 0], [0, 1, 1, 0], [0, 1, 0, 1], [1, 0, 0, 1]];
      const phaseOf = (k: number) => {
        let m = 0;
        SEQ[k].forEach((on, i) => { if (on) m |= 1 << coilOf[i]; });
        // pasangan kumparan bersebelahan AB, BC, CD, DA → posisi medan 0..3
        return ({ 0b0011: 0, 0b0110: 1, 0b1100: 2, 0b1001: 3 } as Record<number, number>)[m] ?? -1;
      };
      const ph = [0, 1, 2, 3].map(phaseOf);
      let dir = 0;
      if (ph.every((v) => v >= 0)) {
        const d = (ph[1] - ph[0] + 4) % 4;
        if ([1, 2, 3].every((k) => (ph[(k + 1) % 4] - ph[k] + 4) % 4 === d) && (d === 1 || d === 3)) dir = d === 1 ? 1 : -1;
      }
      const n = Math.trunc(steps);
      st.phase = (((st.phase + n) % 4) + 4) % 4;
      let m = 0;
      SEQ[st.phase].forEach((on, i) => { if (on) m |= 1 << coilOf[i]; });
      st.coils = m;
      st.pos += dir * n;
      return dir;
    }
    return null;
  }


  soilMoisture(id: string, propVal: number): number {
    const p = clamp(propVal, 0, 100);
    let s = this.soilState.get(id);
    if (!s) {
      s = { val: p, lastProp: p };
      this.soilState.set(id, s);
    } else if (p !== s.lastProp) {
      s.val = p;
      s.lastProp = p;
    }
    return s.val;
  }

  stepSoil(id: string, delta: number) {
    const s = this.soilState.get(id);
    if (!s) return;
    s.val = clamp(s.val + delta, 0, 100);
  }

  volt(net: Net, avg: boolean): number | null {
    const av = this.analog.volt(net, avg);
    if (av !== undefined) { this.src = 'comp'; return av; }
    if (!this.powered) { this.src = 'none'; return null; }
    if (net.gnd) { this.src = 'rail'; return 0; }
    if (net.v5) { this.src = 'rail'; return 5; }
    if (net.v33) { this.src = 'rail'; return 3.3; }
    if (net.batP) { this.src = 'bat'; return 6; }
    if (net.batN) { this.src = 'bat'; return 0; }
    const b = this.board;
    const vLogic = b.logicV;
    let best: number | null = null;
    for (const p of net.uno) {
      if (b.mode[p] !== OUTPUT) continue;
      const v = (avg ? b.avg[p] : b.level[p]) * vLogic;
      if (best === null || v > best) best = v;
    }
    if (best !== null) { this.src = 'pin'; return best; }
    for (const np of net.pins) {
      const beh = BEHAVIOR[np.type];
      if (!beh?.outV || this.visiting.has(np.key)) continue;
      this.visiting.add(np.key);
      const v = beh.outV(np.pin.id, this.ctx.get(np.partId)!, avg);
      this.visiting.delete(np.key);
      if (v !== null) { this.src = 'comp'; return v; }
    }
    for (const p of net.uno) {
      if (b.mode[p] === INPUT_PULLUP) { this.src = 'pull'; return vLogic; }
    }
    this.src = 'none';
    return null;
  }

  // ── IO untuk sketsa ──
  digitalIn(p: number, clock?: number): number {
    if (clock !== undefined) this.lab.seen(clock);
    const net = this.unoNet[p];
    const v = net ? this.volt(net, false) : null;
    if (v === null) return 0;
    const vLogic = this.board.logicV;
    if (v >= vLogic * 0.6) this.hyst[p] = 1;
    else if (v <= vLogic * 0.3) this.hyst[p] = 0;
    return this.hyst[p];
  }

  analogIn(p: number): number {
    const net = this.unoNet[p];
    const v = net ? this.volt(net, false) : null;
    const max = this.board.adcMax;
    const vLogic = this.board.logicV;
    if (v === null) {
      // pin mengambang: derau acak yang bergeser pelan
      this.noise[p] = clamp(this.noise[p] + (Math.random() - 0.5) * 46, 170, 720);
      return clamp(Math.round(this.noise[p] * (max / 1023)), 0, max);
    }
    return clamp(Math.round((v / vLogic) * max + (Math.random() - 0.5) * 1.2), 0, max);
  }

  pulse(p: number, level: number, clock: number): number {
    const net = this.unoNet[p];
    if (!net || !this.powered) return 0;
    // ECHO HC-SR04 hanya menghasilkan pulsa HIGH; pulseIn(pin, LOW) menunggu sampai batas waktu
    if (level !== 1) return 0;
    for (const np of net.pins) {
      if (np.type !== 'ultrasonic' || np.pin.id !== 'ECHO') continue;
      const x = this.ctx.get(np.partId)!;
      const vcc = x.v('VCC');
      if (vcc === null || vcc < 4.5 || !x.ground('GND')) continue;
      const tp = x.unoOut('TRIG');
      if (tp < 0) continue;
      const tt = this.board.trigT[tp];
      if (tt < 0 || clock - tt > 60000) continue;
      this.board.trigT[tp] = -1;
      const d = clamp(this.distanceCm(np.partId), 2, 400);
      this.onPing(np.partId);
      return d * 58.31 * (1 + (Math.random() - 0.5) * 0.008);
    }
    return 0;
  }

  /** sumber sinyal berwaktu-tepat (gerbang cahaya) yang bertenaga di net pin `p` */
  private timedSource(p: number): { id: string; type: PartType; pin: string } | null {
    const net = this.unoNet[p];
    if (!net || !this.powered || this.board.mode[p] === OUTPUT) return null;
    for (const np of net.pins) {
      if (!LAB_TIMED[np.type]?.includes(np.pin.id)) continue;
      const x = this.ctx.get(np.partId)!;
      const vcc = x.v('VCC');
      if (vcc === null || vcc < 3 || !x.ground('GND')) continue;
      return { id: np.partId, type: np.type, pin: np.pin.id };
    }
    return null;
  }

  /** pulseIn() tepat untuk gerbang cahaya; undefined = bukan sumber berwaktu (pakai pulse() biasa) */
  pulseAt(p: number, level: number, clock: number, timeout: number): { start: number; width: number } | null | undefined {
    const src = this.timedSource(p);
    if (!src) return undefined;
    return this.lab.pulse(src.id, src.type, src.pin, level, clock, timeout);
  }

  /** tepi tepat pada (from, to] untuk interupsi; undefined = bukan sumber berwaktu */
  edges(p: number, from: number, to: number): { t: number; level: number }[] | undefined {
    const src = this.timedSource(p);
    if (!src) return undefined;
    this.lab.seen(to);
    return this.lab.edges(src.id, src.type, src.pin, from, to);
  }

  dht(p: number): { t: number; h: number } | null {
    const net = this.unoNet[p];
    if (!net || !this.powered) return null;
    for (const np of net.pins) {
      if (np.type !== 'dht' || np.pin.id !== 'DATA') continue;
      const x = this.ctx.get(np.partId)!;
      const vcc = x.v('VCC');
      if (vcc === null || vcc < 3 || !x.ground('GND')) continue;
      const t = this.tempC(np.partId) + (Math.random() - 0.5) * 0.3;
      const h = (+x.props.hum || 0) + (Math.random() - 0.5) * 0.8;
      return { t: Math.round(t * 10) / 10, h: Math.round(clamp(h, 0, 100)) };
    }
    return null;
  }

  keypadKey(rowPins: number[], colPins: number[]): string {
    if (!this.powered) return '';
    for (const p of this.parts) {
      if (p.type !== 'keypad') continue;
      const x = this.ctx.get(p.id);
      if (!x) continue;
      const rOk = rowPins.every((rp, idx) => idx < 4 && x.net(`R${idx + 1}`).uno.includes(rp));
      const cOk = colPins.every((cp, idx) => idx < 4 && x.net(`C${idx + 1}`).uno.includes(cp));
      if (rOk && cOk) return String(x.props.activeKey || '');
    }
    return '';
  }

  // ── keluaran visual ──
  /** detik simulasi berjalan (untuk derau sensor yang dapat diulang) */
  private noiseT = 0;

  update(dt: number, out: Record<string, Record<string, any>>) {
    this.noiseT += dt;
    this.lab.frame(dt, this.powered);
    if (!this.powered && this.sr.size) this.sr.clear();
    this.analog.step(dt, out);
    for (const p of this.parts) {
      const o = (out[p.id] ??= {});
      const beh = BEHAVIOR[p.type];
      if (beh?.update) beh.update(this.ctx.get(p.id)!, dt, o);
    }
    if (this.powered) {
      const pumping = this.parts.some((p) => p.type === 'pump' && out[p.id]?.on === 1);
      for (const p of this.parts) {
        if (p.type !== 'soil') continue;
        const propVal = Number(this.getProps(p.id).moisture ?? 25);
        const cur = this.soilMoisture(p.id, propVal);
        if (pumping) {
          if (cur < 98) this.stepSoil(p.id, Math.min(18 * dt, 98 - cur));
        } else {
          this.stepSoil(p.id, -0.5 * dt);
        }
        (out[p.id] ??= {}).moisture = this.soilMoisture(p.id, propVal);
      }
    }
    this.stepPhysics(dt, out);
    this.school.step(dt, out);
    this.board.toneLatch.fill(0);
  }

  /** umpan balik aktuator → sensor (tandon, suhu, gas, pakan) */
  private stepPhysics(dt: number, out: Record<string, Record<string, any>>) {
    if (dt <= 0) return;
    const pumping = this.powered && this.parts.some((p) => p.type === 'pump' && out[p.id]?.on === 1);
    const heating = this.powered && this.parts.some((p) => p.type === 'led' && this.getProps(p.id).heat && (out[p.id]?.b ?? 0) > 0.5);
    let fan = 0;
    for (const p of this.parts) {
      if (p.type === 'motor' && this.getProps(p.id).fan) fan = Math.max(fan, clamp01(Math.abs(out[p.id]?.rpm ?? 0) / 180));
    }
    if (!this.powered) fan = 0;
    let feeding = 0;
    for (const p of this.parts) {
      if (p.type === 'servo' && this.getProps(p.id).feeder && this.powered) {
        // bukaan pintu = sudut terkecil antara posisi nyata & perintah (menutup langsung menghentikan aliran)
        const o = out[p.id];
        const open = Math.min(o?.angle ?? 0, o?.target ?? 0);
        feeding = Math.max(feeding, clamp01((open - 30) / 60));
      }
    }

    for (const p of this.parts) {
      const props = this.getProps(p.id);
      const o = (out[p.id] ??= {});
      if (p.type === 'ultrasonic' && props.tank) {
        const h = clamp(Number(props.tankHeight) || 100, 10, 400);
        const prop = clamp(+props.distance || 0, 2, 400);
        const cur = this.physVal(p.id, 'dist', prop);
        // pompa mengisi ±4 cm/dtk; tanpa pompa air terpakai rumah ±0,25 cm/dtk
        // pemakaian air (cm/dtk) bisa diatur dunia "Tandon air rumah" lewat prop tankUse
        const use = Math.max(0, Number(props.tankUse ?? 0.25));
        const next = pumping ? Math.max(5, cur - 4 * dt + use * dt) : Math.min(h, cur + use * dt);
        this.physSet(p.id, 'dist', prop, next);
        o.distance = next;
        o.level = clamp01((h - next) / h);
      } else if (p.type === 'dht' && props.thermal) {
        const amb = +props.temp || 0;
        const cur = this.physVal(p.id, 'temp', amb);
        // orde-1: pemanas menuju ±48 °C (τ 25 dtk), tanpa pemanas kembali ke suhu ruang (τ 60 dtk)
        let dT = heating ? (48 - cur) / 25 : (amb - cur) / 60;
        if (fan > 0) dT += ((amb - cur) / 15) * fan;
        this.physSet(p.id, 'temp', amb, cur + dT * dt);
        o.temp = Math.round((cur + dT * dt) * 10) / 10;
      } else if (p.type === 'mq2') {
        const base = clamp(Number(props.ppm ?? 150), 0, 10000);
        const cur = this.physVal(p.id, 'ppm', base);
        let d = props.leak ? 350 : (base - cur) / 30;
        if (fan > 0) d += ((base - cur) / 6) * fan;
        this.physSet(p.id, 'ppm', base, clamp(cur + d * dt, 0, 10000));
        const vcc = this.ctx.get(p.id)?.v('VCC');
        if (this.powered && vcc !== null && vcc !== undefined && vcc >= 4) this.warmT.set(p.id, (this.warmT.get(p.id) ?? 0) + dt);
        else this.warmT.delete(p.id);
      } else if (p.type === 'hx711' && feeding > 0) {
        const prop = clamp(Number(props.grams ?? 0), 0, 5000);
        const cur = this.physVal(p.id, 'g', prop);
        this.physSet(p.id, 'g', prop, Math.min(1000, cur + 60 * feeding * dt));
      }
    }
  }

  /** nama pin Uno yang sedang menggerakkan pin komponen (untuk inspektor) */
  ctxOf(id: string): Ctx | undefined {
    return this.ctx.get(id);
  }

  /**
   * Perebutan tegangan saat ini: pin OUTPUT yang melawan rel (GND vs HIGH, 5V/3.3V/baterai vs LOW)
   * atau dua pin OUTPUT di satu net dengan level berbeda. Murni (tanpa efek samping) — Runtime.checkShorts()
   * yang mengurus agar tiap kondisi hanya diperingatkan sekali sampai hilang.
   */
  contention(): { key: string; msg: string }[] {
    const out: { key: string; msg: string }[] = [];
    if (!this.powered) return out;
    const b = this.board;
    const boardName = b.kind === 'esp32' ? 'ESP32' : 'Arduino';
    for (const n of this.nets) {
      if (!n.uno.length) continue;
      const outs = n.uno.filter((p) => b.mode[p] === OUTPUT);
      if (!outs.length) continue;
      const low = n.gnd || n.batN;
      const hot = n.v5 ? '5V' : n.v33 ? '3.3V' : n.batP ? 'kutub (+) baterai' : '';
      for (const p of outs) {
        const lv = b.level[p];
        const nm = pinName(p, b.kind);
        if (low && lv > 0) {
          out.push({
            key: `gnd:${p}`,
            msg: `Korsleting! Pin ${nm} ${boardName} mengeluarkan HIGH padahal tersambung langsung ke GND — arus besar bisa merusak pin. Lepas kabel itu atau ubah kodenya.`,
          });
        }
        if (hot && lv < 1) {
          out.push({
            key: `vcc:${p}`,
            msg: `Korsleting! Pin ${nm} ${boardName} mengeluarkan LOW padahal tersambung langsung ke ${hot} — arus besar bisa merusak pin. Lepas kabel itu atau ubah kodenya.`,
          });
        }
      }
      if (outs.length > 1) {
        const hi = outs.filter((p) => b.level[p] > 0);
        const lo = outs.filter((p) => b.level[p] < 1);
        if (hi.length && lo.length && !(hi.length === 1 && lo.length === 1 && hi[0] === lo[0])) {
          const names = [...outs].sort((x, y) => x - y);
          out.push({
            key: `pins:${names.join(',')}`,
            msg: `Korsleting! Pin ${names.map((p) => pinName(p, b.kind)).join(' dan ')} ${boardName} tersambung satu sama lain tetapi mengeluarkan level berbeda (HIGH melawan LOW).`,
          });
        }
      }
    }
    return out;
  }

  check(): Problems {
    const errors: string[] = [];
    const warnings: string[] = [];
    for (const n of this.nets) {
      const ground = n.gnd || n.batN;
      const hot = n.v5 ? 'Pin 5V' : n.v33 ? 'Pin 3.3V' : n.batP ? 'Kutub (+) baterai' : '';
      if (ground && hot) {
        errors.push(`Korsleting! ${hot} tersambung langsung ke GND. Lepas kabel itu sebelum daya dinyalakan.`);
      } else if (n.v5 && n.v33) {
        errors.push('Pin 5V dan 3.3V tersambung langsung — dua sumber tegangan berbeda tidak boleh disatukan.');
      } else if (n.batP && (n.v5 || n.v33)) {
        errors.push('Baterai 6 V tersambung ke pin 5V/3.3V Arduino — bisa merusak papan. Daya luar masuk lewat pin VIN.');
      }
      if (n.uno.length > 1) {
        const names = n.pins
          .filter((np) => (np.type === 'uno' || np.type === 'esp32') && np.pin.uno !== undefined)
          .map((np) => np.pin.label);
        const uniq = [...new Set(names)].filter((l) => l !== 'SDA' && l !== 'SCL');
        const boardName = this.board.kind === 'esp32' ? 'ESP32' : 'Arduino';
        if (uniq.length > 1) warnings.push(`Pin ${uniq.join(' dan ')} ${boardName} tersambung satu sama lain.`);
      }
    }
    if (this.board.kind === 'esp32') warnings.push(...this.esp32Overvolt());
    for (const p of this.parts) {
      const beh = BEHAVIOR[p.type];
      if (!beh?.check) continue;
      const x = this.ctx.get(p.id)!;
      const def = CATALOG[p.type];
      if (!def.pins.some((pin) => x.wired(pin.id))) continue; // komponen belum dipakai
      for (const m of beh.check(x)) warnings.push(`${def.name}: ${m}.`);
    }
    return { errors, warnings };
  }
}

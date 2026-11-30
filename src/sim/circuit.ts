// Model listrik sederhana: kabel membentuk "net"; tiap komponen punya perilaku modul.
import { CATALOG, pinKey, type PartDef, type PartType, type PinDef } from '../lab/catalog';
import { Board, INPUT_PULLUP, MAX_PINS, OUTPUT, type IO } from './arduino';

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
        if (p >= 0 && b.toneHz[p] > 0) {
          hz = b.toneHz[p];
          vol = 1;
        } else if (p >= 0 && b.pwm[p]) {
          hz = p === 5 || p === 6 ? 980 : 490;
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
};

export interface Problems {
  errors: string[];
  warnings: string[];
}

export class Circuit implements IO {
  nets: Net[] = [];
  netOf = new Map<string, Net>();
  parts: PartLike[] = [];
  powered = false;
  /** sumber tegangan dari panggilan volt() terakhir */
  src: Src = 'none';
  private unoNet: (Net | null)[] = new Array(MAX_PINS).fill(null);
  private ctx = new Map<string, Ctx>();
  private visiting = new Set<string>();
  private hyst = new Uint8Array(MAX_PINS);
  private noise = new Float32Array(MAX_PINS).fill(420);
  private soilState = new Map<string, { val: number; lastProp: number }>();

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
  digitalIn(p: number): number {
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

  pulse(p: number, _level: number, clock: number): number {
    const net = this.unoNet[p];
    if (!net || !this.powered) return 0;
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
      const d = clamp(+x.props.distance || 0, 2, 400);
      this.onPing(np.partId);
      return d * 58.31 * (1 + (Math.random() - 0.5) * 0.008);
    }
    return 0;
  }

  dht(p: number): { t: number; h: number } | null {
    const net = this.unoNet[p];
    if (!net || !this.powered) return null;
    for (const np of net.pins) {
      if (np.type !== 'dht' || np.pin.id !== 'DATA') continue;
      const x = this.ctx.get(np.partId)!;
      const vcc = x.v('VCC');
      if (vcc === null || vcc < 3 || !x.ground('GND')) continue;
      const t = (+x.props.temp || 0) + (Math.random() - 0.5) * 0.3;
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
  update(dt: number, out: Record<string, Record<string, any>>) {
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
  }

  /** nama pin Uno yang sedang menggerakkan pin komponen (untuk inspektor) */
  ctxOf(id: string): Ctx | undefined {
    return this.ctx.get(id);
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

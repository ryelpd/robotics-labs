// Lab Listrik: menyusun komponen dasar (resistor, LED, lampu, saklar, baterai, kapasitor, dioda, LDR, multimeter)
// beserta sumber dari papan (rel 5V/3V3, pin OUTPUT, pull-up) menjadi rangkaian analog, lalu menyelesaikannya.
// Hanya net yang tersentuh komponen dasar yang dihitung di sini — rangkaian modul lain tidak berubah.
import { CATALOG, DISCRETE, pinKey, type PartType } from '../lab/catalog';
import { diodeParams, solve, type AElem } from './analog';
import type { Circuit, Net, PartLike } from './circuit';

const OUTPUT = 1;
const INPUT_PULLUP = 2;

/** LED 5 mm: tegangan maju pada 20 mA */
export const LED_VF: Record<string, number> = { red: 1.9, yellow: 2.0, green: 2.1, blue: 3.0, white: 3.0 };
const DIODE = diodeParams(0.72, 0.01, 1.8);
/** batas arus LED sebelum putus (A) dan lama toleransinya (dtk) */
const LED_MAX_A = 0.05;
const LAMP = { pRated: 0.6, rHot: 60, rCold: 6 };
const PIN_SAFE_MA = 40;

type MeterMode = 'V' | 'A' | 'R' | 'beep';

interface PinSrc { pin: number; node: number }

export class AnalogLab {
  active = false;
  /** net id → indeks simpul (−1 = ground) */
  private node = new Map<number, number>();
  private n = 0;
  private parts: PartLike[] = [];
  /** pin papan yang berada di rangkaian analog */
  private pins: PinSrc[] = [];
  private rails: { node: number; v: number; r: number; id: string }[] = [];
  /** pin keluaran modul (pot, tombol modul, sensor) yang menggerakkan net rangkaian analog */
  private modOuts: { partId: string; pin: string; type: string; node: number }[] = [];
  /** solusi terakhir: seketika & rata-rata frame */
  private vNow: Float64Array = new Float64Array(0);
  private vAvg: Float64Array = new Float64Array(0);
  private iAvg = new Map<string, number>();
  private sig = '';
  private building = false;
  /** keadaan */
  private capV = new Map<string, number>();
  private lampHeat = new Map<string, number>();
  private ledStress = new Map<string, number>();
  readonly burnt = new Set<string>();
  readonly fuseBlown = new Set<string>();
  /** arus yang ditarik dari papan (mA) — untuk pencatat daya */
  supplyMa = 0;

  constructor(private c: Circuit) {}

  /** susun ulang daftar simpul setelah kabel/komponen berubah */
  rebuild(parts: PartLike[]) {
    this.parts = parts.filter((p) => DISCRETE.has(p.type as PartType));
    this.node.clear();
    this.pins = [];
    this.rails = [];
    this.modOuts = [];
    this.active = this.parts.length > 0;
    const ids = new Set(parts.map((p) => p.id));
    for (const m of [this.capV, this.lampHeat, this.ledStress]) for (const k of [...m.keys()]) if (!ids.has(k)) m.delete(k);
    for (const s of [this.burnt, this.fuseBlown]) for (const k of [...s]) if (!ids.has(k)) s.delete(k);
    if (!this.active) { this.n = 0; return; }
    // net yang tersentuh kaki komponen dasar, lalu acuan ground tiap pulau
    const touched = new Set<Net>();
    for (const p of this.parts) for (const pin of CATALOG[p.type as PartType].pins) {
      const net = this.c.netOf.get(pinKey(p.id, pin.id));
      if (net) touched.add(net);
    }
    // pulau: net yang dihubungkan oleh satu komponen dasar (dua kakinya) → union-find
    const parent = new Map<Net, Net>();
    const find = (x: Net): Net => { let r = x; while (parent.get(r) !== r) r = parent.get(r)!; parent.set(x, r); return r; };
    for (const nt of touched) parent.set(nt, nt);
    for (const p of this.parts) {
      const nets = CATALOG[p.type as PartType].pins.map((pin) => this.c.netOf.get(pinKey(p.id, pin.id))).filter(Boolean) as Net[];
      for (let i = 1; i < nets.length; i++) parent.set(find(nets[i]), find(nets[0]));
    }
    // pulau tanpa GND papan: kutub − baterai praktikum menjadi acuan 0 V
    const refs = new Set<Net>();
    const hasGnd = new Set<Net>();
    for (const nt of touched) if (nt.gnd) hasGnd.add(find(nt));
    for (const p of this.parts) {
      if (p.type !== 'cellpack') continue;
      const nn = this.c.netOf.get(pinKey(p.id, 'N'));
      if (nn && !hasGnd.has(find(nn)) && ![...refs].some((r) => find(r) === find(nn))) refs.add(nn);
    }
    let k = 0;
    for (const nt of touched) {
      if (nt.gnd || refs.has(nt)) { this.node.set(nt.id, -1); continue; }
      this.node.set(nt.id, k++);
    }
    this.n = k;
    // sumber dari papan
    for (const nt of touched) {
      const idx = this.node.get(nt.id)!;
      if (idx < 0) continue;
      if (nt.v5) this.rails.push({ node: idx, v: 5, r: 0.05, id: 'rail5' });
      if (nt.v33) this.rails.push({ node: idx, v: 3.3, r: 0.3, id: 'rail33' });
      for (const p of nt.uno) this.pins.push({ pin: p, node: idx });
      for (const np of nt.pins) {
        if (DISCRETE.has(np.type) || np.type === 'uno' || np.type === 'esp32' || np.type === 'breadboard' || np.type === 'battery') continue;
        if (np.pin.role === 'signal') this.modOuts.push({ partId: np.partId, pin: np.pin.id, type: np.type, node: idx });
      }
    }
    this.vNow = new Float64Array(this.n);
    this.vAvg = new Float64Array(this.n);
    this.sig = '';
  }

  /** tegangan net dari rangkaian analog; undefined = bukan urusan Lab Listrik */
  volt(net: Net, avg: boolean): number | undefined {
    if (!this.active) return undefined;
    const idx = this.node.get(net.id);
    if (idx === undefined) return undefined;
    if (idx < 0) return 0;
    if (!avg && !this.building) {
      const s = this.pinSig();
      if (s !== this.sig) this.solveNow();
    }
    return avg ? this.vAvg[idx] : this.vNow[idx];
  }

  private pinSig(): string {
    const b = this.c.board;
    let s = this.c.powered ? 'P' : 'p';
    for (const p of this.pins) s += `${b.mode[p.pin]}${b.level[p.pin].toFixed(3)}`;
    return s;
  }

  private props(id: string) {
    return this.c.getProps(id);
  }

  private nd(id: string, pin: string): number | null {
    const net = this.c.netOf.get(pinKey(id, pin));
    if (!net) return null;
    const i = this.node.get(net.id);
    return i === undefined ? null : i;
  }

  /** daftar elemen; `pwm`: 'on'/'off' memaksa pin PWM HIGH/LOW, null = level seketika */
  private elems(pwm: 'on' | 'off' | null, forOhm = false): AElem[] {
    const out: AElem[] = [];
    const b = this.c.board;
    const two = (id: string, a: string, bb: string) => {
      const x = this.nd(id, a);
      const y = this.nd(id, bb);
      return x === null || y === null ? null : [x, y] as const;
    };
    for (const p of this.parts) {
      const pr = this.props(p.id);
      switch (p.type) {
        case 'resistor': {
          const t = two(p.id, 'A', 'B');
          if (t) out.push({ k: 'R', id: p.id, a: t[0], b: t[1], r: Math.max(1, Number(pr.ohm) || 220) });
          break;
        }
        case 'ldrbare': {
          const t = two(p.id, 'A', 'B');
          if (t) out.push({ k: 'R', id: p.id, a: t[0], b: t[1], r: this.ldrOhm() });
          break;
        }
        case 'lamp': {
          const t = two(p.id, 'A', 'B');
          const h = this.lampHeat.get(p.id) ?? 0;
          if (t) out.push({ k: 'R', id: p.id, a: t[0], b: t[1], r: forOhm ? LAMP.rCold : LAMP.rCold + (LAMP.rHot - LAMP.rCold) * h });
          break;
        }
        case 'switch':
        case 'pushbtn': {
          const t = two(p.id, 'A', 'B');
          const on = p.type === 'switch' ? !!pr.closed : !!pr.pressed;
          if (t && on) out.push({ k: 'R', id: p.id, a: t[0], b: t[1], r: 0.03 });
          break;
        }
        case 'ledbare': {
          const t = two(p.id, 'A', 'K');
          if (t && !this.burnt.has(p.id)) {
            const vf = LED_VF[String(pr.color ?? 'red')] ?? 1.9;
            out.push({ k: 'D', id: p.id, a: t[0], b: t[1], ...diodeParams(vf, 0.02, 2) });
          }
          break;
        }
        case 'diode': {
          const t = two(p.id, 'A', 'K');
          if (t) out.push({ k: 'D', id: p.id, a: t[0], b: t[1], ...DIODE });
          break;
        }
        case 'capacitor': {
          const t = two(p.id, 'P', 'N');
          if (t && !forOhm) out.push({ k: 'C', id: p.id, a: t[0], b: t[1], c: Math.max(1e-9, (Number(pr.uf) || 100) * 1e-6), v0: this.capV.get(p.id) ?? 0 });
          break;
        }
        case 'cellpack': {
          const t = two(p.id, 'P', 'N');
          if (t && !forOhm) {
            const v = Number(pr.v) || 3;
            out.push({ k: 'V', id: p.id, a: t[0], b: t[1], v, r: v >= 9 ? 1.7 : 0.15 * Math.max(1, Math.round(v / 1.5)) });
          }
          break;
        }
        case 'multimeter': {
          const mode = (pr.mode ?? 'V') as MeterMode;
          if (forOhm) break;
          if (mode === 'V') {
            const t = two(p.id, 'V', 'COM');
            if (t) out.push({ k: 'R', id: p.id, a: t[0], b: t[1], r: 10e6 });
          } else if (mode === 'A' && !this.fuseBlown.has(p.id)) {
            const t = two(p.id, 'A', 'COM');
            if (t) out.push({ k: 'R', id: p.id, a: t[0], b: t[1], r: 2 });
          }
          break;
        }
        default: break;
      }
    }
    if (forOhm) return out;
    // baterai 4×AA lama (kotak baterai motor) bila tersambung ke komponen dasar
    for (const p of this.c.parts) {
      if (p.type !== 'battery') continue;
      const a = this.nd(p.id, 'P');
      const k = this.nd(p.id, 'N');
      if (a !== null || k !== null) out.push({ k: 'V', id: p.id, a: a ?? -1, b: k ?? -1, v: 6, r: 0.3 });
    }
    // keluaran modul sebagai sumber Thevenin (potensiometer: hambatan dalam bergantung posisi kenop)
    for (const m of this.modOuts) {
      const v = this.c.partOutV(m.partId, m.pin);
      if (v === null || !Number.isFinite(v)) continue;
      let r = 100;
      if (m.type === 'pot') {
        const k = Math.max(0, Math.min(1, Number(this.props(m.partId).value ?? 0.5)));
        r = 10_000 * k * (1 - k) + 20;
      }
      out.push({ k: 'V', id: `mod:${m.partId}.${m.pin}`, a: m.node, b: -1, v, r });
    }
    if (this.c.powered) {
      for (const r of this.rails) out.push({ k: 'V', id: r.id, a: r.node, b: -1, v: r.v, r: r.r });
      const vL = b.logicV;
      const rOut = b.kind === 'esp32' ? 40 : 25;
      for (const p of this.pins) {
        const m = b.mode[p.pin];
        if (m === OUTPUT) {
          const isPwm = (b.pwm[p.pin] || b.toneHz[p.pin] > 0) && pwm !== null;
          const lvl = isPwm ? (pwm === 'on' ? 1 : 0) : b.level[p.pin];
          out.push({ k: 'V', id: `pin${p.pin}`, a: p.node, b: -1, v: lvl * vL, r: rOut });
        } else if (m === INPUT_PULLUP) {
          out.push({ k: 'V', id: `pu${p.pin}`, a: p.node, b: -1, v: vL, r: b.kind === 'esp32' ? 45e3 : 35e3 });
        }
      }
    }
    return out;
  }

  /** hambatan LDR dari cahaya lingkungan (0…1) */
  private ldrOhm(): number {
    const light = Math.max(0.001, Math.min(1, this.c.env().light));
    const lux = 1000 * light * light;
    return Math.max(300, Math.min(1e6, 50e3 * Math.pow(Math.max(0.05, lux) / 10, -0.7)));
  }

  /** penyelesaian seketika (kapasitor menahan tegangannya) untuk pembacaan pin di tengah frame */
  private solveNow() {
    if (!this.n) { this.sig = this.pinSig(); return; }
    this.building = true;
    try {
      const s = solve(this.n, this.elems(null), 0, this.vNow);
      this.vNow = s.v;
    } finally {
      this.building = false;
    }
    this.sig = this.pinSig();
  }

  /** dipanggil tiap frame: langkah waktu, rata-rata PWM, keadaan komponen & keluaran visual */
  step(dt: number, out: Record<string, Record<string, any>>) {
    if (!this.active) return;
    const b = this.c.board;
    this.building = true;
    let vAvg: Float64Array = new Float64Array(this.n);
    const iAvg = new Map<string, number>();
    try {
      // pin PWM aktif di rangkaian → rata-rata keadaan HIGH/LOW menurut duty
      let duty = -1;
      if (this.c.powered) {
        for (const p of this.pins) {
          if (b.mode[p.pin] === OUTPUT && (b.pwm[p.pin] || b.toneHz[p.pin] > 0)) duty = Math.max(duty, b.toneHz[p.pin] > 0 ? 0.5 : b.avg[p.pin]);
        }
      }
      // sub-langkah agar RC cepat tetap stabil
      const tauMin = this.tauMin();
      const steps = dt > 0 ? Math.max(1, Math.min(40, Math.ceil(dt / Math.max(1e-4, tauMin / 4)))) : 1;
      const h = dt > 0 ? dt / steps : 0;
      for (let s = 0; s < steps; s++) {
        let sol;
        if (duty > 0 && duty < 1) {
          const on = solve(this.n, this.elems('on'), h, this.vAvg);
          const off = solve(this.n, this.elems('off'), h, this.vAvg);
          const v = new Float64Array(this.n);
          for (let i = 0; i < this.n; i++) v[i] = on.v[i] * duty + off.v[i] * (1 - duty);
          const cur = new Map<string, number>();
          for (const [k, x] of on.i) cur.set(k, x * duty + (off.i.get(k) ?? 0) * (1 - duty));
          sol = { v, i: cur };
        } else {
          sol = solve(this.n, this.elems(null), h, this.vAvg);
        }
        // kapasitor: simpan tegangan baru
        for (const p of this.parts) {
          if (p.type !== 'capacitor') continue;
          const a = this.nd(p.id, 'P');
          const k = this.nd(p.id, 'N');
          if (a === null || k === null) { this.capV.set(p.id, (this.capV.get(p.id) ?? 0) * Math.exp(-h / 50)); continue; }
          const va = a < 0 ? 0 : sol.v[a];
          const vk = k < 0 ? 0 : sol.v[k];
          this.capV.set(p.id, va - vk);
        }
        // filamen lampu memanas/mendingin (τ ±40 ms)
        for (const p of this.parts) {
          if (p.type !== 'lamp') continue;
          const i = sol.i.get(p.id) ?? 0;
          const hNow = this.lampHeat.get(p.id) ?? 0;
          const r = LAMP.rCold + (LAMP.rHot - LAMP.rCold) * hNow;
          const target = Math.min(1, Math.sqrt(Math.max(0, (i * i * r) / LAMP.pRated)));
          this.lampHeat.set(p.id, hNow + (target - hNow) * (h > 0 ? 1 - Math.exp(-h / 0.04) : 1));
        }
        vAvg = sol.v;
        for (const [k, x] of sol.i) iAvg.set(k, x);
      }
    } finally {
      this.building = false;
    }
    this.vAvg = vAvg;
    this.iAvg = iAvg;
    this.solveNow();
    this.outputs(dt, out);
  }

  private tauMin(): number {
    let t = Infinity;
    for (const p of this.parts) {
      if (p.type !== 'capacitor') continue;
      const c = (Number(this.props(p.id).uf) || 100) * 1e-6;
      t = Math.min(t, c * 25);
    }
    return t;
  }

  private nodeV(id: string, pin: string, avg = true): number {
    const i = this.nd(id, pin);
    if (i === null) return NaN;
    return i < 0 ? 0 : avg ? this.vAvg[i] : this.vNow[i];
  }

  private outputs(dt: number, out: Record<string, Record<string, any>>) {
    const alert = (msg: string, key: string) => this.c.alert(msg, key);
    let supply = 0;
    for (const [k, i] of this.iAvg) {
      if (k === 'rail5' || k === 'rail33') supply += Math.max(0, i);
      else if (k.startsWith('pin') || k.startsWith('pu')) {
        supply += Math.max(0, i);
        const p = Number(k.slice(k.startsWith('pin') ? 3 : 2));
        if (k.startsWith('pin') && Math.abs(i) * 1000 > PIN_SAFE_MA) {
          alert(`Arus pin ${this.pinLabel(p)} ±${Math.round(Math.abs(i) * 1000)} mA — melebihi batas aman ${PIN_SAFE_MA} mA. Pin papan bisa rusak; tambahkan resistor seri.`, 'pin-over:' + p);
        }
      }
    }
    this.supplyMa = supply * 1000;
    if ((this.iAvg.get('rail5') ?? 0) > 0.5) alert('Rel 5 V menarik lebih dari 500 mA — melebihi kemampuan port USB.', 'rail5-over');
    for (const p of this.parts) {
      const o = (out[p.id] ??= {});
      const pr = this.props(p.id);
      const i = this.iAvg.get(p.id) ?? 0;
      switch (p.type) {
        case 'resistor':
        case 'ldrbare': {
          const r = p.type === 'resistor' ? Math.max(1, Number(pr.ohm) || 220) : this.ldrOhm();
          const v = this.nodeV(p.id, 'A') - this.nodeV(p.id, 'B');
          const w = i * i * r;
          o.i = i; o.v = Number.isFinite(v) ? v : 0; o.p = w; o.r = r;
          o.hot = p.type === 'resistor' && w > 0.25 ? 1 : 0;
          if (o.hot) alert(`Resistor ${p.id} memikul ${w.toFixed(2)} W — melebihi 0,25 W dan menjadi sangat panas. Pakai nilai yang lebih besar.`, 'r-hot:' + p.id);
          break;
        }
        case 'ledbare': {
          const burnt = this.burnt.has(p.id);
          if (!burnt) {
            const stress = i > LED_MAX_A ? (this.ledStress.get(p.id) ?? 0) + dt : 0;
            this.ledStress.set(p.id, stress);
            if (i > 0.1 || stress > 0.15) {
              this.burnt.add(p.id);
              alert(`LED ${p.id} putus! Arusnya ±${Math.round(i * 1000)} mA, padahal LED 5 mm hanya tahan ±20–30 mA. Pasang resistor seri (mis. 220 Ω) lalu klik "Ganti LED" di Inspector.`, 'led-burn:' + p.id);
            }
          }
          o.i = burnt ? 0 : Math.max(0, i);
          o.v = this.nodeV(p.id, 'A') - this.nodeV(p.id, 'K');
          o.b = burnt ? 0 : Math.min(1, Math.pow(Math.max(0, i) / 0.02, 0.55));
          o.burnt = this.burnt.has(p.id) ? 1 : 0;
          o.rev = o.v < -0.3 ? 1 : 0;
          break;
        }
        case 'lamp': {
          const hNow = this.lampHeat.get(p.id) ?? 0;
          const r = LAMP.rCold + (LAMP.rHot - LAMP.rCold) * hNow;
          const w = i * i * r;
          o.i = Math.abs(i); o.p = w; o.v = Math.abs(this.nodeV(p.id, 'A') - this.nodeV(p.id, 'B'));
          o.b = Math.min(1.2, Math.pow(w / LAMP.pRated, 1.3));
          break;
        }
        case 'switch': o.closed = pr.closed ? 1 : 0; o.i = Math.abs(i); break;
        case 'pushbtn': o.pressed = pr.pressed ? 1 : 0; o.i = Math.abs(i); break;
        case 'cellpack': {
          o.i = i; o.v = this.nodeV(p.id, 'P') - this.nodeV(p.id, 'N');
          if (i > 2) alert(`Baterai ${p.id} korsleting: arus ±${i.toFixed(1)} A mengalir tanpa beban. Baterai cepat panas & habis — lepas kabel yang menyambung + langsung ke −.`, 'bat-short:' + p.id);
          break;
        }
        case 'capacitor': {
          const v = this.capV.get(p.id) ?? 0;
          o.v = v; o.i = i;
          if (v < -1) alert(`Kapasitor ${p.id} terpasang terbalik (kaki − mendapat tegangan lebih tinggi). Kapasitor elektrolit bisa menggelembung atau meletup.`, 'cap-rev:' + p.id);
          break;
        }
        case 'diode':
          o.i = i; o.v = this.nodeV(p.id, 'A') - this.nodeV(p.id, 'K');
          break;
        case 'multimeter':
          this.meter(p.id, pr, o);
          break;
        default: break;
      }
    }
  }

  private pinLabel(p: number): string {
    const b = this.c.board;
    return b.kind === 'esp32' ? `GPIO${p}` : p >= 14 ? `A${p - 14}` : `D${p}`;
  }

  /** tampilan multimeter */
  private meter(id: string, pr: Record<string, any>, o: Record<string, any>) {
    const mode = (pr.mode ?? 'V') as MeterMode;
    o.mode = mode;
    o.beep = 0;
    o.fuse = this.fuseBlown.has(id) ? 1 : 0;
    const f = (x: number, digits: number) => {
      const s = x.toFixed(digits);
      return s === '-0.00' || s === '-0.000' || s === '-0.0' ? s.slice(1) : s;
    };
    if (mode === 'V') {
      const v = this.nodeV(id, 'V') - this.nodeV(id, 'COM');
      if (!Number.isFinite(v)) { o.text = '0.00'; o.unit = 'V'; o.val = 0; return; }
      o.val = v;
      o.text = Math.abs(v) < 2 ? f(v, 3) : Math.abs(v) < 20 ? f(v, 2) : f(v, 1);
      o.unit = 'V';
      return;
    }
    if (mode === 'A') {
      if (this.fuseBlown.has(id)) { o.text = '0.00'; o.unit = 'mA'; o.val = 0; return; }
      const i = this.iAvg.get(id) ?? 0;
      if (Math.abs(i) > 0.4) {
        this.fuseBlown.add(id);
        this.c.alert(`Sekring multimeter putus: arus ±${Math.round(Math.abs(i) * 1000)} mA lewat lubang mA. Mode arus harus dipasang SERI, bukan paralel. Klik "Ganti sekring" di Inspector.`, 'fuse:' + id);
        o.text = '0.00'; o.unit = 'mA'; o.val = 0; o.fuse = 1;
        return;
      }
      const ma = i * 1000;
      o.val = ma;
      o.text = Math.abs(ma) < 20 ? f(ma, 2) : f(ma, 1);
      o.unit = 'mA';
      return;
    }
    // Ω / uji sambung: hanya benar bila tidak ada tegangan di titik ukur
    const vDiff = this.nodeV(id, 'V') - this.nodeV(id, 'COM');
    if (Number.isFinite(vDiff) && Math.abs(vDiff) > 0.05) {
      o.text = 'Err'; o.unit = 'Ω'; o.val = NaN; o.note = 'Ada tegangan — matikan sumber sebelum mengukur hambatan';
      return;
    }
    o.note = '';
    const a = this.nd(id, 'V');
    const k = this.nd(id, 'COM');
    if (a === null || k === null || a === k) { o.text = a !== null && a === k ? '0.0' : 'OL'; o.unit = 'Ω'; o.val = a !== null && a === k ? 0 : Infinity; o.beep = mode === 'beep' && a === k ? 1 : 0; return; }
    const I = 1e-4;
    const els = this.elems(null, true);
    els.push({ k: 'I', id: '_ohm', a, b: k, i: I });
    const s = solve(this.n, els, 0);
    const r = ((a < 0 ? 0 : s.v[a]) - (k < 0 ? 0 : s.v[k])) / I;
    o.val = r;
    o.unit = 'Ω';
    if (!(r < 40e6)) o.text = 'OL';
    else if (r >= 1e6) { o.text = f(r / 1e6, 2); o.unit = 'MΩ'; }
    else if (r >= 1e3) { o.text = f(r / 1e3, r >= 1e5 ? 1 : 2); o.unit = 'kΩ'; }
    else o.text = f(r, 1);
    o.beep = mode === 'beep' && r < 30 ? 1 : 0;
  }

  /** ganti LED yang putus / sekring multimeter */
  repair(id: string) {
    this.burnt.delete(id);
    this.ledStress.delete(id);
    this.fuseBlown.delete(id);
  }

  /** buang muatan kapasitor (tombol Inspector) */
  discharge(id: string) {
    this.capV.set(id, 0);
  }
}

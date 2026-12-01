// Mesin simulasi headless murni TypeScript (tanpa ketergantungan React, DOM, atau Three.js).
import { CATALOG, findPin, pinKey, pinsByLabel, type PartType } from '../lab/catalog';
import { MISSIONS, type Mission, type MissionPart } from '../lab/missions';
import { normalizeMission } from '../lab/validate';
import { PowerMeter, estimatePower } from '../sim/power';
import { appendTail, pushCapped } from './buffer';
import {
  INPUT_PULLUP,
  OUTPUT,
  Runtime,
  WL_CONNECTED,
  makeHost,
  type BoardKind,
} from '../sim/arduino';
import { Circuit, buildNets, type PartLike, type Problems, type WireLike } from '../sim/circuit';
import { compile, Interp } from '../sim/interp';
import { SketchError } from '../sim/lexer';
import { RobotSim } from '../sim/robot';
import { WorldRunner, type WorldDef, type WorldPart } from '../sim/world';
import { SketchDebugger } from '../sim/debug';
import { debugView, type DebugView } from '../sim/debug-view';

export interface SimConfig {
  missionId?: string;
  mission?: Mission;
  parts?: MissionPart[];
  wires?: WireLike[];
  code?: string;
  light?: number;
  autoWire?: boolean;
  seed?: number;
  /**
   * Jam dunia (detik epoch UTC) yang dijawab server NTP tiruan ESP32. Bila diisi, jam dipatok ke
   * nilai ini sehingga hasil getLocalTime() tetap (untuk test & penilai); bila kosong memakai jam nyata.
   */
  epoch?: number;
  onSerial?: (chunk: string) => void;
  onWarn?: (msg: string) => void;
  onWifiTx?: (info: { url: string; payload: string; count: number }) => void;
}

export interface SimSnapshot {
  missionId: string | null;
  running: boolean;
  clockUs: number;
  boardKind: BoardKind;
  board: {
    uno: { on: number; l: number; tx: number; rx: number };
    esp32: { on: number; led: number; wifi: number; tx: number; sleep: number; boots: number };
    lcd: { on: boolean; backlight: boolean; rows: [string, string] };
    wifi: {
      status: number;
      ssid: string;
      ip: string;
      rssi: number;
      txCount: number;
      lastUrl: string;
      lastPayload: string;
    };
  };
  parts: Record<string, Record<string, any>>;
  robot: { x: number; y: number; th: number; dist: number; odo: number; hit: boolean; arena: boolean } | null;
  /** perkiraan arus: saat ini, rata-rata sejak menyala, puncak (mA), dan muatan terpakai (mAh) */
  power: { ma: number; avgMa: number; peakMa: number; mAh: number };
  stepsDone: boolean[];
  serial: string;
  warnings: string[];
}

export type SimStartResult =
  | { ok: true; warnings: string[] }
  | { ok: false; error?: { line: number; msg: string }; circuitErrors?: string[] };

/** Hitung langkah pengkabelan misi yang sudah tersambung pada daftar komponen & kabel. */
export function computeStepsDone(
  mission: Mission,
  parts: Record<string, PartLike> | PartLike[],
  wires: WireLike[],
): boolean[] {
  if (!mission.wires.length) return [];
  const list = Array.isArray(parts) ? parts : Object.values(parts);
  const { netOf } = buildNets(list, wires);
  return mission.wires.map((w) => {
    const a = netOf.get(w.a);
    const b = netOf.get(w.b);
    return !!a && !!b && a === b;
  });
}

function splitKey(key: string): [string, string] {
  const i = key.indexOf('.');
  return i < 0 ? [key, ''] : [key.slice(0, i), key.slice(i + 1)];
}

/** buat instance komponen dengan props default katalog (sama seperti meja kerja di browser) */
function makePart(p: { id: string; type: PartType; props?: Record<string, any> }): PartLike {
  const def = CATALOG[p.type];
  if (!def) throw new Error(`Tipe komponen tidak dikenal: "${String(p.type)}" (id "${p.id}").`);
  return { id: p.id, type: p.type, props: { ...def.props, ...(p.props ?? {}) } };
}

/** apakah ujung "idKomponen.PIN" merujuk pin yang benar-benar ada */
function endExists(key: string, parts: Map<string, PartLike>): boolean {
  const [pid, pinId] = splitKey(key);
  const part = parts.get(pid);
  return !!part && !!findPin(part.type as PartType, pinId);
}

function pickPin(key: string, parts: Map<string, PartLike>, wires: WireLike[]): string {
  const [pid, pinId] = splitKey(key);
  const part = parts.get(pid);
  if (!part) return key;
  const cands = pinsByLabel(part.type, pinId);
  if (!cands.length) return key;
  if (cands.length === 1) return pinKey(pid, cands[0].id);
  let best = pinKey(pid, cands[0].id);
  let bestUsed = Infinity;
  for (const c of cands) {
    const k = pinKey(pid, c.id);
    const used = wires.filter((w) => w.a === k || w.b === k).length;
    if (used < bestUsed) {
      bestUsed = used;
      best = k;
    }
  }
  return best;
}

export class SimulationSession {
  readonly rt: Runtime;
  readonly circuit: Circuit;
  readonly robot = new RobotSim();

  private config: SimConfig;
  private mission: Mission | null = null;
  private parts = new Map<string, PartLike>();
  private wires: WireLike[] = [];
  private code = '';
  private light = 0.8;
  private outParts: Record<string, Record<string, any>> = {};
  private serialBuf = '';
  private warnings: string[] = [];
  private running = false;
  private it: Interp | null = null;
  private gen: Generator<void, void, void> | null = null;
  private target = 0;
  private lastWifiTx = 0;
  /** pencatat daya (perkiraan arus papan + modul) */
  readonly power = new PowerMeter();
  /**
   * Debugger sketsa: setBreakpoints([baris]), resume(), step(), stepOver(), stepOut(), pause(); variabel lewat debugView().
   * Titik henti bertahan antar-start(); saat berhenti, step()/runFor() tidak memajukan jam simulasi.
   */
  readonly debug = new SketchDebugger();

  constructor(config: SimConfig = {}) {
    this.config = config;
    if (config.light !== undefined) this.light = config.light;

    this.rt = new Runtime(
      null as any,
      (chunk) => {
        this.serialBuf = appendTail(this.serialBuf, chunk);
        this.config.onSerial?.(chunk);
      },
      (msg) => {
        pushCapped(this.warnings, msg);
        this.config.onWarn?.(msg);
      },
    );
    if (config.seed !== undefined) this.rt.setSeed(config.seed);
    if (config.epoch !== undefined) {
      const epoch = config.epoch;
      this.rt.wallClock = () => epoch;
    }

    this.circuit = new Circuit(
      this.rt.board,
      (id) => this.world.props(id, this.baseProps(id)),
      () => ({ light: this.world.envLight(this.light) }),
    );
    this.rt.io = this.circuit;
    this.world.physReset = (id) => this.circuit.physReset(id);
    this.circuit.alert = (msg, key) => this.rt.warn(msg, 'lab:' + key);
    this.initTail(config);
  }

  /** Mode Dunia headless: dunia yang menggerakkan sensor & membaca aktuator */
  readonly world: WorldRunner = new WorldRunner(() => {
    const parts: WorldPart[] = [...this.parts.values()].map((p) => ({ id: p.id, type: p.type as WorldPart['type'], props: p.props }));
    return { parts, out: this.outParts, powered: this.running };
  });

  /** pasang (atau lepas dengan null) dunia nyata tiruan */
  attachWorld(def: WorldDef | null) {
    this.world.attach(def);
  }

  private baseProps(id: string): Record<string, any> {
        const p = this.parts.get(id);
        if (!p) return {};
        if (p.type === 'ultrasonic' && this.robot.bounded && this.motors()) {
          return { ...p.props, distance: this.robot.dist };
        }
        if (p.type === 'ir' && this.robot.track && this.motors()) {
          // sensor IR membaca garis di bawah hidung robot virtual (kiri/kanan)
          if (id.includes('kiri')) return { ...p.props, onLine: this.robot.lineL };
          if (id.includes('kanan')) return { ...p.props, onLine: this.robot.lineR };
          const irs = [...this.parts.values()].filter((x) => x.type === 'ir').map((x) => x.id);
          if (irs.length >= 2) return { ...p.props, onLine: irs[0] === id ? this.robot.lineL : this.robot.lineR };
          return { ...p.props, onLine: this.robot.lineL || this.robot.lineR };
        }
        return p.props;
  }

  private initTail(config: SimConfig) {

    if (config.mission) this.loadMission(config.mission, { autoWire: config.autoWire });
    else if (config.missionId) this.loadMission(config.missionId, { autoWire: config.autoWire });

    if (config.parts) this.setCircuit(config.parts, config.wires ?? []);
    else if (config.wires) this.setWires(config.wires);

    if (config.code !== undefined) this.setCode(config.code);
  }

  private rebuild() {
    const list = [...this.parts.values()];
    this.circuit.rebuild(list, this.wires);
    if (this.running) this.rt.checkShorts();
    for (const id of Object.keys(this.outParts)) {
      if (!this.parts.has(id)) delete this.outParts[id];
    }
  }

  private motors(): [string, string] | null {
    const ms: string[] = [];
    for (const [id, p] of this.parts) {
      if (p.type === 'motor') ms.push(id);
    }
    if (ms.length < 2) return null;
    const l = ms.includes('kiri') ? 'kiri' : ms[0];
    const r = ms.includes('kanan') ? 'kanan' : ms.find((m) => m !== l)!;
    return [l, r];
  }

  loadMission(idOrMission: string | Mission, opts?: { autoWire?: boolean }) {
    this.stop();
    let m: Mission;
    if (typeof idOrMission === 'string') {
      const found = MISSIONS.find((x) => x.id === idOrMission);
      if (!found) throw new Error(`Misi tidak dikenal: "${idOrMission}".`);
      m = found;
    } else {
      m = MISSIONS.includes(idOrMission) ? idOrMission : normalizeMission(idOrMission);
    }
    this.mission = m;
    this.parts.clear();
    for (const p of m.parts) this.parts.set(p.id, makePart(p));
    this.wires = [];
    this.code = m.code;
    this.outParts = {};
    this.serialBuf = '';
    this.warnings = [];
    this.robot.reset();
    this.circuit.school.reset();
    this.rebuild();
    if (opts?.autoWire) this.autoWire();
  }

  setCircuit(parts: MissionPart[], wires: WireLike[]) {
    this.stop();
    const next = new Map<string, PartLike>();
    for (const p of parts) {
      if (next.has(p.id)) throw new Error(`Id komponen ganda: "${p.id}".`);
      next.set(p.id, makePart(p));
    }
    this.mission = null;
    this.parts = next;
    this.wires = wires.map((w) => ({ a: w.a, b: w.b }));
    this.outParts = {};
    this.rebuild();
  }

  setWires(wires: WireLike[]) {
    this.wires = wires.map((w) => ({ a: w.a, b: w.b }));
    this.rebuild();
  }

  autoWire(): WireLike[] {
    if (!this.mission) return this.wires.map((w) => ({ a: w.a, b: w.b }));
    const mission = this.mission;
    // langkah dengan pin tak dikenal dilewati; langkah lain boleh dicoba ulang dengan pin lain
    // (titik rel breadboard yang dipilih pertama bisa berada di potongan rel lain). Batas iterasi
    // mencegah perulangan tanpa akhir.
    const bad = new Set<number>();
    for (let guard = 0; guard < mission.wires.length * 3; guard++) {
      const done = computeStepsDone(mission, [...this.parts.values()], this.wires);
      const idx = done.findIndex((d, i) => !d && !bad.has(i));
      if (idx < 0) break;
      const w = mission.wires[idx];
      const a = pickPin(w.a, this.parts, this.wires);
      const b = pickPin(w.b, this.parts, this.wires);
      if (!endExists(a, this.parts) || !endExists(b, this.parts)) {
        bad.add(idx);
        const msg = `Rangkai otomatis: langkah ${idx + 1} dilewati — pin tidak ditemukan (${w.a} → ${w.b}).`;
        pushCapped(this.warnings, msg);
        this.config.onWarn?.(msg);
        continue;
      }
      if (this.wires.some((x) => (x.a === a && x.b === b) || (x.a === b && x.b === a))) {
        bad.add(idx);
        continue;
      }
      this.wires.push({ a, b });
    }
    this.rebuild();
    return this.wires.map((w) => ({ a: w.a, b: w.b }));
  }

  setCode(code: string) {
    this.code = code;
  }

  setPartProp(partId: string, key: string, value: any) {
    const p = this.parts.get(partId);
    if (!p || key === '__proto__' || key === 'constructor' || key === 'prototype') return;
    p.props = { ...p.props, [key]: value };
  }

  setLight(v: number) {
    this.light = Math.max(0, Math.min(1, v));
  }

  setArena(enabled: boolean) {
    this.robot.arena = enabled;
    if (enabled) this.robot.track = false;
    this.robot.reset();
  }

  /** dunia robot virtual: 'arena' (rintangan), 'track' (garis oval), atau tanpa dunia; walls = pagar lapangan */
  setWorld(world: 'arena' | 'track' | null, opts?: { walls?: boolean }) {
    this.robot.arena = world === 'arena';
    this.robot.track = world === 'track';
    this.robot.walls = !!opts?.walls;
    this.robot.reset();
  }

  check(): Problems {
    return this.circuit.check();
  }

  start(): SimStartResult {
    if (this.running) this.stop();
    const list = [...this.parts.values()];
    const kind: BoardKind = list.some((p) => p.type === 'esp32') ? 'esp32' : 'uno';
    this.rt.reset(kind);
    if (this.config.seed !== undefined) this.rt.setSeed(this.config.seed);

    const host = makeHost(this.rt);
    let prog;
    try {
      prog = compile(this.code, host);
    } catch (e) {
      if (e instanceof SketchError) {
        return { ok: false, error: { line: e.line, msg: e.message } };
      }
      throw e;
    }

    const { errors, warnings } = this.circuit.check();
    if (errors.length) {
      return { ok: false, circuitErrors: errors };
    }

    this.it = new Interp(prog, host);
    this.gen = this.it.main();
    this.debug.attach(this.it);
    this.target = 0;
    this.serialBuf = '';
    this.warnings = [...warnings];
    this.lastWifiTx = 0;
    this.power.reset();
    this.circuit.powered = true;
    this.running = true;
    this.robot.reset();
    return { ok: true, warnings };
  }

  step(dtSec: number, opts?: { maxWallMs?: number }) {
    const step = Math.min(Math.max(0, dtSec), 0.05);
    const tStart = Date.now();
    // debugger berhenti: jam simulasi, dunia, dan robot membeku
    if (this.running && this.debug.paused) {
      this.circuit.update(0, this.outParts);
      return;
    }
    if (this.world.logic) this.world.step(step);
    if (this.running && this.it && this.gen) {
      const it = this.it;
      const t0 = this.target;
      this.target += step * 1e6;
      it.deadline = this.target;
      try {
        while (it.clock < this.target) {
          it.budget = 4000;
          if (this.gen.next().done) break;
          if (this.debug.paused) {
            // titik henti: jam berhenti tepat di pernyataan ini
            this.target = Math.max(t0, Math.min(this.target, it.clock));
            break;
          }
          if (opts?.maxWallMs !== undefined && Date.now() - tStart > opts.maxWallMs) {
            if (it.clock < this.target) this.target = Math.max(it.clock, t0 + 1);
            break;
          }
        }
      } catch (e) {
        this.stop();
        if (e instanceof SketchError) {
          const msg = `Baris ${e.line}: ${e.message}`;
          pushCapped(this.warnings, msg);
          this.config.onWarn?.(msg);
        } else {
          throw e;
        }
      }
      if (this.running) {
        this.rt.wifiTick(this.target);
        this.rt.board.frame(t0, this.target);
        this.rt.wifiTick(this.target);
      }
    }

    this.circuit.update(step, this.outParts);
    // kejadian tidur/bangun hanya untuk log UI browser
    if (this.rt.events.length > 64) this.rt.events.splice(0, this.rt.events.length - 64);

    const b = this.rt.board;
    const tx = this.running && b.wifi.txCount !== this.lastWifiTx;
    if (this.running) {
      const pw = estimatePower(this.rt, true, [...this.parts.values()], this.outParts, (id) => this.circuit.fromBattery(id), tx);
      this.power.add(step, { ...pw, ma: pw.ma + this.circuit.analog.supplyMa });
    }
    if (this.running && b.wifi.txCount !== this.lastWifiTx) {
      this.lastWifiTx = b.wifi.txCount;
      this.config.onWifiTx?.({
        url: b.wifi.lastUrl,
        payload: b.wifi.lastPayload,
        count: b.wifi.txCount,
      });
    }

    const ms = this.motors();
    if (ms) this.robot.step(step, this.outParts[ms[0]]?.rpm ?? 0, this.outParts[ms[1]]?.rpm ?? 0);
  }

  runFor(durationMs: number, opts?: { stepMs?: number; maxWallMs?: number }): SimSnapshot {
    const stepMs = Math.max(1, opts?.stepMs ?? 16);
    const tStart = Date.now();
    let elapsed = 0;
    while (elapsed < durationMs) {
      const dtMs = Math.min(stepMs, durationMs - elapsed);
      const remWall = opts?.maxWallMs !== undefined ? Math.max(1, opts.maxWallMs - (Date.now() - tStart)) : undefined;
      this.step(dtMs / 1000, remWall !== undefined ? { maxWallMs: remWall } : undefined);
      elapsed += dtMs;
      if (opts?.maxWallMs !== undefined && Date.now() - tStart >= opts.maxWallMs) break;
    }
    return this.snapshot();
  }

  sendSerial(text: string) {
    if (!this.running) return;
    this.rt.feed(text);
  }

  stop() {
    if (!this.running) return;
    this.running = false;
    this.debug.detach();
    this.it = null;
    this.gen = null;
    this.circuit.powered = false;
    this.rt.board.reset(this.rt.board.kind);
  }

  /**
   * Akses baca cepat ke keadaan langsung tanpa menyalin (untuk penilai/sampling per milidetik).
   * Jangan diubah — gunakan setPartProp()/setLight().
   */
  peek(): {
    parts: Readonly<Record<string, Readonly<Record<string, any>>>>;
    board: Runtime['board'];
    serial: string;
    clockUs: number;
    running: boolean;
  } {
    return { parts: this.outParts, board: this.rt.board, serial: this.serialBuf, clockUs: this.target, running: this.running };
  }

  /** tempat debugger berhenti + variabel global & lokal (null bila sketsa tidak sedang berhenti) */
  debugView(): DebugView | null {
    return debugView(this.debug);
  }

  /** misi yang sedang dimuat (null untuk rangkaian bebas) */
  get missionDef(): Mission | null {
    return this.mission;
  }

  snapshot(): SimSnapshot {
    const b = this.rt.board;
    const parts: Record<string, Record<string, any>> = {};
    for (const [k, v] of Object.entries(this.outParts)) parts[k] = { ...v };
    const stepsDone = this.mission
      ? computeStepsDone(this.mission, [...this.parts.values()], this.wires)
      : [];

    return {
      missionId: this.mission?.id ?? null,
      running: this.running,
      clockUs: this.target,
      boardKind: b.kind,
      board: {
        uno: {
          on: this.running ? 1 : 0,
          l: this.running ? (b.mode[13] === OUTPUT ? b.avg[13] : b.mode[13] === INPUT_PULLUP ? 0.03 : 0) : 0,
          tx: 0,
          rx: 0,
        },
        esp32: {
          on: this.running ? 1 : 0,
          led: this.running ? (b.mode[2] === OUTPUT ? b.avg[2] : b.mode[2] === INPUT_PULLUP ? 0.03 : 0) : 0,
          wifi: this.running ? (b.wifi.status === WL_CONNECTED ? 1 : b.wifi.connectAt >= 0 ? 0.5 : 0) : 0,
          tx: 0,
          sleep: this.running && this.rt.sleep.active ? 1 : 0,
          boots: this.running ? this.rt.sleep.boots : 0,
        },
        lcd: {
          on: b.lcd.on,
          backlight: b.lcd.backlight,
          rows: [b.lcd.rows[0], b.lcd.rows[1]],
        },
        wifi: {
          status: b.wifi.status,
          ssid: b.wifi.ssid,
          ip: b.wifi.ip,
          rssi: b.wifi.rssi,
          txCount: b.wifi.txCount,
          lastUrl: b.wifi.lastUrl,
          lastPayload: b.wifi.lastPayload,
        },
      },
      parts,
      robot: this.motors() ? this.robot.snapshot() : null,
      power: { ma: this.running ? this.power.now.ma : 0, avgMa: this.power.avgMa, peakMa: this.power.peak, mAh: this.power.mAh },
      stepsDone,
      serial: this.serialBuf,
      warnings: [...this.warnings],
    };
  }
}

export function createSimulation(config?: SimConfig): SimulationSession {
  return new SimulationSession(config);
}

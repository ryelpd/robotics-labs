// Keadaan meja kerja (zustand): komponen, kabel, pilihan, kode, log.
import { create } from 'zustand';
import type { EmbedUiConfig } from '../embed/protocol';
import { CATALOG, findPin, isMcu, pinKey, type PartType, type PinDef } from './catalog';
import { clampToBench, footprint, overlap, type Rect } from './geometry';
import { MISSIONS, missionById, type Mission } from './missions';
import { normalizeMission } from './validate';
import { CHALLENGES, type Challenge } from './challenges';
import type { GradeResult } from '../core/grade';
import { WALLED_MISSIONS, resetRobot, robot } from '../sim/robot';
import { resetDrive } from '../sim/car';
import { clearAnimatedWires, markWireAnimated } from './wireAnim';

export type CarWorld = 'track' | 'arena';
export type CarControl = 'code' | 'manual' | 'serial';
export interface CarState {
  on: boolean;
  /** tata letak panel sebelum masuk Mode Mobil (dipulihkan saat keluar) */
  prevLayout?: { railMin: boolean; panelMin: boolean };
  world: CarWorld;
  control: CarControl;
  cam: 'chase' | 'top';
}

export interface WorldModeState {
  on: boolean;
  /** id dunia dari registri src/sim/worlds */
  id: string | null;
  /** preset kamera aktif */
  cam: string | null;
  prevLayout?: { railMin: boolean; panelMin: boolean };
}

/** dunia robot default per misi (sama seperti peta lintasan) */
function benchWorld(missionId: string) {
  robot.walls = false;
  robot.arena = missionId === 'robot-penghindar';
  robot.track = missionId === 'robot-line-follower';
  if (WALLED_MISSIONS.has(missionId)) robot.track = robot.walls = true;
  resetRobot();
}

const SCORE_KEY = 'devio:skor-tantangan';
const CODES_KEY = 'devio:kode-sketsa';
const SANDBOX_KEY = 'devio:sandbox';
const BLOCKS_KEY = 'devio:blok-sketsa';

/** Mode Blok: cara menyunting sketsa — teks (CodeMirror) atau blok (Blockly) */
export type CodeMode = 'teks' | 'blok';
/** ruang kerja blok tersimpan per sketsa */
export interface BlockSave {
  /** JSON serialisasi ruang kerja Blockly */
  ws: string;
  mode: CodeMode;
  /** kode terakhir yang dibuat dari blok (untuk mendeteksi suntingan teks) */
  gen?: string;
}
/** keadaan blok untuk sketsa berkunci `key`; misi dengan blok awal dibuka di mode blok */
function blockStateFor(saves: Record<string, BlockSave>, key: string, starter?: string) {
  const saved = saves[key];
  if (saved && typeof saved.ws === 'string') {
    return { codeMode: saved.mode === 'blok' ? 'blok' : 'teks', blocks: saved.ws, blockGen: saved.gen ?? null } as const;
  }
  return { codeMode: starter ? 'blok' : 'teks', blocks: starter ?? null, blockGen: null } as const;
}

function loadJson<T>(key: string, fallback: T): T {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(key) : null;
    const v = raw ? JSON.parse(raw) : null;
    return v && typeof v === 'object' ? (v as T) : fallback;
  } catch {
    return fallback;
  }
}
function saveJson(key: string, v: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(v));
  } catch {
    /* mode privat / embed tanpa storage */
  }
}
function loadScores(): Record<string, number> {
  return loadJson<Record<string, number>>(SCORE_KEY, {});
}
function saveScores(v: Record<string, number>) {
  saveJson(SCORE_KEY, v);
}

export interface BenchSnap {
  parts: Record<string, PartInst>;
  order: string[];
  wires: Wire[];
}
const MAX_HISTORY = 30;
function cloneSnap(s: BenchSnap): BenchSnap {
  const parts: Record<string, PartInst> = {};
  for (const k of Object.keys(s.parts)) {
    const p = s.parts[k];
    parts[k] = { ...p, props: { ...p.props } };
  }
  return { parts, order: [...s.order], wires: s.wires.map((w) => ({ ...w })) };
}

export const challengeById = (id: string | null | undefined): Challenge | undefined =>
  id ? CHALLENGES.find((c) => c.id === id) : undefined;

export interface PartInst {
  id: string;
  type: PartType;
  x: number;
  z: number;
  /** derajat, kelipatan 90 */
  rot: number;
  props: Record<string, any>;
}

export interface Wire {
  id: string;
  a: string;
  b: string;
  color: string;
}

export type Sel = { kind: 'part' | 'wire'; id: string } | null;
export type Tab = 'steps' | 'code' | 'serial' | 'plotter' | 'logic' | 'data';
export type LogKind = 'out' | 'sys' | 'warn' | 'err';

export interface LogLine {
  id: number;
  kind: LogKind;
  text: string;
}

export interface Toast {
  id: number;
  kind: 'err' | 'warn' | 'ok';
  text: string;
}

export const WIRE = {
  red: '#d3212b',
  black: '#19191b',
  yellow: '#f2c21c',
  green: '#1c9a49',
  blue: '#1b62cf',
  orange: '#ee7b18',
  white: '#e9e6dd',
  purple: '#7a49c6',
};
const SIGNAL_COLORS = [WIRE.yellow, WIRE.green, WIRE.blue, WIRE.orange, WIRE.white, WIRE.purple];

export function splitKey(key: string): [string, string] {
  const i = key.indexOf('.');
  return [key.slice(0, i), key.slice(i + 1)];
}

export function pinOf(parts: Record<string, PartInst>, key: string): { part: PartInst; pin: PinDef } | null {
  const [pid, pinId] = splitKey(key);
  const part = parts[pid];
  if (!part) return null;
  const pin = findPin(part.type, pinId);
  return pin ? { part, pin } : null;
}

function wireColor(parts: Record<string, PartInst>, wires: Wire[], a: string, b: string): string {
  const pa = pinOf(parts, a)?.pin;
  const pb = pinOf(parts, b)?.pin;
  const ends = [pa, pb].filter(Boolean) as PinDef[];
  if (ends.some((p) => p.role === 'gnd')) return WIRE.black;
  if (ends.some((p) => p.role === 'power')) return WIRE.red;
  if (ends.some((p) => p.id === 'A')) return WIRE.red;
  if (ends.some((p) => p.id === 'B')) return WIRE.black;
  let best = SIGNAL_COLORS[0];
  let bestN = Infinity;
  for (const c of SIGNAL_COLORS) {
    const n = wires.filter((w) => w.color === c).length;
    if (n < bestN) { best = c; bestN = n; }
  }
  return best;
}

function freeSpot(type: PartType, parts: Record<string, PartInst>): { x: number; z: number } {
  const rects: Rect[] = Object.values(parts).map((p) => footprint(p.type, p, 6));
  const cands: [number, number][] = [];
  for (let z = -160; z <= 170; z += 14) for (let x = -250; x <= 260; x += 14) cands.push([x, z]);
  const ax = 60;
  const az = 40;
  cands.sort((p, q) => Math.hypot(p[0] - ax, p[1] - az) - Math.hypot(q[0] - ax, q[1] - az));
  for (const [x, z] of cands) {
    const r = footprint(type, { x, z, rot: 0 }, 2);
    if (!rects.some((o) => overlap(r, o))) return { x, z };
  }
  return { x: ax, z: az };
}

let seq = 1;
const nextId = () => seq++;

interface LabState {
  screen: 'landing' | 'lab';
  missionId: string;
  customMission: Mission | null;
  embed: EmbedUiConfig;
  parts: Record<string, PartInst>;
  order: string[];
  wires: Wire[];
  sel: Sel;
  /** pin pertama yang sudah diklik saat memasang kabel */
  pending: string | null;
  hover: string | null;
  /** pin yang disorot tombol "Tunjukkan" */
  flash: string[];
  /** dua pin langkah panduan saat ini (kosong bila selesai / meja bebas) */
  guide: string[];
  /** status tiap langkah pengkabelan misi */
  stepsDone: boolean[];
  code: string;
  /** kode hasil suntingan per misi */
  codes: Record<string, string>;
  /** Mode Blok: sketsa disunting sebagai blok atau teks */
  codeMode: CodeMode;
  /** ruang kerja blok sketsa aktif (JSON Blockly); null = sketsa ini belum punya blok */
  blocks: string | null;
  /** kode terakhir hasil blok — beda dengan `code` berarti teks sudah disunting manual */
  blockGen: string | null;
  /** ruang kerja blok per sketsa (disimpan di browser) */
  blockSaves: Record<string, BlockSave>;
  error: { line: number; msg: string } | null;
  running: boolean;
  /** kode berubah sejak terakhir dijalankan */
  stale: boolean;
  log: LogLine[];
  toast: Toast | null;
  tab: Tab;
  sound: boolean;
  /** terang lampu ruang 0..1 */
  light: number;
  view: 'iso' | 'top';
  /** naik tiap kali kamera perlu membingkai ulang */
  frameNonce: number;
  /** bila diisi, kamera membingkai pin-pin ini saja */
  frameKeys: string[] | null;
  missionsOpen: boolean;
  shortcutsOpen: boolean;
  past: BenchSnap[];
  future: BenchSnap[];
  /** tantangan yang sedang dikerjakan (null = misi biasa) */
  challengeId: string | null;
  /** penilaian terakhir */
  grading: boolean;
  gradeResult: GradeResult | null;
  /** nilai terbaik (%) per tantangan, disimpan di browser */
  bestScores: Record<string, number>;
  /** Mode Mobil: robot rakitan berjalan di dunia 3D */
  car: CarState;
  /** Mode Dunia: rangkaian diuji di dunia nyata tiruan (rel kereta, persimpangan, …) */
  worldMode: WorldModeState;
  /** ponsel virtual (browser web server ESP32 & dashboard MQTT) */
  phoneOpen: boolean;

  enterLab(missionId?: string): void;
  setPhoneOpen(open: boolean): void;
  enterWorld(id: string): void;
  exitWorld(): void;
  setWorldCam(cam: string): void;
  enterCar(): void;
  exitCar(): void;
  setCar(p: Partial<Omit<CarState, 'on'>>): void;
  loadChallenge(id: string): void;
  setGrading(on: boolean): void;
  setGradeResult(r: GradeResult | null): void;
  goLanding(): void;
  loadMission(id: string): void;
  loadCustomMission(mission: Mission): void;
  setEmbed(cfg: Partial<EmbedUiConfig>): void;
  addPart(type: PartType): void;
  removePart(id: string): void;
  movePart(id: string, x: number, z: number): void;
  rotatePart(id: string): void;
  setProp(id: string, key: string, value: any): void;
  clickPin(key: string): void;
  addWire(a: string, b: string, opts?: { recordHistory?: boolean }): string | null;
  setWireColor(id: string, color: string): void;
  removeWire(id: string): void;
  clearWires(): void;
  clearBench(): void;
  pushHistory(): void;
  autoWiring: boolean;
  setAutoWiring(on: boolean): void;
  undo(): void;
  redo(): void;
  exportProject(): string;
  importProject(raw: string): { ok: true } | { ok: false; error: string };
  setShortcutsOpen(o: boolean): void;
  select(sel: Sel): void;
  setHover(key: string | null): void;
  setPending(key: string | null): void;
  setFlash(keys: string[]): void;
  setCode(code: string): void;
  resetCode(): void;
  /** editor blok berubah: simpan ruang kerja dan kode hasil generatornya */
  setBlocks(ws: string, gen: string): void;
  setCodeMode(mode: CodeMode): void;
  setError(e: { line: number; msg: string } | null): void;
  setRunning(r: boolean): void;
  pushLog(kind: LogKind, text: string): void;
  clearLog(): void;
  showToast(kind: Toast['kind'], text: string): void;
  dismissToast(): void;
  setTab(t: Tab): void;
  toggleSound(): void;
  setLight(v: number): void;
  setView(v: 'iso' | 'top'): void;
  reframe(keys?: string[] | null): void;
  setMissionsOpen(o: boolean): void;
  usb: boolean;
  toggleUsb(): void;
  railMin: boolean;
  panelMin: boolean;
  toggleRail(): void;
  togglePanel(): void;
}

export const getActiveMission = (s: { missionId: string; customMission: Mission | null }): Mission =>
  s.customMission ?? missionById(s.missionId);

/** kunci penyimpanan kode per misi; misi kustom dipisah agar tidak menimpa misi bawaan ber-id sama */
const codeKey = (s: { missionId: string; customMission: Mission | null; challengeId?: string | null }) =>
  s.challengeId ? `challenge:${s.challengeId}` : s.customMission ? `custom:${s.missionId}` : s.missionId;

function buildMissionData(m: Mission) {
  const parts: Record<string, PartInst> = {};
  const order: string[] = [];
  for (const p of m.parts) {
    parts[p.id] = {
      id: p.id, type: p.type, x: p.x, z: p.z, rot: p.rot ?? 0,
      props: { ...CATALOG[p.type].props, ...p.props },
    };
    order.push(p.id);
  }
  return { parts, order, code: m.code };
}

const first = buildMissionData(MISSIONS[0]);
const MAX_LOG_CHARS = 24000;

const savedCodes = loadJson<Record<string, string>>(CODES_KEY, {});
const savedBlocks = loadJson<Record<string, BlockSave>>(BLOCKS_KEY, {});
const persistBench = (s: LabState, nextParts = s.parts, nextOrder = s.order, nextWires = s.wires) => {
  if (!s.embed.active && s.missionId === 'bebas' && !s.customMission && !s.challengeId) {
    saveJson(SANDBOX_KEY, { parts: nextParts, order: nextOrder, wires: nextWires });
  }
};
const pushPast = (s: LabState): BenchSnap[] => {
  const next = [...s.past, cloneSnap({ parts: s.parts, order: s.order, wires: s.wires })];
  return next.length > MAX_HISTORY ? next.slice(next.length - MAX_HISTORY) : next;
};

export const useLab = create<LabState>((set, get) => ({
  screen: 'landing',
  missionId: MISSIONS[0].id,
  customMission: null,
  embed: { active: false, ui: 'full', readonly: false, hideMissions: false },
  parts: first.parts,
  order: first.order,
  wires: [],
  sel: null,
  pending: null,
  hover: null,
  flash: [],
  guide: [],
  stepsDone: [],
  code: savedCodes[MISSIONS[0].id] ?? first.code,
  codes: savedCodes,
  ...blockStateFor(savedBlocks, MISSIONS[0].id, MISSIONS[0].blocks),
  blockSaves: savedBlocks,
  error: null,
  running: false,
  stale: false,
  log: [],
  toast: null,
  tab: 'steps',
  sound: true,
  light: 1,
  view: 'iso',
  frameNonce: 0,
  frameKeys: null,
  missionsOpen: false,
  shortcutsOpen: false,
  autoWiring: false,
  past: [],
  future: [],
  challengeId: null,
  grading: false,
  gradeResult: null,
  bestScores: loadScores(),
  car: { on: false, world: 'track', control: 'code', cam: 'chase' },
  worldMode: { on: false, id: null, cam: null },
  phoneOpen: false,
  usb: true,
  railMin: false,
  panelMin: false,

  toggleRail() {
    set({ railMin: !get().railMin });
  },
  togglePanel() {
    set({ panelMin: !get().panelMin });
  },

  toggleUsb() {
    const s = get();
    const next = !s.usb;
    const mcu = Object.values(s.parts).find((p) => isMcu(p.type));
    const mcuName = mcu ? CATALOG[mcu.type].name : 'Arduino Uno';
    set({
      usb: next,
      running: next ? s.running : false,
    });
    get().showToast(next ? 'ok' : 'warn', next ? `Kabel USB terpasang ke ${mcuName}.` : `Kabel USB dicabut — daya ${mcuName} mati.`);
  },

  enterLab(missionId) {
    const s = get();
    if (missionId && (missionId !== s.missionId || s.customMission !== null || s.challengeId !== null)) {
      s.loadMission(missionId);
    }
    set({ screen: 'lab' });
  },

  goLanding() {
    // Di dalam iframe embed tidak ada beranda: pengguna tetap di simulasi yang dimuat host.
    if (get().embed.active) return;
    set({ running: false, screen: 'landing' });
  },

  loadMission(id) {
    const s = get();
    const codes = { ...s.codes, [codeKey(s)]: s.code };
    if (!s.embed.active) saveJson(CODES_KEY, codes);
    // id tak dikenal jatuh ke misi pertama — simpan id yang benar-benar dimuat
    const mission = missionById(id);
    id = mission.id;
    const m = buildMissionData(mission);
    let parts = m.parts;
    let order = m.order;
    let wires: Wire[] = [];
    if (id === 'bebas' && !s.embed.active) {
      const sb = loadJson<Partial<BenchSnap> | null>(SANDBOX_KEY, null);
      if (sb && sb.parts && Array.isArray(sb.order) && Array.isArray(sb.wires) && sb.order.length > 0) {
        parts = sb.parts;
        order = sb.order.filter((pid) => !!parts[pid]);
        wires = sb.wires.filter((w) => !!pinOf(parts, w.a) && !!pinOf(parts, w.b));
      }
    }
    set({
      missionId: id,
      customMission: null,
      parts,
      order,
      wires,
      past: [],
      future: [],
      sel: null,
      pending: null,
      hover: null,
      flash: [],
      running: false,
      usb: true,
      code: codes[id] ?? m.code,
      codes,
      ...blockStateFor(s.blockSaves, id, mission.blocks),
      error: null,
      stale: false,
      log: [],
      toast: null,
      tab: 'steps',
      view: 'iso',
      frameNonce: s.frameNonce + 1,
      frameKeys: null,
      missionsOpen: false,
      challengeId: null,
      grading: false,
      gradeResult: null,
      car: { ...s.car, on: false },
      worldMode: { on: false, id: null, cam: null },
    });
  },

  loadCustomMission(input) {
    // lengkapi kolom tampilan & tolak komponen/kabel rusak (melempar Error berisi daftar masalah)
    const mission = normalizeMission(input);
    const s = get();
    const codes = { ...s.codes, [codeKey(s)]: s.code };
    const m = buildMissionData(mission);
    set({
      missionId: mission.id,
      customMission: mission,
      parts: m.parts,
      order: m.order,
      wires: [],
      sel: null,
      pending: null,
      hover: null,
      flash: [],
      running: false,
      usb: true,
      // kode dari host selalu dipakai apa adanya (memuat ulang id yang sama = tugas baru)
      code: m.code,
      codes,
      ...blockStateFor({}, `custom:${mission.id}`, mission.blocks),
      error: null,
      stale: false,
      log: [],
      toast: null,
      tab: 'steps',
      view: 'iso',
      frameNonce: s.frameNonce + 1,
      frameKeys: null,
      missionsOpen: false,
      challengeId: null,
      grading: false,
      gradeResult: null,
      car: { ...s.car, on: false },
      worldMode: { on: false, id: null, cam: null },
    });
  },

  loadChallenge(id) {
    const c = challengeById(id);
    if (!c) throw new Error(`Tantangan tidak dikenal: "${id}"`);
    const s = get();
    // simpan kode yang sedang ditulis sebelum pindah
    const codes = { ...s.codes, [codeKey(s)]: s.code };
    set({ codes });
    get().loadMission(c.mission);
    set({
      challengeId: c.id,
      code: codes[`challenge:${c.id}`] ?? c.starterCode,
      codes: get().codes,
      ...blockStateFor(get().blockSaves, `challenge:${c.id}`),
      gradeResult: null,
      grading: false,
      screen: 'lab',
    });
  },

  enterWorld(id) {
    const s = get();
    if (s.car.on) s.exitCar();
    const cur = get();
    set({
      worldMode: { on: true, id, cam: null, prevLayout: cur.worldMode.prevLayout ?? { railMin: cur.railMin, panelMin: cur.panelMin } },
      railMin: true,
      panelMin: true,
      sel: null,
      pending: null,
      hover: null,
      missionsOpen: false,
    });
  },

  exitWorld() {
    const s = get();
    if (!s.worldMode.on) return;
    const prev = s.worldMode.prevLayout;
    set({
      worldMode: { on: false, id: null, cam: null },
      frameNonce: s.frameNonce + 1,
      frameKeys: null,
      ...(prev ? { railMin: prev.railMin, panelMin: prev.panelMin } : {}),
    });
  },

  setWorldCam(cam) {
    set({ worldMode: { ...get().worldMode, cam } });
  },

  enterCar() {
    const s = get();
    if (s.worldMode.on) s.exitWorld();
    const motors = s.order.filter((id) => s.parts[id]?.type === 'motor').length;
    if (motors < 2) {
      s.showToast('warn', 'Mode Mobil butuh dua motor roda yang terpasang di meja.');
      return;
    }
    const world: CarWorld = s.missionId === 'robot-line-follower' || s.order.some((id) => s.parts[id]?.type === 'ir') ? 'track' : 'arena';
    robot.walls = true;
    robot.arena = world === 'arena';
    robot.track = world === 'track';
    resetRobot();
    resetDrive();
    set({
      car: { on: true, world, control: 'code', cam: 'chase', prevLayout: { railMin: s.railMin, panelMin: s.panelMin } },
      // layar penuh untuk mengemudi: rak & panel diciutkan (bisa dibuka lagi)
      railMin: true,
      panelMin: true,
      sel: null,
      pending: null,
      hover: null,
      missionsOpen: false,
    });
  },

  exitCar() {
    const s = get();
    if (!s.car.on) return;
    resetDrive();
    benchWorld(s.missionId);
    const prev = s.car.prevLayout;
    set({
      car: { ...s.car, on: false, prevLayout: undefined },
      frameNonce: s.frameNonce + 1,
      frameKeys: null,
      ...(prev ? { railMin: prev.railMin, panelMin: prev.panelMin } : {}),
    });
  },

  setCar(p) {
    const s = get();
    const next = { ...s.car, ...p };
    if (p.world && p.world !== s.car.world) {
      robot.walls = true;
      robot.arena = p.world === 'arena';
      robot.track = p.world === 'track';
      resetRobot();
    }
    if (p.control && p.control !== s.car.control) resetDrive();
    set({ car: next });
  },

  setPhoneOpen(phoneOpen) {
    set({ phoneOpen });
  },

  setGrading(grading) {
    set({ grading });
  },

  setGradeResult(r) {
    if (!r) {
      set({ gradeResult: null });
      return;
    }
    const s = get();
    const best = Math.max(s.bestScores[r.challengeId] ?? 0, r.percent);
    const bestScores = { ...s.bestScores, [r.challengeId]: best };
    if (best !== s.bestScores[r.challengeId]) saveScores(bestScores);
    set({ gradeResult: r, grading: false, bestScores });
  },

  setEmbed(cfg) {
    set({ embed: { ...get().embed, ...cfg } });
  },

  addPart(type) {
    const s = get();
    if (isMcu(type)) {
      const same = Object.values(s.parts).find((p) => p.type === type);
      if (same) {
        set({ sel: { kind: 'part', id: same.id }, pending: null });
        get().showToast('ok', `${CATALOG[type].name} sudah terpasang di meja.`);
        return;
      }
      const old = Object.values(s.parts).find((p) => isMcu(p.type));
      if (old) {
        const past = pushPast(s);
        const parts = { ...s.parts };
        delete parts[old.id];
        const id = type;
        parts[id] = { id, type, x: old.x, z: old.z, rot: old.rot, props: { ...CATALOG[type].props } };
        const order = s.order.map((o) => (o === old.id ? id : o));
        const wires = s.wires.filter((w) => splitKey(w.a)[0] !== old.id && splitKey(w.b)[0] !== old.id);
        set({
          parts,
          order,
          wires,
          past,
          future: [],
          sel: { kind: 'part', id },
          pending: null,
          running: false,
          hover: null,
          flash: [],
        });
        persistBench(s, parts, order, wires);
        get().showToast('ok', `Papan diganti ke ${CATALOG[type].name}.`);
        return;
      }
    }
    const past = pushPast(s);
    let n = 1;
    while (s.parts[`${type}${n}`]) n++;
    const id = `${type}${n}`;
    const spot = freeSpot(type, s.parts);
    const part: PartInst = { id, type, x: spot.x, z: spot.z, rot: 0, props: { ...CATALOG[type].props } };
    const parts = { ...s.parts, [id]: part };
    const order = [...s.order, id];
    set({ parts, order, past, future: [], sel: { kind: 'part', id }, pending: null });
    persistBench(s, parts, order, s.wires);
  },

  removePart(id) {
    const s = get();
    const part = s.parts[id];
    if (!part || isMcu(part.type)) return;
    const past = pushPast(s);
    const parts = { ...s.parts };
    delete parts[id];
    const order = s.order.filter((o) => o !== id);
    const wires = s.wires.filter((w) => splitKey(w.a)[0] !== id && splitKey(w.b)[0] !== id);
    set({
      parts,
      order,
      wires,
      past,
      future: [],
      sel: null,
      pending: null,
      hover: null,
      flash: [],
    });
    persistBench(s, parts, order, wires);
  },

  movePart(id, x, z) {
    const s = get();
    const p = s.parts[id];
    if (!p) return;
    const [cx, cz] = clampToBench(x, z);
    if (cx === p.x && cz === p.z) return;
    const parts = { ...s.parts, [id]: { ...p, x: cx, z: cz } };
    set({ parts });
    persistBench(s, parts, s.order, s.wires);
  },

  rotatePart(id) {
    const s = get();
    const p = s.parts[id];
    if (!p) return;
    const past = pushPast(s);
    const parts = { ...s.parts, [id]: { ...p, rot: (p.rot + 90) % 360 } };
    set({ parts, past, future: [] });
    persistBench(s, parts, s.order, s.wires);
  },

  setProp(id, key, value) {
    const s = get();
    const p = s.parts[id];
    if (!p || p.props[key] === value) return;
    set({ parts: { ...s.parts, [id]: { ...p, props: { ...p.props, [key]: value } } } });
  },

  clickPin(key) {
    const s = get();
    if (!s.pending) {
      set({ pending: key, sel: null });
      return;
    }
    if (s.pending !== key) {
      const id = get().addWire(s.pending, key);
      if (id) markWireAnimated(id, 'manual');
    }
    set({ pending: null });
  },

  addWire(a, b, opts) {
    const s = get();
    if (a === b) return null;
    if (!pinOf(s.parts, a) || !pinOf(s.parts, b)) return null;
    if (s.wires.some((w) => (w.a === a && w.b === b) || (w.a === b && w.b === a))) return null;
    const wire: Wire = { id: `w${nextId()}`, a, b, color: wireColor(s.parts, s.wires, a, b) };
    const wires = [...s.wires, wire];
    if (opts?.recordHistory === false) {
      set({ wires });
    } else {
      const past = pushPast(s);
      set({ wires, past, future: [] });
    }
    persistBench(s, s.parts, s.order, wires);
    return wire.id;
  },

  pushHistory() {
    const s = get();
    set({ past: pushPast(s), future: [] });
  },

  setAutoWiring(on) {
    set({ autoWiring: on });
  },

  setWireColor(id, color) {
    const s = get();
    if (!s.wires.some((w) => w.id === id && w.color !== color)) return;
    const past = pushPast(s);
    const wires = s.wires.map((w) => (w.id === id ? { ...w, color } : w));
    set({ wires, past, future: [] });
    persistBench(s, s.parts, s.order, wires);
  },

  removeWire(id) {
    const s = get();
    if (!s.wires.some((w) => w.id === id)) return;
    const past = pushPast(s);
    const wires = s.wires.filter((w) => w.id !== id);
    set({ wires, past, future: [], sel: s.sel?.id === id ? null : s.sel });
    persistBench(s, s.parts, s.order, wires);
  },

  clearWires() {
    const s = get();
    clearAnimatedWires();
    if (s.wires.length === 0) return;
    const past = pushPast(s);
    set({ wires: [], past, future: [], sel: null, pending: null, flash: [], autoWiring: false });
    persistBench(s, s.parts, s.order, []);
  },

  clearBench() {
    const s = get();
    clearAnimatedWires();
    const past = pushPast(s);
    const parts: Record<string, PartInst> = {};
    for (const id of s.order) if (s.parts[id] && isMcu(s.parts[id].type)) parts[id] = s.parts[id];
    const order = Object.keys(parts);
    set({ parts, order, wires: [], past, future: [], running: false, sel: null, pending: null, hover: null, flash: [], autoWiring: false });
    persistBench(s, parts, order, []);
  },

  undo() {
    const s = get();
    clearAnimatedWires();
    if (s.past.length === 0) return;
    const prev = s.past[s.past.length - 1];
    const cur = cloneSnap({ parts: s.parts, order: s.order, wires: s.wires });
    set({
      parts: prev.parts,
      order: prev.order,
      wires: prev.wires,
      past: s.past.slice(0, -1),
      future: [cur, ...s.future].slice(0, MAX_HISTORY),
      sel: null,
      pending: null,
      hover: null,
      flash: [],
      autoWiring: false,
    });
    persistBench(s, prev.parts, prev.order, prev.wires);
  },

  redo() {
    const s = get();
    clearAnimatedWires();
    if (s.future.length === 0) return;
    const next = s.future[0];
    const cur = cloneSnap({ parts: s.parts, order: s.order, wires: s.wires });
    set({
      parts: next.parts,
      order: next.order,
      wires: next.wires,
      past: [...s.past, cur].slice(-MAX_HISTORY),
      future: s.future.slice(1),
      sel: null,
      pending: null,
      hover: null,
      flash: [],
      autoWiring: false,
    });
    persistBench(s, next.parts, next.order, next.wires);
  },

  exportProject() {
    const s = get();
    return JSON.stringify(
      {
        format: 'dev-io-project-v1',
        missionId: s.missionId,
        parts: s.order.map((id) => s.parts[id]).filter(Boolean),
        wires: s.wires,
        code: s.code,
        // Mode Blok (opsional; berkas lama tanpa kolom ini tetap bisa dimuat)
        ...(s.blocks ? { blocks: s.blocks, codeMode: s.codeMode } : {}),
      },
      null,
      2,
    );
  },

  importProject(raw) {
    try {
      const data = JSON.parse(raw);
      if (!data || !Array.isArray(data.parts) || !Array.isArray(data.wires) || typeof data.code !== 'string') {
        return { ok: false, error: 'Format file proyek tidak valid.' };
      }
      const s = get();
      const parts: Record<string, PartInst> = {};
      const order: string[] = [];
      for (const p of data.parts) {
        if (!p || typeof p.id !== 'string' || !(p.type in CATALOG)) continue;
        parts[p.id] = {
          id: p.id,
          type: p.type,
          x: Number(p.x) || 0,
          z: Number(p.z) || 0,
          rot: Number(p.rot) || 0,
          props: { ...CATALOG[p.type as PartType].props, ...(p.props ?? {}) },
        };
        order.push(p.id);
      }
      if (order.length === 0) return { ok: false, error: 'Proyek tidak berisi komponen yang dikenal.' };
      const wires: Wire[] = [];
      for (const w of data.wires) {
        if (!w || typeof w.a !== 'string' || typeof w.b !== 'string') continue;
        if (!pinOf(parts, w.a) || !pinOf(parts, w.b)) continue;
        wires.push({ id: `w${nextId()}`, a: w.a, b: w.b, color: typeof w.color === 'string' ? w.color : WIRE.yellow });
      }
      const past = pushPast(s);
      const blocks = typeof data.blocks === 'string' ? data.blocks : null;
      const codeMode: CodeMode = blocks && data.codeMode === 'blok' ? 'blok' : 'teks';
      const key = codeKey(s);
      const blockSaves = { ...s.blockSaves };
      if (blocks) blockSaves[key] = { ws: blocks, mode: codeMode, gen: codeMode === 'blok' ? data.code : undefined };
      else delete blockSaves[key];
      if (!s.embed.active) saveJson(BLOCKS_KEY, blockSaves);
      set({
        parts,
        order,
        wires,
        code: data.code,
        blocks,
        codeMode,
        blockGen: codeMode === 'blok' ? data.code : null,
        blockSaves,
        past,
        future: [],
        running: false,
        stale: false,
        error: null,
        sel: null,
        pending: null,
        hover: null,
        flash: [],
      });
      persistBench(s, parts, order, wires);
      get().showToast('ok', 'Proyek berhasil dimuat.');
      return { ok: true };
    } catch {
      return { ok: false, error: 'Gagal membaca JSON proyek.' };
    }
  },

  setShortcutsOpen(shortcutsOpen) {
    set({ shortcutsOpen });
  },

  select(sel) {
    set({ sel, pending: sel ? null : get().pending });
  },
  setHover(key) {
    if (get().hover !== key) set({ hover: key });
  },
  setPending(key) {
    set({ pending: key });
  },
  setFlash(keys) {
    set({ flash: keys });
  },

  setCode(code) {
    const s = get();
    if (code === s.code) return;
    const codes = { ...s.codes, [codeKey(s)]: code };
    if (!s.embed.active) saveJson(CODES_KEY, codes);
    set({ code, codes, stale: s.running ? true : s.stale, error: null });
  },
  resetCode() {
    const s = get();
    if (s.embed.active && s.embed.readonly) return;
    const fresh = challengeById(s.challengeId)?.starterCode ?? getActiveMission(s).code;
    // Mode Blok: kembali ke blok awal misi (bila ada), selain itu ke mode teks
    const starter = s.challengeId ? undefined : getActiveMission(s).blocks;
    const blockSaves = { ...s.blockSaves };
    delete blockSaves[codeKey(s)];
    if (!s.embed.active) saveJson(BLOCKS_KEY, blockSaves);
    set({ code: fresh, error: null, stale: s.running, blockSaves, ...blockStateFor({}, '', starter) });
  },
  setBlocks(ws, gen) {
    const s = get();
    if (s.embed.active && s.embed.readonly) return;
    const blockSaves = { ...s.blockSaves, [codeKey(s)]: { ws, mode: s.codeMode, gen } };
    if (!s.embed.active) saveJson(BLOCKS_KEY, blockSaves);
    set({ blocks: ws, blockGen: gen, blockSaves });
    if (gen !== s.code) get().setCode(gen);
  },
  setCodeMode(codeMode) {
    const s = get();
    if (codeMode === s.codeMode) return;
    let blockSaves = s.blockSaves;
    if (s.blocks) {
      blockSaves = { ...s.blockSaves, [codeKey(s)]: { ws: s.blocks, mode: codeMode, gen: s.blockGen ?? undefined } };
      if (!s.embed.active) saveJson(BLOCKS_KEY, blockSaves);
    }
    set({ codeMode, blockSaves });
  },
  setError(error) {
    set({ error });
  },
  setRunning(running) {
    set({ running, stale: false });
  },

  pushLog(kind, text) {
    if (!text) return;
    const log = get().log.slice();
    const last = log[log.length - 1];
    if (kind === 'out' && last && last.kind === 'out') {
      log[log.length - 1] = { ...last, text: last.text + text };
    } else {
      log.push({ id: nextId(), kind, text });
    }
    // batasi ukuran total
    let total = 0;
    for (const l of log) total += l.text.length;
    while (total > MAX_LOG_CHARS && log.length > 1) {
      total -= log[0].text.length;
      log.shift();
    }
    if (total > MAX_LOG_CHARS && log.length === 1) {
      const l = log[0];
      const cut = l.text.indexOf('\n', l.text.length - MAX_LOG_CHARS);
      log[0] = { ...l, text: l.text.slice(cut >= 0 ? cut + 1 : l.text.length - MAX_LOG_CHARS) };
    }
    set({ log });
  },
  clearLog() {
    set({ log: [] });
  },

  showToast(kind, text) {
    set({ toast: { id: nextId(), kind, text } });
  },
  dismissToast() {
    set({ toast: null });
  },

  setTab(tab) {
    set({ tab });
  },
  toggleSound() {
    set({ sound: !get().sound });
  },
  setLight(light) {
    set({ light: Math.max(0, Math.min(1, light)) });
  },
  setView(view) {
    set({ view, frameNonce: get().frameNonce + 1, frameKeys: null });
  },
  reframe(keys = null) {
    set({ frameNonce: get().frameNonce + 1, frameKeys: keys });
  },
  setMissionsOpen(missionsOpen) {
    const { embed } = get();
    if (missionsOpen && embed.active && embed.hideMissions) return;
    set({ missionsOpen });
  },
}));

export const partKey = pinKey;

/** pelat sentuh: ketukan sesingkat apa pun tetap "disentuh" ±180 ms (seperti ketukan jari sungguhan) */
const touchDown = new Map<string, number>();
const touchTimers = new Map<string, ReturnType<typeof setTimeout>>();
export function setTouch(partId: string, on: boolean) {
  const prev = touchTimers.get(partId);
  if (prev) { clearTimeout(prev); touchTimers.delete(partId); }
  const s = useLab.getState();
  if (on) {
    touchDown.set(partId, Date.now());
    s.setProp(partId, 'touched', true);
    return;
  }
  const left = 180 - (Date.now() - (touchDown.get(partId) ?? 0));
  if (left <= 0) { s.setProp(partId, 'touched', false); return; }
  touchTimers.set(partId, setTimeout(() => {
    touchTimers.delete(partId);
    if (useLab.getState().parts[partId]) useLab.getState().setProp(partId, 'touched', false);
  }, left));
}

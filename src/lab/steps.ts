// Panduan pengkabelan misi: status tiap langkah, pin yang disarankan, pasang otomatis.
import gsap from 'gsap';
import { buildNets } from '../sim/circuit';
import { pinsByLabel, pinKey } from './catalog';
import { pinWorld } from './geometry';
import { type Mission } from './missions';
import { getActiveMission, pinOf, splitKey, useLab, type PartInst, type Wire } from './store';
import { clearAnimatedWires, markWireAnimated, prefersReducedMotion } from './wireAnim';

/** langkah mana saja yang sudah tersambung (lewat jalur kabel apa pun) */
export function stepStatus(mission: Mission, parts: Record<string, PartInst>, wires: Wire[]): boolean[] {
  if (!mission.wires.length) return [];
  const { netOf } = buildNets(Object.values(parts), wires);
  return mission.wires.map((w) => {
    const a = netOf.get(w.a);
    const b = netOf.get(w.b);
    return !!a && !!b && a === b;
  });
}

/** pilih pin nyata untuk ujung langkah (mis. GND → pin GND yang paling kosong & dekat) */
export function resolveEnd(
  key: string,
  otherKey: string,
  parts: Record<string, PartInst>,
  wires: Wire[],
): string {
  const [pid, pinId] = splitKey(key);
  const part = parts[pid];
  if (!part) return key;
  const cands = pinsByLabel(part.type, pinId);
  if (!cands.length) return key;
  if (cands.length === 1) return pinKey(pid, cands[0].id);
  const [oid, opin] = splitKey(otherKey);
  const other = parts[oid];
  const otherDef = other ? pinsByLabel(other.type, opin)[0] : undefined;
  const target = other && otherDef ? pinWorld(other, otherDef).p : null;
  let best = key;
  let bestScore = Infinity;
  for (const c of cands) {
    const k = pinKey(pid, c.id);
    const used = wires.filter((w) => w.a === k || w.b === k).length;
    const p = pinWorld(part, c).p;
    const dist = target ? Math.hypot(p[0] - target[0], p[2] - target[2]) : 0;
    const score = used * 400 + dist;
    if (score < bestScore) { bestScore = score; best = k; }
  }
  return best;
}

export function stepPins(mission: Mission, index: number, parts: Record<string, PartInst>, wires: Wire[]): [string, string] {
  const w = mission.wires[index];
  return [resolveEnd(w.a, w.b, parts, wires), resolveEnd(w.b, w.a, parts, wires)];
}

let autoCall: gsap.core.Tween | null = null;
let finishCall: gsap.core.Tween | null = null;

/** hentikan proses rangkai otomatis yang sedang berjalan */
export function cancelAutoWire() {
  if (autoCall) {
    autoCall.kill();
    autoCall = null;
  }
  if (finishCall) {
    finishCall.kill();
    finishCall = null;
  }
  if (useLab.getState().autoWiring) useLab.getState().setAutoWiring(false);
}

/** pasang semua kabel yang belum ada, satu per satu dengan animasi GSAP bertahap */
export function autoWire() {
  // Klik lagi saat sedang merangkai → hentikan bersih
  if (autoCall || finishCall || useLab.getState().autoWiring) {
    cancelAutoWire();
    return;
  }
  const initial = useLab.getState();
  const startMission = initial.missionId;
  const startCustom = initial.customMission;
  const m0 = getActiveMission(initial);
  const done0 = stepStatus(m0, initial.parts, initial.wires);
  if (done0.every(Boolean)) return;

  // Simpan 1 snapshot Undo untuk keseluruhan sesi rangkai otomatis
  initial.pushHistory();
  initial.setPending(null);
  initial.setAutoWiring(true);

  const reduced = prefersReducedMotion();
  const staggerSec = reduced ? 0.04 : 0.18;
  const tailSec = reduced ? 0.05 : 0.44;
  const tried = new Set<number>();
  let attempts = 0;

  const stopClean = () => {
    autoCall = null;
    finishCall = gsap.delayedCall(tailSec, () => {
      finishCall = null;
      if (useLab.getState().autoWiring) useLab.getState().setAutoWiring(false);
    });
  };

  const tick = () => {
    autoCall = null;
    const s = useLab.getState();
    if (!s.autoWiring || s.missionId !== startMission || s.customMission !== startCustom) {
      cancelAutoWire();
      return;
    }
    const m = getActiveMission(s);
    const done = stepStatus(m, s.parts, s.wires);
    // langkah yang pinnya tidak ada dilewati (bukan menghentikan seluruh proses);
    // langkah lain boleh dicoba ulang — pin rel breadboard bisa perlu titik lain
    if (++attempts > m.wires.length * 3) {
      stopClean();
      return;
    }
    let i = -1;
    let pins: [string, string] | null = null;
    for (let k = 0; k < done.length; k++) {
      if (done[k] || tried.has(k)) continue;
      const cand = stepPins(m, k, s.parts, s.wires);
      if (pinOf(s.parts, cand[0]) && pinOf(s.parts, cand[1])) {
        i = k;
        pins = cand;
        break;
      }
      tried.add(k);
    }
    if (i < 0 || !pins) {
      stopClean();
      return;
    }
    s.setPending(null);
    const id = s.addWire(pins[0], pins[1], { recordHistory: false });
    if (id) markWireAnimated(id, 'auto');
    autoCall = gsap.delayedCall(staggerSec, tick);
  };
  tick();
}

/** pasang semua kabel misi yang belum ada secara langsung (sinkron) */
export function autoWireInstant() {
  cancelAutoWire();
  clearAnimatedWires();
  let s = useLab.getState();
  const m = getActiveMission(s);
  // langkah dengan pin tak dikenal dilewati; langkah lain boleh dicoba ulang (pin rel breadboard
  // yang pertama dipilih bisa berada di potongan rel lain). Batas iterasi mencegah perulangan tanpa akhir.
  const bad = new Set<number>();
  for (let step = 0; step < m.wires.length * 3; step++) {
    s = useLab.getState();
    const done = stepStatus(m, s.parts, s.wires);
    const i = done.findIndex((d, k) => !d && !bad.has(k));
    if (i < 0) break;
    const [a, b] = stepPins(m, i, s.parts, s.wires);
    if (!pinOf(s.parts, a) || !pinOf(s.parts, b)) {
      bad.add(i);
      continue;
    }
    const before = s.wires.length;
    s.addWire(a, b);
    // kabel ini sudah ada (tidak menambah apa pun) → hindari mencoba pasangan yang sama terus
    if (useLab.getState().wires.length === before) bad.add(i);
  }
  useLab.getState().setPending(null);
}

const same = <T,>(a: T[], b: T[]) => a.length === b.length && a.every((v, i) => v === b[i]);

/** jaga stepsDone dan guide di store tetap sinkron dengan kabel di meja */
export function initGuide(): () => void {
  const compute = () => {
    const s = useLab.getState();
    const m = getActiveMission(s);
    const done = stepStatus(m, s.parts, s.wires);
    const i = done.indexOf(false);
    const guide: string[] = i >= 0 ? stepPins(m, i, s.parts, s.wires) : [];
    if (!same(done, s.stepsDone) || !same(guide, s.guide)) useLab.setState({ stepsDone: done, guide });
  };
  compute();
  return useLab.subscribe((s, p) => {
    if (s.missionId !== p.missionId || s.customMission !== p.customMission || (!s.autoWiring && p.autoWiring)) {
      cancelAutoWire();
    }
    if (s.wires !== p.wires || s.parts !== p.parts || s.missionId !== p.missionId || s.customMission !== p.customMission) compute();
  });
}

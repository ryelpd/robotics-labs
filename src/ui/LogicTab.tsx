// Tab Logika: penganalisis logika / osiloskop sederhana — sinyal tiap pin terhadap waktu.
import { useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent } from 'react';
import { partLabel } from '../lab/labels';
import { useLab } from '../lab/store';
import { pinName, type BoardKind } from '../sim/arduino';
import {
  K_ANALOG, K_DIG, K_GAP, K_IN, K_PWM, K_SERVO, K_TONE,
  fmtDur, fmtHz, fmtPct, isPeriodic, levelAt, measure, phaseOrigin,
  type Measure, type PinTrace,
} from '../sim/logic';
// hanya tipe: modul simulator diteruskan lewat props agar Vite tidak memecah chunk utama
import type { live as LiveState, sim as SimCtl } from '../sim/sim';
import { IcTrash } from './icons';
import './logic-tab.css';

/** lebar jendela waktu (µs) untuk 10 divisi */
const WINDOWS = [1e3, 2e3, 5e3, 1e4, 2e4, 5e4, 1e5, 2e5, 5e5, 1e6, 2e6, 5e6];
const COLORS = ['#2b9be0', '#ff7a1a', '#2fbf71', '#7457f0', '#0b9bb0', '#e69500', '#ef4b4b', '#3a4172'];
const KIND_LABEL: Record<number, string> = {
  [K_DIG]: 'Digital',
  [K_PWM]: 'PWM',
  [K_SERVO]: 'Servo',
  [K_TONE]: 'Nada',
  [K_ANALOG]: 'DAC',
  [K_IN]: 'Masukan',
  [K_GAP]: '—',
};
const GUTTER = 84;
const AXIS = 22;
const PAD_R = 10;
const ROW_MIN = 42;
const ROW_MAX = 66;
const INK = '#1d2350';
const INK_SOFT = 'rgba(29, 35, 80, 0.68)';
const PAPER = '#fffaf0';

/** pengaturan yang bertahan saat berpindah tab */
const prefs = { winIdx: 4, hidden: new Set<number>(), zoomed: false };

const num = (x: number, d: number) => x.toFixed(d).replace('.', ',');

function chanName(p: number, kind: BoardKind): string {
  if (kind === 'esp32') return pinName(p, 'esp32');
  return p >= 14 ? pinName(p) : `D${p}`;
}

/** komponen yang tersambung ke pin p, mis. "Servo SIG" */
function partsOnPin(sim: typeof SimCtl, p: number): string {
  const parts = useLab.getState().parts;
  const out = new Set<string>();
  for (const n of sim.circuit.nets) {
    if (!n.uno.includes(p)) continue;
    for (const np of n.pins) {
      if (np.type === 'uno' || np.type === 'esp32' || np.type === 'breadboard') continue;
      out.add(`${partLabel(parts[np.partId])} ${np.pin.label}`);
    }
  }
  return [...out].join(', ');
}

function fmtAbs(us: number, win: number): string {
  const d = win <= 2e3 ? 6 : win <= 2e4 ? 5 : win <= 2e5 ? 4 : 3;
  return `${num(us / 1e6, d)} s`;
}

/** level kotak periodik pada t (0/1) */
function phaseLevel(t: number, o: number, T: number, duty: number): number {
  let ph = (t - o) / T;
  ph -= Math.floor(ph);
  return ph < duty ? 1 : 0;
}

function hatch(g: CanvasRenderingContext2D, x0: number, x1: number, y0: number, y1: number) {
  if (x1 - x0 < 0.5) return;
  g.save();
  g.beginPath();
  g.rect(x0, y0, x1 - x0, y1 - y0);
  g.clip();
  g.fillStyle = 'rgba(29, 35, 80, 0.04)';
  g.fillRect(x0, y0, x1 - x0, y1 - y0);
  g.strokeStyle = 'rgba(29, 35, 80, 0.16)';
  g.lineWidth = 1;
  g.beginPath();
  for (let x = x0 - (y1 - y0) - ((x0 | 0) % 8); x < x1; x += 8) {
    g.moveTo(x, y1);
    g.lineTo(x + (y1 - y0), y0);
  }
  g.stroke();
  g.restore();
}

/** gambar satu kanal per kolom piksel (biaya ∝ lebar kanvas + jumlah tepi terlihat) */
function drawTrace(
  g: CanvasRenderingContext2D, tr: PinTrace, color: string,
  tA: number, tB: number, endT: number, plotL: number, pw: number, yHi: number, yLo: number,
) {
  const n = tr.n;
  if (!n) return;
  const pxPerUs = pw / (tB - tA);
  const dt = 1 / pxPerUs;
  const tEnd = Math.min(tB, endT);
  const cols = Math.ceil((tEnd - tA) * pxPerUs);
  const yOf = (v: number) => yLo - v * (yLo - yHi);
  const gaps: [number, number][] = [];
  const bands: { x0: number; x1: number; hz: number; duty: number }[] = [];
  let i = tr.find(tA);

  g.strokeStyle = color;
  g.lineWidth = 1.8;
  g.lineJoin = 'miter';
  g.beginPath();
  let pen = false;
  const addGap = (x: number) => {
    const last = gaps[gaps.length - 1];
    if (last && last[1] >= x) last[1] = x + 1;
    else gaps.push([x, x + 1]);
  };

  for (let c = 0; c < cols; c++) {
    const t0 = tA + c * dt;
    const t1 = Math.min(t0 + dt, tEnd);
    while (i + 1 < n && tr.time(i + 1) <= t0) i++;
    const x = plotL + c;
    let lo = Infinity;
    let hi = -Infinity;
    let ent = NaN;
    let ex = NaN;
    let gap = false;
    let dense: { hz: number; duty: number } | null = null;
    for (let j = Math.max(0, i); j < n; j++) {
      const s = tr.time(j);
      if (j > i && s >= t1) break;
      const e = j + 1 < n ? tr.time(j + 1) : Infinity;
      const a = Math.max(s, t0);
      const b = Math.min(e, t1);
      if (b < a) continue;
      const k = tr.kind(j);
      const v = tr.val(j);
      if (k === K_GAP) {
        gap = true;
        continue;
      }
      if (isPeriodic(k)) {
        const hz = tr.freq(j);
        const T = 1e6 / hz;
        if (T * pxPerUs < 3) {
          dense = { hz, duty: v };
          continue;
        }
        const o = phaseOrigin(k, s);
        const la = phaseLevel(a, o, T, v);
        const lb = phaseLevel(Math.max(a, b - 1e-6), o, T, v);
        const edge =
          Math.floor((b - o) / T) > Math.floor((a - o) / T) ||
          Math.floor((b - o - v * T) / T) > Math.floor((a - o - v * T) / T);
        if (edge || la !== lb) {
          lo = 0;
          hi = 1;
        } else {
          lo = Math.min(lo, la);
          hi = Math.max(hi, la);
        }
        if (Number.isNaN(ent)) ent = la;
        ex = lb;
      } else {
        lo = Math.min(lo, v);
        hi = Math.max(hi, v);
        if (Number.isNaN(ent)) ent = v;
        ex = v;
      }
    }
    if (gap) addGap(x);
    if (dense) {
      pen = false;
      const last = bands[bands.length - 1];
      if (last && last.x1 >= x && Math.abs(last.hz - dense.hz) < 1e-3 && Math.abs(last.duty - dense.duty) < 1e-4) last.x1 = x + 1;
      else bands.push({ x0: x, x1: x + 1, ...dense });
    }
    if (!Number.isFinite(lo)) {
      pen = false;
      continue;
    }
    if (!pen) {
      g.moveTo(x, yOf(ent));
      pen = true;
    } else g.lineTo(x, yOf(ent));
    if (hi > lo) {
      g.lineTo(x, yOf(lo));
      g.lineTo(x, yOf(hi));
      g.lineTo(x, yOf(ex));
    }
    g.lineTo(x + 1, yOf(ex));
  }
  g.stroke();

  for (const bd of bands) {
    const w = bd.x1 - bd.x0;
    g.globalAlpha = 0.18;
    g.fillStyle = color;
    g.fillRect(bd.x0, yHi, w, yLo - yHi);
    g.globalAlpha = 1;
    g.fillStyle = color;
    g.fillRect(bd.x0, yHi - 0.9, w, 1.8);
    g.fillRect(bd.x0, yLo - 0.9, w, 1.8);
    // tinggi rata-rata = duty
    g.globalAlpha = 0.5;
    g.fillRect(bd.x0, yOf(bd.duty) - 0.5, w, 1);
    g.globalAlpha = 1;
    if (w > 96) {
      const text = `${fmtHz(bd.hz)} · ${fmtPct(bd.duty)}`;
      g.font = '600 10px "JetBrains Mono", monospace';
      const tw = g.measureText(text).width;
      const cx = bd.x0 + w / 2;
      const cy = (yHi + yLo) / 2;
      g.fillStyle = 'rgba(255, 250, 240, 0.92)';
      g.fillRect(cx - tw / 2 - 4, cy - 7, tw + 8, 14);
      g.fillStyle = INK;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(text, cx, cy + 0.5);
      g.textAlign = 'left';
      g.textBaseline = 'alphabetic';
    }
  }
  const firstT = tr.first;
  if (firstT > tA) gaps.unshift([plotL, plotL + Math.min(pw, (firstT - tA) * pxPerUs)]);
  for (const [x0, x1] of gaps) hatch(g, x0, x1, yHi - 3, yLo + 3);
}

function ellipsize(g: CanvasRenderingContext2D, s: string, max: number): string {
  if (g.measureText(s).width <= max) return s;
  let t = s;
  while (t.length > 1 && g.measureText(t + '…').width > max) t = t.slice(0, -1);
  return t + '…';
}

interface View {
  tA: number;
  tB: number;
  win: number;
}

interface Row {
  p: number;
  m: Measure;
  at: number;
}

export interface LogicTabProps {
  sim: typeof SimCtl;
  live: typeof LiveState;
}

export default function LogicTab({ sim, live }: LogicTabProps) {
  const running = useLab((s) => s.running);
  const wires = useLab((s) => s.wires);
  const order = useLab((s) => s.order);
  const [winIdx, setWinIdxState] = useState(prefs.winIdx);
  const [paused, setPaused] = useState(false);
  /** geser (µs) ke belakang dari titik beku saat dijeda */
  const [pan, setPan] = useState(0);
  /** posisi kursor sebagai pecahan lebar plot (0..1), null = tanpa kursor */
  const [cursor, setCursor] = useState<number | null>(null);
  const [hidden, setHiddenState] = useState<Set<number>>(() => new Set(prefs.hidden));
  const [pins, setPins] = useState<number[]>(() => sim.logic.pins());
  const [rows, setRows] = useState<Row[]>([]);
  const [box, setBox] = useState({ w: 360, h: 260 });
  const wrapRef = useRef<HTMLDivElement>(null);
  const cvRef = useRef<HTMLCanvasElement>(null);
  const frozen = useRef(sim.logic.endT);
  const dirty = useRef(true);
  const kind = sim.rt.board.kind;

  const setWinIdx = (i: number) => {
    const v = Math.max(0, Math.min(WINDOWS.length - 1, i));
    prefs.winIdx = v;
    prefs.zoomed = true;
    setWinIdxState(v);
  };
  const setHidden = (s: Set<number>) => {
    prefs.hidden = s;
    setHiddenState(s);
  };

  // perekaman hanya saat tab terbuka & tidak dijeda
  useEffect(() => {
    const rec = sim.logic;
    if (paused) {
      rec.setEnabled(false);
      frozen.current = rec.endT;
    } else {
      rec.setEnabled(true, live.running ? Math.max(live.clock, rec.endT) : rec.endT);
      setPan(0);
    }
  }, [paused]);
  useEffect(() => () => sim.logic.setEnabled(false), []);
  // simulasi dimulai ulang: rekaman baru, lanjutkan otomatis
  useEffect(() => {
    if (running) setPaused(false);
  }, [running]);

  useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap) return;
    const sync = () => {
      const w = Math.max(200, Math.round(wrap.clientWidth));
      const h = Math.max(120, Math.round(wrap.clientHeight));
      setBox((prev) => (prev.w === w && prev.h === h ? prev : { w, h }));
    };
    sync();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(sync);
    ro.observe(wrap);
    return () => ro.disconnect();
  }, []);

  const chans = useMemo(() => pins.filter((p) => !hidden.has(p)), [pins, hidden]);
  // label ikut berubah bila kabel/komponen berubah
  const labels = useMemo(() => new Map(pins.map((p) => [p, partsOnPin(sim, p)])), [pins, wires, order]);
  const colorOf = (p: number) => COLORS[Math.max(0, pins.indexOf(p)) % COLORS.length];

  const rowH = chans.length ? Math.max(ROW_MIN, Math.min(ROW_MAX, (box.h - AXIS) / chans.length)) : ROW_MAX;
  const cvH = Math.max(box.h, Math.ceil(AXIS + chans.length * rowH));
  const win = WINDOWS[winIdx];

  const viewNow = (): View => {
    const end = paused ? frozen.current - pan : sim.logic.endT;
    const tB = Math.max(end, win);
    return { tA: tB - win, tB, win };
  };

  // state terbaru untuk loop animasi
  const st = useRef({ viewNow, chans, rowH, cvH, box, cursor, colorOf, labels, kind });
  st.current = { viewNow, chans, rowH, cvH, box, cursor, colorOf, labels, kind };
  useEffect(() => {
    dirty.current = true;
  });

  useEffect(() => {
    let raf = 0;
    let lastVer = -1;
    let lastPins = '';
    let lastMeas = 0;
    const loop = () => {
      raf = requestAnimationFrame(loop);
      const rec = sim.logic;
      const ver = rec.version;
      if (ver !== lastVer) {
        const key = rec.pins().join(',');
        if (key !== lastPins) {
          const ps = key ? key.split(',').map(Number) : [];
          if (!lastPins && ps.length && !prefs.zoomed) {
            // zoom awal: sinyal cepat (PWM/servo/nada) → 2 ms/div, kedip lambat → 200 ms/div
            const fast = ps.some((p) => {
              const tr = rec.traces[p];
              return !!tr && tr.n > 0 && isPeriodic(tr.kind(tr.n - 1));
            });
            prefs.winIdx = fast ? 4 : 10;
            setWinIdxState(prefs.winIdx);
          }
          lastPins = key;
          setPins(ps);
        }
      }
      if (ver === lastVer && !dirty.current) return;
      const now = performance.now();
      const view = st.current.viewNow();
      draw(view);
      if (dirty.current || now - lastMeas > 250) {
        lastMeas = now;
        updateRows(view);
      }
      lastVer = ver;
      dirty.current = false;
    };

    const draw = (view: View) => {
      const cv = cvRef.current;
      const g = cv?.getContext('2d');
      if (!cv || !g) return;
      const { chans, rowH, cvH, box, cursor, colorOf, labels, kind } = st.current;
      const W = box.w;
      const H = cvH;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) {
        cv.width = Math.round(W * dpr);
        cv.height = Math.round(H * dpr);
      }
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.fillStyle = PAPER;
      g.fillRect(0, 0, W, H);
      const plotL = GUTTER;
      const plotR = W - PAD_R;
      const pw = Math.max(10, Math.floor(plotR - plotL));
      const { tA, tB } = view;
      const rowsBottom = AXIS + chans.length * rowH;

      // kisi 10 divisi
      g.lineWidth = 1;
      for (let d = 0; d <= 10; d++) {
        const x = Math.round(plotL + (d * pw) / 10) + 0.5;
        g.strokeStyle = d === 0 || d === 10 ? 'rgba(29, 35, 80, 0.22)' : 'rgba(29, 35, 80, 0.08)';
        g.beginPath();
        g.moveTo(x, AXIS - 4);
        g.lineTo(x, Math.max(rowsBottom, H));
        g.stroke();
      }
      g.fillStyle = 'rgba(245, 238, 221, 0.9)';
      g.fillRect(0, 0, W, AXIS - 4);
      g.strokeStyle = INK;
      g.beginPath();
      g.moveTo(0, AXIS - 3.5);
      g.lineTo(W, AXIS - 3.5);
      g.stroke();
      g.font = '600 10px "JetBrains Mono", monospace';
      g.fillStyle = INK_SOFT;
      g.textBaseline = 'middle';
      g.fillText('waktu', 8, (AXIS - 4) / 2 + 0.5);
      g.fillText(fmtAbs(tA, view.win), plotL + 3, (AXIS - 4) / 2 + 0.5);
      g.textAlign = 'right';
      g.fillText(fmtAbs(tB, view.win), plotR - 2, (AXIS - 4) / 2 + 0.5);
      g.textAlign = 'left';
      g.textBaseline = 'alphabetic';

      const endT = sim.logic.endT;
      chans.forEach((p, ci) => {
        const top = AXIS + ci * rowH;
        if (ci % 2 === 1) {
          g.fillStyle = 'rgba(29, 35, 80, 0.025)';
          g.fillRect(0, top, W, rowH);
        }
        g.strokeStyle = 'rgba(29, 35, 80, 0.12)';
        g.beginPath();
        g.moveTo(0, top + rowH - 0.5);
        g.lineTo(W, top + rowH - 0.5);
        g.stroke();
        const color = colorOf(p);
        g.fillStyle = color;
        g.fillRect(0, top + 6, 3, rowH - 12);
        g.fillStyle = INK;
        g.font = '700 11.5px "JetBrains Mono", monospace';
        g.fillText(chanName(p, kind), 9, top + 17);
        const lab = labels.get(p);
        if (lab) {
          g.font = '500 9.5px "Lexend Variable", "Lexend", sans-serif';
          g.fillStyle = INK_SOFT;
          g.fillText(ellipsize(g, lab, GUTTER - 14), 9, top + 31);
        }
        const tr = sim.logic.traces[p];
        if (tr) drawTrace(g, tr, color, tA, tB, endT, plotL, pw, top + 9, top + rowH - 9);
      });

      if (cursor !== null && chans.length) {
        const x = Math.round(plotL + cursor * pw) + 0.5;
        g.strokeStyle = '#ff7a1a';
        g.lineWidth = 1.5;
        g.setLineDash([4, 3]);
        g.beginPath();
        g.moveTo(x, AXIS - 4);
        g.lineTo(x, rowsBottom);
        g.stroke();
        g.setLineDash([]);
        const text = fmtAbs(tA + cursor * (tB - tA), view.win);
        g.font = '700 10px "JetBrains Mono", monospace';
        const tw = g.measureText(text).width + 10;
        const bx = Math.min(Math.max(plotL, x - tw / 2), plotR - tw);
        g.fillStyle = '#ff7a1a';
        g.fillRect(bx, 1, tw, AXIS - 6);
        g.fillStyle = '#fff';
        g.textBaseline = 'middle';
        g.fillText(text, bx + 5, (AXIS - 4) / 2 + 0.5);
        g.textBaseline = 'alphabetic';
      }
    };

    const updateRows = (view: View) => {
      const { chans, cursor } = st.current;
      const tc = cursor === null ? NaN : view.tA + cursor * (view.tB - view.tA);
      const out: Row[] = [];
      for (const p of chans) {
        const tr = sim.logic.traces[p];
        if (!tr) continue;
        const tEnd = Math.min(view.tB, sim.logic.endT);
        out.push({ p, m: measure(tr, view.tA, tEnd), at: Number.isNaN(tc) ? NaN : levelAt(tr, Math.min(tc, tEnd)) });
      }
      setRows(out);
    };

    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, []);

  // zoom dengan roda tetikus (listener non-pasif agar halaman tidak ikut bergulir)
  useEffect(() => {
    const cv = cvRef.current;
    if (!cv) return;
    const onWheel = (e: WheelEvent) => {
      if (Math.abs(e.deltaY) < 1) return;
      e.preventDefault();
      setWinIdx(prefs.winIdx + (e.deltaY > 0 ? 1 : -1));
    };
    cv.addEventListener('wheel', onWheel, { passive: false });
    return () => cv.removeEventListener('wheel', onWheel);
  }, []);

  const pauseAt = () => {
    if (!paused) {
      frozen.current = sim.logic.endT;
      setPaused(true);
    }
  };
  const panBy = (frac: number) => {
    pauseAt();
    const maxPan = Math.max(0, (paused ? frozen.current : sim.logic.endT) - win);
    setPan((v) => Math.max(0, Math.min(maxPan, v + frac * win)));
  };

  const cursorFromEvent = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const pw = Math.max(10, Math.floor(box.w - PAD_R - GUTTER));
    const f = (e.clientX - r.left - GUTTER) / pw;
    setCursor(Math.max(0, Math.min(1, f)));
  };

  const onKey = (e: ReactKeyboardEvent<HTMLCanvasElement>) => {
    const step = e.shiftKey ? 0.1 : 0.01;
    let handled = true;
    switch (e.key) {
      case 'ArrowLeft':
        setCursor((c) => Math.max(0, (c ?? 0.5) - step));
        break;
      case 'ArrowRight':
        setCursor((c) => Math.min(1, (c ?? 0.5) + step));
        break;
      case '+':
      case '=':
        setWinIdx(prefs.winIdx - 1);
        break;
      case '-':
      case '_':
        setWinIdx(prefs.winIdx + 1);
        break;
      case ' ':
      case 'p':
      case 'P':
        setPaused((v) => !v);
        break;
      case 'PageUp':
        panBy(0.5);
        break;
      case 'PageDown':
        panBy(-0.5);
        break;
      case 'End':
        setPan(0);
        break;
      case 'Escape':
        if (cursor === null) handled = false;
        setCursor(null);
        break;
      default:
        handled = false;
    }
    if (handled) {
      e.preventDefault();
      e.stopPropagation();
    }
  };

  const perDiv = fmtDur(win / 10);
  const status = !running ? (pins.length ? 'berhenti' : 'siaga') : paused ? 'dijeda' : 'merekam';
  const logicV = sim.rt.board.logicV;
  const fmtAt = (r: Row) => {
    if (Number.isNaN(r.at)) return '—';
    const frac = r.m.kind === K_ANALOG || (r.at > 0 && r.at < 1);
    return frac ? `${num(r.at * logicV, 2)} V` : r.at >= 0.5 ? 'HIGH' : 'LOW';
  };

  return (
    <div className="logic-tab">
      <div className="strip">
        <span className="file">Penganalisis Logika</span>
        <span className={`strip-note la-status ${running && !paused ? 'is-rec' : ''}`}>{status}</span>
        <div className="code-actions">
          <button
            className="link"
            onClick={() => {
              sim.logic.clear();
              frozen.current = 0;
              setPan(0);
            }}
            title="Hapus seluruh rekaman sinyal"
          >
            <IcTrash size={13} /> Bersihkan
          </button>
        </div>
      </div>

      <div className="la-bar" role="toolbar" aria-label="Kendali penganalisis logika">
        <div className="la-group">
          <button className="la-btn" onClick={() => setWinIdx(prefs.winIdx + 1)} disabled={winIdx >= WINDOWS.length - 1} aria-label="Perkecil: tampilkan rentang waktu lebih panjang" title="Perkecil (−)">−</button>
          <span className="la-div" aria-live="polite" title="Lebar satu kotak kisi">{perDiv}/div</span>
          <button className="la-btn" onClick={() => setWinIdx(prefs.winIdx - 1)} disabled={winIdx <= 0} aria-label="Perbesar: tampilkan rentang waktu lebih pendek" title="Perbesar (+)">+</button>
        </div>
        <div className="la-group">
          <button className="la-btn" onClick={() => panBy(0.5)} aria-label="Geser ke waktu sebelumnya" title="Geser mundur (PgUp)">‹</button>
          <button className="la-btn" onClick={() => panBy(-0.5)} disabled={!paused || pan <= 0} aria-label="Geser ke waktu sesudahnya" title="Geser maju (PgDn)">›</button>
        </div>
        <button
          className={`la-btn la-pause ${paused ? 'on' : ''}`}
          onClick={() => setPaused((v) => !v)}
          aria-pressed={paused}
          aria-label={paused ? 'Lanjutkan perekaman' : 'Jeda perekaman (bekukan tampilan)'}
          title="Jeda / lanjut (Spasi)"
        >
          {paused ? '▶ Lanjut' : '❚❚ Jeda'}
        </button>
      </div>

      {pins.length > 0 && (
        <div className="la-chips" role="group" aria-label="Pilih kanal yang ditampilkan">
          {pins.map((p) => {
            const on = !hidden.has(p);
            const lab = labels.get(p);
            return (
              <button
                key={p}
                className={`la-chip ${on ? 'on' : ''}`}
                style={{ '--la-c': colorOf(p) } as CSSProperties}
                aria-pressed={on}
                title={lab ? `${chanName(p, kind)} → ${lab}` : chanName(p, kind)}
                onClick={() => {
                  const next = new Set(hidden);
                  if (on) next.add(p);
                  else next.delete(p);
                  setHidden(next);
                }}
              >
                <i aria-hidden />
                {chanName(p, kind)}
              </button>
            );
          })}
        </div>
      )}

      <div className="la-wrap" ref={wrapRef}>
        <canvas
          ref={cvRef}
          style={{ height: cvH }}
          tabIndex={0}
          role="img"
          aria-label={`Grafik sinyal ${chans.length} kanal, ${perDiv} per kotak. Panah kiri/kanan memindah kursor, plus/minus mengubah zoom, Spasi menjeda, PageUp/PageDown menggeser waktu.`}
          onKeyDown={onKey}
          onPointerDown={(e) => {
            if (e.button !== 0) return;
            e.currentTarget.setPointerCapture(e.pointerId);
            cursorFromEvent(e);
          }}
          onPointerMove={(e) => {
            if (e.currentTarget.hasPointerCapture(e.pointerId)) cursorFromEvent(e);
          }}
        />
        {chans.length === 0 && (
          <div className="la-empty">
            {pins.length
              ? 'Semua kanal disembunyikan — pilih kanal di atas.'
              : running
                ? 'Menunggu sinyal… pin yang dipakai sketsa muncul di sini.'
                : 'Jalankan simulasi: sinyal tiap pin (digitalWrite, analogWrite, Servo, tone) tampil di sini seperti pada penganalisis logika sungguhan.'}
          </div>
        )}
      </div>

      {rows.length > 0 && (
        <div className="la-meas scroll">
          <table>
            <caption className="la-sr">Pengukuran sinyal dalam jendela waktu yang tampil</caption>
            <thead>
              <tr>
                <th scope="col">Kanal</th>
                <th scope="col">Frekuensi</th>
                <th scope="col">Duty</th>
                <th scope="col">Lebar pulsa</th>
                <th scope="col">{cursor === null ? 'Kursor' : 'Di kursor'}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.p}>
                  <th scope="row">
                    <span className="la-name">
                      <i style={{ background: colorOf(r.p) }} aria-hidden />
                      {chanName(r.p, kind)}
                    </span>
                    <small>{KIND_LABEL[r.m.kind] ?? '—'}{labels.get(r.p) ? ` · ${labels.get(r.p)}` : ''}</small>
                  </th>
                  <td>
                    {r.m.freq !== null ? fmtHz(r.m.freq) : '—'}
                    {r.m.period !== null && <small>T {fmtDur(r.m.period)}</small>}
                  </td>
                  <td>{r.m.duty !== null ? fmtPct(r.m.duty) : '—'}</td>
                  <td>{r.m.width !== null ? fmtDur(r.m.width) : '—'}</td>
                  <td>{fmtAt(r)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="la-keys">
            Klik grafik untuk kursor · <kbd>←</kbd><kbd>→</kbd> geser kursor · <kbd>+</kbd><kbd>−</kbd> zoom · <kbd>Spasi</kbd> jeda · <kbd>PgUp</kbd><kbd>PgDn</kbd> geser waktu
          </p>
        </div>
      )}
    </div>
  );
}

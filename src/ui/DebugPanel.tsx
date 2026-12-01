// Panel debugger di bawah editor kode: tombol Lanjut/Langkah/Jeda + tempat berhenti + variabel.
// Dimuat bersama chunk CodeEditor (tidak menambah bundel utama).
import { useRef, useState, useSyncExternalStore } from 'react';
import { useLab } from '../lab/store';
import { sim } from '../sim/sim';
import { debugView, type DebugVar, type DebugView } from '../sim/debug-view';
import './debug-panel.css';

const S = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;
const Ico = ({ d, fill }: { d: string; fill?: boolean }) => (
  <svg viewBox="0 0 16 16" width={14} height={14} aria-hidden {...S} fill={fill ? 'currentColor' : 'none'}>
    <path d={d} />
  </svg>
);
const IC = {
  resume: 'M4.5 3v10l8-5z',
  step: 'M8 2.5v8M4.5 7.5 8 11l3.5-3.5M4 13.5h8',
  over: 'M3 9.5a5 5 0 0 1 9.4-2.4M12.8 3.6v3.6H9.2M8 13.5h.01',
  out: 'M8 11.5v-8M4.5 6.5 8 3l3.5 3.5M4 13.5h8',
  pause: 'M5.5 3.5v9M10.5 3.5v9',
};

const REASON: Record<string, string> = {
  breakpoint: 'titik henti',
  step: 'langkah',
  pause: 'dijeda',
};

function useDebugVersion(): number {
  return useSyncExternalStore(
    (fn) => sim.debug.subscribe(fn),
    () => sim.debug.version,
  );
}

function VarList({ title, list, prev, empty }: { title: string; list: DebugVar[]; prev: Map<string, string> | null; empty?: string }) {
  if (!list.length && !empty) return null;
  return (
    <div className="dbg-group">
      {title && <div className="dbg-group-h">{title}</div>}
      {list.length ? (
        <div className="dbg-grid" role="table" aria-label={title}>
          {list.map((v) => {
            const key = title + ':' + v.name;
            const changed = prev !== null && prev.has(key) && prev.get(key) !== v.value;
            return (
              <div className={`dbg-row${changed ? ' is-changed' : ''}`} role="row" key={v.name}>
                <span className="dbg-name" role="cell" title={v.name}>{v.name}</span>
                <span className="dbg-type" role="cell">{v.type}</span>
                <span className="dbg-val" role="cell" title={v.full ?? v.value}>{v.value}</span>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="dbg-empty">{empty}</div>
      )}
    </div>
  );
}

export function DebugPanel({
  bpCount,
  docLine,
  onReveal,
  onClear,
}: {
  bpCount: number;
  /** baris program → baris di editor (kode bisa sudah diubah sejak diunggah) */
  docLine: (line: number) => number | null;
  onReveal: (line: number) => void;
  onClear: () => void;
}) {
  useDebugVersion();
  const running = useLab((s) => s.running);
  const [showConst, setShowConst] = useState(false);
  const d = sim.debug;
  const paused = running && d.paused;
  const view: DebugView | null = paused ? debugView(d) : null;

  // sorot nilai yang berubah sejak berhenti sebelumnya
  const prevRef = useRef<{ key: unknown; vals: Map<string, string> | null; run: number }>({ key: null, vals: null, run: -1 });
  const prevVals = useRef<Map<string, string> | null>(null);
  if (view && prevRef.current.key !== d.stop) {
    const vals = new Map<string, string>();
    for (const v of view.locals) vals.set('Lokal:' + v.name, v.value);
    for (const v of view.globals) vals.set('Global:' + v.name, v.value);
    prevVals.current = prevRef.current.run === d.runId ? prevRef.current.vals : null;
    prevRef.current = { key: d.stop, vals, run: d.runId };
  }

  const line = view ? docLine(view.line) : null;
  let status: string;
  if (!running) status = bpCount ? `${bpCount} titik henti — tekan Jalankan untuk mulai` : 'Klik nomor baris untuk memasang titik henti';
  else if (paused) status = `Berhenti (${REASON[view?.reason ?? 'pause']})`;
  else if (d.isActive) status = bpCount ? `Berjalan · ${bpCount} titik henti aktif` : 'Berjalan · melangkah…';
  else status = 'Berjalan';

  return (
    <section className={`dbg${paused ? ' is-paused' : ''}`} aria-label="Debugger">
      <div className="dbg-bar">
        <span className={`dbg-state${paused ? ' is-paused' : running ? ' is-run' : ''}`} role="status" aria-live="polite">
          {status}
        </span>
        <div className="dbg-btns">
          <button className="dbg-btn is-go" disabled={!paused} onClick={() => d.resume()} title="Lanjut sampai titik henti berikutnya (F8)">
            <Ico d={IC.resume} fill />
            <span>Lanjut</span>
          </button>
          <button className="dbg-btn" disabled={!paused} onClick={() => d.step()} title="Langkah: ke pernyataan berikutnya, masuk ke fungsi (F11)">
            <Ico d={IC.step} />
            <span>Langkah</span>
          </button>
          <button className="dbg-btn" disabled={!paused} onClick={() => d.stepOver()} title="Langkah lewati: jalankan panggilan fungsi sekaligus (F10)">
            <Ico d={IC.over} />
            <span>Langkah lewati</span>
          </button>
          <button className="dbg-btn dbg-opt" disabled={!paused} onClick={() => d.stepOut()} title="Langkah keluar: jalankan sampai fungsi ini selesai (Shift+F11)">
            <Ico d={IC.out} />
            <span>Keluar</span>
          </button>
          <button className="dbg-btn" disabled={!running || paused} onClick={() => d.pause()} title="Jeda papan sekarang juga">
            <Ico d={IC.pause} />
            <span>Jeda</span>
          </button>
        </div>
        {bpCount > 0 && (
          <button className="dbg-clear" onClick={onClear} title="Hapus semua titik henti">
            Hapus titik henti
          </button>
        )}
      </div>
      {view && (
        <>
          <button className="dbg-where" onClick={() => line && onReveal(line)} title="Tampilkan baris ini di editor">
            <b>{line ? `Baris ${line}` : 'Baris (dihapus)'}</b>
            <span>{view.fn ? `${view.fn}()` : 'variabel global'}</span>
            <span>tugas {view.task}</span>
            {view.isr && <em className="dbg-isr">di dalam ISR</em>}
            <span className="dbg-clock">t = {(view.clockUs / 1000).toFixed(3)} ms</span>
          </button>
          <div className="dbg-vars">
            <VarList title="Lokal" list={view.locals} prev={prevVals.current} empty={view.fn ? 'Tidak ada variabel lokal di baris ini' : undefined} />
            <VarList title="Global" list={view.globals} prev={prevVals.current} empty="Tidak ada variabel global" />
            {view.consts.length > 0 && (
              <div className="dbg-group">
                <button className="dbg-group-h dbg-toggle" onClick={() => setShowConst((x) => !x)} aria-expanded={showConst}>
                  {showConst ? '▾' : '▸'} Konstanta ({view.consts.length})
                </button>
                {showConst && <VarList title="" list={view.consts} prev={null} />}
              </div>
            )}
          </div>
        </>
      )}
    </section>
  );
}

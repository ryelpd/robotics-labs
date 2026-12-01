// Tab "Data" (Lab Data): rekam angka dari Serial + waktu simulasi, tabel, grafik X–Y, kolom turunan,
// regresi linear, statistik, dan ekspor CSV. Dimuat terpisah (lazy) agar chunk utama tetap ramping.
import { useEffect, useMemo, useRef, useState } from 'react';
import { useLab } from '../lab/store';
import { DERIVED_OPS, DataLog, MAX_ROWS, T_COL, derivedName, fmtNum, linreg, stats, tapSerial, type DerivedOp, type Fit } from '../lab/datalog';
// hanya tipe: modul simulator diteruskan lewat props agar Vite tidak memecah chunk utama
import type { sim as SimCtl } from '../sim/sim';
import { IcTrash } from './icons';
import './data-tab.css';

/** perekam hidup di luar komponen: tetap merekam saat tab lain dibuka */
const rec = { log: new DataLog(), on: false, tapped: false };
/** pilihan yang bertahan saat berpindah tab */
const prefs = { x: T_COL, y: '', fit: true, view: 'grafik' as 'grafik' | 'tabel' | 'statistik', src: '', op: 'sq' as DerivedOp, k: '100' };

const INK = '#1d2350';
const INK_SOFT = 'rgba(29, 35, 80, 0.62)';
const PAPER = '#fffaf0';
const DOT = '#2b9be0';
const FIT = '#ff7a1a';

/** angka tampilan Indonesia (koma desimal) */
const id = (x: number, sig = 4) => fmtNum(x, sig).replace('.', ',');
const colLabel = (c: string) => (c === T_COL ? 't (s)' : c);

function niceTicks(lo: number, hi: number, n = 5): number[] {
  const span = hi - lo;
  if (!(span > 0)) return [lo];
  const raw = span / n;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => span / s <= n) ?? 10 * mag;
  const out: number[] = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi + step * 1e-9; v += step) out.push(+v.toPrecision(12));
  return out;
}

function Chart({ xs, ys, fit, xName, yName }: { xs: number[]; ys: number[]; fit: Fit | null; xName: string; yName: string }) {
  const wrap = useRef<HTMLDivElement>(null);
  const cv = useRef<HTMLCanvasElement>(null);
  const [box, setBox] = useState({ w: 340, h: 230 });
  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const sync = () => {
      const w = Math.max(200, Math.round(el.clientWidth));
      const h = Math.max(170, Math.round(el.clientHeight));
      setBox((p) => (p.w === w && p.h === h ? p : { w, h }));
    };
    sync();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(sync);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const c = cv.current;
    const g = c?.getContext('2d');
    if (!c || !g) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const { w: W, h: H } = box;
    c.width = Math.round(W * dpr);
    c.height = Math.round(H * dpr);
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.fillStyle = PAPER;
    g.fillRect(0, 0, W, H);
    const pts: [number, number][] = [];
    for (let i = 0; i < Math.min(xs.length, ys.length); i++) if (Number.isFinite(xs[i]) && Number.isFinite(ys[i])) pts.push([xs[i], ys[i]]);
    const L = 52;
    const R = 12;
    const T = 12;
    const B = 36;
    if (!pts.length) {
      g.fillStyle = INK_SOFT;
      g.font = '600 12px Lexend, sans-serif';
      g.textAlign = 'center';
      g.fillText('Belum ada pasangan data untuk kolom ini', W / 2, H / 2);
      return;
    }
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const [x, y] of pts) {
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
    const pad = (a: number, b: number): [number, number] => (b - a < 1e-12 ? [a - 1, b + 1] : [a - (b - a) * 0.06, b + (b - a) * 0.06]);
    [x0, x1] = pad(x0, x1);
    [y0, y1] = pad(y0, y1);
    const px = (x: number) => L + ((x - x0) / (x1 - x0)) * (W - L - R);
    const py = (y: number) => T + (1 - (y - y0) / (y1 - y0)) * (H - T - B);
    g.font = '500 10.5px "JetBrains Mono", monospace';
    g.lineWidth = 1;
    g.strokeStyle = 'rgba(29, 35, 80, 0.1)';
    g.fillStyle = INK_SOFT;
    g.textAlign = 'center';
    for (const v of niceTicks(x0, x1, Math.max(3, Math.floor(W / 70)))) {
      const X = Math.round(px(v)) + 0.5;
      g.beginPath(); g.moveTo(X, T); g.lineTo(X, H - B); g.stroke();
      g.fillText(id(v, 3), X, H - B + 14);
    }
    g.textAlign = 'right';
    for (const v of niceTicks(y0, y1, Math.max(3, Math.floor(H / 45)))) {
      const Y = Math.round(py(v)) + 0.5;
      g.beginPath(); g.moveTo(L, Y); g.lineTo(W - R, Y); g.stroke();
      g.fillText(id(v, 3), L - 5, Y + 3.5);
    }
    g.strokeStyle = INK;
    g.lineWidth = 1.5;
    g.strokeRect(L + 0.5, T + 0.5, W - L - R - 1, H - T - B - 1);
    g.fillStyle = INK;
    g.font = '700 11px Lexend, sans-serif';
    g.textAlign = 'center';
    g.fillText(colLabel(xName), L + (W - L - R) / 2, H - 6);
    g.save();
    g.translate(12, T + (H - T - B) / 2);
    g.rotate(-Math.PI / 2);
    g.fillText(colLabel(yName), 0, 0);
    g.restore();
    g.save();
    g.beginPath();
    g.rect(L, T, W - L - R, H - T - B);
    g.clip();
    if (fit) {
      g.strokeStyle = FIT;
      g.lineWidth = 2.2;
      g.beginPath();
      g.moveTo(px(x0), py(fit.slope * x0 + fit.intercept));
      g.lineTo(px(x1), py(fit.slope * x1 + fit.intercept));
      g.stroke();
    }
    const r = pts.length > 400 ? 1.8 : 3;
    g.fillStyle = DOT;
    g.strokeStyle = INK;
    g.lineWidth = 1;
    for (const [x, y] of pts) {
      g.beginPath();
      g.arc(px(x), py(y), r, 0, Math.PI * 2);
      g.fill();
      if (r > 2) g.stroke();
    }
    g.restore();
  }, [xs, ys, fit, box, xName, yName]);

  return (
    <div className="dl-chart" ref={wrap}>
      <canvas ref={cv} style={{ width: box.w, height: box.h }} role="img" aria-label={`Grafik ${colLabel(yName)} terhadap ${colLabel(xName)}`} />
    </div>
  );
}

function download(name: string, text: string) {
  const blob = new Blob([text], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // cadangan: textarea + execCommand (peramban lama / izin papan klip ditolak)
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      return ok;
    } catch {
      return false;
    }
  }
}

export default function DataTab({ sim }: { sim: typeof SimCtl }) {
  const running = useLab((s) => s.running);
  const missionId = useLab((s) => s.missionId);
  const [, bump] = useState(0);
  const refresh = () => bump((n) => n + 1);
  const log = rec.log;

  useEffect(() => {
    if (!rec.tapped) {
      rec.tapped = true;
      // judul kolom yang sudah tercetak sebelum tab ini dibuka
      rec.log.watchHeader(sim.snapshot().serial);
      tapSerial(sim.rt, (s, t) => {
        if (rec.on) rec.log.feed(s, t);
        else rec.log.watchHeader(s);
      });
    }
    // perbarui tampilan paling cepat 4× per detik (perekaman sendiri tidak menyentuh React)
    let seen = -1;
    const t = setInterval(() => {
      if (rec.log.version !== seen) {
        seen = rec.log.version;
        bump((n) => n + 1);
      }
    }, 250);
    return () => clearInterval(t);
  }, [sim]);

  const cols = log.allColumns();
  const dataCols = cols.filter((c) => c !== T_COL);
  if (!cols.includes(prefs.x)) prefs.x = T_COL;
  if (!cols.includes(prefs.y) || prefs.y === prefs.x) prefs.y = dataCols.find((c) => c !== prefs.x) ?? T_COL;
  if (!cols.includes(prefs.src)) prefs.src = dataCols[0] ?? T_COL;

  const version = log.version;
  const xs = useMemo(() => log.column(prefs.x), [version, prefs.x]); // eslint-disable-line react-hooks/exhaustive-deps
  const ys = useMemo(() => log.column(prefs.y), [version, prefs.y]); // eslint-disable-line react-hooks/exhaustive-deps
  const fit = useMemo(() => (prefs.fit ? linreg(xs, ys) : null), [xs, ys, prefs.fit]); // eslint-disable-line react-hooks/exhaustive-deps

  const toast = (kind: 'ok' | 'warn', msg: string) => useLab.getState().showToast(kind, msg);
  const fileName = () => `data-${missionId || 'lab'}-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')}.csv`;
  const n = log.rows.length;

  return (
    <div className="data-tab">
      <div className="strip">
        <span className="file">Lab Data</span>
        <span className={`strip-note dl-status ${rec.on && running ? 'is-rec' : ''}`}>
          {rec.on ? (running ? 'merekam' : 'siap merekam') : n ? 'dijeda' : 'siaga'} · {n} baris
        </span>
      </div>
      <div className="dl-bar">
        <button
          className={`dl-btn dl-rec ${rec.on ? 'on' : ''}`}
          aria-pressed={rec.on}
          onClick={() => { rec.on = !rec.on; refresh(); }}
          title={rec.on ? 'Jeda perekaman' : 'Rekam angka dari Serial (dengan waktu simulasi)'}
        >
          {rec.on ? 'Jeda' : 'Rekam'}
        </button>
        <button
          className="dl-btn"
          onClick={() => { if (n) log.clear(); else log.reset(); refresh(); }}
          disabled={!n && !log.cols.length && !log.derived.length}
          title={n ? 'Hapus semua baris (judul kolom & kolom turunan tetap)' : 'Lupakan judul kolom & kolom turunan'}
        >
          <IcTrash size={13} /> Hapus
        </button>
        <span className="dl-sp" />
        <button className="dl-btn" disabled={!n} onClick={() => { download(fileName(), log.toCSV()); toast('ok', 'Berkas CSV diunduh.'); }} title="Unduh data sebagai CSV (bisa dibuka di spreadsheet)">
          Unduh CSV
        </button>
        <button
          className="dl-btn"
          disabled={!n}
          onClick={async () => {
            if (await copyText(log.toCSV())) toast('ok', 'CSV disalin — tempel di spreadsheet.');
            else toast('warn', 'Gagal menyalin; pakai Unduh CSV.');
          }}
          title="Salin CSV ke papan klip"
        >
          Salin
        </button>
      </div>
      {log.full && <div className="dl-note warn">Penyangga penuh ({MAX_ROWS} baris) — rekaman berhenti. Unduh lalu hapus untuk merekam lagi.</div>}

      {!n ? (
        <div className="dl-empty">
          <b>Belum ada data.</b> Tekan <b>Rekam</b>, lalu jalankan sketsa yang mencetak angka ke Serial, misalnya
          <code>Serial.println("t,s,v");</code> sebagai judul kolom, lalu baris <code>0.12,3.4,28.1</code> — atau pasangan
          <code>suhu: 30.2</code>. Setiap baris otomatis diberi waktu simulasi <code>t (s)</code>.
        </div>
      ) : (
        <div className="dl-body scroll">
          <div className="dl-views" role="tablist" aria-label="Tampilan data">
            {(['grafik', 'tabel', 'statistik'] as const).map((v) => (
              <button key={v} role="tab" aria-selected={prefs.view === v} className={prefs.view === v ? 'on' : ''} onClick={() => { prefs.view = v; refresh(); }}>
                {v === 'grafik' ? 'Grafik X–Y' : v === 'tabel' ? 'Tabel' : 'Statistik'}
              </button>
            ))}
          </div>

          {prefs.view === 'grafik' && (
            <>
              <div className="dl-axes">
                <label>
                  <span>X</span>
                  <select value={prefs.x} onChange={(e) => { prefs.x = e.target.value; refresh(); }}>
                    {cols.map((c) => <option key={c} value={c}>{colLabel(c)}</option>)}
                  </select>
                </label>
                <label>
                  <span>Y</span>
                  <select value={prefs.y} onChange={(e) => { prefs.y = e.target.value; refresh(); }}>
                    {cols.map((c) => <option key={c} value={c}>{colLabel(c)}</option>)}
                  </select>
                </label>
                <label className="dl-check">
                  <input type="checkbox" checked={prefs.fit} onChange={(e) => { prefs.fit = e.target.checked; refresh(); }} />
                  <span>Regresi linear</span>
                </label>
              </div>
              <Chart xs={xs} ys={ys} fit={fit} xName={prefs.x} yName={prefs.y} />
              {prefs.fit && (
                <div className="dl-fit" aria-live="polite">
                  {fit ? (
                    <>
                      <div className="dl-eq">
                        <i>{colLabel(prefs.y)}</i> = <b>{id(fit.slope, 5)}</b> · <i>{colLabel(prefs.x)}</i> {fit.intercept < 0 ? '−' : '+'} <b>{id(Math.abs(fit.intercept), 5)}</b>
                      </div>
                      <dl>
                        <div><dt>gradien (a)</dt><dd>{id(fit.slope, 5)}</dd></div>
                        <div><dt>titik potong (b)</dt><dd>{id(fit.intercept, 5)}</dd></div>
                        <div><dt>R²</dt><dd>{fit.r2.toFixed(4).replace('.', ',')}</dd></div>
                        <div><dt>n</dt><dd>{fit.n}</dd></div>
                      </dl>
                      <p className="dl-hint">R² mendekati 1 berarti titik-titik hampir segaris. Bila melengkung, coba kolom turunan (x², √x, 1/x, 1/x², ln x).</p>
                    </>
                  ) : (
                    <span className="dl-hint">Butuh minimal 2 pasangan data dengan nilai X berbeda.</span>
                  )}
                </div>
              )}
            </>
          )}

          {prefs.view === 'tabel' && (
            <div className="dl-table-wrap scroll">
              <table className="dl-table">
                <thead>
                  <tr>
                    <th>#</th>
                    {cols.map((c) => <th key={c}>{colLabel(c)}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {(() => {
                    const all = cols.map((c) => log.column(c));
                    const from = Math.max(0, n - 200);
                    const rows: React.ReactNode[] = [];
                    for (let r = from; r < n; r++) {
                      rows.push(
                        <tr key={r}>
                          <td>{r + 1}</td>
                          {all.map((col, i) => <td key={i}>{id(col[r], 5)}</td>)}
                        </tr>,
                      );
                    }
                    return rows;
                  })()}
                </tbody>
              </table>
              {n > 200 && <div className="dl-hint">Menampilkan 200 baris terakhir dari {n}. Semua baris ikut di CSV.</div>}
            </div>
          )}

          {prefs.view === 'statistik' && (
            <div className="dl-table-wrap scroll">
              <table className="dl-table dl-stats">
                <thead>
                  <tr>
                    <th>kolom</th><th>n</th><th>rata-rata</th><th>median</th><th>simp. baku</th><th>min</th><th>maks</th><th title="di luar Q1 − 1,5·IQR … Q3 + 1,5·IQR">pencilan</th>
                  </tr>
                </thead>
                <tbody>
                  {cols.map((c) => {
                    const s = stats(log.column(c));
                    return (
                      <tr key={c}>
                        <th>{colLabel(c)}</th>
                        <td>{s.n}</td>
                        <td>{id(s.mean, 5)}</td>
                        <td>{id(s.median, 5)}</td>
                        <td>{id(s.sd, 3)}</td>
                        <td>{id(s.min, 5)}</td>
                        <td>{id(s.max, 5)}</td>
                        <td className={s.outliers ? 'dl-out' : ''}>{s.outliers}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              <p className="dl-hint">Simpangan baku memakai pembagi n − 1 (sampel). Pencilan: di luar Q1 − 1,5·IQR sampai Q3 + 1,5·IQR. Median tidak terpengaruh pencilan, rata-rata terpengaruh.</p>
            </div>
          )}

          <section className="dl-derive" aria-label="Kolom turunan">
            <h4>Kolom turunan</h4>
            <div className="dl-derive-row">
              <select aria-label="Operasi" value={prefs.op} onChange={(e) => { prefs.op = e.target.value as DerivedOp; refresh(); }}>
                {DERIVED_OPS.map((o) => <option key={o.op} value={o.op}>{o.label}</option>)}
              </select>
              {prefs.op === 'scale' && (
                <input
                  aria-label="Faktor k"
                  className="dl-k"
                  inputMode="decimal"
                  value={prefs.k}
                  onChange={(e) => { prefs.k = e.target.value; refresh(); }}
                  title="Faktor pengali k, mis. 100 untuk m → cm"
                />
              )}
              <span>dari</span>
              <select aria-label="Kolom sumber" value={prefs.src} onChange={(e) => { prefs.src = e.target.value; refresh(); }}>
                {cols.map((c) => <option key={c} value={c}>{colLabel(c)}</option>)}
              </select>
              <button
                className="dl-btn"
                onClick={() => {
                  const k = Number(prefs.k.replace(',', '.'));
                  if (prefs.op === 'scale' && !Number.isFinite(k)) return toast('warn', 'Faktor k harus angka.');
                  const name = log.addDerived({ src: prefs.src, op: prefs.op, k: prefs.op === 'scale' ? k : undefined });
                  prefs.y = name;
                  refresh();
                }}
              >
                Tambah
              </button>
            </div>
            {log.derived.length > 0 && (
              <div className="dl-chips">
                {log.derived.map((d) => {
                  const name = derivedName(d);
                  return (
                    <span key={name} className="dl-chip">
                      {name}
                      <button aria-label={`Hapus kolom ${name}`} onClick={() => { log.removeDerived(name); refresh(); }}>×</button>
                    </span>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}

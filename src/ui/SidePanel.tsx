// Panel kanan: Langkah (panduan misi), Kode (editor), Serial (monitor), Plotter, Logika (penganalisis logika).
import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { endLabel } from '../lab/labels';
import { autoWire, stepPins } from '../lab/steps';
import { getActiveMission, useLab, type Tab } from '../lab/store';
import { live, sim } from '../sim/sim';
import { IcCheck, IcEye, IcPlay, IcRotate, IcSend, IcTrash, IcWand } from './icons';
import { ChallengePanel } from './ChallengePanel';
import { worldForMission } from '../sim/worlds';
import { GuruSteps } from './guru/GuruSteps';
import { BlockArea, BlockModeBar } from './BlockMode';

// CodeMirror dimuat terpisah (hanya dibutuhkan di meja kerja).
const CodeEditor = lazy(() => import('./CodeEditor').then((m) => ({ default: m.CodeEditor })));
// Penganalisis logika dimuat saat tabnya dibuka pertama kali.
const LogicTab = lazy(() => import('./LogicTab'));
// Lab Data (rekam, grafik X–Y, regresi, statistik) dimuat saat tabnya dibuka pertama kali.
const DataTab = lazy(() => import('./DataTab'));

const LEVEL_CLASS: Record<string, string> = { Pemula: 'lv-1', Menengah: 'lv-2', Lanjut: 'lv-3', Bebas: 'lv-0' };

let flashTimer: ReturnType<typeof setTimeout> | null = null;
function showStep(i: number) {
  const s = useLab.getState();
  const m = getActiveMission(s);
  const pins = stepPins(m, i, s.parts, s.wires);
  s.setFlash(pins);
  s.reframe(pins);
  if (flashTimer) clearTimeout(flashTimer);
  flashTimer = setTimeout(() => useLab.getState().setFlash([]), 3200);
}

function StepsTab() {
  const missionId = useLab((s) => s.missionId);
  const customMission = useLab((s) => s.customMission);
  const parts = useLab((s) => s.parts);
  const done = useLab((s) => s.stepsDone);
  const autoWiring = useLab((s) => s.autoWiring);
  const running = useLab((s) => s.running);
  const stepsListRef = useRef<HTMLOListElement>(null);
  const inChallenge = useLab((s) => !!s.challengeId);
  const isRobot = useLab((s) => s.order.filter((id) => s.parts[id]?.type === 'motor').length >= 2);
  const carOn = useLab((s) => s.car.on);
  const worldDef = useLab((s) =>
    worldForMission(s.missionId, s.order.map((id) => s.parts[id]).filter(Boolean).map((p) => ({ id: p.id, type: p.type, props: p.props }))),
  );
  const worldOn = useLab((s) => s.worldMode.on);
  useEffect(() => () => {
    if (flashTimer) {
      clearTimeout(flashTimer);
      flashTimer = null;
    }
  }, []);
  const m = getActiveMission({ missionId, customMission });
  const total = m.wires.length;
  const nDone = done.filter(Boolean).length;
  const current = done.indexOf(false);
  const allDone = total > 0 && nDone === total;

  useEffect(() => {
    if (!autoWiring || !stepsListRef.current) return;
    const el = stepsListRef.current.querySelector('li.cur');
    el?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [autoWiring, current]);

  return (
    <div className="steps scroll">
      {inChallenge ? (
        <ChallengePanel />
      ) : (
        <>
          <div className="meta">
            <span className={`lv ${LEVEL_CLASS[m.level]}`}>{m.level}</span>
            {m.minutes > 0 && <span>{m.minutes} menit</span>}
            <span>Misi {m.no}</span>
          </div>
          <h2>{m.tagline}</h2>
          <p className="intro">{m.intro}</p>
        </>
      )}

      {total > 0 && (
        <>
          <div className="sec-head">
            <span>Rangkaian</span>
            <span className="sec-count">{nDone}/{total}</span>
            <span className="bar"><i style={{ width: `${(nDone / total) * 100}%` }} /></span>
            <button
              className={`link ${autoWiring ? 'is-running' : ''}`}
              onClick={autoWire}
              disabled={allDone && !autoWiring}
              title={autoWiring ? 'Hentikan rangkai otomatis' : 'Pasang semua kabel yang tersisa'}
            >
              <IcWand size={13} /> {autoWiring ? 'berhenti' : 'otomatis'}
            </button>
          </div>
          <ol className="wire-steps" ref={stepsListRef}>
            {m.wires.map((w, i) => {
              const a = endLabel(parts, w.a);
              const b = endLabel(parts, w.b);
              const ok = !!done[i];
              const cur = i === current;
              return (
                <li key={i} className={ok ? 'ok' : cur ? 'cur' : ''}>
                  <span className="step-no">{ok ? <IcCheck size={13} /> : String(i + 1).padStart(2, '0')}</span>
                  <div className="step-body">
                    <div className="step-line">
                      <span>{a.part}</span>
                      <code>{a.pin}</code>
                      <span className="arrow">→</span>
                      <span>{b.part}</span>
                      <code>{b.pin}</code>
                    </div>
                    {(cur || ok) && <p>{w.note}</p>}
                    {cur && (
                      <button className="link" onClick={() => showStep(i)}>
                        <IcEye size={13} /> Tunjukkan pinnya
                      </button>
                    )}
                  </div>
                </li>
              );
            })}
          </ol>
          {allDone && (
            <div className="ready">
              <div>
                <b>Rangkaian lengkap.</b>
                <span>
                  {inChallenge
                    ? 'Tulis kodemu di tab Kode, coba dengan Jalankan, lalu tekan Periksa jawaban.'
                    : running
                      ? m.runHint
                      : 'Unggah sketsa dan nyalakan daya.'}
                </span>
              </div>
              {!running && (
                <button className="btn btn-run" onClick={() => sim.start()}>
                  <IcPlay size={14} />
                  <span>Jalankan</span>
                </button>
              )}
            </div>
          )}
          {allDone && worldDef && !worldOn && !inChallenge && (
            <div className="ready car-ready">
              <div>
                <b>Uji di dunia nyata!</b>
                <span>{worldDef.desc}</span>
              </div>
              <button className="btn btn-run" onClick={() => useLab.getState().enterWorld(worldDef.id)}>
                <span>Mode Dunia</span>
              </button>
            </div>
          )}
          {allDone && isRobot && !carOn && (
            <div className="ready car-ready">
              <div>
                <b>Robot siap jalan!</b>
                <span>Jadikan rakitanmu mobil sungguhan di lapangan 3D — dikendalikan kode atau disetir manual.</span>
              </div>
              <button className="btn btn-run" onClick={() => useLab.getState().enterCar()}>
                <span>Jadikan Mobil</span>
              </button>
            </div>
          )}
        </>
      )}

      {!inChallenge && m.tryIt.length > 0 && (
        <>
          <div className="sec-head"><span>{total > 0 ? 'Coba ini' : 'Cara pakai'}</span></div>
          <ul className="bullets try">
            {m.tryIt.map((t, i) => <li key={i}>{t}</li>)}
          </ul>
        </>
      )}
      {!inChallenge && m.learn.length > 0 && (
        <>
          <div className="sec-head"><span>Yang kamu pelajari</span></div>
          <ul className="bullets learn">
            {m.learn.map((t, i) => <li key={i}>{t}</li>)}
          </ul>
        </>
      )}
      {!inChallenge && !customMission && <GuruSteps missionId={m.id} />}
    </div>
  );
}

function downloadText(filename: string, text: string, mime = 'text/plain;charset=utf-8') {
  const blob = new Blob([text], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function CodeTab() {
  const error = useLab((s) => s.error);
  const stale = useLab((s) => s.stale);
  const running = useLab((s) => s.running);
  const missionId = useLab((s) => s.missionId);
  const readonly = useLab((s) => s.embed.active && s.embed.readonly);
  const fileRef = useRef<HTMLInputElement>(null);
  // Mode Blok
  const codeMode = useLab((s) => s.codeMode);
  const [showCpp, setShowCpp] = useState(true);
  const [blocksFull, setBlocksFull] = useState(false);

  const copyCode = async () => {
    try {
      await navigator.clipboard.writeText(useLab.getState().code);
      useLab.getState().showToast('ok', 'Kode sketsa disalin ke clipboard.');
    } catch {
      useLab.getState().showToast('warn', 'Gagal menyalin kode ke clipboard.');
    }
  };

  return (
    <div className="code-tab">
      <div className="strip">
        <span className="file">sketsa.ino</span>
        <span className="strip-note">
          {running && stale ? 'kode berubah — unggah ulang' : readonly ? 'Arduino C++ · hanya-baca' : codeMode === 'blok' ? 'dari blok' : 'Arduino C++'}
        </span>
        <div className="code-actions">
          <button className="link" onClick={copyCode} title="Salin seluruh kode">Salin</button>
          <button className="link" onClick={() => downloadText(`${missionId}.ino`, useLab.getState().code)} title="Unduh file .ino">.ino</button>
          <button
            className="link"
            onClick={() => downloadText(`${missionId}.devio.json`, useLab.getState().exportProject(), 'application/json')}
            title="Ekspor rangkaian & kode (.json)"
          >
            Ekspor
          </button>
          {!readonly && (
            <>
              <button className="link" onClick={() => fileRef.current?.click()} title="Impor file proyek (.json)">Impor</button>
              <input
                ref={fileRef}
                type="file"
                accept=".json,application/json"
                style={{ display: 'none' }}
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  e.target.value = '';
                  if (!f) return;
                  f.text().then((raw) => {
                    const res = useLab.getState().importProject(raw);
                    if (!res.ok) useLab.getState().showToast('err', res.error);
                  });
                }}
              />
              {codeMode === 'teks' && (
                <button className="link" onClick={() => useLab.getState().resetCode()} title="Kembalikan sketsa awal misi ini">
                  <IcRotate size={13} /> Reset
                </button>
              )}
            </>
          )}
        </div>
      </div>
      <BlockModeBar showCode={showCpp} onToggleCode={() => setShowCpp((v) => !v)} onExpand={() => setBlocksFull(true)} />
      {codeMode === 'blok' && <BlockArea expanded={blocksFull} onCollapse={() => setBlocksFull(false)} />}
      <div className={codeMode === 'blok' ? `dvb-codepane is-blok${showCpp || blocksFull ? '' : ' is-hidden'}${blocksFull ? ' is-solo' : ''}` : 'dvb-codepane'}>
        <Suspense fallback={<div className="editor-loading">Memuat editor…</div>}>
          <CodeEditor />
        </Suspense>
      </div>
      {error && (
        <div className="errbox" role="alert">
          <b>Baris {error.line}</b>
          <span>{error.msg}</span>
        </div>
      )}
    </div>
  );
}

function SerialTab() {
  const log = useLab((s) => s.log);
  const running = useLab((s) => s.running);
  const [text, setText] = useState('');
  const box = useRef<HTMLDivElement>(null);
  const stick = useRef(true);

  useEffect(() => {
    const el = box.current;
    if (el && stick.current) el.scrollTop = el.scrollHeight;
  }, [log]);

  const send = () => {
    if (!running || !text) return;
    sim.send(text + '\n');
    setText('');
  };

  const copyLog = async () => {
    const out = useLab.getState().log.map((l) => l.text).join('');
    try {
      await navigator.clipboard.writeText(out);
      useLab.getState().showToast('ok', 'Log Serial disalin.');
    } catch {
      useLab.getState().showToast('warn', 'Gagal menyalin log.');
    }
  };

  return (
    <div className="serial-tab">
      <div className="strip">
        <span className="file">Serial Monitor</span>
        <span className="strip-note">{running ? `${sim.rt.baud || '—'} baud` : 'tidak tersambung'}</span>
        <div className="code-actions">
          <button className="link" onClick={copyLog} title="Salin seluruh log Serial">Salin</button>
          <button className="link" onClick={() => useLab.getState().clearLog()}>
            <IcTrash size={13} /> Bersihkan
          </button>
        </div>
      </div>
      <div
        className="term scroll"
        ref={box}
        onScroll={(e) => {
          const el = e.currentTarget;
          stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 28;
        }}
      >
        {log.length === 0 && (
          <div className="term-empty">
            Keluaran <code>Serial.print()</code> muncul di sini saat simulasi berjalan.
          </div>
        )}
        {log.map((l) => (
          <pre key={l.id} className={`ln ln-${l.kind}`}>{l.text}</pre>
        ))}
      </div>
      <form
        className="term-in"
        onSubmit={(e) => {
          e.preventDefault();
          send();
        }}
      >
        <span className="prompt">»</span>
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={running ? 'Kirim ke Arduino…' : 'Jalankan simulasi untuk mengirim data'}
          disabled={!running}
          spellCheck={false}
        />
        <button className="btn btn-icon" type="submit" disabled={!running || !text} title="Kirim">
          <IcSend size={14} />
        </button>
      </form>
    </div>
  );
}

const PLOT_COLORS = ['#2b9be0', '#ff7a1a', '#2fbf71', '#7457f0'];
const NUM_RE = /-?\d+(?:\.\d+)?/g;

function parsePlotLines(log: { kind: string; text: string }[]): number[][] {
  const joined = log.filter((l) => l.kind === 'out').map((l) => l.text).join('');
  if (!joined) return [];
  const lines = joined.split(/\r?\n/).filter((l) => l.trim().length > 0).slice(-80);
  const rows: number[][] = [];
  for (const ln of lines) {
    const m = ln.match(NUM_RE);
    if (!m || m.length === 0) continue;
    const nums = m.slice(0, 4).map(Number).filter((n) => Number.isFinite(n));
    if (nums.length) rows.push(nums);
  }
  return rows;
}

function PlotterTab() {
  const log = useLab((s) => s.log);
  const running = useLab((s) => s.running);
  const wrapRef = useRef<HTMLDivElement>(null);
  const cvRef = useRef<HTMLCanvasElement>(null);
  const [box, setBox] = useState({ w: 360, h: 240 });
  const rows = parsePlotLines(log);
  const latest = rows[rows.length - 1] ?? [];
  const channels = Math.max(1, ...rows.map((r) => r.length));

  useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap) return;
    const sync = () => {
      const w = Math.max(120, Math.round(wrap.clientWidth));
      const h = Math.max(120, Math.round(wrap.clientHeight));
      setBox((prev) => (prev.w === w && prev.h === h ? prev : { w, h }));
    };
    sync();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(sync);
    ro.observe(wrap);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const cv = cvRef.current;
    if (!cv) return;
    const g = cv.getContext('2d');
    if (!g) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const W = box.w;
    const H = box.h;
    if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) {
      cv.width = Math.round(W * dpr);
      cv.height = Math.round(H * dpr);
    }
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, W, H);
    g.fillStyle = '#fffaf0';
    g.fillRect(0, 0, W, H);

    g.strokeStyle = 'rgba(29, 35, 80, 0.08)';
    g.lineWidth = 1;
    for (let x = 0; x < W; x += 28) {
      g.beginPath(); g.moveTo(x + 0.5, 0); g.lineTo(x + 0.5, H); g.stroke();
    }
    for (let y = 0; y < H; y += 28) {
      g.beginPath(); g.moveTo(0, y + 0.5); g.lineTo(W, y + 0.5); g.stroke();
    }

    if (rows.length < 2) return;
    let lo = Infinity;
    let hi = -Infinity;
    for (const r of rows) {
      for (const v of r) {
        if (v < lo) lo = v;
        if (v > hi) hi = v;
      }
    }
    if (!Number.isFinite(lo) || !Number.isFinite(hi)) return;
    if (hi - lo < 1e-6) {
      lo -= 1;
      hi += 1;
    } else {
      const pad = (hi - lo) * 0.1;
      lo -= pad;
      hi += pad;
    }

    const padX = 12;
    const padY = 20;
    const gw = W - padX * 2;
    const gh = H - padY * 2;
    if (lo < 0 && hi > 0) {
      const zy = padY + (1 - (0 - lo) / (hi - lo)) * gh;
      g.strokeStyle = 'rgba(29, 35, 80, 0.18)';
      g.setLineDash([4, 4]);
      g.beginPath();
      g.moveTo(padX, zy);
      g.lineTo(W - padX, zy);
      g.stroke();
      g.setLineDash([]);
    }

    g.lineJoin = 'round';
    g.lineCap = 'round';
    for (let ch = 0; ch < channels; ch++) {
      g.strokeStyle = PLOT_COLORS[ch % PLOT_COLORS.length];
      g.lineWidth = 2.2;
      g.beginPath();
      let started = false;
      for (let i = 0; i < rows.length; i++) {
        const v = rows[i][ch];
        if (v === undefined) continue;
        const x = padX + (i / (rows.length - 1)) * gw;
        const y = padY + (1 - (v - lo) / (hi - lo)) * gh;
        if (!started) { g.moveTo(x, y); started = true; }
        else g.lineTo(x, y);
      }
      g.stroke();
    }
    g.fillStyle = 'rgba(29, 35, 80, 0.72)';
    g.font = '600 11px "JetBrains Mono", monospace';
    g.fillText(hi.toFixed(1), 8, 14);
    g.fillText(lo.toFixed(1), 8, H - 6);
  }, [rows, channels, box]);

  return (
    <div className="plotter-tab">
      <div className="strip">
        <span className="file">Serial Plotter</span>
        <span className="strip-note">{running ? `${rows.length} sampel` : 'siaga'}</span>
        <button className="link" onClick={() => useLab.getState().clearLog()}>
          <IcTrash size={13} /> Bersihkan
        </button>
      </div>
      <div className="plotter-wrap" ref={wrapRef}>
        <canvas ref={cvRef} />
        {rows.length < 2 && (
          <div className="plotter-empty">
            Angka dari <code>Serial.println()</code> akan diplot otomatis di sini saat simulasi berjalan.
          </div>
        )}
      </div>
      {latest.length > 0 && (
        <div className="plotter-legend">
          {latest.map((v, i) => (
            <span key={i} className="plot-ch">
              <i style={{ background: PLOT_COLORS[i % PLOT_COLORS.length] }} />
              Ch{i + 1}: <b>{v}</b>
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

const TABS: { id: Tab; label: string }[] = [
  { id: 'steps', label: 'Langkah' },
  { id: 'code', label: 'Kode' },
  { id: 'serial', label: 'Serial' },
  { id: 'plotter', label: 'Plotter' },
  { id: 'logic', label: 'Logika' },
  { id: 'data', label: 'Data' },
];

export function SidePanel() {
  const tab = useLab((s) => s.tab);
  const hasErr = useLab((s) => !!s.error);
  const hasOut = useLab((s) => s.running && s.log.some((l) => l.kind === 'out'));
  const left = useLab((s) => s.stepsDone.filter((d) => !d).length);
  const totalSteps = useLab((s) => s.stepsDone.length);
  const min = useLab((s) => s.panelMin);
  const wide = !min && tab === 'code';
  return (
    <aside className={`panel ${min ? 'is-min' : ''} ${wide ? 'is-wide' : ''}`}>
      {min && (
        <button className="min-pill" onClick={() => useLab.getState().togglePanel()} title="Tampilkan panel kanan" aria-label="Tampilkan panel kanan">
          <span aria-hidden>‹</span>
          <span>{TABS.find((t) => t.id === tab)?.label ?? 'Panel'}</span>
          {left > 0 && <em className="pill">{left}</em>}
          {totalSteps > 0 && left === 0 && <em className="pill done" aria-label="Semua langkah selesai">✓</em>}
          {hasErr && <em className="dot err" />}
        </button>
      )}
      <nav className="tabs" role="tablist" style={{ display: min ? 'none' : undefined }}>
        {TABS.map((t, i) => (
          <button
            key={t.id}
            role="tab"
            aria-selected={tab === t.id}
            className={tab === t.id ? 'on' : ''}
            onClick={() => useLab.getState().setTab(t.id)}
          >
            <span className="idx">{String(i + 2).padStart(2, '0')}</span>
            {t.label}
            {t.id === 'steps' && left > 0 && <em className="pill">{left}</em>}
            {t.id === 'steps' && totalSteps > 0 && left === 0 && <em className="pill done" aria-label="Semua langkah selesai">✓</em>}
            {t.id === 'code' && hasErr && <em className="dot err" />}
            {t.id === 'serial' && hasOut && tab !== 'serial' && <em className="dot live" />}
          </button>
        ))}
        <button className="x min-btn" onClick={() => useLab.getState().togglePanel()} title="Sembunyikan panel kanan" aria-label="Sembunyikan panel kanan">
          ›
        </button>
      </nav>
      <div className="panel-body" style={{ display: min ? 'none' : undefined }}>
        {tab === 'steps' && <StepsTab />}
        <div className="keep" style={{ display: tab === 'code' ? 'flex' : 'none' }}>
          <CodeTab />
        </div>
        {tab === 'serial' && <SerialTab />}
        {tab === 'plotter' && <PlotterTab />}
        {tab === 'logic' && (
          <Suspense fallback={<div className="editor-loading">Memuat penganalisis logika…</div>}>
            <LogicTab sim={sim} live={live} />
          </Suspense>
        )}
        {tab === 'data' && (
          <Suspense fallback={<div className="editor-loading">Memuat Lab Data…</div>}>
            <DataTab sim={sim} />
          </Suspense>
        )}
      </div>
    </aside>
  );
}

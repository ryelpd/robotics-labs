// Panel kanan: Langkah (panduan misi), Kode (editor), Serial (monitor).
import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { endLabel } from '../lab/labels';
import { autoWire, stepPins } from '../lab/steps';
import { getActiveMission, useLab, type Tab } from '../lab/store';
import { sim } from '../sim/sim';
import { IcCheck, IcEye, IcPlay, IcRotate, IcSend, IcTrash, IcWand } from './icons';
import { ChallengePanel } from './ChallengePanel';
import { worldForMission } from '../sim/worlds';

// CodeMirror dimuat terpisah (hanya dibutuhkan di meja kerja).
const CodeEditor = lazy(() => import('./CodeEditor').then((m) => ({ default: m.CodeEditor })));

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
  const running = useLab((s) => s.running);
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
            <button className="link" onClick={autoWire} disabled={allDone} title="Pasang semua kabel yang tersisa">
              <IcWand size={13} /> otomatis
            </button>
          </div>
          <ol className="wire-steps">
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
    </div>
  );
}

function CodeTab() {
  const error = useLab((s) => s.error);
  const stale = useLab((s) => s.stale);
  const running = useLab((s) => s.running);
  const readonly = useLab((s) => s.embed.active && s.embed.readonly);
  return (
    <div className="code-tab">
      <div className="strip">
        <span className="file">sketsa.ino</span>
        <span className="strip-note">
          {running && stale ? 'kode berubah — unggah ulang' : readonly ? 'Arduino C++ · hanya-baca' : 'Arduino C++'}
        </span>
        {!readonly && (
          <button className="link" onClick={() => useLab.getState().resetCode()} title="Kembalikan sketsa awal misi ini">
            <IcRotate size={13} /> Atur ulang
          </button>
        )}
      </div>
      <Suspense fallback={<div className="editor-loading">Memuat editor…</div>}>
        <CodeEditor />
      </Suspense>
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

  return (
    <div className="serial-tab">
      <div className="strip">
        <span className="file">Serial Monitor</span>
        <span className="strip-note">{running ? `${sim.rt.baud || '—'} baud` : 'tidak tersambung'}</span>
        <button className="link" onClick={() => useLab.getState().clearLog()}>
          <IcTrash size={13} /> Bersihkan
        </button>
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

const TABS: { id: Tab; label: string }[] = [
  { id: 'steps', label: 'Langkah' },
  { id: 'code', label: 'Kode' },
  { id: 'serial', label: 'Serial' },
];

export function SidePanel() {
  const tab = useLab((s) => s.tab);
  const hasErr = useLab((s) => !!s.error);
  const hasOut = useLab((s) => s.running && s.log.some((l) => l.kind === 'out'));
  const left = useLab((s) => s.stepsDone.filter((d) => !d).length);
  const min = useLab((s) => s.panelMin);
  return (
    <aside className={`panel ${min ? 'is-min' : ''}`}>
      {min && (
        <button className="min-pill" onClick={() => useLab.getState().togglePanel()} title="Tampilkan panel kanan" aria-label="Tampilkan panel kanan">
          <span aria-hidden>‹</span>
          <span>{TABS.find((t) => t.id === tab)?.label ?? 'Panel'}</span>
          {left > 0 && <em className="pill">{left}</em>}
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
      </div>
    </aside>
  );
}

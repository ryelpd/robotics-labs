import { useEffect, useRef, useState } from 'react';
import { fmtClock } from '../lab/labels';
import { autoWire } from '../lab/steps';
import { challengeById, getActiveMission, useLab } from '../lab/store';
import { live, sim } from '../sim/sim';
import {
  IcChip, IcCube, IcCut, IcFrame, IcList, IcMoon, IcMute, IcPlay, IcRotate, IcSound, IcStop, IcSun, IcTop, IcWand,
} from './icons';

function SimClock() {
  const [txt, setTxt] = useState('00:00.0');
  const running = useLab((s) => s.running);
  useEffect(() => {
    if (!running) {
      setTxt('00:00.0');
      return;
    }
    setTxt(fmtClock(live.clock));
    const t = setInterval(() => setTxt(fmtClock(live.clock)), 100);
    return () => clearInterval(t);
  }, [running]);
  return (
    <div className={`readout ${running ? 'is-on' : ''}`} title="Waktu simulasi">
      <span className="led" />
      <span className="readout-label">{running ? 'BERJALAN' : 'SIAGA'}</span>
      <span className="readout-time">T+{running ? txt : '00:00.0'}</span>
    </div>
  );
}

export function TopBar() {
  const missionId = useLab((s) => s.missionId);
  const customMission = useLab((s) => s.customMission);
  const embedActive = useLab((s) => s.embed.active);
  const hideMissions = useLab((s) => s.embed.hideMissions);
  const running = useLab((s) => s.running);
  const stale = useLab((s) => s.stale);
  const view = useLab((s) => s.view);
  const sound = useLab((s) => s.sound);
  const light = useLab((s) => s.light);
  const canAuto = useLab((s) => s.stepsDone.some((d) => !d));
  const autoWiring = useLab((s) => s.autoWiring);
  const hasWires = useLab((s) => s.wires.length > 0);
  const canUndo = useLab((s) => s.past.length > 0);
  const canRedo = useLab((s) => s.future.length > 0);
  const hasEsp = useLab((s) => s.order.some((id) => s.parts[id]?.type === 'esp32'));
  const phoneOpen = useLab((s) => s.phoneOpen);
  const [lightOpen, setLightOpen] = useState(false);
  const lightRef = useRef<HTMLDivElement>(null);
  const st = useLab.getState;

  useEffect(() => {
    if (!lightOpen) return;
    const onDown = (e: PointerEvent) => {
      if (lightRef.current && !lightRef.current.contains(e.target as Node)) setLightOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLightOpen(false);
    };
    window.addEventListener('pointerdown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointerdown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [lightOpen]);
  const challengeId = useLab((s) => s.challengeId);
  const m = getActiveMission({ missionId, customMission });
  const ch = challengeById(challengeId);
  const chip = ch
    ? { no: ch.no, kicker: `TANTANGAN · ${ch.level.toUpperCase()}`, title: ch.title }
    : { no: m.no, kicker: m.level === 'Bebas' ? 'MODE BEBAS' : `MISI · ${m.level.toUpperCase()}`, title: m.title };

  const brandInner = (
    <>
      <span className="brand-mark"><IcChip size={20} /></span>
      <span className="brand-txt">
        <b>DEV-<span>IO</span></b>
        <i>Simulator Arduino &amp; ESP32 3D</i>
      </span>
    </>
  );

  return (
    <header className="topbar">
      {embedActive ? (
        <div className="brand">{brandInner}</div>
      ) : (
        <button className="brand brand-btn" onClick={() => st().goLanding()} title="Kembali ke beranda skenario">
          {brandInner}
        </button>
      )}

      <button className="mission-chip" disabled={hideMissions} onClick={() => st().setMissionsOpen(true)} title={hideMissions ? `${chip.no} · ${chip.title}` : `${chip.no} · ${chip.title} — klik untuk pilih misi`}>
        <span className={`mission-no ${ch ? 'is-ch' : ''}`}>{chip.no}</span>
        <span className="mission-txt">
          <i>{chip.kicker}</i>
          <b>{chip.title}</b>
        </span>
        {!hideMissions && <IcList size={15} />}
      </button>

      <div className="grow" />
      <SimClock />

      <div className="tools">
        <button
          className={`btn btn-run ${running ? 'is-on' : ''}`}
          onClick={() => sim.toggle()}
          title={running ? 'Matikan daya (Ctrl+Enter)' : 'Unggah sketsa & nyalakan daya (Ctrl+Enter)'}
        >
          {running ? <IcStop size={15} /> : <IcPlay size={15} />}
          <span>{running ? 'Hentikan' : 'Jalankan'}</span>
        </button>
        {running && stale && (
          <button className="btn btn-warn" onClick={() => sim.start()} title="Kode berubah — unggah ulang">
            <IcRotate size={15} />
            <span>Unggah ulang</span>
          </button>
        )}
        <button
          className={`btn btn-auto ${autoWiring ? 'is-running' : ''}`}
          disabled={!canAuto && !autoWiring}
          onClick={autoWire}
          title={autoWiring ? 'Klik untuk menghentikan rangkai otomatis' : 'Pasang semua kabel misi secara otomatis'}
        >
          <IcWand size={15} />
          <span>{autoWiring ? 'Merangkai…' : 'Rangkai otomatis'}</span>
        </button>
        <button className="btn btn-clear" disabled={!hasWires} onClick={() => st().clearWires()} title="Lepas semua kabel">
          <IcCut size={15} />
          <span>Lepas kabel</span>
        </button>
        <div className="seg" role="group" aria-label="Riwayat aksi">
          <button disabled={!canUndo} onClick={() => st().undo()} title="Urungkan (Ctrl+Z)" aria-label="Urungkan">
            ↶
          </button>
          <button disabled={!canRedo} onClick={() => st().redo()} title="Ulangi (Ctrl+Y)" aria-label="Ulangi">
            ↷
          </button>
        </div>
        <div className="seg" role="group" aria-label="Sudut pandang">
          <button className={view === 'iso' ? 'on' : ''} onClick={() => st().setView('iso')} title="Tampak 3D">
            <IcCube size={15} />
          </button>
          <button className={view === 'top' ? 'on' : ''} onClick={() => st().setView('top')} title="Tampak atas">
            <IcTop size={15} />
          </button>
        </div>
        {hasEsp && (
          <button
            className={`btn btn-phone ${phoneOpen ? 'is-on' : ''}`}
            onClick={() => st().setPhoneOpen(!phoneOpen)}
            title="Ponsel virtual: buka web server ESP32 & dashboard MQTT"
          >
            {/* ikon bukan <span> agar tetap tampil saat label disembunyikan di layar sempit */}
            <i className="ic-emoji" aria-hidden>📱</i>
            <span>Ponsel</span>
          </button>
        )}
        <button className="btn btn-icon" onClick={() => st().reframe(null)} title="Bingkai ulang kamera">
          <IcFrame size={15} />
        </button>
        <button className="btn btn-icon" onClick={() => st().toggleSound()} title={sound ? 'Matikan suara' : 'Nyalakan suara'}>
          {sound ? <IcSound size={15} /> : <IcMute size={15} />}
        </button>
        <button className="btn btn-icon" onClick={() => st().setShortcutsOpen(true)} title="Pintasan keyboard (?)" aria-label="Pintasan keyboard">
          <b>?</b>
        </button>
        <div className="light-wrap" ref={lightRef}>
          <button
            className={`btn btn-icon ${lightOpen ? 'is-on' : ''}`}
            onClick={() => setLightOpen((v) => !v)}
            title="Lampu ruang — memengaruhi sensor cahaya (LDR)"
            aria-label="Atur lampu ruang"
            aria-expanded={lightOpen}
          >
            {light >= 0.45 ? <IcSun size={15} /> : <IcMoon size={15} />}
          </button>
          {lightOpen && (
            <div className="light-pop" role="dialog" aria-label="Lampu ruang">
              <div className="light-pop-head">
                <span>Lampu ruang</span>
                <b>{Math.round(light * 100)}%</b>
              </div>
              <div className="light-pop-row">
                <IcMoon size={14} />
                <input
                  type="range"
                  min={3}
                  max={100}
                  value={Math.round(light * 100)}
                  onChange={(e) => st().setLight(+e.target.value / 100)}
                  aria-label="Lampu ruang"
                />
                <IcSun size={14} />
              </div>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}

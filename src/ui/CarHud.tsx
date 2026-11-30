// Panel Mode Mobil: dunia, sumber kendali, kamera, telemetri, dan setir (d-pad + keyboard).
import { useEffect, useRef, useState } from 'react';
import { useLab, type CarControl, type CarWorld } from '../lab/store';
import { drive, releaseAll, serialCommand, setDriveKey, type DriveKey } from '../sim/car';
import { resetRobot, robot } from '../sim/robot';
import { sim } from '../sim/sim';
import { IcPlay, IcRotate, IcStop } from './icons';

const WORLDS: { id: CarWorld; label: string; title: string }[] = [
  { id: 'track', label: 'Lintasan garis', title: 'Lapangan berpagar dengan jalur garis hitam oval' },
  { id: 'arena', label: 'Arena rintangan', title: 'Lapangan berpagar dengan kotak-kotak rintangan' },
];
const CONTROLS: { id: CarControl; label: string; title: string }[] = [
  { id: 'code', label: 'Kode', title: 'Motor digerakkan sketsa Arduino-mu (otonom)' },
  { id: 'manual', label: 'Setir manual', title: 'Ambil alih motor langsung seperti mobil RC (W A S D / panah)' },
  { id: 'serial', label: 'Remote Serial', title: 'Tombol dikirim sebagai w/a/s/d/x ke Serial — sketsamu yang menyetir' },
];

const KEYMAP: Record<string, DriveKey> = {
  KeyW: 'up', ArrowUp: 'up',
  KeyS: 'down', ArrowDown: 'down',
  KeyA: 'left', ArrowLeft: 'left',
  KeyD: 'right', ArrowRight: 'right',
};

/** kirim perintah Serial saat keadaan tombol berubah (mode Remote Serial) */
let lastCmd = 'x';
function syncSerial() {
  const s = useLab.getState();
  if (!s.car.on || s.car.control !== 'serial') return;
  const cmd = serialCommand();
  if (cmd === lastCmd) return;
  lastCmd = cmd;
  if (s.running) sim.send(cmd);
}

function press(k: DriveKey, on: boolean) {
  if (drive[k] === on) return;
  setDriveKey(k, on);
  syncSerial();
}

function useDriveKeys(enabled: boolean) {
  useEffect(() => {
    if (!enabled) return;
    const typing = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable || !!el.closest?.('.cm-editor'));
    };
    const down = (e: KeyboardEvent) => {
      const k = KEYMAP[e.code];
      if (!k || typing(e) || e.ctrlKey || e.metaKey) return;
      e.preventDefault();
      press(k, true);
    };
    const up = (e: KeyboardEvent) => {
      const k = KEYMAP[e.code];
      if (!k) return;
      press(k, false);
    };
    const blur = () => {
      releaseAll();
      syncSerial();
    };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    window.addEventListener('blur', blur);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('blur', blur);
      blur();
    };
  }, [enabled]);
}

function PadButton({ k, label, glyph }: { k: DriveKey; label: string; glyph: string }) {
  const [on, setOn] = useState(false);
  const set = (v: boolean) => {
    setOn(v);
    press(k, v);
  };
  return (
    <button
      type="button"
      className={`pad-btn pad-${k} ${on ? 'on' : ''}`}
      aria-label={label}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        set(true);
      }}
      onPointerUp={() => set(false)}
      onPointerCancel={() => set(false)}
      onLostPointerCapture={() => set(false)}
    >
      {glyph}
    </button>
  );
}

function Telemetry({ hasSonar, irCount }: { hasSonar: boolean; irCount: number }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let raf = 0;
    let last = '';
    const loop = () => {
      const v = (robot.vl + robot.vr) / 2;
      const parts = [`${v >= 0 ? '' : '−'}${Math.abs(v).toFixed(0)} cm/s`, `${(robot.odo / 100).toFixed(2)} m`];
      if (hasSonar) parts.push(`sonar ${robot.dist.toFixed(0)} cm`);
      if (irCount > 0) parts.push(`IR ${robot.lineL ? '●' : '○'}${irCount > 1 ? (robot.lineR ? '●' : '○') : ''}`);
      if (robot.hit) parts.push('MENABRAK!');
      const txt = parts.join(' · ');
      if (txt !== last && ref.current) {
        last = txt;
        ref.current.textContent = txt;
        ref.current.classList.toggle('hit', robot.hit);
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [hasSonar, irCount]);
  return <div className="car-telemetry" ref={ref} aria-live="off" />;
}

export function CarHud() {
  const car = useLab((s) => s.car);
  const running = useLab((s) => s.running);
  const hasSonar = useLab((s) => s.order.some((id) => s.parts[id]?.type === 'ultrasonic'));
  const irCount = useLab((s) => s.order.filter((id) => s.parts[id]?.type === 'ir').length);
  const st = useLab.getState;
  const steer = car.control !== 'code';
  useDriveKeys(car.on && steer);
  useEffect(() => {
    lastCmd = 'x';
  }, [car.control]);
  if (!car.on) return null;

  const hint =
    car.control === 'code'
      ? running
        ? 'Sketsamu yang menyetir. Amati sensor & lintasan mobil.'
        : 'Tekan Jalankan agar sketsa menggerakkan motor.'
      : car.control === 'manual'
        ? 'Setir dengan W A S D / tombol panah atau d-pad. Motor diambil alih langsung.'
        : running
          ? 'Tombol dikirim ke Serial sebagai w/a/s/d (lepas = x). Cocok untuk misi Robot Remote Serial.'
          : 'Jalankan sketsa yang membaca Serial (mis. Robot Remote Serial) lalu setir.';

  return (
    <>
      <section className="car-hud" aria-label="Mode Mobil">
        <header>
          <b>Mode Mobil</b>
          <button className="btn btn-icon" onClick={() => { resetRobot(); }} title="Kembalikan mobil ke garis start">
            <IcRotate size={14} />
          </button>
          <button className="btn car-exit" onClick={() => st().exitCar()} title="Kembali ke meja kerja (Esc)">
            <span>Ke meja</span>
          </button>
        </header>
        <div className="car-row" role="group" aria-label="Dunia">
          {WORLDS.map((w) => (
            <button key={w.id} className={`chip ${car.world === w.id ? 'on' : ''}`} title={w.title} onClick={() => st().setCar({ world: w.id })}>
              {w.label}
            </button>
          ))}
        </div>
        <div className="car-row" role="group" aria-label="Kendali">
          {CONTROLS.map((c) => (
            <button key={c.id} className={`chip ${car.control === c.id ? 'on' : ''}`} title={c.title} onClick={() => st().setCar({ control: c.id })}>
              {c.label}
            </button>
          ))}
        </div>
        <div className="car-row" role="group" aria-label="Kamera">
          <button className={`chip ${car.cam === 'chase' ? 'on' : ''}`} onClick={() => st().setCar({ cam: 'chase' })}>Kamera kejar</button>
          <button className={`chip ${car.cam === 'top' ? 'on' : ''}`} onClick={() => st().setCar({ cam: 'top' })}>Tampak atas</button>
          {car.control !== 'manual' && (
            <button className={`btn btn-run car-run ${running ? 'is-on' : ''}`} onClick={() => sim.toggle()}>
              {running ? <IcStop size={13} /> : <IcPlay size={13} />}
              <span>{running ? 'Hentikan' : 'Jalankan'}</span>
            </button>
          )}
        </div>
        <p className="car-hint">{hint}</p>
        <Telemetry hasSonar={hasSonar} irCount={irCount} />
      </section>
      {steer && (
        <div className="car-pad" aria-label="Setir">
          <PadButton k="up" label="Maju" glyph="▲" />
          <PadButton k="left" label="Belok kiri" glyph="◀" />
          <PadButton k="down" label="Mundur" glyph="▼" />
          <PadButton k="right" label="Belok kanan" glyph="▶" />
        </div>
      )}
    </>
  );
}

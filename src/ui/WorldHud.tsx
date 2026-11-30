// Panel Mode Dunia: judul, aksi dunia, statistik, log kejadian, kamera, jalankan/keluar.
import { useEffect, useState } from 'react';
import { useLab } from '../lab/store';
import { sim, world } from '../sim/sim';
import { worldById } from '../sim/worlds';
import { WORLD_CAMS } from '../sim/world';
import { IcPlay, IcRotate, IcStop } from './icons';

/** paksa render ulang berkala: keadaan dunia hidup di luar React */
function useTick(ms: number) {
  const [, set] = useState(0);
  useEffect(() => {
    const t = setInterval(() => set((n) => (n + 1) % 1e6), ms);
    return () => clearInterval(t);
  }, [ms]);
}

export function WorldHud() {
  const wm = useLab((s) => s.worldMode);
  const running = useLab((s) => s.running);
  useTick(200);
  const def = worldById(wm.id);
  const logic = world.logic;
  if (!wm.on || !def || !logic) return null;
  const cams = WORLD_CAMS.get(def.id) ?? [];
  const camId = wm.cam ?? cams[0]?.id;
  const stats = logic.stats();
  const actions = logic.actions();
  const events = logic.events.slice(-5).reverse();
  const st = useLab.getState;

  return (
    <section className="car-hud world-hud" aria-label={`Mode Dunia: ${def.title}`}>
      <header>
        <b>{def.title}</b>
        <button className="btn btn-icon" onClick={() => world.reset()} title="Ulang dunia dari awal">
          <IcRotate size={14} />
        </button>
        <button className="btn car-exit" onClick={() => st().exitWorld()} title="Kembali ke meja kerja (Esc)">
          <span>Ke meja</span>
        </button>
      </header>
      <p className="car-hint">{def.desc}</p>
      <div className="car-row">
        <button className={`btn btn-run car-run ${running ? 'is-on' : ''}`} onClick={() => sim.toggle()}>
          {running ? <IcStop size={13} /> : <IcPlay size={13} />}
          <span>{running ? 'Hentikan sketsa' : 'Jalankan sketsa'}</span>
        </button>
      </div>
      {actions.length > 0 && (
        <div className="car-row" role="group" aria-label="Aksi dunia">
          {actions.map((a) =>
            a.hold ? (
              <button
                key={a.id}
                className={`chip ${a.active ? 'on' : ''}`}
                title={a.title}
                onPointerDown={() => world.act(a.id, true)}
                onPointerUp={() => world.act(a.id, false)}
                onPointerLeave={() => a.active && world.act(a.id, false)}
              >
                {a.label}
              </button>
            ) : (
              <button key={a.id} className={`chip ${a.active ? 'on' : ''}`} title={a.title} onClick={() => world.act(a.id, true)}>
                {a.label}
              </button>
            ),
          )}
        </div>
      )}
      {stats.length > 0 && (
        <dl className="world-stats">
          {stats.map((x) => (
            <div key={x.label} className={x.tone ? `t-${x.tone}` : ''}>
              <dt>{x.label}</dt>
              <dd>{x.value}</dd>
            </div>
          ))}
        </dl>
      )}
      {events.length > 0 && (
        <ol className="world-events" aria-label="Kejadian">
          {events.map((e, i) => (
            <li key={`${e.t}-${i}`} className={`t-${e.tone}`}>
              <span>{e.t.toFixed(1)} s</span>
              {e.text}
            </li>
          ))}
        </ol>
      )}
      {cams.length > 1 && (
        <div className="car-row" role="group" aria-label="Kamera">
          {cams.map((c) => (
            <button key={c.id} className={`chip ${camId === c.id ? 'on' : ''}`} onClick={() => st().setWorldCam(c.id)}>
              {c.label}
            </button>
          ))}
        </div>
      )}
      {!running && <p className="car-hint world-tip">Tekan <b>Jalankan sketsa</b> agar rangkaianmu bereaksi terhadap dunia.</p>}
    </section>
  );
}

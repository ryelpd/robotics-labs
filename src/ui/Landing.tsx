import { useMemo, useState } from 'react';
import { CATALOG } from '../lab/catalog';
import { CHALLENGES } from '../lab/challenges';
import { MISSIONS, missionById } from '../lab/missions';
import { autoWireInstant } from '../lab/steps';
import { useLab } from '../lab/store';
import { worldForMission } from '../sim/worlds';
import { IcChip, IcPlay, PartIcon } from './icons';
import { ScenarioDiagram } from './ScenarioDiagram';

type Filter = 'semua' | 'Pemula' | 'Menengah' | 'Lanjut' | 'esp32' | 'dunia' | 'Bebas' | 'tantangan';

const FILTERS: { id: Filter; label: string }[] = [
  { id: 'semua', label: 'Semua' },
  { id: 'Pemula', label: 'Pemula' },
  { id: 'Menengah', label: 'Menengah' },
  { id: 'Lanjut', label: 'Lanjut' },
  { id: 'esp32', label: 'ESP32 / IoT' },
  { id: 'dunia', label: 'Mode Dunia' },
  { id: 'Bebas', label: 'Bebas' },
  { id: 'tantangan', label: '★ Tantangan' },
];

const LEVEL_CLASS: Record<string, string> = {
  Pemula: 'lv-1',
  Menengah: 'lv-2',
  Lanjut: 'lv-3',
  Bebas: 'lv-0',
};

export function Landing() {
  const initialId = useLab((s) => s.missionId);
  const [selectedId, setSelectedId] = useState<string>(initialId);
  const [filter, setFilter] = useState<Filter>('semua');
  const [query, setQuery] = useState('');
  const [chId, setChId] = useState<string>(CHALLENGES[0].id);
  const bestScores = useLab((s) => s.bestScores);
  const isCh = filter === 'tantangan';
  const ch = CHALLENGES.find((c) => c.id === chId) ?? CHALLENGES[0];
  const chMission = missionById(ch.mission);
  const chFiltered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return CHALLENGES;
    return CHALLENGES.filter((c) =>
      [c.id, c.no, c.title, c.tagline, c.brief].some((x) => x.toLowerCase().includes(q)),
    );
  }, [query]);
  const launchChallenge = (id: string, autoWire = false) => {
    useLab.getState().loadChallenge(id);
    if (autoWire) autoWireInstant();
  };

  const selected = missionById(selectedId);
  const selectedIsEsp = selected.parts.some((p) => p.type === 'esp32');
  const selectedParts = [...new Set(selected.parts.filter((p) => p.type !== 'uno' && p.type !== 'esp32').map((p) => p.type))];

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return MISSIONS.filter((m) => {
      if (filter === 'esp32') {
        if (!m.parts.some((p) => p.type === 'esp32')) return false;
      } else if (filter === 'dunia') {
        if (!worldForMission(m.id, m.parts.map((p) => ({ id: p.id, type: p.type, props: p.props ?? {} })))) return false;
      } else if (filter !== 'semua' && m.level !== filter) {
        return false;
      }
      if (!q) return true;
      const partNames = m.parts.map((p) => `${CATALOG[p.type].name} ${CATALOG[p.type].short}`).join(' ').toLowerCase();
      return (
        m.id.toLowerCase().includes(q) ||
        m.title.toLowerCase().includes(q) ||
        m.tagline.toLowerCase().includes(q) ||
        m.intro.toLowerCase().includes(q) ||
        m.no.toLowerCase().includes(q) ||
        partNames.includes(q)
      );
    });
  }, [filter, query]);

  const launch = (id: string, autoWire = false) => {
    useLab.getState().enterLab(id);
    if (autoWire) autoWireInstant();
  };

  const totalParts = Object.keys(CATALOG).length;

  return (
    <div className="landing">
      <header className="landing-head">
        <div className="brand">
          <span className="brand-mark"><IcChip size={20} /></span>
          <span className="brand-txt">
            <b>DEV-<span>IO</span></b>
            <i>Simulator Arduino &amp; ESP32 3D</i>
          </span>
        </div>
        <div className="landing-stats">
          <span>{MISSIONS.length} Skenario</span>
          <span>·</span>
          <span>{CHALLENGES.length} Tantangan</span>
          <span>·</span>
          <span>Uno &amp; ESP32</span>
          <span>·</span>
          <span>{totalParts} Modul</span>
        </div>
        <button className="btn btn-run" onClick={() => launch('bebas')}>
          <span>Eksperimen Bebas</span>
        </button>
      </header>

      <div className="landing-grid">
        <section className="landing-left">
          <div className="landing-hero">
            <span className="idx">SIMULATOR ELEKTRONIKA &amp; IOT 3D</span>
            <h1>Rangkai. Kodekan. Simulasikan.</h1>
            <p>
              Bangun rangkaian Arduino Uno &amp; ESP32 di meja 3D interaktif, tulis sketsa C++, dan uji sensor hingga
              robot otonom langsung di browser.
            </p>
          </div>

          {isCh ? (
            <div className="spotlight">
              <div className="spot-top">
                <span className="spot-no">{ch.no}</span>
                <span className={`lv ${LEVEL_CLASS[ch.level]}`}>{ch.level}</span>
                <span className="lv lv-ch">Tantangan</span>
                <span className="spot-meta">
                  {ch.minutes} mnt · {ch.criteria.reduce((a, k) => a + k.points, 0)} poin
                  {bestScores[ch.id] !== undefined ? ` · terbaik ${bestScores[ch.id]}%` : ''}
                </span>
              </div>
              <h2>{ch.title}</h2>
              <p className="spot-tag">{ch.tagline}</p>
              <p className="spot-intro">{ch.brief}</p>
              <div className="spotlight-viz">
                <ScenarioDiagram mission={chMission} />
              </div>
              <ul className="spot-criteria">
                {ch.criteria.map((k) => (
                  <li key={k.id}>
                    <span>{k.label}</span>
                    <em>{k.points}</em>
                  </li>
                ))}
              </ul>
              <div className="spot-actions">
                <button className="btn btn-run" onClick={() => launchChallenge(ch.id, false)}>
                  <span>Mulai Tantangan →</span>
                </button>
                {chMission.wires.length > 0 && (
                  <button className="btn" onClick={() => launchChallenge(ch.id, true)}>
                    <span>Mulai + Rangkai Otomatis</span>
                  </button>
                )}
              </div>
            </div>
          ) : (
          <div className="spotlight">
            <div className="spot-top">
              <span className="spot-no">#{selected.no}</span>
              <span className={`lv ${LEVEL_CLASS[selected.level]}`}>{selected.level}</span>
              <span className={`mcu-tag ${selectedIsEsp ? 'esp' : 'uno'}`}>
                {selectedIsEsp ? 'ESP32' : 'Uno'}
              </span>
              <span className="spot-meta">
                {selected.minutes > 0 ? `${selected.minutes} mnt` : 'Bebas'}
                {selected.wires.length > 0 ? ` · ${selected.wires.length} kabel` : ''}
              </span>
            </div>

            <h2>{selected.title}</h2>
            <p className="spot-tag">{selected.tagline}</p>
            <p className="spot-intro">{selected.intro}</p>

            <div className="spotlight-viz">
              <ScenarioDiagram mission={selected} />
            </div>

            <div className="spot-parts">
              {selectedParts.length > 0 ? (
                selectedParts.map((t) => (
                  <span key={t} className="part-pill">
                    <PartIcon type={t} size={14} />
                    <span>{CATALOG[t].short}</span>
                  </span>
                ))
              ) : (
                <span className="part-pill">Semua {totalParts} komponen tersedia di rak</span>
              )}
            </div>

            <div className="spot-actions">
              <button className="btn btn-run" onClick={() => launch(selected.id, false)}>
                <span>Mulai Skenario →</span>
              </button>
              {selected.wires.length > 0 && (
                <button className="btn" onClick={() => launch(selected.id, true)}>
                  <span>Mulai + Rangkai Otomatis</span>
                </button>
              )}
            </div>
          </div>
          )}
        </section>

        <section className="landing-right">
          <div className="landing-controls">
            <div className="filter-pills" role="tablist" aria-label="Filter skenario">
              {FILTERS.map((f) => (
                <button
                  key={f.id}
                  className={`chip ${filter === f.id ? 'on' : ''}`}
                  onClick={() => setFilter(f.id)}
                >
                  {f.label}
                </button>
              ))}
            </div>
            <input
              className="landing-search"
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Cari skenario atau modul…"
              aria-label="Cari skenario atau modul"
            />
          </div>

          <div className="landing-cards scroll">
            {isCh && chFiltered.map((c) => {
              const best = bestScores[c.id];
              const isEsp = missionById(c.mission).parts.some((p) => p.type === 'esp32');
              return (
                <div
                  key={c.id}
                  role="button"
                  tabIndex={0}
                  className={`l-card ch ${c.id === ch.id ? 'on' : ''}`}
                  onClick={() => setChId(c.id)}
                  onDoubleClick={() => launchChallenge(c.id)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setChId(c.id);
                    }
                  }}
                >
                  <div className="l-card-top">
                    <span className={`lv ${LEVEL_CLASS[c.level]}`}>{c.level}</span>
                    <span className={`mcu-tag ${isEsp ? 'esp' : 'uno'}`}>{isEsp ? 'ESP32' : 'Uno'}</span>
                    <span className="l-card-no">{c.no}</span>
                  </div>
                  <b>{c.title}</b>
                  <p>{c.tagline}</p>
                  <div className="l-card-foot">
                    <span>
                      {c.minutes} mnt · {c.criteria.reduce((a, k) => a + k.points, 0)} poin
                      {best !== undefined && <em className={`best ${best === 100 ? 'full' : ''}`}> {best}%</em>}
                    </span>
                    <button
                      type="button"
                      className="l-play"
                      title={`Mulai ${c.title}`}
                      aria-label={`Mulai ${c.title}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        launchChallenge(c.id);
                      }}
                    >
                      <IcPlay size={12} />
                    </button>
                  </div>
                </div>
              );
            })}
            {!isCh && filtered.map((m) => {
              const isEsp = m.parts.some((p) => p.type === 'esp32');
              const isSel = m.id === selected.id;
              return (
                <div
                  key={m.id}
                  role="button"
                  tabIndex={0}
                  className={`l-card ${isSel ? 'on' : ''} ${m.level === 'Bebas' ? 'free' : ''}`}
                  onClick={() => setSelectedId(m.id)}
                  onDoubleClick={() => launch(m.id)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setSelectedId(m.id);
                    }
                  }}
                >
                  <div className="l-card-top">
                    <span className={`lv ${LEVEL_CLASS[m.level]}`}>{m.level}</span>
                    <span className={`mcu-tag ${isEsp ? 'esp' : 'uno'}`}>{isEsp ? 'ESP32' : 'Uno'}</span>
                    <span className="l-card-no">{m.no}</span>
                  </div>
                  <b>{m.title}</b>
                  <p>{m.tagline}</p>
                  <div className="l-card-foot">
                    <span>
                      {m.minutes > 0 ? `${m.minutes} mnt` : 'Eksplorasi'}
                      {m.wires.length > 0 ? ` · ${m.wires.length} kabel` : ''}
                    </span>
                    <button
                      type="button"
                      className="l-play"
                      title={`Jalankan ${m.title}`}
                      aria-label={`Mulai ${m.title}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        launch(m.id);
                      }}
                    >
                      <IcPlay size={12} />
                    </button>
                  </div>
                </div>
              );
            })}
            {(isCh ? chFiltered.length === 0 : filtered.length === 0) && (
              <div className="landing-empty">
                Tidak ada skenario yang cocok dengan kata kunci <b>“{query}”</b>.
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}

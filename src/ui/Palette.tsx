import { CATALOG, CATEGORY_LABEL, PALETTE } from '../lab/catalog';
import { useLab } from '../lab/store';
import { PartIcon } from './icons';

export function Palette() {
  const count = useLab((s) => s.order.length - 1);
  const min = useLab((s) => s.railMin);
  const st = useLab.getState;
  if (min) {
    return (
      <aside className="rail is-min">
        <button className="min-pill" onClick={() => st().toggleRail()} title="Tampilkan rak komponen" aria-label="Tampilkan rak komponen">
          <span className="idx">01</span>
          <span>Rak</span>
          <span aria-hidden>›</span>
        </button>
      </aside>
    );
  }
  return (
    <aside className="rail">
      <div className="pane-head">
        <span className="idx">01</span>
        <span className="pane-title">Rak komponen</span>
        <button className="x min-btn" onClick={() => st().toggleRail()} title="Sembunyikan rak komponen" aria-label="Sembunyikan rak komponen">
          ‹
        </button>
      </div>
      <div className="rail-scroll">
        {PALETTE.map((g) => (
          <section key={g.cat} className="rail-group">
            <h4>{CATEGORY_LABEL[g.cat]}</h4>
            {g.types.map((t) => {
              const d = CATALOG[t];
              return (
                <button key={t} className={`bin cat-${g.cat}`} onClick={() => st().addPart(t)} title={`${d.name} — ${d.desc}`}>
                  <span className="bin-ico"><PartIcon type={t} size={28} /></span>
                  <span className="bin-txt">
                    <b>{d.name}</b>
                    <i>{d.code}</i>
                  </span>
                  <span className="bin-add" aria-hidden>+</span>
                </button>
              );
            })}
          </section>
        ))}
      </div>
      <div className="rail-foot">
        <button className="btn btn-ghost" disabled={count < 1} onClick={() => st().clearBench()} title="Singkirkan semua komponen kecuali Arduino">
          <span>Kosongkan meja</span>
        </button>
      </div>
    </aside>
  );
}

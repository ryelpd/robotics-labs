// Kendali Inspector untuk alat praktikum fisika (gerbang cahaya, jatuh bebas, bandul, bangku optik).
import { useEffect, useRef, useState } from 'react';
import { useLab, type PartInst } from '../lab/store';
import { LOKASI_G, OPTBENCH, gOf, pendulumPeriod } from '../sim/apparatus';
import { live } from '../sim/sim';

function useLive<T>(get: () => T, ms = 120): T {
  const ref = useRef(get);
  ref.current = get;
  const [v, set] = useState(get);
  useEffect(() => {
    const t = setInterval(() => {
      const n = ref.current();
      set((p) => (Object.is(p, n) ? p : n));
    }, ms);
    return () => clearInterval(t);
  }, [ms]);
  return v;
}

function Slider({ label, value, min, max, step = 1, unit, onChange }: { label: string; value: number; min: number; max: number; step?: number; unit: string; onChange: (v: number) => void }) {
  return (
    <label className="ctl">
      <span className="ctl-top">
        <span>{label}</span>
        <output>{String(value).replace('.', ',')}{unit}</output>
      </span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(+e.target.value)} />
    </label>
  );
}

function Lokasi({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <div className="ctl">
      <span className="ctl-top"><span>Lokasi percobaan</span></span>
      <div className="row" role="radiogroup" aria-label="Lokasi percobaan (gravitasi)">
        {Object.entries(LOKASI_G).map(([k, l]) => (
          <button key={k} type="button" role="radio" aria-checked={value === k} className={`btn ${value === k ? 'on' : ''}`} onClick={() => onChange(k)}>
            <span>{l.name}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

const fmt = (x: number, d: number) => x.toFixed(d).replace('.', ',');

export function LabControls({ part }: { part: PartInst }) {
  const set = (k: string, v: any) => useLab.getState().setProp(part.id, k, v);
  const bump = (k: string) => set(k, Number(part.props[k] ?? 0) + 1);
  const o = useLive(() => {
    const l = live.parts[part.id];
    if (part.type === 'freefall') return String(l?.phase ?? 'siap');
    if (part.type === 'optbench') return Math.round(Number(l?.lux ?? 0));
    if (part.type === 'pendulum') return Math.round(Number(l?.theta ?? 0) * 1800 / Math.PI) / 10;
    return l?.blocked ? 1 : 0;
  });
  const p = part.props;
  switch (part.type) {
    case 'photogate':
      return (
        <>
          <div className="meter"><span>Berkas inframerah</span><b>{o ? 'Terhalang (OUT LOW)' : 'Utuh (OUT HIGH)'}</b></div>
          <div className="row">
            <button className="btn" onClick={() => bump('pass')} title="Kartu melintas sekali dengan kecepatan di bawah">
              <span>Lewatkan kartu</span>
            </button>
          </div>
          <Slider label="Lebar kartu" unit=" cm" min={1} max={10} step={0.5} value={Number(p.cardW ?? 5)} onChange={(v) => set('cardW', v)} />
          <Slider label="Kecepatan kartu" unit=" m/s" min={0.1} max={3} step={0.1} value={Number(p.speed ?? 0.5)} onChange={(v) => set('speed', v)} />
          <label className="check">
            <input type="checkbox" checked={!!p.blocked} onChange={(e) => set('blocked', e.target.checked)} />
            <span>Halangi berkas terus</span>
          </label>
          <div className="note">
            Lama terhalang = lebar ÷ kecepatan ({fmt(Number(p.cardW ?? 5) / 100 / Number(p.speed ?? 0.5) * 1000, 1)} ms; dorongan tangan bervariasi ±2 %).
            Ukur dengan <code>pulseIn(pin, LOW)</code> — hasilnya tepat sampai mikrodetik.
          </div>
        </>
      );
    case 'freefall': {
      const g = gOf(p);
      const h1 = Number(p.h1 ?? 20);
      const h2 = Number(p.h2 ?? 80);
      return (
        <>
          <div className="meter"><span>Bola</span><b>{o === 'jatuh' ? 'Jatuh…' : o === 'mendarat' ? 'Di dasar tabung' : 'Siap di atas'}</b></div>
          <div className="row">
            <button className="btn" onClick={() => bump('drop')} title="Tanpa pin MAG: lepas bola dengan tangan, atau pasang lagi">
              <span>{o === 'siap' ? 'Lepas bola' : 'Pasang bola lagi'}</span>
            </button>
          </div>
          <Slider label="Gerbang G1 (dari titik lepas)" unit=" cm" min={5} max={90} value={h1} onChange={(v) => set('h1', Math.min(v, h2 - 5))} />
          <Slider label="Gerbang G2 (dari titik lepas)" unit=" cm" min={10} max={95} value={h2} onChange={(v) => set('h2', Math.max(v, h1 + 5))} />
          <Lokasi value={String(p.lokasi ?? 'bumi')} onChange={(v) => set('lokasi', v)} />
          <div className="note">
            Bola baja Ø1,6 cm. Teori tanpa hambatan udara: bola sampai G1 setelah {fmt(Math.sqrt((2 * h1) / 100 / g) * 1000, 1)} ms dan G2 setelah{' '}
            {fmt(Math.sqrt((2 * h2) / 100 / g) * 1000, 1)} ms. Magnet sisa menunda pelepasan 3–9 ms — karena itu g dihitung dari dua gerbang.
          </div>
        </>
      );
    }
    case 'pendulum': {
      const L = Number(p.L ?? 50);
      const amp = Number(p.amp ?? 8);
      const g = gOf(p);
      const T0 = 2 * Math.PI * Math.sqrt(L / 100 / g);
      const T = pendulumPeriod(L / 100, g, (amp * Math.PI) / 180);
      return (
        <>
          <div className="meter"><span>Sudut sekarang</span><b>{fmt(Number(o), 1)}°</b></div>
          <Slider label="Panjang tali L" unit=" cm" min={10} max={150} value={L} onChange={(v) => set('L', v)} />
          <Slider label="Simpangan awal" unit="°" min={2} max={60} value={amp} onChange={(v) => set('amp', v)} />
          <div className="row">
            <button className="btn" onClick={() => bump('swing')}><span>Lepas ulang</span></button>
          </div>
          <Lokasi value={String(p.lokasi ?? 'bumi')} onChange={(v) => set('lokasi', v)} />
          <div className="note">
            Teori sudut kecil T = 2π√(L/g) = {fmt(T0, 3)} s. Pada simpangan {amp}° periode sebenarnya {fmt(T, 3)} s
            ({T / T0 - 1 >= 0.0005 ? `+${fmt((T / T0 - 1) * 100, 2)} %` : 'hampir sama'}) — makin besar sudut, makin lama.
            Mengubah tali atau sudut membuat bandul dilepas ulang.
          </div>
        </>
      );
    }
    case 'optbench': {
      const d = Number(p.dist ?? 20);
      return (
        <>
          <div className="meter"><span>Iluminansi di sensor</span><b>{o} lux</b></div>
          <Slider label="Jarak sensor dari lampu" unit=" cm" min={5} max={100} value={d} onChange={(v) => set('dist', v)} />
          <label className="check">
            <input type="checkbox" checked={p.gelap !== false} onChange={(e) => set('gelap', e.target.checked)} />
            <span>Kotak gelap (tanpa cahaya ruang)</span>
          </label>
          <label className="check">
            <input type="checkbox" checked={!!p.gangguan} onChange={(e) => set('gangguan', e.target.checked)} />
            <span>Gangguan (bayangan orang lewat, lampu ruang berkedip)</span>
          </label>
          <div className="note">
            Lampu {OPTBENCH.cd} cd: E = I/d² → {fmt(OPTBENCH.cd / (d / 100) ** 2, 0)} lux pada {d} cm (sensor jenuh di {OPTBENCH.luxSat} lux).
            Jarak dua kali lipat → cahaya tinggal seperempat.
          </div>
        </>
      );
    }
    default:
      return null;
  }
}

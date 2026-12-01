// Kendali Inspector untuk komponen paket sekolah: Pulse Sensor, pH, TDS, panel surya, RTC DS3231, sensor suara,
// serta pilihan cairan pompa dosis (nutrisi, pH-up/down, titran NaOH).
import { useEffect, useRef, useState } from 'react';
import { useLab, type PartInst } from '../lab/store';
import { live, sim } from '../sim/sim';
import { DROP_ML, HARI, SAMPLES, fmtLocalIso, parseLocalIso, sampleById } from '../sim/sekolah';

/** baca nilai langsung (di luar React) beberapa kali per detik */
function useLive<T>(get: () => T, ms = 150): T {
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

function Slider({ label, value, min, max, step = 1, unit, onChange }: {
  label: string; value: number; min: number; max: number; step?: number; unit: string; onChange: (v: number) => void;
}) {
  return (
    <label className="ctl">
      <span className="ctl-top">
        <span>{label}</span>
        <output>{value}{unit}</output>
      </span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(+e.target.value)} />
    </label>
  );
}

function Choice<T extends string | number>({ label, value, options, onChange }: {
  label: string; value: T; options: [T, string][]; onChange: (v: T) => void;
}) {
  return (
    <div className="ctl">
      <span className="ctl-top"><span>{label}</span></span>
      <div className="row" role="radiogroup" aria-label={label} style={{ flexWrap: 'wrap', gap: 6 }}>
        {options.map(([k, lbl]) => (
          <button
            key={String(k)}
            type="button"
            role="radio"
            aria-checked={value === k}
            className={`btn ${value === k ? 'on' : ''}`}
            style={value === k ? { background: '#d9f99d' } : undefined}
            onClick={() => onChange(k)}
          >
            <span>{lbl}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

const num = (v: unknown, d: number) => (Number.isFinite(Number(v)) ? Number(v) : d);
const fmt = (v: number, n = 2) => v.toFixed(n).replace('.', ',');

/** sampel larutan dipakai bersama oleh semua sensor pH & TDS (tercelup di wadah yang sama) */
function setSample(id: string) {
  const st = useLab.getState();
  for (const p of Object.values(st.parts)) {
    if (p.type === 'ph' || p.type === 'tds') st.setProp(p.id, 'sample', id);
    if (p.type === 'ph') st.setProp(p.id, 'naoh', 0);
  }
  sim.circuit.school.resetSolution();
}

function SampleSelect({ value }: { value: string }) {
  return (
    <label className="ctl">
      <span className="ctl-top"><span>Larutan di wadah</span></span>
      <select className="text-input" value={value} onChange={(e) => setSample(e.target.value)} aria-label="Pilih larutan tempat probe dicelupkan">
        {SAMPLES.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
      </select>
      <span className="note">{sampleById(value).note}</span>
    </label>
  );
}

export function SekolahControls({ part }: { part: PartInst }) {
  const set = (k: string, v: any) => useLab.getState().setProp(part.id, k, v);
  const o = useLive(() => {
    const l = live.parts[part.id] ?? {};
    return JSON.stringify(l, (_k, v) => (v instanceof Uint8Array ? undefined : v));
  });
  const l: Record<string, any> = JSON.parse(o || '{}');
  const p = part.props;

  switch (part.type) {
    case 'pulse': {
      const mode = String(p.mode ?? 'istirahat');
      return (
        <>
          <div className="meter"><span>Denyut jantung</span><b>{mode === 'lepas' ? '— (jari dilepas)' : `${l.bpm ?? num(p.bpm, 72)} BPM`}</b></div>
          <Choice label="Keadaan" value={mode} onChange={(v) => set('mode', v)} options={[['istirahat', 'Istirahat'], ['olahraga', 'Sesudah olahraga'], ['lepas', 'Jari dilepas']]} />
          <Slider label="Denyut istirahat" unit=" BPM" min={50} max={110} value={num(p.bpm, 72)} onChange={(v) => set('bpm', v)} />
          <Slider label="Derau (jari bergerak, cahaya)" unit=" %" min={0} max={100} value={Math.round(num(p.noise, 0.2) * 100)} onChange={(v) => set('noise', v / 100)} />
          <div className="note">Sesudah olahraga, denyut mulai ±140 BPM lalu turun perlahan ke denyut istirahat (pemulihan ±1 menit). Tiap puncak gelombang di <code>analogRead()</code> = satu detak.</div>
        </>
      );
    }
    case 'ph': {
      const sample = String(p.sample ?? 'ledeng');
      const titr = !!sampleById(sample).titration;
      const naoh = num(p.naoh, 0);
      return (
        <>
          <div className="pow-grid">
            <span>pH larutan</span><b>{fmt(num(l.ph, 7))}</b>
            <span>Tegangan Po</span><b>{fmt(num(l.v, 2.5), 3)} V</b>
            {titr && <><span>NaOH 0,1 M</span><b>{fmt(num(l.ml, naoh))} mL</b></>}
          </div>
          <SampleSelect value={sample} />
          {titr && (
            <div className="row" style={{ flexWrap: 'wrap', gap: 6 }}>
              <button type="button" className="btn" onClick={() => set('naoh', Math.round((naoh + DROP_ML) * 100) / 100)}><span>+1 tetes</span></button>
              <button type="button" className="btn" onClick={() => set('naoh', Math.round((naoh + 1) * 100) / 100)}><span>+1 mL</span></button>
              <button type="button" className="btn" onClick={() => setSample(sample)}><span>Ulangi</span></button>
            </div>
          )}
          <Slider label="Suhu larutan" unit=" °C" min={10} max={45} step={0.5} value={num(p.temp, 27)} onChange={(v) => set('temp', v)} />
          <Slider label="Galat trimpot offset" unit=" mV" min={-300} max={300} step={5} value={Math.round(num(p.offset, 0.05) * 1000)} onChange={(v) => set('offset', v / 1000)} />
          <div className="note">Kalibrasi 2 titik: celupkan probe ke buffer pH 6,86 lalu 4,01, catat tegangannya, hitung kemiringan (V/pH) dan titik potong. Kemiringan elektrode ±59 mV/pH × penguatan modul pada 25 °C.</div>
        </>
      );
    }
    case 'tds': {
      const sample = String(p.sample ?? 'ledeng');
      return (
        <>
          <div className="pow-grid">
            <span>TDS sebenarnya (25 °C)</span><b>{Math.round(num(l.tds, 0))} ppm</b>
            <span>Tegangan A</span><b>{fmt(num(l.v, 0), 3)} V</b>
          </div>
          <SampleSelect value={sample} />
          <Slider label="Suhu air" unit=" °C" min={10} max={45} step={0.5} value={num(p.temp, 27)} onChange={(v) => set('temp', v)} />
          <div className="note">Daya hantar listrik naik ±2 % per °C. Kompensasi: <code>v25 = v / (1 + 0,02 × (suhu − 25))</code>, lalu rumus pabrik TDS = (133,42v³ − 255,86v² + 857,39v) × 0,5.</div>
        </>
      );
    }
    case 'solar': {
      const ma = sim.running ? sim.power.now.ma : 0;
      return (
        <>
          <div className="pow-grid">
            <span>Iradiasi</span><b>{Math.round(num(l.irr, 0))} W/m²</b>
            <span>Tegangan</span><b>{fmt(num(l.v, 0))} V</b>
            <span>Arus</span><b>{fmt(num(l.ma, 0), 1)} mA</b>
            <span>Daya</span><b>{fmt(num(l.mw, 0), 0)} mW</b>
            <span>Efisiensi</span><b>{fmt(num(l.eff, 0), 1)} %</b>
          </div>
          <Slider label="Sudut datang cahaya" unit="°" min={0} max={90} value={num(p.tilt, 0)} onChange={(v) => set('tilt', v)} />
          <Choice
            label="Resistor beban"
            value={num(p.load, 47)}
            onChange={(v) => set('load', v)}
            options={[[10, '10 Ω'], [22, '22 Ω'], [47, '47 Ω'], [100, '100 Ω'], [220, '220 Ω'], [1e9, 'Terbuka']]}
          />
          <div className="note">
            Terang cahaya mengikuti penggeser <b>Lampu ruang</b> (100 % ≈ 1000 W/m², matahari siang). Daya terbesar didapat saat beban cocok dengan titik daya maksimum panel.
            {sim.running && ma > 0 && <> Papan sedang memakai ±{Math.round(ma * 5)} mW (5 V × {Math.round(ma)} mA).</>}
          </div>
        </>
      );
    }
    case 'rtc': {
      const t = parseLocalIso(String(l.time ?? ''));
      const shown = t === null ? '—' : `${HARI[new Date(t * 1000).getUTCDay()]}, ${String(l.time).replace('T', ' ')}`;
      return (
        <>
          <div className="meter"><span>Jam RTC</span><b>{shown}</b></div>
          {l.osf ? <div className="note"><b>lostPower()</b> = true — jam belum diatur atau sempat kehilangan daya total.</div> : null}
          <RtcTimeInput value={String(p.time ?? '')} onApply={(v) => { set('time', v); sim.circuit.school.rtcReload(part.id); }} />
          <div className="row">
            <button type="button" className="btn" onClick={() => {
              const d = new Date();
              set('time', fmtLocalIso(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate(), d.getHours(), d.getMinutes(), d.getSeconds()) / 1000));
            }}><span>Samakan jam komputer</span></button>
          </div>
          <label className="check">
            <input type="checkbox" checked={p.battery !== false} onChange={(e) => set('battery', e.target.checked)} />
            <span>Baterai CR2032 terpasang</span>
          </label>
          <Slider label="Suhu ruang" unit=" °C" min={15} max={40} step={0.5} value={num(p.temp, 28)} onChange={(v) => set('temp', v)} />
          <div className="note">Dengan baterai, jam tetap berjalan saat papan dimatikan. Tanpa baterai, mematikan daya mengosongkan jam ke 01-01-2000.</div>
        </>
      );
    }
    case 'mic': {
      return (
        <>
          <div className="meter"><span>Tingkat bunyi</span><b>{fmt(num(l.db, num(p.db, 45)), 0)} dB</b></div>
          <Slider label="Kebisingan ruang" unit=" dB" min={30} max={100} value={num(p.db, 45)} onChange={(v) => set('db', v)} />
          <Choice
            label="Contoh suasana"
            value={num(p.db, 45)}
            onChange={(v) => set('db', v)}
            options={[[35, 'Perpustakaan'], [50, 'Kelas tenang'], [65, 'Diskusi'], [80, 'Ramai']]}
          />
          <Slider label="Ambang DO (trimpot)" unit=" dB" min={40} max={100} value={num(p.thr, 65)} onChange={(v) => set('thr', v)} />
          <div className="row">
            <button type="button" className="btn" onClick={() => set('clap', num(p.clap, 0) + 1)}><span>Tepuk tangan</span></button>
          </div>
          <div className="note">AO = VCC/2 ± amplitudo bunyi. Ambil nilai maks − min selama ±50 ms (puncak-ke-puncak) untuk mengukur kerasnya bunyi.</div>
        </>
      );
    }
    default:
      return null;
  }
}

/** isian tanggal & jam RTC: diketik dulu, baru diterapkan (jam di meja terus berjalan) */
function RtcTimeInput({ value, onApply }: { value: string; onApply: (v: string) => void }) {
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);
  const norm = draft.length === 16 ? `${draft}:00` : draft;
  const valid = parseLocalIso(norm) !== null;
  return (
    <label className="ctl">
      <span className="ctl-top"><span>Atur tanggal & jam</span></span>
      <input type="datetime-local" step={1} className="text-input" value={draft} onChange={(e) => setDraft(e.target.value)} aria-label="Tanggal dan jam baru untuk RTC" />
      <button type="button" className="btn" disabled={!valid} onClick={() => valid && onApply(norm)}><span>Terapkan ke RTC</span></button>
    </label>
  );
}

/** pilihan cairan pompa dosis (tambahan di Inspector pompa) */
export function PumpDose({ part }: { part: PartInst }) {
  const set = (k: string, v: any) => useLab.getState().setProp(part.id, k, v);
  const hasProbe = useLab((s) => Object.values(s.parts).some((p) => p.type === 'ph' || p.type === 'tds'));
  if (!hasProbe && !part.props.dose) return null;
  const dose = String(part.props.dose ?? '');
  return (
    <>
      <label className="ctl">
        <span className="ctl-top"><span>Cairan pompa dosis</span></span>
        <select className="text-input" value={dose} onChange={(e) => set('dose', e.target.value)} aria-label="Cairan yang dipompa ke wadah sensor">
          <option value="">Air biasa (bukan pompa dosis)</option>
          <option value="nutrisi">Nutrisi AB mix (pekat)</option>
          <option value="phup">pH-up (KOH)</option>
          <option value="phdown">pH-down (asam fosfat)</option>
          <option value="basa">Titran NaOH 0,1 M</option>
        </select>
      </label>
      {dose && (
        <Slider label="Laju alir" unit=" mL/dtk" min={0.05} max={3} step={0.05} value={num(part.props.flow, dose === 'basa' ? 0.25 : 1)} onChange={(v) => set('flow', v)} />
      )}
    </>
  );
}

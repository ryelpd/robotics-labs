// Kartu komponen terpilih: kendali masukan (kenop, jarak, suhu…), sambungan, aksi.
import { useEffect, useRef, useState } from 'react';
import { CATALOG, LED_COLORS, RFID_CARDS, SERVO_KINDS, isMcu, pinKey } from '../lab/catalog';
import { endLabel } from '../lab/labels';
import { WIRE, setTouch, useLab, type PartInst } from '../lab/store';
import { OUTPUT } from '../sim/arduino';
import { robot } from '../sim/robot';
import { live, sim } from '../sim/sim';
import { BATTERIES, fmtDuration } from '../sim/power';
import { BAND_COLORS, BAND_NAMES, RESISTOR_VALUES, fmtOhm, resistorBands } from '../sim/analog';
import { IcClose, IcRotate, IcTrash, PartIcon } from './icons';
import { LabControls } from './InspectorLab';
import { PumpDose, SekolahControls } from './InspectorSekolah';

/** baca nilai langsung (di luar React) beberapa kali per detik */
function useLive<T>(get: () => T, ms = 110): T {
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

function Slider({
  label, value, min, max, step = 1, unit, onChange, disabled,
}: {
  label: string; value: number; min: number; max: number; step?: number; unit: string; onChange: (v: number) => void; disabled?: boolean;
}) {
  return (
    <label className={`ctl ${disabled ? 'off' : ''}`}>
      <span className="ctl-top">
        <span>{label}</span>
        <output>{value}{unit}</output>
      </span>
      <input type="range" min={min} max={max} step={step} value={value} disabled={disabled} onChange={(e) => onChange(+e.target.value)} />
    </label>
  );
}

const ESP32_ROW1 = [15, 2, 4, 16, 17, 5, 18, 19, 21, 3, 1, 22, 23];
const ESP32_ROW2 = [13, 12, 14, 27, 26, 25, 33, 32, 35, 34, 39, 36];
const ESP32_ALL = [...ESP32_ROW1, ...ESP32_ROW2];

function PinMonitor({ kind = 'uno' }: { kind?: 'uno' | 'esp32' }) {
  const pins = kind === 'esp32' ? ESP32_ALL : Array.from({ length: 20 }, (_, i) => i);
  const sig = useLive(() => {
    const b = sim.rt.board;
    let s = '';
    for (const p of pins) {
      if (!live.running || !b.touched[p]) { s += '.'; continue; }
      if (b.mode[p] === OUTPUT) s += b.pwm[p] ? 'p' : b.level[p] > 0.5 ? 'H' : 'L';
      else s += sim.circuit.digitalIn(p) ? 'I' : 'i';
    }
    return s;
  }, 140);
  const idxMap = kind === 'esp32' ? new Map(pins.map((p, i) => [p, i])) : null;
  const cell = (p: number) => {
    const c = sig[idxMap ? idxMap.get(p)! : p];
    const cls = c === '.' ? '' : c === 'H' ? 'out hi' : c === 'L' ? 'out' : c === 'p' ? 'out pwm' : c === 'I' ? 'in hi' : 'in';
    const lbl = kind === 'esp32'
      ? (p === 36 ? 'VP' : p === 39 ? 'VN' : `${p}`)
      : (p >= 14 ? `A${p - 14}` : `${p}`);
    return (
      <span key={p} className={`pm ${cls}`} title={c === '.' ? 'tidak dipakai' : c === 'p' ? 'OUTPUT · PWM' : c === 'H' ? 'OUTPUT · HIGH' : c === 'L' ? 'OUTPUT · LOW' : c === 'I' ? 'INPUT · HIGH' : 'INPUT · LOW'}>
        <i />
        {lbl}
      </span>
    );
  };
  return (
    <div className="pinmon">
      {kind === 'esp32' ? (
        <>
          <div className="pm-row">{ESP32_ROW1.map((p) => cell(p))}</div>
          <div className="pm-row">{ESP32_ROW2.map((p) => cell(p))}</div>
        </>
      ) : (
        <>
          <div className="pm-row">{Array.from({ length: 14 }, (_, i) => cell(13 - i))}</div>
          <div className="pm-row">{Array.from({ length: 6 }, (_, i) => cell(14 + i))}</div>
        </>
      )}
      <div className="pm-key">
        <span className="pm out hi"><i />keluaran</span>
        <span className="pm in hi"><i />masukan</span>
        <span className="pm out pwm"><i />PWM</span>
      </div>
    </div>
  );
}

function WifiMonitor() {
  useLive(() => {
    const w = sim.rt.board.wifi;
    const st = !live.running ? 'off' : w.status === 3 ? 'on' : w.connectAt >= 0 ? 'wait' : 'off';
    return `${st}|${w.ssid}|${w.ip}|${w.rssi}|${w.txCount}|${w.lastPayload}`;
  }, 160);
  const w = sim.rt.board.wifi;
  const st = !live.running ? 'off' : w.status === 3 ? 'on' : w.connectAt >= 0 ? 'wait' : 'off';
  const label = st === 'on' ? 'Terhubung'
    : st === 'wait' ? 'Menghubungkan…'
    : live.running && w.status === 5 ? 'Koneksi hilang'
    : live.running && w.status === 1 ? 'Jaringan tidak ditemukan'
    : 'Putus';
  return (
    <div className="wifimon">
      <div className="wifi-top">
        <span className={`wifi-dot ${st}`} />
        <b>WiFi · {label}</b>
        <span className="wifi-tx">{w.txCount} TX</span>
      </div>
      <div className="wifi-grid">
        <span>SSID</span><b>{w.ssid || '—'}</b>
        <span>IP</span><b>{st === 'on' ? w.ip : '0.0.0.0'}</b>
        <span>RSSI</span><b>{st === 'on' ? `${w.rssi} dBm` : '—'}</b>
      </div>
      {w.lastPayload && <code className="wifi-payload" title={w.lastPayload}>{w.lastPayload}</code>}
    </div>
  );
}

/** pencatat daya: arus saat ini/rata-rata dan perkiraan umur baterai */
function PowerPanel() {
  useLive(() => `${live.running}|${Math.round(sim.power.now.ma * 10)}|${Math.round(sim.power.avgMa * 10)}|${Math.round(sim.power.t)}`, 250);
  const [bat, setBat] = useState(BATTERIES[1].id);
  const pm = sim.power;
  const cap = BATTERIES.find((x) => x.id === bat)?.mah ?? 3000;
  const fmt = (ma: number) => (ma < 1 ? `${(ma * 1000).toFixed(0)} µA` : `${ma.toFixed(ma < 10 ? 1 : 0)} mA`);
  const parts = useLab.getState().parts;
  const top = pm.now.parts.slice(0, 3);
  return (
    <div className="powmon">
      <div className="pow-top">
        <b>Konsumsi daya</b>
        <span className="pow-now">{live.running ? fmt(pm.now.ma) : '—'}</span>
      </div>
      {live.running && (
        <>
          <div className="pow-grid">
            <span>Rata-rata</span><b>{fmt(pm.avgMa)}</b>
            <span>Puncak</span><b>{fmt(pm.peak)}</b>
            <span>Terpakai</span><b>{pm.mAh < 1 ? `${(pm.mAh * 1000).toFixed(1)} µAh` : `${pm.mAh.toFixed(2)} mAh`}</b>
          </div>
          {top.length > 0 && (
            <div className="pow-parts">
              {top.map((x) => (
                <span key={x.id}>{parts[x.id] ? CATALOG[parts[x.id].type].short : x.id} <b>{fmt(x.ma)}</b></span>
              ))}
            </div>
          )}
          <label className="pow-bat">
            <select value={bat} onChange={(e) => setBat(e.target.value)} aria-label="Pilih baterai untuk perkiraan umur">
              {BATTERIES.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
            </select>
            <span>tahan ±<b>{pm.t >= 1 ? fmtDuration(pm.hours(cap)) : '…'}</b></span>
          </label>
          {sim.rt.sleep.active && (
            <div className="note">Chip ESP32 saat deep sleep hanya ±10 µA; papan DevKit tetap ±6 mA karena regulator dan chip USB. Produk baterai memakai papan tanpa keduanya.</div>
          )}
        </>
      )}
    </div>
  );
}

/** status tidur ESP32 (deep sleep) dan isi flash NVS (Preferences) */
function Esp32Status() {
  useLive(() => {
    const sl = sim.rt.sleep;
    return `${live.running}|${sl.active}|${sl.boots}|${sl.cause}|${Math.round(sl.until / 1e5)}|${Math.round(live.clock / 1e5)}|${sim.rt.nvsVersion}`;
  }, 200);
  const sl = sim.rt.sleep;
  const [open, setOpen] = useState(false);
  const nvs = [...sim.rt.nvs].flatMap(([ns, m]) => [...m].map(([k, e]) => ({ ns, k, e })));
  const cause = sl.cause === 4 ? 'timer' : sl.cause === 2 ? 'tombol (ext0)' : sl.cause === 5 ? 'sentuhan' : 'daya/reset';
  const left = sl.active && Number.isFinite(sl.until) ? Math.max(0, (sl.until - live.clock) / 1e6) : null;
  const fmt = (e: { t: string; v: number | string }) =>
    e.t === 'str' ? `"${String(e.v).slice(0, 40)}${String(e.v).length > 40 ? '…' : ''}"` : e.t === 'f32' || e.t === 'f64' ? String(+Number(e.v).toFixed(4)) : String(e.v);
  return (
    <>
      {live.running && (sl.active || sl.boots > 1) && (
        <div className={`sleepmon ${sl.active ? 'on' : ''}`}>
          {sl.active ? (
            <b>💤 Deep sleep{left !== null ? ` · bangun ±${left.toFixed(1)} dtk lagi` : ''}</b>
          ) : (
            <b>Boot #{sl.boots} · bangun oleh {cause}</b>
          )}
        </div>
      )}
      <div className="nvsmon">
        <button type="button" className="nvs-head" onClick={() => setOpen(!open)} aria-expanded={open}>
          <span>Flash NVS (Preferences)</span>
          <b>{nvs.length} kunci</b>
        </button>
        {open && (
          <>
            {nvs.length ? (
              <div className="nvs-grid">
                {nvs.slice(0, 40).map(({ ns, k, e }) => (
                  <div key={ns + '/' + k} className="nvs-row" title={`tipe ${e.t}`}>
                    <span>{ns}/<b>{k}</b></span>
                    <code>{fmt(e)}</code>
                  </div>
                ))}
              </div>
            ) : (
              <div className="note">Kosong. Data dari <code>prefs.putInt()</code> dan sejenisnya tetap tersimpan walau daya dicabut.</div>
            )}
            {nvs.length > 0 && (
              <button type="button" className="btn" onClick={() => sim.clearNvs()} title="Seperti menghapus flash (erase) ESP32">
                <span>Hapus isi flash</span>
              </button>
            )}
          </>
        )}
      </div>
    </>
  );
}

/** pilihan alamat I²C modul (jumper/solder di papan modul) */
function I2cAddr({ value, options, onChange, what }: { value: number; options: number[]; onChange: (v: number) => void; what: string }) {
  const hx = (n: number) => '0x' + n.toString(16).toUpperCase();
  return (
    <div className="ctl">
      <span className="ctl-top"><span>Alamat I²C {what}</span></span>
      <div className="row" role="radiogroup" aria-label={`Alamat I²C ${what}`}>
        {options.map((a) => (
          <button key={a} type="button" role="radio" aria-checked={value === a} className={`btn ${value === a ? 'on' : ''}`} onClick={() => onChange(a)}>
            <span>{hx(a)}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

/** angka terukur komponen dasar (Lab Listrik) */
function DasarReadout({ id, rows }: { id: string; rows: [string, (o: Record<string, any>) => string][] }) {
  useLive(() => JSON.stringify(rows.map(([, f]) => f(live.parts[id] ?? {}))), 150);
  const o = live.parts[id] ?? {};
  return (
    <div className="wifi-grid dasar-read">
      {rows.map(([k, f]) => (
        <span key={k} style={{ display: 'contents' }}><span>{k}</span><b>{f(o)}</b></span>
      ))}
    </div>
  );
}
const fmtA = (i: number) => {
  const a = Math.abs(Number(i) || 0);
  return a >= 1 ? `${a.toFixed(2)} A` : a >= 0.001 ? `${(a * 1000).toFixed(1)} mA` : `${(a * 1e6).toFixed(0)} µA`;
};
const fmtV = (v: number) => `${(Number(v) || 0).toFixed(2)} V`;

const KEYPAD_KEYS = [
  '1', '2', '3', 'A',
  '4', '5', '6', 'B',
  '7', '8', '9', 'C',
  '*', '0', '#', 'D',
];

/**
 * Pulsa "gerakan" PIR hidup di luar komponen: bila panel ditutup sebelum 2 detik,
 * sensor tetap kembali ke "tidak ada gerakan" (tidak tersangkut menyala).
 */
const pirTimers = new Map<string, ReturnType<typeof setTimeout>>();
function pulsePir(partId: string) {
  const prev = pirTimers.get(partId);
  if (prev) clearTimeout(prev);
  useLab.getState().setProp(partId, 'motion', true);
  pirTimers.set(
    partId,
    setTimeout(() => {
      pirTimers.delete(partId);
      useLab.getState().setProp(partId, 'motion', false);
    }, 2000),
  );
}
function cancelPirPulse(partId: string) {
  const t = pirTimers.get(partId);
  if (t) clearTimeout(t);
  pirTimers.delete(partId);
}

function Controls({ part }: { part: PartInst }) {
  const set = (k: string, v: any) => useLab.getState().setProp(part.id, k, v);
  const usb = useLab((s) => s.usb);
  const hasEsp32 = useLab((s) => Object.values(s.parts).some((p) => p.type === 'esp32'));
  const o = useLive(() => {
    const l = live.parts[part.id];
    if (part.type === 'servo') return Math.round(l?.angle ?? 90);
    if (part.type === 'motor') return Math.round(l?.rpm ?? 0) + (l?.weak ? 0.5 : 0);
    if (part.type === 'ultrasonic') {
      if (robot.bounded && sim.motors()) return Math.round(robot.dist);
      // tandon: jarak permukaan air berubah oleh pompa (fisika rangkaian)
      if (part.props.tank) return Math.round(Number(l?.distance ?? part.props.distance));
      return -1;
    }
    if (part.type === 'dht') return Math.round(Number(l?.temp ?? part.props.temp) * 10) / 10;
    if (part.type === 'mq2') return Math.round(Number(l?.ppm ?? part.props.ppm ?? 150));
    if (part.type === 'touchpad') return Math.round(Number(l?.value ?? 0));
    if (part.type === 'sr595') return Number(l?.q ?? 0);
    if (part.type === 'hx711') return Math.round(Number(l?.grams ?? part.props.grams ?? 0));
    if (part.type === 'stepper') return Math.round(Number(l?.angle ?? 0));
    if (part.type === 'relay') return l?.on ? 1 : 0;
    if (part.type === 'pump') return l?.on ? 1 : 0;
    if (part.type === 'soil') return Math.round(l?.moisture ?? part.props.moisture ?? 25);
    if (part.type === 'neopixel') return Array.isArray(l?.pixels) ? l.pixels.filter((c: number) => c !== 0).length : 0;
    return 0;
  });
  switch (part.type) {
    case 'uno': {
      return (
        <>
          <PinMonitor kind="uno" />
          <PowerPanel />
          <button className="btn" onClick={() => useLab.getState().toggleUsb()} title="Klik untuk mencabut atau memasang kabel USB">
            <span>{usb ? 'Cabut kabel USB' : 'Pasang kabel USB'}</span>
          </button>
        </>
      );
    }
    case 'esp32': {
      return (
        <>
          <PinMonitor kind="esp32" />
          <WifiMonitor />
          <div className="ctl">
            <span className="ctl-top"><span>Sinyal router WiFi</span></span>
            <div className="row" role="radiogroup" aria-label="Kualitas sinyal router WiFi">
              {([['kuat', 'Kuat'], ['lemah', 'Lemah'], ['mati', 'Router mati']] as const).map(([k, lbl]) => (
                <button
                  key={k}
                  type="button"
                  role="radio"
                  aria-checked={(part.props.wifiSignal ?? 'kuat') === k}
                  className={`btn ${(part.props.wifiSignal ?? 'kuat') === k ? 'on' : ''}`}
                  onClick={() => set('wifiSignal', k)}
                >
                  <span>{lbl}</span>
                </button>
              ))}
            </div>
            {live.running && (part.props.wifiSignal ?? 'kuat') !== 'mati' && (
              <button type="button" className="btn" onClick={() => sim.rt.routerOutage(10)} title="Router mati 10 detik lalu menyala lagi — uji kode sambung ulang">
                <span>Restart router (10 dtk)</span>
              </button>
            )}
          </div>
          <Esp32Status />
          <PowerPanel />
          <label className="ctl">
            <span className="ctl-top"><span>Jam awal internet (NTP)</span></span>
            <input
              type="text"
              className="text-input"
              value={String(part.props.ntpTime ?? '')}
              placeholder="kosong = jam nyata (mis. 06:30)"
              maxLength={8}
              onChange={(e) => set('ntpTime', e.target.value.replace(/[^0-9:]/g, ''))}
              aria-label="Jam awal NTP (HH:MM atau HH:MM:SS); kosong = jam nyata"
            />
          </label>
          <label className="ctl">
            <span className="ctl-top"><span>Balasan server (HTTP GET)</span></span>
            <input
              type="text"
              className="text-input"
              value={String(part.props.serverReply ?? '')}
              placeholder='{"status":"ok"}'
              maxLength={200}
              onChange={(e) => set('serverReply', e.target.value)}
              aria-label="Balasan server untuk HTTP GET"
            />
          </label>
          <button className="btn" onClick={() => useLab.getState().toggleUsb()} title="Klik untuk mencabut atau memasang kabel USB">
            <span>{usb ? 'Cabut kabel USB' : 'Pasang kabel USB'}</span>
          </button>
        </>
      );
    }
    case 'led':
      return (
        <div className="swatches" role="group" aria-label="Warna LED">
          {Object.entries(LED_COLORS).map(([k, c]) => (
            <button
              key={k}
              className={part.props.color === k ? 'on' : ''}
              style={{ ['--c' as any]: c.hex }}
              onClick={() => set('color', k)}
              title={c.name}
              aria-label={c.name}
            />
          ))}
        </div>
      );
    case 'button':
      return (
        <div className="row">
          <button
            className={`btn press ${part.props.pressed ? 'is-down' : ''}`}
            aria-pressed={part.props.latch ? !!part.props.pressed : undefined}
            onPointerDown={() => set('pressed', part.props.latch ? !part.props.pressed : true)}
            onPointerUp={() => !part.props.latch && set('pressed', false)}
            onPointerCancel={() => !part.props.latch && part.props.pressed && set('pressed', false)}
            onPointerLeave={() => !part.props.latch && part.props.pressed && set('pressed', false)}
            onKeyDown={(e) => {
              if (e.key !== ' ' && e.key !== 'Enter') return;
              e.preventDefault();
              if (part.props.latch) set('pressed', !part.props.pressed);
              else if (!part.props.pressed) set('pressed', true);
            }}
            onKeyUp={(e) => {
              if ((e.key === ' ' || e.key === 'Enter') && !part.props.latch) set('pressed', false);
            }}
          >
            <span>{part.props.latch ? (part.props.pressed ? 'Terkunci: ditekan' : 'Klik untuk menekan') : 'Tahan untuk menekan'}</span>
          </button>
          <label className="check">
            <input type="checkbox" checked={!!part.props.latch} onChange={(e) => { set('latch', e.target.checked); if (!e.target.checked) set('pressed', false); }} />
            <span>Kunci</span>
          </label>
        </div>
      );
    case 'pot':
      return (
        <Slider label="Putaran kenop" unit="%" min={0} max={100} value={Math.round((part.props.value ?? 0.5) * 100)} onChange={(v) => set('value', v / 100)} />
      );
    case 'ultrasonic':
      if (part.props.tank) {
        const h = Number(part.props.tankHeight) || 100;
        const level = Math.round(Math.max(0, Math.min(100, ((h - o) / h) * 100)));
        return (
          <>
            <div className="meter"><span>Isi tandon</span><b>{level}% · {o} cm ke air</b></div>
            <Slider label="Jarak awal ke permukaan air" unit=" cm" min={5} max={h} value={Math.round(part.props.distance)} onChange={(v) => set('distance', v)} />
            <div className="note">Pompa yang menyala menaikkan air (jarak mengecil); saat mati, air terpakai perlahan.</div>
          </>
        );
      }
      return o >= 0 ? (
        <div className="note">Jarak dikendalikan <b>Arena</b>: {o} cm. Matikan Arena di peta lintasan untuk menggeser balok sendiri.</div>
      ) : (
        <Slider label="Jarak benda" unit=" cm" min={2} max={200} value={Math.round(part.props.distance)} onChange={(v) => set('distance', v)} />
      );
    case 'ldr':
      return (
        <>
          <label className="check">
            <input type="checkbox" checked={!!part.props.covered} onChange={(e) => set('covered', e.target.checked)} />
            <span>Tutup sensor dengan jari</span>
          </label>
          <div className="note">Terang-gelap mengikuti penggeser <b>Lampu ruang</b> di bilah atas.</div>
        </>
      );
    case 'dht':
      return (
        <>
          {part.props.thermal && <div className="meter"><span>Suhu terukur</span><b>{o.toFixed(1)} °C</b></div>}
          <Slider
            label={part.props.thermal ? 'Suhu ruang (awal)' : 'Suhu udara'}
            unit=" °C" min={0} max={50} step={0.5} value={part.props.temp} onChange={(v) => set('temp', v)}
          />
          <Slider label="Kelembapan" unit=" %" min={20} max={95} value={part.props.hum} onChange={(v) => set('hum', v)} />
          {part.props.thermal && (
            <div className="note">Pemanas yang menyala menaikkan suhu perlahan; kipas mempercepat pendinginan ke suhu ruang.</div>
          )}
        </>
      );
    case 'resistor': {
      const ohm = Number(part.props.ohm) || 220;
      const bands = resistorBands(ohm);
      return (
        <>
          <label className="ctl">
            <span className="ctl-top"><span>Nilai hambatan</span><b>{fmtOhm(ohm)}</b></span>
            <select className="text-input" value={ohm} onChange={(e) => set('ohm', Number(e.target.value))} aria-label="Nilai resistor">
              {RESISTOR_VALUES.map((r) => <option key={r} value={r}>{fmtOhm(r)}</option>)}
            </select>
          </label>
          <div className="bands" aria-label={`Gelang warna: ${bands.map((b) => BAND_NAMES[b]).join(', ')}, emas`}>
            {[...bands, -1].map((b, i) => (
              <span key={i} title={b < 0 ? 'emas (toleransi ±5%)' : BAND_NAMES[b]} style={{ background: b < 0 ? '#c9a23a' : BAND_COLORS[b] }} />
            ))}
            <em>{bands.map((b) => BAND_NAMES[b]).join(' · ')} · emas</em>
          </div>
          <DasarReadout id={part.id} rows={[['Tegangan', (o) => fmtV(o.v)], ['Arus', (o) => fmtA(o.i)], ['Daya', (o) => `${((o.p ?? 0) * 1000).toFixed(1)} mW${o.hot ? ' 🔥' : ''}`]]} />
        </>
      );
    }
    case 'ledbare':
      return (
        <>
          <div className="swatches" role="group" aria-label="Warna LED">
            {Object.entries(LED_COLORS).map(([k, c]) => (
              <button key={k} className={part.props.color === k ? 'on' : ''} style={{ ['--c' as any]: c.hex }} onClick={() => set('color', k)} title={c.name} aria-label={c.name} />
            ))}
          </div>
          <DasarReadout id={part.id} rows={[['Tegangan maju', (o) => fmtV(o.v)], ['Arus', (o) => fmtA(o.i)], ['Keadaan', (o) => (o.burnt ? 'PUTUS' : o.rev ? 'terbalik (tidak menyala)' : (o.b ?? 0) > 0.05 ? 'menyala' : 'padam')]]} />
          <button className="btn" onClick={() => sim.circuit.analog.repair(part.id)} title="Pasang LED baru bila yang lama putus">
            <span>Ganti LED</span>
          </button>
          <div className="note">Kaki panjang (<b>A+</b>) ke sisi positif, kaki pendek (<b>K−</b>) ke negatif. Arus aman ±10–20 mA: pakai resistor seri, mis. 220 Ω dari 5 V.</div>
        </>
      );
    case 'lamp':
      return <DasarReadout id={part.id} rows={[['Tegangan', (o) => fmtV(o.v)], ['Arus', (o) => fmtA(o.i)], ['Daya', (o) => `${((o.p ?? 0) * 1000).toFixed(0)} mW dari 600 mW`]]} />;
    case 'switch':
      return (
        <>
          <button className={`btn ${part.props.closed ? 'on' : ''}`} aria-pressed={!!part.props.closed} onClick={() => set('closed', !part.props.closed)}>
            <span>{part.props.closed ? 'ON — tersambung' : 'OFF — terputus'}</span>
          </button>
          <DasarReadout id={part.id} rows={[['Arus lewat', (o) => fmtA(o.i)]]} />
        </>
      );
    case 'pushbtn':
      return (
        <div className="row">
          <button className={`btn press ${part.props.pressed ? 'is-down' : ''}`} onPointerDown={() => set('pressed', true)} onPointerUp={() => set('pressed', false)} onPointerLeave={() => part.props.pressed && set('pressed', false)}>
            <span>Tahan untuk menekan</span>
          </button>
        </div>
      );
    case 'cellpack': {
      const v = Number(part.props.v) || 3;
      return (
        <>
          <div className="ctl">
            <span className="ctl-top"><span>Jenis baterai</span><b>{v} V</b></span>
            <div className="row" role="radiogroup" aria-label="Jenis baterai">
              {[1.5, 3, 4.5, 6, 9].map((x) => (
                <button key={x} type="button" role="radio" aria-checked={v === x} className={`btn ${v === x ? 'on' : ''}`} onClick={() => set('v', x)}>
                  <span>{x === 9 ? '9 V' : `${x / 1.5}×AA`}</span>
                </button>
              ))}
            </div>
          </div>
          <DasarReadout id={part.id} rows={[['Tegangan jepit', (o) => fmtV(o.v)], ['Arus keluar', (o) => fmtA(o.i)]]} />
        </>
      );
    }
    case 'capacitor': {
      const uf = Number(part.props.uf) || 100;
      return (
        <>
          <div className="ctl">
            <span className="ctl-top"><span>Kapasitas</span><b>{uf} µF</b></span>
            <div className="row" role="radiogroup" aria-label="Kapasitas kapasitor">
              {[10, 47, 100, 470, 1000].map((x) => (
                <button key={x} type="button" role="radio" aria-checked={uf === x} className={`btn ${uf === x ? 'on' : ''}`} onClick={() => set('uf', x)}>
                  <span>{x}</span>
                </button>
              ))}
            </div>
          </div>
          <DasarReadout id={part.id} rows={[['Tegangan', (o) => fmtV(o.v)], ['Arus', (o) => fmtA(o.i)]]} />
          <button className="btn" onClick={() => sim.circuit.analog.discharge(part.id)}><span>Kosongkan muatan</span></button>
        </>
      );
    }
    case 'diode':
      return <DasarReadout id={part.id} rows={[['Tegangan A→K', (o) => fmtV(o.v)], ['Arus', (o) => fmtA(o.i)]]} />;
    case 'ldrbare':
      return (
        <>
          <DasarReadout id={part.id} rows={[['Hambatan', (o) => (o.r ? fmtOhm(o.r) : '—')]]} />
          <div className="note">Atur cahaya ruang dengan penggeser lampu di bilah atas: makin gelap, hambatan makin besar.</div>
        </>
      );
    case 'multimeter': {
      const mode = String(part.props.mode ?? 'V');
      return (
        <>
          <div className="ctl">
            <span className="ctl-top"><span>Sakelar putar</span></span>
            <div className="row" role="radiogroup" aria-label="Mode multimeter">
              {([['V', 'V ⎓ Tegangan'], ['A', 'mA ⎓ Arus'], ['R', 'Ω Hambatan'], ['beep', '♪ Sambung']] as const).map(([k, lbl]) => (
                <button key={k} type="button" role="radio" aria-checked={mode === k} className={`btn ${mode === k ? 'on' : ''}`} onClick={() => set('mode', k)}>
                  <span>{lbl}</span>
                </button>
              ))}
            </div>
          </div>
          <DasarReadout id={part.id} rows={[['Layar', (o) => `${o.text ?? '—'} ${o.unit ?? ''}`], ['Catatan', (o) => (o.fuse ? 'sekring putus' : o.note || '—')]]} />
          <button className="btn" onClick={() => sim.circuit.analog.repair(part.id)}><span>Ganti sekring</span></button>
          <div className="note">
            <b>V</b>: kabel merah ke lubang <b>VΩ</b>, hitam ke <b>COM</b>, pasang <b>paralel</b>. <b>mA</b>: pakai lubang <b>mA</b>, putus rangkaian lalu pasang <b>seri</b>. <b>Ω</b>: hanya saat rangkaian tidak bertegangan.
          </div>
        </>
      );
    }
    case 'touchpad':
      return (
        <>
          <div className="meter"><span>Nilai touchRead()</span><b>{o}</b></div>
          <div className="row">
            <button
              className={`btn press ${part.props.touched ? 'is-down' : ''}`}
              onPointerDown={() => setTouch(part.id, true)}
              onPointerUp={() => setTouch(part.id, false)}
              onPointerLeave={() => part.props.touched && setTouch(part.id, false)}
              onKeyDown={(e) => { if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) setTouch(part.id, true); }}
              onKeyUp={(e) => { if (e.key === ' ' || e.key === 'Enter') setTouch(part.id, false); }}
            >
              <span>Tahan untuk menyentuh</span>
            </button>
          </div>
          <div className="note">Jari di pelat menurunkan <code>touchRead()</code> dari ±70 menjadi ±12. Pakai ambang, mis. <code>if (touchRead(T0) &lt; 30)</code>.</div>
        </>
      );
    case 'mq2':
      return (
        <>
          <div className="meter"><span>Kadar gas</span><b>{o} ppm</b></div>
          <label className="check">
            <input type="checkbox" checked={!!part.props.leak} onChange={(e) => set('leak', e.target.checked)} />
            <span>Kebocoran gas LPG</span>
          </label>
          <Slider label="Kadar gas dasar" unit=" ppm" min={100} max={5000} step={50} value={Math.round(part.props.ppm ?? 150)} onChange={(v) => set('ppm', v)} />
          <div className="note">Saat bocor, kadar gas naik terus; kipas exhaust yang menyala membuangnya keluar ruangan.</div>
        </>
      );
    case 'rain':
      return (
        <>
          <Slider label="Intensitas hujan" unit=" %" min={0} max={100} value={Math.round(part.props.wet ?? 0)} onChange={(v) => set('wet', v)} />
          <div className="note">Nilai <code>analogRead()</code> tinggi saat pelat kering dan turun saat basah. <b>DO</b> menjadi LOW saat hujan.</div>
        </>
      );
    case 'rfid': {
      const cur = String(part.props.card ?? '');
      return (
        <>
          <div className="meter"><span>Kartu di atas pembaca</span><b>{cur || '—'}</b></div>
          <div className="card-list" role="group" aria-label="Tempelkan kartu RFID">
            {RFID_CARDS.map((c) => (
              <button
                key={c.uid}
                type="button"
                className={`btn ${cur === c.uid ? 'on' : ''}`}
                onClick={() => set('card', cur === c.uid ? '' : c.uid)}
                title={`UID ${c.uid}`}
              >
                <span>{cur === c.uid ? 'Angkat' : 'Tempel'} · {c.name}</span>
              </button>
            ))}
          </div>
          <div className="note">RC522 bekerja di <b>3,3 V</b>. Sambungkan lewat SPI: SDA→D10, SCK→D13, MOSI→D11, MISO→D12, RST→D9.</div>
        </>
      );
    }
    case 'hx711':
      return (
        <>
          <div className="meter"><span>Berat di wadah</span><b>{o} g</b></div>
          <Slider label="Beban awal" unit=" g" min={0} max={1000} step={5} value={Math.round(part.props.grams ?? 0)} onChange={(v) => set('grams', v)} />
          <div className="note">Panggil <code>scale.tare()</code> saat wadah kosong, lalu <code>get_units()</code> untuk membaca gram.</div>
        </>
      );
    case 'stepper':
      return (
        <>
          <div className="meter"><span>Posisi poros</span><b>{o}°</b></div>
          <div className="note">28BYJ-48: <b>2048 langkah</b> per putaran (mode full-step). Driver ULN2003 menyalakan kumparan A–D bergantian.</div>
        </>
      );
    case 'servo': {
      const kind = (part.props.kind as string) || 'arm';
      return (
        <>
          <div className="meter"><span>Sudut lengan</span><b>{o}°</b></div>
          <div className="kind-chips" role="group" aria-label="Jenis servo">
            {Object.entries(SERVO_KINDS).map(([k, info]) => (
              <button
                key={k}
                className={`chip ${kind === k ? 'on' : ''}`}
                onClick={() => set('kind', k)}
                title={info.desc}
              >
                {info.name}
              </button>
            ))}
          </div>
        </>
      );
    }
    case 'motor': {
      const rpm = Math.trunc(o);
      const weak = o !== rpm;
      return (
        <>
          <div className="meter"><span>Putaran roda</span><b>{rpm} rpm</b></div>
          {weak && <div className="note warn">Pin Arduino tidak kuat memutar motor — pakai driver L298N.</div>}
          <label className="check">
            <input type="checkbox" checked={!!part.props.flip} onChange={(e) => set('flip', e.target.checked)} />
            <span>Roda di sisi sebaliknya</span>
          </label>
        </>
      );
    }
    case 'l298n':
      return <div className="note">Pin ENA/ENB yang dibiarkan kosong dianggap terpasang jumper (laju penuh).</div>;
    case 'battery':
      return <div className="meter"><span>Tegangan</span><b>6.0 V</b></div>;
    case 'breadboard':
      return <div className="note">Setiap kolom 5 lubang (<b>a–e</b> atau <b>f–j</b>) terhubung vertikal. Rel <b>+</b> dan <b>−</b> terhubung horizontal.</div>;
    case 'lcd':
      return (
        <>
          <I2cAddr value={Number(part.props.addr ?? 0x27)} options={[0x27, 0x3f]} onChange={(v) => set('addr', v)} what="LCD (PCF8574 / PCF8574A)" />
          <div className="note">
            Gunakan pustaka <code>#include &lt;LiquidCrystal_I2C.h&gt;</code>. Sambung{' '}
            <b>{hasEsp32 ? 'SDA → D21' : 'SDA → A4'}</b> dan <b>{hasEsp32 ? 'SCL → D22' : 'SCL → A5'}</b>.
          </div>
        </>
      );
    case 'sr595': {
      const q = o | 0;
      return (
        <>
          <div className="meter"><span>Isi latch (Q7…Q0)</span><b><code>{q.toString(2).padStart(8, '0')}</code> · {q}</b></div>
          <div className="note">
            <code>digitalWrite(STCP, LOW); shiftOut(DS, SHCP, MSBFIRST, nilai); digitalWrite(STCP, HIGH);</code> — bit 7 nilai menyala di Q7.
            PWM pada <b>OE</b> meredupkan semua LED.
          </div>
        </>
      );
    }
    case 'seg7':
      return <div className="note">Gunakan pustaka <code>#include &lt;TM1637Display.h&gt;</code> dengan <code>TM1637Display(CLK, DIO)</code>.</div>;
    case 'oled':
      return (
        <>
          <I2cAddr value={Number(part.props.addr ?? 0x3c)} options={[0x3c, 0x3d]} onChange={(v) => set('addr', v)} what="OLED SSD1306" />
          <div className="note">
            Gunakan pustaka <code>#include &lt;Adafruit_SSD1306.h&gt;</code>. Sambung{' '}
            <b>{hasEsp32 ? 'SDA → D21' : 'SDA → A4'}</b> dan <b>{hasEsp32 ? 'SCL → D22' : 'SCL → A5'}</b>.
          </div>
        </>
      );
    case 'neopixel': {
      const px: number[] = Array.isArray(live.parts[part.id]?.pixels) ? live.parts[part.id].pixels : [];
      return (
        <>
          <div className="meter"><span>LED aktif</span><b>{o} / 12</b></div>
          <div className="np-dots" aria-label="Pratinjau NeoPixel">
            {Array.from({ length: 12 }, (_, i) => {
              const c = live.running && live.parts[part.id]?.on ? (px[i] ?? 0) : 0;
              const hex = c ? `#${c.toString(16).padStart(6, '0')}` : 'transparent';
              return <i key={i} style={{ background: hex }} title={`LED ${i}`} />;
            })}
          </div>
          <div className="note">Gunakan pustaka <code>#include &lt;Adafruit_NeoPixel.h&gt;</code> dengan pin sinyal <b>DIN</b>.</div>
        </>
      );
    }
    case 'keypad':
      return (
        <div className="keypad-grid" role="group" aria-label="Tombol Keypad 4x4">
          {KEYPAD_KEYS.map((k) => (
            <button
              key={k}
              type="button"
              className={`kp-btn ${part.props.activeKey === k ? 'on' : ''} ${'ABCD'.includes(k) ? 'fn' : k === '*' || k === '#' ? 'sym' : ''}`}
              onPointerDown={() => set('activeKey', k)}
              onPointerUp={() => set('activeKey', '')}
              onPointerLeave={() => part.props.activeKey === k && set('activeKey', '')}
              onPointerCancel={() => part.props.activeKey === k && set('activeKey', '')}
            >
              {k}
            </button>
          ))}
        </div>
      );
    case 'pir':
      return (
        <>
          <label className="check">
            <input
              type="checkbox"
              checked={!!part.props.motion}
              onChange={(e) => {
                cancelPirPulse(part.id);
                set('motion', e.target.checked);
              }}
            />
            <span>Gerakan terdeteksi</span>
          </label>
          <button
            type="button"
            className="btn"
            onClick={() => pulsePir(part.id)}
          >
            <span>Picu gerakan (2 dtk)</span>
          </button>
        </>
      );
    case 'relay':
      return (
        <>
          <div className="meter"><span>Status sakelar</span><b>{o ? 'Aktif / Tertutup' : 'Siaga / Terbuka'}</b></div>
          <div className="note">Terminal <b>COM</b> terhubung ke <b>NO</b> saat <b>IN</b> diberi HIGH, atau ke <b>NC</b> saat siaga.</div>
        </>
      );
    case 'ir':
      return robot.track && sim.motors() ? (
        <div className="note">
          Sensor dikendalikan <b>Lintasan</b>: <b>{live.parts[part.id]?.line ? 'Di atas garis hitam' : 'Di luar garis'}</b>.
        </div>
      ) : (
        <label className="check">
          <input type="checkbox" checked={!!part.props.onLine} onChange={(e) => set('onLine', e.target.checked)} />
          <span>Di atas garis hitam</span>
        </label>
      );
    case 'joystick': {
      const jx = Number(part.props.x) || 0;
      const jy = Number(part.props.y) || 0;
      const updateJoy = (e: React.PointerEvent<HTMLDivElement>) => {
        const rect = e.currentTarget.getBoundingClientRect();
        const nx = Math.max(-1, Math.min(1, ((e.clientX - rect.left) / rect.width) * 2 - 1));
        const ny = Math.max(-1, Math.min(1, -(((e.clientY - rect.top) / rect.height) * 2 - 1)));
        set('x', Math.round(nx * 100) / 100);
        set('y', Math.round(ny * 100) / 100);
      };
      return (
        <>
          <div
            className="joy-pad"
            role="slider"
            aria-label="Pad joystick 2-sumbu"
            aria-valuetext={`X ${jx.toFixed(2)}, Y ${jy.toFixed(2)}`}
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              updateJoy(e);
            }}
            onPointerMove={(e) => {
              if (e.buttons) updateJoy(e);
            }}
          >
            <span
              className={`joy-stick ${part.props.sw ? 'sw' : ''}`}
              style={{ left: `${(jx * 0.5 + 0.5) * 100}%`, top: `${(-jy * 0.5 + 0.5) * 100}%` }}
            />
          </div>
          <div className="joy-row">
            <button type="button" className="btn" onClick={() => { set('x', 0); set('y', 0); }}>
              <span>Tengah</span>
            </button>
            <label className="check">
              <input type="checkbox" checked={!!part.props.sw} onChange={(e) => set('sw', e.target.checked)} />
              <span>Tekan tombol (SW)</span>
            </label>
          </div>
        </>
      );
    }
    case 'soil':
      return (
        <>
          <div className="meter"><span>Kelembapan tanah</span><b>{o}%</b></div>
          <Slider
            label="Kelembapan awal"
            unit="%"
            min={0}
            max={100}
            value={Math.round(part.props.moisture ?? 25)}
            onChange={(v) => set('moisture', v)}
          />
          <div className="note">Nilai <code>analogRead()</code> tinggi saat tanah kering, dan rendah saat basah.</div>
        </>
      );
    case 'pump':
      return (
        <>
          <div className="meter"><span>Status pompa</span><b>{o ? 'Menyiram' : 'Berhenti'}</b></div>
          <div className="note">Gunakan modul <b>Relay</b> untuk menyalakan pompa air agar aman dari arus berlebih.</div>
          <PumpDose part={part} />
        </>
      );
    case 'photogate':
    case 'freefall':
    case 'pendulum':
    case 'optbench':
      return <LabControls part={part} />;
    case 'pulse':
    case 'ph':
    case 'tds':
    case 'solar':
    case 'rtc':
    case 'mic':
      return <SekolahControls part={part} />;
    default:
      return null;
  }
}

export function Inspector() {
  const part = useLab((s) => (s.sel?.kind === 'part' ? s.parts[s.sel.id] : undefined));
  const wires = useLab((s) => s.wires);
  const parts = useLab((s) => s.parts);
  const wireId = useLab((s) => (s.sel?.kind === 'wire' ? s.sel.id : null));
  if (wireId) {
    const w = wires.find((x) => x.id === wireId);
    if (!w) return null;
    const a = endLabel(parts, w.a);
    const b = endLabel(parts, w.b);
    return (
      <section className="inspector" aria-label="Kabel terpilih">
        <header>
          <span className="insp-ico"><i className="wire-dot" style={{ background: w.color }} /></span>
          <div>
            <b>Kabel jumper</b>
            <i>WIRE</i>
          </div>
          <button className="x" onClick={() => useLab.getState().select(null)} aria-label="Tutup"><IcClose size={14} /></button>
        </header>
        <ul className="links solo">
          <li>
            <span>{a.part}</span>
            <code>{a.pin}</code>
            <span className="arrow">→</span>
            <span>{b.part}</span>
            <code>{b.pin}</code>
          </li>
        </ul>
        <div className="wire-swatches" role="group" aria-label="Warna kabel">
          {Object.entries(WIRE).map(([name, hex]) => (
            <button
              key={name}
              className={w.color === hex ? 'on' : ''}
              style={{ ['--c' as any]: hex }}
              onClick={() => useLab.getState().setWireColor(w.id, hex)}
              title={`Warna ${name}`}
              aria-label={`Warna kabel ${name}`}
            />
          ))}
        </div>
        <footer>
          <button className="btn btn-danger" onClick={() => useLab.getState().removeWire(w.id)} title="Lepas kabel (Delete)">
            <IcTrash size={14} />
            <span>Lepas kabel</span>
          </button>
        </footer>
      </section>
    );
  }
  if (!part) return null;
  const def = CATALOG[part.type];
  const st = useLab.getState;
  const links = def.pins
    .map((pin) => {
      const k = pinKey(part.id, pin.id);
      const others = wires.filter((w) => w.a === k || w.b === k).map((w) => endLabel(parts, w.a === k ? w.b : w.a));
      return { pin, others };
    })
    .filter((l) => l.others.length > 0);

  return (
    <section className="inspector" aria-label="Komponen terpilih">
      <header>
        <span className="insp-ico"><PartIcon type={part.type} size={26} /></span>
        <div>
          <b>{def.name}</b>
          <i>{def.code}</i>
        </div>
        <button className="x" onClick={() => st().select(null)} aria-label="Tutup"><IcClose size={14} /></button>
      </header>
      <p className="insp-desc">{def.desc}</p>
      <div className="insp-ctl"><Controls part={part} /></div>
      {links.length > 0 && (
        <ul className="links">
          {links.map(({ pin, others }) => (
            <li key={pin.id}>
              <code>{pin.label}</code>
              <span className="arrow">→</span>
              <span>{others.map((o) => `${o.part} ${o.pin}`).join(', ')}</span>
            </li>
          ))}
        </ul>
      )}
      <footer>
        <button className="btn" onClick={() => st().rotatePart(part.id)} title="Putar 90° (R)">
          <IcRotate size={14} />
          <span>Putar</span>
        </button>
        {!isMcu(part.type) && (
          <button className="btn btn-danger" onClick={() => st().removePart(part.id)} title="Hapus (Delete)">
            <IcTrash size={14} />
            <span>Hapus</span>
          </button>
        )}
      </footer>
    </section>
  );
}

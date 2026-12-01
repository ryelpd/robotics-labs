// Ponsel virtual: membuka web server ESP32 (Browser) dan dashboard broker MQTT.
import { useCallback, useEffect, useRef, useState } from 'react';
import { useLab } from '../lab/store';
import { topicMatches, type HttpResponse, type NetSim } from '../sim/net';
import { sim } from '../sim/sim';
import { sanitizeHtml } from './sanitizeHtml';
import { REMOTE_MAC, macStr, type RadioLine } from '../sim/radio';
import { IcClose } from './icons';

const TIMEOUT_MS = 4000;

/** jaringan tiruan milik runtime papan (null bila belum tersedia) */
export const getNet = (): NetSim | null => (sim.rt as unknown as { net?: NetSim }).net ?? null;

/** render ulang saat keadaan jaringan berubah (dibaca berkala, di luar React) */
function useNetVersion(ms = 250): number {
  const [v, setV] = useState(0);
  useEffect(() => {
    const t = setInterval(() => {
      const n = getNet();
      const nv = (n?.version ?? 0) + sim.rt.radio.version * 1e4 + (sim.running ? 1e9 : 0) + (sim.rt.board.wifi.status * 1e7);
      setV((old) => (old === nv ? old : nv));
    }, ms);
    return () => clearInterval(t);
  }, [ms]);
  return v;
}

const PAGE_CSS = `
:host { all: initial; display: block; font: 13px/1.45 system-ui, -apple-system, 'Segoe UI', sans-serif; color: #1d2350; }
* { box-sizing: border-box; max-width: 100%; }
body, div, p { margin: 0 0 8px; }
h1 { font-size: 20px; margin: 4px 0 10px; } h2 { font-size: 16px; } h3 { font-size: 14px; }
button, input[type=submit], input[type=button] { font: inherit; padding: 8px 14px; border-radius: 8px; border: 2px solid #1d2350; background: #ffc93c; margin: 3px; cursor: pointer; }
input, select, textarea { font: inherit; padding: 6px 8px; border-radius: 6px; border: 1.5px solid #8a8fb0; }
a { color: #2b9be0; }
table { border-collapse: collapse; } td, th { padding: 3px 6px; border: 1px solid #d5d7e5; }
pre { white-space: pre-wrap; word-break: break-word; background: #f5f6fb; padding: 8px; border-radius: 6px; }
`;

/** halaman dari ESP32 di Shadow DOM terkurung; tautan & form dialihkan ke server tiruan */
function PageView({ res, onNavigate }: { res: HttpResponse | null; onNavigate: (method: 'GET' | 'POST', url: string, body?: string) => void }) {
  const host = useRef<HTMLDivElement>(null);
  const nav = useRef(onNavigate);
  nav.current = onNavigate;

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    const root = el.shadowRoot ?? el.attachShadow({ mode: 'open' });
    const onClick = (e: Event) => {
      const a = (e.composedPath().find((x) => (x as HTMLElement).tagName === 'A') ?? null) as HTMLAnchorElement | null;
      if (!a) return;
      e.preventDefault();
      const href = a.getAttribute('href');
      if (href && !href.startsWith('#')) nav.current('GET', href);
    };
    const onSubmit = (e: Event) => {
      e.preventDefault();
      const form = e.target as HTMLFormElement;
      const fd = new FormData(form);
      const sub = (e as SubmitEvent).submitter as HTMLButtonElement | HTMLInputElement | null;
      if (sub?.name) fd.append(sub.name, sub.value);
      const params = new URLSearchParams();
      fd.forEach((v, k) => params.append(k, typeof v === 'string' ? v : ''));
      const action = form.getAttribute('action') || '/';
      if ((form.getAttribute('method') || 'get').toLowerCase() === 'post') nav.current('POST', action, params.toString());
      else nav.current('GET', `${action.split('?')[0]}?${params.toString()}`);
    };
    root.addEventListener('click', onClick);
    root.addEventListener('submit', onSubmit);
    return () => {
      root.removeEventListener('click', onClick);
      root.removeEventListener('submit', onSubmit);
    };
  }, []);

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    const root = el.shadowRoot ?? el.attachShadow({ mode: 'open' });
    if (!res) {
      root.innerHTML = '';
      return;
    }
    const isHtml = /html/i.test(res.contentType);
    const body = isHtml
      ? sanitizeHtml(res.body)
      : `<pre>${res.body.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')}</pre>`;
    root.innerHTML = `<style>${PAGE_CSS}</style>${body}`;
  }, [res]);

  return <div ref={host} className="phone-page" />;
}

function Sparkline({ pts }: { pts: { v: number }[] }) {
  if (pts.length < 2) return null;
  const vs = pts.slice(-40).map((p) => p.v);
  const lo = Math.min(...vs);
  const hi = Math.max(...vs);
  const span = hi - lo || 1;
  const d = vs.map((v, i) => `${(i / (vs.length - 1)) * 100},${22 - ((v - lo) / span) * 20}`).join(' ');
  return (
    <svg className="spark" viewBox="0 0 100 24" preserveAspectRatio="none" aria-hidden>
      <polyline points={d} />
    </svg>
  );
}

function BrowserApp() {
  useNetVersion();
  const net = getNet();
  const wifi = sim.rt.board.wifi;
  const ip = wifi.ip && wifi.ip !== '0.0.0.0' ? wifi.ip : '192.168.1.42';
  const [url, setUrl] = useState('/');
  const [res, setRes] = useState<HttpResponse | null>(null);
  const [info, setInfo] = useState('');
  const [busy, setBusy] = useState(false);
  const hist = useRef<string[]>([]);

  const go = useCallback(async (method: 'GET' | 'POST', target: string, body = '', push = true) => {
    const n = getNet();
    if (!n) return;
    const path = target.startsWith('/') || target.startsWith('?') ? target : `/${target}`;
    if (push && method === 'GET') hist.current.push(path);
    setUrl(path);
    setBusy(true);
    const t0 = performance.now();
    const { id, done } = n.request(method, path, body);
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<HttpResponse>((resolve) => {
      timer = setTimeout(() => {
        n.cancel(id);
        resolve({ status: 504, contentType: 'text/plain', body: 'ESP32 tidak menjawab dalam 4 detik.\nPastikan sketsa berjalan dan loop() memanggil server.handleClient() tanpa delay panjang.' });
      }, TIMEOUT_MS);
    });
    const r = await Promise.race([done, timeout]);
    if (timer) clearTimeout(timer);
    setRes(r);
    setBusy(false);
    setInfo(`${method} ${path} · ${r.status} · ${Math.round(performance.now() - t0)} ms`);
  }, []);

  const listening = !!net?.server.listening;
  const wasListening = useRef(false);
  useEffect(() => {
    // server baru saja aktif: buka halaman utama otomatis
    if (listening && !wasListening.current) void go('GET', '/', '', true);
    wasListening.current = listening;
  }, [listening, go]);

  return (
    <div className="phone-app">
      <form
        className="phone-url"
        onSubmit={(e) => {
          e.preventDefault();
          void go('GET', url);
        }}
      >
        <button
          type="button"
          className="phone-ic"
          title="Kembali"
          disabled={hist.current.length < 2 || busy}
          onClick={() => {
            hist.current.pop();
            const prev = hist.current[hist.current.length - 1];
            if (prev) void go('GET', prev, '', false);
          }}
        >
          ‹
        </button>
        <span className="phone-host">http://{ip}</span>
        <input value={url} onChange={(e) => setUrl(e.target.value)} aria-label="Alamat halaman" spellCheck={false} />
        <button type="submit" className="phone-ic" title="Muat" disabled={busy}>↻</button>
      </form>
      {net && net.server.routes.length > 0 && (
        <div className="phone-routes">
          {net.server.routes.map((r) => (
            <button key={r} type="button" onClick={() => void go('GET', r)}>{r}</button>
          ))}
        </div>
      )}
      <div className="phone-screen">
        {!listening && !res ? (
          <div className="phone-empty">
            <b>Web server ESP32 belum aktif</b>
            <span>Jalankan sketsa yang menyambung WiFi lalu memanggil <code>server.begin()</code>.</span>
          </div>
        ) : (
          <PageView res={res} onNavigate={(m, u, b) => void go(m, u, b)} />
        )}
      </div>
      <div className="phone-status">{busy ? 'Memuat…' : info || (listening ? `Server di port ${net?.server.port}` : 'Tidak tersambung')}</div>
    </div>
  );
}

const isToggle = (p: string) => /^(on|off|1|0|true|false|nyala|mati)$/i.test(p.trim());
const flip = (p: string) => {
  const s = p.trim().toLowerCase();
  if (s === 'on') return 'OFF';
  if (s === 'off') return 'ON';
  if (s === '1') return '0';
  if (s === '0') return '1';
  if (s === 'true') return 'false';
  if (s === 'false') return 'true';
  if (s === 'nyala') return 'mati';
  return 'nyala';
};

function MqttApp() {
  useNetVersion();
  const net = getNet();
  const [topic, setTopic] = useState('');
  const [msg, setMsg] = useState('');
  if (!net) return <div className="phone-empty"><span>Jaringan belum siap.</span></div>;
  const m = net.mqtt;
  const subs = m.subs;
  const topics = [...net.topics.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  const sendTopics = subs.filter((s) => !s.includes('#') && !s.includes('+'));
  const send = (t: string, p: string) => {
    if (!net.publish(t, p)) useLab.getState().showToast('warn', 'Topik tidak valid (tidak boleh kosong atau berisi + / #).');
  };
  return (
    <div className="phone-app">
      <div className={`mqtt-head ${m.connected ? 'on' : ''}`}>
        <b>{m.connected ? 'Tersambung' : 'ESP32 belum tersambung ke broker'}</b>
        {m.connected && <span>{m.host || 'broker'}:{m.port} · klien {m.clientId || '—'}</span>}
        {subs.length > 0 && <span>Langganan: {subs.join(', ')}</span>}
      </div>
      <div className="phone-screen mqtt-list">
        {topics.length === 0 && <div className="phone-empty"><span>Belum ada pesan. Sketsa menerbitkan lewat <code>client.publish()</code>.</span></div>}
        {topics.map(([t, st]) => {
          const listened = subs.some((f) => topicMatches(f, t));
          return (
            <div key={t} className={`mqtt-topic ${st.fromDevice ? 'from-device' : 'from-phone'}`}>
              <div className="mqtt-row">
                <code>{t}</code>
                <em>{st.fromDevice ? 'dari ESP32' : 'dari ponsel'}</em>
              </div>
              <div className="mqtt-row">
                <b className="mqtt-val">{st.payload.length > 80 ? `${st.payload.slice(0, 80)}…` : st.payload || '∅'}</b>
                {listened && isToggle(st.payload) && (
                  <button type="button" className="mqtt-toggle" onClick={() => send(t, flip(st.payload))}>
                    Ubah ke {flip(st.payload)}
                  </button>
                )}
              </div>
              <Sparkline pts={st.history} />
            </div>
          );
        })}
      </div>
      {sendTopics.length > 0 && (
        <div className="mqtt-quick">
          {sendTopics.slice(0, 4).map((t) => (
            <span key={t}>
              <code>{t}</code>
              <button type="button" onClick={() => send(t, 'ON')}>ON</button>
              <button type="button" onClick={() => send(t, 'OFF')}>OFF</button>
            </span>
          ))}
        </div>
      )}
      <form
        className="mqtt-send"
        onSubmit={(e) => {
          e.preventDefault();
          send(topic, msg);
        }}
      >
        <input
          value={topic}
          onChange={(e) => setTopic(e.target.value)}
          onFocus={() => {
            if (!topic && sendTopics[0]) setTopic(sendTopics[0]);
          }}
          placeholder="topik, mis. rumah/lampu"
          aria-label="Topik"
        />
        <input value={msg} onChange={(e) => setMsg(e.target.value)} placeholder="pesan" aria-label="Pesan" />
        <button type="submit" className="btn">Kirim</button>
      </form>
    </div>
  );
}

function RadioLog({ lines, empty, me }: { lines: RadioLine[]; empty: string; me: string }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = box.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [lines.length]);
  return (
    <div className="phone-screen radio-log" ref={box} aria-live="polite">
      {lines.length === 0 && <div className="phone-empty"><span>{empty}</span></div>}
      {lines.map((l, i) => (
        <div key={i} className={`radio-line ${l.dir === 'out' ? 'mine' : 'theirs'}`}>
          <em>{l.dir === 'out' ? me : 'ESP32'}</em>
          <span>{l.text || '∅'}</span>
        </div>
      ))}
    </div>
  );
}

function SendBar({ onSend, placeholder, disabled, quick, sent }: { onSend: (t: string) => void; placeholder: string; disabled: boolean; quick: string[]; sent: RadioLine[] }) {
  const [msg, setMsg] = useState('');
  // pesan yang baru dikirim tampil lebih dulu sebagai tombol cepat
  const recent = [...sent].reverse().filter((l) => l.dir === 'out').map((l) => l.text);
  const chips = [...new Set([...recent, ...quick])].filter(Boolean).slice(0, 5);
  return (
    <>
      <div className="radio-quick" role="group" aria-label="Kirim cepat">
        {chips.map((q) => (
          <button key={q} type="button" disabled={disabled} onClick={() => onSend(q)}>{q}</button>
        ))}
      </div>
      <form
        className="mqtt-send"
        onSubmit={(e) => {
          e.preventDefault();
          if (!msg.trim()) return;
          onSend(msg);
          setMsg('');
        }}
      >
        <input value={msg} onChange={(e) => setMsg(e.target.value)} placeholder={placeholder} aria-label="Pesan" disabled={disabled} />
        <button type="submit" className="btn" disabled={disabled}>Kirim</button>
      </form>
    </>
  );
}

/** terminal Bluetooth Serial: pasangkan dengan ESP32 lalu kirim/terima baris teks */
function BtApp() {
  useNetVersion();
  const R = sim.rt.radio;
  const bt = R.bt;
  if (!sim.running || !bt.begun) {
    return <div className="phone-app"><div className="phone-empty"><span>Tidak ada perangkat. Sketsa perlu <code>SerialBT.begin("nama")</code> dari <code>BluetoothSerial.h</code>.</span></div></div>;
  }
  return (
    <div className="phone-app">
      <div className={`mqtt-head ${bt.connected ? 'on' : ''}`}>
        <b>{bt.connected ? `Tersambung ke ${bt.name}` : `Perangkat ditemukan: ${bt.name}`}</b>
        <button type="button" className="mqtt-toggle" onClick={() => (bt.connected ? R.btDisconnect() : R.btConnect())}>
          {bt.connected ? 'Putuskan' : 'Pasangkan'}
        </button>
      </div>
      <RadioLog lines={bt.log} me="Ponsel" empty={bt.connected ? 'Belum ada pesan. Kirim teks — sketsa membacanya dengan SerialBT.read().' : 'Ketuk Pasangkan untuk tersambung.'} />
      <SendBar onSend={(t) => R.btSend(t)} placeholder="ketik perintah, mis. LAMPU ON" disabled={!bt.connected} quick={['LAMPU ON', 'LAMPU OFF', 'SUHU', 'ON', 'OFF']} sent={bt.log} />
    </div>
  );
}

/** ESP32 kedua (virtual) yang berbicara ESP-NOW dengan papan di meja */
function NowApp() {
  useNetVersion();
  const R = sim.rt.radio;
  const n = R.now;
  if (!sim.running || !n.inited) {
    return <div className="phone-app"><div className="phone-empty"><span>ESP-NOW belum aktif. Sketsa perlu <code>WiFi.mode(WIFI_STA)</code> lalu <code>esp_now_init()</code>.</span></div></div>;
  }
  return (
    <div className="phone-app">
      <div className={`mqtt-head ${n.remoteOn ? 'on' : ''}`}>
        <b>ESP32 kedua · {macStr(REMOTE_MAC)}</b>
        <span>Papan di meja: {macStr([0x24, 0x6f, 0x28, 0xab, 0xcd, 0xef])} · {n.peers.length} peer · {n.sent} terkirim</span>
        <label className="radio-pow">
          <input type="checkbox" checked={n.remoteOn} onChange={(e) => R.setRemoteOn(e.target.checked)} />
          <span>ESP32 kedua menyala</span>
        </label>
      </div>
      <RadioLog lines={n.log} me="ESP32 kedua" empty="Belum ada pesan. Papan di meja mengirim dengan esp_now_send(); pesan dari sini memanggil callback penerimanya." />
      <SendBar onSend={(t) => R.remoteSend(t)} placeholder="pesan ke papan di meja" disabled={!n.remoteOn} quick={['BUKA', 'LAMPU', 'ON', 'OFF']} sent={n.log} />
    </div>
  );
}

export function PhonePanel() {
  const open = useLab((s) => s.phoneOpen);
  const hasEsp = useLab((s) => s.order.some((id) => s.parts[id]?.type === 'esp32'));
  const [app, setApp] = useState<'web' | 'mqtt' | 'bt' | 'now'>('web');
  useNetVersion(500);
  if (!open || !hasEsp) return null;
  const wifi = sim.rt.board.wifi;
  const connected = sim.running && wifi.status === 3;
  return (
    <section className="phone" aria-label="Ponsel virtual">
      <header className="phone-bar">
        <span>{connected ? `▂▄▆ ${wifi.ssid || 'WiFi'}` : 'Tanpa sinyal'}</span>
        <button type="button" className="phone-x" onClick={() => useLab.getState().setPhoneOpen(false)} aria-label="Tutup ponsel">
          <IcClose size={12} />
        </button>
      </header>
      <nav className="phone-tabs" role="tablist">
        <button role="tab" aria-selected={app === 'web'} className={app === 'web' ? 'on' : ''} onClick={() => setApp('web')}>Browser</button>
        <button role="tab" aria-selected={app === 'mqtt'} className={app === 'mqtt' ? 'on' : ''} onClick={() => setApp('mqtt')}>MQTT</button>
        <button role="tab" aria-selected={app === 'bt'} className={app === 'bt' ? 'on' : ''} onClick={() => setApp('bt')}>Bluetooth</button>
        <button role="tab" aria-selected={app === 'now'} className={app === 'now' ? 'on' : ''} onClick={() => setApp('now')}>ESP-NOW</button>
      </nav>
      {app === 'web' ? <BrowserApp /> : app === 'mqtt' ? <MqttApp /> : app === 'bt' ? <BtApp /> : <NowApp />}
    </section>
  );
}

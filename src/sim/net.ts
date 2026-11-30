// Jaringan tiruan ESP32: web server di papan (diakses "ponsel virtual") dan broker MQTT lokal.
// Murni TypeScript, tanpa React. Pustaka Arduino (WebServer, PubSubClient) memanggil sisi "papan",
// UI/test memanggil sisi "luar" (request(), publish()).

export interface HttpResponse {
  status: number;
  contentType: string;
  body: string;
}

export interface PendingHttp {
  id: number;
  method: 'GET' | 'POST';
  path: string;
  /** parameter query & form (sudah di-decode) */
  args: Record<string, string>;
  body: string;
  resolve: (r: HttpResponse) => void;
  /** dibatalkan sisi luar (batas waktu) */
  cancelled: boolean;
}

export interface TopicState {
  payload: string;
  /** detik sejak broker hidup (waktu dinding) */
  t: number;
  /** dikirim oleh papan (true) atau oleh ponsel/luar (false) */
  fromDevice: boolean;
  /** riwayat nilai numerik untuk grafik (maks 120) */
  history: { t: number; v: number }[];
  count: number;
}

export interface MqttMessage {
  topic: string;
  payload: string;
}

/** cocokkan filter langganan MQTT dengan topik (mendukung + dan #) */
export function topicMatches(filter: string, topic: string): boolean {
  if (filter === topic) return true;
  const f = filter.split('/');
  const t = topic.split('/');
  for (let i = 0; i < f.length; i++) {
    if (f[i] === '#') return i === f.length - 1;
    if (i >= t.length) return false;
    if (f[i] !== '+' && f[i] !== t[i]) return false;
  }
  return f.length === t.length;
}

/** pecah "a=1&b=dua+kata" menjadi objek (aman terhadap % rusak) */
export function parseArgs(q: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const part of q.split('&')) {
    if (!part) continue;
    const i = part.indexOf('=');
    const k = i < 0 ? part : part.slice(0, i);
    const v = i < 0 ? '' : part.slice(i + 1);
    const dec = (s: string) => {
      try {
        return decodeURIComponent(s.replace(/\+/g, ' '));
      } catch {
        return s;
      }
    };
    out[dec(k)] = dec(v);
  }
  return out;
}

const MAX_QUEUE = 16;
const MAX_TOPICS = 64;
const MAX_PAYLOAD = 4096;
const MAX_BODY = 64 * 1024;

export class NetSim {
  // ── web server di papan ──
  readonly server = {
    listening: false,
    port: 80,
    /** rute terdaftar lewat server.on(path, …) — untuk ditampilkan di ponsel */
    routes: [] as string[],
    /** jumlah permintaan yang sudah dijawab */
    served: 0,
  };
  private queue: PendingHttp[] = [];
  /** permintaan yang sudah diambil sketsa tapi belum dijawab */
  private inflight = new Map<number, PendingHttp>();
  private seq = 1;

  // ── MQTT ──
  readonly mqtt = {
    connected: false,
    clientId: '',
    host: '',
    port: 1883,
    subs: [] as string[],
    published: 0,
    received: 0,
  };
  readonly topics = new Map<string, TopicState>();
  private inbox: MqttMessage[] = [];
  private t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();

  /** naik setiap ada perubahan (UI memakai ini untuk render ulang) */
  version = 0;

  private now(): number {
    const n = typeof performance !== 'undefined' ? performance.now() : Date.now();
    return (n - this.t0) / 1000;
  }

  /** sketsa diunggah ulang / daya dimatikan: putus semua koneksi, permintaan tertunda dijawab 503 */
  reset() {
    for (const p of [...this.queue, ...this.inflight.values()]) {
      if (!p.cancelled) p.resolve({ status: 503, contentType: 'text/plain', body: 'ESP32 dinyalakan ulang.' });
    }
    this.queue = [];
    this.inflight.clear();
    this.server.listening = false;
    this.server.routes = [];
    this.server.served = 0;
    this.mqtt.connected = false;
    this.mqtt.clientId = '';
    this.mqtt.subs = [];
    this.mqtt.published = 0;
    this.mqtt.received = 0;
    this.inbox = [];
    this.version++;
  }

  /** hapus juga isi broker (topik & riwayat) */
  clearBroker() {
    this.topics.clear();
    this.version++;
  }

  // ───────────── sisi luar (ponsel / test) ─────────────

  /**
   * Kirim permintaan HTTP ke ESP32. Selesai saat sketsa menjawab lewat server.send(), atau
   * gagal dengan 503 bila server belum jalan. Pemanggil yang memasang batas waktu sendiri
   * memanggil cancel(id) agar permintaan tidak dijawab belakangan.
   */
  request(method: 'GET' | 'POST', url: string, body = ''): { id: number; done: Promise<HttpResponse> } {
    const id = this.seq++;
    const q = url.indexOf('?');
    const path = (q < 0 ? url : url.slice(0, q)) || '/';
    const args = parseArgs(q < 0 ? '' : url.slice(q + 1));
    if (method === 'POST' && body) Object.assign(args, parseArgs(body));
    if (!this.server.listening) {
      return { id, done: Promise.resolve({ status: 503, contentType: 'text/plain', body: 'Tidak ada web server: panggil server.begin() dan pastikan WiFi tersambung.' }) };
    }
    if (this.queue.length >= MAX_QUEUE) {
      return { id, done: Promise.resolve({ status: 503, contentType: 'text/plain', body: 'ESP32 sibuk: terlalu banyak permintaan menunggu (lupa server.handleClient()?).' }) };
    }
    let resolve!: (r: HttpResponse) => void;
    const done = new Promise<HttpResponse>((r) => {
      resolve = r;
    });
    this.queue.push({ id, method, path, args, body: body.slice(0, MAX_BODY), resolve, cancelled: false });
    this.version++;
    return { id, done };
  }

  cancel(id: number) {
    const p = this.queue.find((x) => x.id === id) ?? this.inflight.get(id);
    if (p) p.cancelled = true;
    this.queue = this.queue.filter((x) => x.id !== id);
    this.inflight.delete(id);
    this.version++;
  }

  /** ponsel/broker luar menerbitkan pesan (dikirim ke papan bila papan berlangganan topiknya) */
  publish(topic: string, payload: string) {
    topic = topic.trim();
    if (!topic || topic.includes('#') || topic.includes('+')) return false;
    this.store(topic, payload.slice(0, MAX_PAYLOAD), false);
    if (this.mqtt.connected && this.mqtt.subs.some((f) => topicMatches(f, topic))) {
      this.inbox.push({ topic, payload: payload.slice(0, MAX_PAYLOAD) });
      if (this.inbox.length > MAX_QUEUE * 4) this.inbox.splice(0, this.inbox.length - MAX_QUEUE * 4);
    }
    this.version++;
    return true;
  }

  // ───────────── sisi papan (pustaka Arduino) ─────────────

  /** server.begin() */
  serverBegin(port = 80) {
    this.server.listening = true;
    this.server.port = port;
    this.version++;
  }

  /** server.on(path, handler) — catat rute untuk ditampilkan */
  serverRoute(path: string) {
    if (!this.server.routes.includes(path)) this.server.routes.push(path);
    this.version++;
  }

  /** server.handleClient(): ambil satu permintaan tertunda (atau undefined) */
  nextRequest(): PendingHttp | undefined {
    while (this.queue.length) {
      const p = this.queue.shift()!;
      if (!p.cancelled) {
        this.inflight.set(p.id, p);
        return p;
      }
    }
    return undefined;
  }

  /** server.send(...) untuk permintaan yang sedang ditangani */
  respond(p: PendingHttp, res: HttpResponse) {
    this.inflight.delete(p.id);
    if (p.cancelled) return;
    p.cancelled = true;
    this.server.served++;
    this.version++;
    p.resolve({ status: res.status, contentType: res.contentType || 'text/plain', body: res.body.slice(0, MAX_BODY) });
  }

  /** client.connect(id) — butuh WiFi tersambung (dicek pustaka) */
  mqttConnect(clientId: string, host: string, port: number) {
    this.mqtt.connected = true;
    this.mqtt.clientId = clientId;
    this.mqtt.host = host;
    this.mqtt.port = port;
    this.version++;
  }

  mqttDisconnect() {
    this.mqtt.connected = false;
    this.mqtt.subs = [];
    this.inbox = [];
    this.version++;
  }

  mqttSubscribe(filter: string) {
    if (!filter || this.mqtt.subs.includes(filter)) return;
    this.mqtt.subs.push(filter);
    // pesan "retained": kirim nilai terakhir topik yang cocok
    for (const [topic, st] of this.topics) {
      if (!st.fromDevice && topicMatches(filter, topic)) this.inbox.push({ topic, payload: st.payload });
    }
    this.version++;
  }

  mqttUnsubscribe(filter: string) {
    this.mqtt.subs = this.mqtt.subs.filter((f) => f !== filter);
    this.version++;
  }

  /** client.publish(topic, payload) dari papan */
  devicePublish(topic: string, payload: string): boolean {
    if (!this.mqtt.connected || !topic) return false;
    this.store(topic, payload.slice(0, MAX_PAYLOAD), true);
    this.mqtt.published++;
    this.version++;
    return true;
  }

  /** client.loop(): pesan yang menunggu dikirim ke callback papan */
  takeInbox(max = 8): MqttMessage[] {
    if (!this.mqtt.connected || !this.inbox.length) return [];
    const out = this.inbox.splice(0, max);
    this.mqtt.received += out.length;
    this.version++;
    return out;
  }

  private store(topic: string, payload: string, fromDevice: boolean) {
    let st = this.topics.get(topic);
    if (!st) {
      if (this.topics.size >= MAX_TOPICS) {
        // buang topik tertua
        let oldest: string | null = null;
        let t = Infinity;
        for (const [k, v] of this.topics) if (v.t < t) { t = v.t; oldest = k; }
        if (oldest) this.topics.delete(oldest);
      }
      st = { payload, t: 0, fromDevice, history: [], count: 0 };
      this.topics.set(topic, st);
    }
    st.payload = payload;
    st.t = this.now();
    st.fromDevice = fromDevice;
    st.count++;
    const v = Number(payload.trim());
    if (payload.trim() !== '' && Number.isFinite(v)) {
      st.history.push({ t: st.t, v });
      if (st.history.length > 120) st.history.splice(0, st.history.length - 120);
    }
  }
}

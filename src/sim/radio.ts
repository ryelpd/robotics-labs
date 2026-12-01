// Radio tiruan ESP32 selain WiFi: Bluetooth Serial (ke aplikasi terminal di ponsel virtual) dan
// ESP-NOW (pesan langsung antar-ESP32 tanpa router, ke "ESP32 kedua" virtual di ponsel).

export interface RadioLine {
  dir: 'in' | 'out';
  text: string;
}

const MAX_LOG = 200;
const MAX_RX = 512;

/** alamat MAC tiruan */
export const MY_MAC = [0x24, 0x6f, 0x28, 0xab, 0xcd, 0xef];
export const REMOTE_MAC = [0x30, 0xae, 0xa4, 0x12, 0x34, 0x56];
export const BROADCAST = [0xff, 0xff, 0xff, 0xff, 0xff, 0xff];
export const macStr = (m: number[]) => m.map((b) => (b & 0xff).toString(16).toUpperCase().padStart(2, '0')).join(':');
const sameMac = (a: number[], b: number[]) => a.length >= 6 && b.length >= 6 && a.slice(0, 6).every((x, i) => (x & 0xff) === (b[i] & 0xff));

/** teks yang bisa dibaca dari byte (karakter kontrol ditampilkan sebagai \xNN) */
export function bytesText(bytes: number[]): string {
  let s = '';
  for (const b of bytes) {
    const c = b & 0xff;
    if (c === 0) break;
    s += c === 10 || c === 13 || c === 9 || (c >= 32 && c < 127) || c >= 160 ? String.fromCharCode(c) : `\\x${c.toString(16).padStart(2, '0')}`;
  }
  return s;
}

export class RadioSim {
  /** bertambah tiap ada perubahan (untuk UI) */
  version = 0;

  bt = {
    begun: false,
    name: '',
    connected: false,
    /** byte dari ponsel menunggu dibaca sketsa */
    rx: [] as number[],
    log: [] as RadioLine[],
    /** sisa baris yang belum diakhiri \n dari papan */
    partial: '',
  };

  now = {
    inited: false,
    peers: [] as number[][],
    /** pesan dari ESP32 kedua menunggu callback penerima sketsa */
    inbox: [] as { mac: number[]; data: number[] }[],
    /** hasil kirim menunggu callback pengirim: [mac, sukses] */
    sendResults: [] as { mac: number[]; ok: boolean }[],
    log: [] as RadioLine[],
    sent: 0,
    /** ESP32 kedua (virtual) menyala & berada dalam jangkauan */
    remoteOn: true,
  };

  reset() {
    const b = this.bt;
    b.begun = false;
    b.name = '';
    b.connected = false;
    b.rx.length = 0;
    b.log.length = 0;
    b.partial = '';
    const n = this.now;
    n.inited = false;
    n.peers.length = 0;
    n.inbox.length = 0;
    n.sendResults.length = 0;
    n.log.length = 0;
    n.sent = 0;
    this.version++;
  }

  private push(log: RadioLine[], line: RadioLine) {
    log.push(line);
    if (log.length > MAX_LOG) log.splice(0, log.length - MAX_LOG);
    this.version++;
  }

  // ── Bluetooth: sisi ponsel ──
  btConnect(): boolean {
    if (!this.bt.begun) return false;
    this.bt.connected = true;
    this.version++;
    return true;
  }
  btDisconnect() {
    this.bt.connected = false;
    this.bt.rx.length = 0;
    this.version++;
  }
  /** ponsel mengirim teks (newline ditambahkan seperti aplikasi terminal BT) */
  btSend(text: string, newline = true): boolean {
    if (!this.bt.connected) return false;
    const s = newline ? text + '\n' : text;
    for (let i = 0; i < s.length && this.bt.rx.length < MAX_RX; i++) this.bt.rx.push(s.charCodeAt(i) & 0xff);
    this.push(this.bt.log, { dir: 'out', text });
    return true;
  }

  // ── Bluetooth: sisi papan ──
  btBegin(name: string) {
    this.bt.begun = true;
    this.bt.name = name || 'ESP32';
    this.version++;
  }
  btEnd() {
    this.bt.begun = false;
    this.bt.connected = false;
    this.bt.rx.length = 0;
    this.version++;
  }
  /** papan mencetak ke Bluetooth: dikirim per baris ke log ponsel */
  btWrite(s: string): number {
    if (!this.bt.connected) return 0;
    const all = this.bt.partial + s;
    const parts = all.split('\n');
    this.bt.partial = parts.pop() ?? '';
    if (this.bt.partial.length > 120) {
      parts.push(this.bt.partial);
      this.bt.partial = '';
    }
    for (const p of parts) this.push(this.bt.log, { dir: 'in', text: p.replace(/\r$/, '') });
    if (!parts.length) this.version++;
    return s.length;
  }

  // ── ESP-NOW: sisi papan ──
  nowInit() {
    this.now.inited = true;
    this.version++;
  }
  nowAddPeer(mac: number[]): number {
    if (this.now.peers.some((p) => sameMac(p, mac))) return 0x306c; // ESP_ERR_ESPNOW_EXIST
    if (this.now.peers.length >= 20) return 0x3067; // ESP_ERR_ESPNOW_FULL
    this.now.peers.push(mac.slice(0, 6).map((b) => b & 0xff));
    this.version++;
    return 0;
  }
  nowDelPeer(mac: number[]): number {
    const i = this.now.peers.findIndex((p) => sameMac(p, mac));
    if (i < 0) return 0x3069; // ESP_ERR_ESPNOW_NOT_FOUND
    this.now.peers.splice(i, 1);
    this.version++;
    return 0;
  }
  isPeer(mac: number[]): boolean {
    return this.now.peers.some((p) => sameMac(p, mac));
  }
  /** papan mengirim; ESP32 kedua menerima bila alamatnya cocok (atau broadcast) dan sedang menyala */
  nowSend(mac: number[], data: number[]): number {
    if (!this.now.inited) return 0x3065; // ESP_ERR_ESPNOW_NOT_INIT
    const bc = sameMac(mac, BROADCAST);
    if (!bc && !this.isPeer(mac)) return 0x3069; // NOT_FOUND
    this.now.sent++;
    const delivered = this.now.remoteOn && (bc || sameMac(mac, REMOTE_MAC));
    if (delivered) this.push(this.now.log, { dir: 'in', text: bytesText(data) || `(${data.length} byte)` });
    // broadcast tidak menunggu ACK: selalu "sukses" di sisi pengirim
    this.now.sendResults.push({ mac: mac.slice(0, 6), ok: bc || delivered });
    this.version++;
    return 0;
  }
  takeNowInbox() {
    const m = this.now.inbox.splice(0);
    return m;
  }
  takeSendResults() {
    return this.now.sendResults.splice(0);
  }

  // ── ESP-NOW: sisi ponsel (ESP32 kedua) ──
  remoteSend(text: string): boolean {
    if (!this.now.inited || !this.now.remoteOn) return false;
    const data: number[] = [];
    for (let i = 0; i < text.length && i < 250; i++) data.push(text.charCodeAt(i) & 0xff);
    data.push(0);
    this.now.inbox.push({ mac: REMOTE_MAC.slice(), data });
    if (this.now.inbox.length > 32) this.now.inbox.shift();
    this.push(this.now.log, { dir: 'out', text });
    return true;
  }
  setRemoteOn(on: boolean) {
    this.now.remoteOn = on;
    this.version++;
  }
}

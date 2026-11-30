// Protokol pesan postMessage antara aplikasi host dan iframe Lab Robotika.
import type { GradeResult } from '../core/grade';
import type { SimSnapshot } from '../core/session';
import type { Mission } from '../lab/missions';

export const EMBED_CHANNEL = 'lab-robotika-embed' as const;

export type EmbedUiMode = 'full' | 'compact' | 'stage';

export interface EmbedUiConfig {
  active: boolean;
  ui: EmbedUiMode;
  readonly: boolean;
  hideMissions: boolean;
}

export interface EmbedCommandMap {
  loadMission: { req: { missionId: string }; res: void };
  loadCustomMission: { req: { mission: Mission }; res: void };
  setCode: { req: { code: string }; res: void };
  getCode: { req: void; res: string };
  autoWire: { req: void; res: void };
  clearWires: { req: void; res: void };
  start: { req: void; res: boolean };
  stop: { req: void; res: void };
  sendSerial: { req: { text: string }; res: void };
  setProp: { req: { partId: string; key: string; value: any }; res: void };
  setLight: { req: { light: number }; res: void };
  setView: { req: { view: 'iso' | 'top' }; res: void };
  reframe: { req: { keys?: string[] | null }; res: void };
  getSnapshot: { req: void; res: SimSnapshot };
  loadChallenge: { req: { challengeId: string }; res: void };
  /** nilai tantangan aktif dengan rangkaian & kode di meja */
  grade: { req: void; res: GradeResult };
}

export interface EmbedEventMap {
  ready: { missionId: string; challengeId?: string | null };
  runningChange: { running: boolean };
  serial: { text: string };
  stepsChange: { stepsDone: boolean[] };
  error: { line: number; msg: string } | null;
  wifiTx: { url: string; payload: string; count: number };
  /** hasil penilaian tantangan (dari tombol "Periksa jawaban" atau perintah grade) */
  grade: GradeResult;
}

export interface EmbedRequestMsg<K extends keyof EmbedCommandMap = keyof EmbedCommandMap> {
  channel: typeof EMBED_CHANNEL;
  kind: 'req';
  id: number;
  cmd: K;
  payload: EmbedCommandMap[K]['req'];
}

export type EmbedResponseMsg<K extends keyof EmbedCommandMap = keyof EmbedCommandMap> =
  | {
      channel: typeof EMBED_CHANNEL;
      kind: 'res';
      id: number;
      ok: true;
      result: EmbedCommandMap[K]['res'];
    }
  | {
      channel: typeof EMBED_CHANNEL;
      kind: 'res';
      id: number;
      ok: false;
      error: string;
    };

export interface EmbedEventMsg<K extends keyof EmbedEventMap = keyof EmbedEventMap> {
  channel: typeof EMBED_CHANNEL;
  kind: 'evt';
  event: K;
  data: EmbedEventMap[K];
}

export interface EmbedOptions {
  baseUrl?: string;
  /**
   * Origin iframe untuk mengirim & menerima pesan. Default: origin dari `baseUrl`.
   * Pesan dari origin lain diabaikan. `'*'` mematikan pemeriksaan (tidak disarankan).
   */
  targetOrigin?: string;
  /** batas waktu tiap perintah (ms); 0 = tanpa batas. Default 10000. */
  timeoutMs?: number;
  /** batas waktu menunggu iframe siap (ms). Default 20000. */
  readyTimeoutMs?: number;
  mission?: string;
  /** buka langsung sebuah tantangan bernilai (mis. 'kedip-2hz') */
  challenge?: string;
  customMission?: Mission;
  ui?: EmbedUiMode;
  autoWire?: boolean;
  autoRun?: boolean;
  readonly?: boolean;
  /**
   * Kunci embed pada misi yang dimuat: pemilih misi disembunyikan dan pengguna tidak bisa
   * berpindah simulasi dari dalam iframe. Default `true`; isi `false` untuk mengizinkan.
   * Host tetap bisa mengganti misi lewat `loadMission()` / `loadCustomMission()`.
   */
  hideMissions?: boolean;
  light?: number;
  width?: string;
  height?: string;
  title?: string;
}

export interface RoboticsLabHandle {
  iframe: HTMLIFrameElement;
  loadMission(missionId: string): Promise<void>;
  loadCustomMission(mission: Mission): Promise<void>;
  setCode(code: string): Promise<void>;
  getCode(): Promise<string>;
  autoWire(): Promise<void>;
  clearWires(): Promise<void>;
  start(): Promise<boolean>;
  stop(): Promise<void>;
  sendSerial(text: string): Promise<void>;
  setProp(partId: string, key: string, value: any): Promise<void>;
  setLight(light: number): Promise<void>;
  setView(view: 'iso' | 'top'): Promise<void>;
  reframe(keys?: string[] | null): Promise<void>;
  getSnapshot(): Promise<SimSnapshot>;
  loadChallenge(challengeId: string): Promise<void>;
  /** jalankan penilai dan kembalikan nilainya */
  grade(): Promise<GradeResult>;
  on<K extends keyof EmbedEventMap>(event: K, cb: (data: EmbedEventMap[K]) => void): () => void;
  destroy(): void;
}

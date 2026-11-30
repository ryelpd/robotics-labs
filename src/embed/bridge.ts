// Jembatan postMessage di dalam iframe Lab Robotika saat dijalankan dengan ?embed=1.
//
// Keamanan:
// - Perintah hanya diterima dari `window.parent` (bukan iframe saudara / jendela lain).
// - Origin host dikunci: dari ?parentOrigin=, lalu location.ancestorOrigins, lalu document.referrer,
//   dan bila tetap tidak diketahui, dikunci pada origin permintaan pertama dari parent.
// - Event berisi data (serial, telemetri, kode) hanya dikirim ke origin yang sudah dikunci.
import { autoWireInstant } from '../lab/steps';
import { useLab } from '../lab/store';
import { isKnownMission, normalizeMission } from '../lab/validate';
import { MISSIONS } from '../lab/missions';
import { sim } from '../sim/sim';
import { CHALLENGES } from '../lab/challenges';
import { gradeCurrent } from '../lab/grader';
import {
  EMBED_CHANNEL,
  type EmbedCommandMap,
  type EmbedEventMap,
  type EmbedEventMsg,
  type EmbedRequestMsg,
  type EmbedResponseMsg,
  type EmbedUiMode,
} from './protocol';

const MAX_SERIAL_IN = 4096;
const BLOCKED_KEYS = new Set(['__proto__', 'prototype', 'constructor']);

/** origin host yang dipercaya; null = belum diketahui */
let hostOrigin: string | null = null;

function toOrigin(v: string | null | undefined): string | null {
  if (!v) return null;
  try {
    const o = new URL(v).origin;
    return o && o !== 'null' ? o : null;
  } catch {
    return null;
  }
}

function detectHostOrigin(params: URLSearchParams): string | null {
  const explicit = toOrigin(params.get('parentOrigin'));
  if (explicit) return explicit;
  const ancestors = (window.location as Location & { ancestorOrigins?: DOMStringList }).ancestorOrigins;
  if (ancestors && ancestors.length) {
    const o = toOrigin(ancestors[0]);
    if (o) return o;
  }
  return toOrigin(document.referrer);
}

function postEvent<K extends keyof EmbedEventMap>(event: K, data: EmbedEventMap[K]) {
  if (typeof window === 'undefined' || window.parent === window) return;
  // Selain `ready` (tanpa data sensitif), jangan siarkan ke origin yang belum dikunci.
  const target = hostOrigin ?? (event === 'ready' ? '*' : null);
  if (!target) return;
  const msg: EmbedEventMsg<K> = { channel: EMBED_CHANNEL, kind: 'evt', event, data };
  window.parent.postMessage(msg, target);
}

function parseBool(v: string | null): boolean {
  return v === '1' || v === 'true';
}

/** Seperti parseBool, tetapi bernilai `fallback` bila parameter tidak diberikan. */
function parseBoolDefault(v: string | null, fallback: boolean): boolean {
  if (v === null) return fallback;
  if (v === '0' || v === 'false') return false;
  return parseBool(v) || v === '';
}

function parseUiMode(v: string | null): EmbedUiMode {
  return v === 'compact' || v === 'stage' ? v : 'full';
}

function unknownMissionError(id: unknown): Error {
  const ids = MISSIONS.map((m) => m.id).join(', ');
  return new Error(`Misi tidak dikenal: "${String(id)}". Pilihan: ${ids}`);
}

const obj = (p: unknown): Record<string, any> => (p && typeof p === 'object' ? (p as Record<string, any>) : {});

function needString(v: unknown, name: string): string {
  if (typeof v !== 'string') throw new Error(`\`${name}\` harus berupa string.`);
  return v;
}

function needNumber(v: unknown, name: string): number {
  if (typeof v !== 'number' || !Number.isFinite(v)) throw new Error(`\`${name}\` harus berupa angka.`);
  return v;
}

async function handleCommand<K extends keyof EmbedCommandMap>(
  cmd: K,
  payload: EmbedCommandMap[K]['req'],
): Promise<EmbedCommandMap[K]['res']> {
  const s = useLab.getState();
  const p = obj(payload);
  switch (cmd) {
    case 'loadMission': {
      if (!isKnownMission(p.missionId)) throw unknownMissionError(p.missionId);
      s.loadMission(p.missionId);
      return undefined as any;
    }
    case 'loadCustomMission': {
      s.loadCustomMission(normalizeMission(p.mission));
      return undefined as any;
    }
    case 'setCode': {
      s.setCode(needString(p.code, 'code'));
      return undefined as any;
    }
    case 'getCode':
      return s.code as any;
    case 'autoWire':
      autoWireInstant();
      return undefined as any;
    case 'clearWires':
      s.clearWires();
      return undefined as any;
    case 'start':
      return sim.start() as any;
    case 'stop':
      sim.stop();
      return undefined as any;
    case 'sendSerial': {
      const text = needString(p.text, 'text');
      if (text.length > MAX_SERIAL_IN) throw new Error(`\`text\` terlalu panjang (maks ${MAX_SERIAL_IN} karakter).`);
      sim.send(text);
      return undefined as any;
    }
    case 'setProp': {
      const partId = needString(p.partId, 'partId');
      const key = needString(p.key, 'key');
      if (BLOCKED_KEYS.has(key)) throw new Error(`Properti "${key}" tidak diizinkan.`);
      if (!s.parts[partId]) throw new Error(`Komponen tidak ditemukan: "${partId}".`);
      const v = p.value;
      if (v !== null && typeof v === 'object') throw new Error('`value` harus berupa nilai primitif.');
      s.setProp(partId, key, v);
      return undefined as any;
    }
    case 'setLight': {
      s.setLight(needNumber(p.light, 'light'));
      return undefined as any;
    }
    case 'setView': {
      if (p.view !== 'iso' && p.view !== 'top') throw new Error('`view` harus "iso" atau "top".');
      s.setView(p.view);
      return undefined as any;
    }
    case 'reframe': {
      const keys = p.keys;
      if (keys != null && !(Array.isArray(keys) && keys.every((k) => typeof k === 'string'))) {
        throw new Error('`keys` harus berupa array string atau null.');
      }
      s.reframe(keys ?? null);
      return undefined as any;
    }
    case 'getSnapshot':
      return sim.snapshot() as any;
    case 'loadChallenge': {
      if (typeof p.challengeId !== 'string' || !CHALLENGES.some((c) => c.id === p.challengeId)) {
        throw new Error(`Tantangan tidak dikenal: "${String(p.challengeId)}". Pilihan: ${CHALLENGES.map((c) => c.id).join(', ')}`);
      }
      s.loadChallenge(p.challengeId);
      return undefined as any;
    }
    case 'grade':
      return (await gradeCurrent()) as any;
    default:
      throw new Error(`Perintah embed tidak dikenal: ${String(cmd)}`);
  }
}

export function initEmbedBridge(): () => void {
  if (typeof window === 'undefined') return () => {};
  const params = new URLSearchParams(window.location.search);
  if (!parseBool(params.get('embed'))) return () => {};

  hostOrigin = detectHostOrigin(params);

  const ui = parseUiMode(params.get('ui'));
  const readonly = parseBool(params.get('readonly'));
  // Embed terkunci pada satu simulasi secara default: tidak ada jalan kembali ke beranda
  // maupun pemilih misi. Host bisa membukanya lagi dengan ?hideMissions=0.
  const hideMissions = parseBoolDefault(params.get('hideMissions'), true);
  const mission = params.get('mission');
  const challenge = params.get('challenge');
  const autoWire = parseBool(params.get('autoWire'));
  const autoRun = parseBool(params.get('autoRun'));
  const lightStr = params.get('light');
  const light = lightStr !== null && lightStr !== '' ? Number(lightStr) : NaN;

  const st = useLab.getState();
  st.setEmbed({ active: true, ui, readonly, hideMissions });
  useLab.setState({ screen: 'lab' });
  let missionOk = true;
  if (mission) {
    if (isKnownMission(mission)) st.loadMission(mission);
    else {
      missionOk = false;
      console.warn(unknownMissionError(mission).message);
      st.showToast('err', `Misi "${mission}" tidak dikenal — menampilkan misi ${MISSIONS[0].no}.`);
    }
  }
  if (challenge) {
    if (CHALLENGES.some((c) => c.id === challenge)) st.loadChallenge(challenge);
    else {
      missionOk = false;
      console.warn(`Tantangan tidak dikenal: "${challenge}"`);
      st.showToast('err', `Tantangan "${challenge}" tidak dikenal.`);
    }
  }
  if (ui === 'compact') useLab.setState({ railMin: true });
  else if (ui === 'stage') useLab.setState({ railMin: true, panelMin: true });
  if (Number.isFinite(light)) useLab.getState().setLight(light);
  if (missionOk && autoWire) autoWireInstant();
  if (missionOk && autoRun) sim.start();

  const onMessage = async (e: MessageEvent) => {
    const msg = e.data as EmbedRequestMsg | undefined;
    if (!msg || typeof msg !== 'object' || msg.channel !== EMBED_CHANNEL || msg.kind !== 'req') return;
    // hanya host langsung (parent) yang boleh memerintah iframe ini
    if (window.parent === window || e.source !== window.parent) return;
    if (!e.origin || e.origin === 'null') return;
    if (hostOrigin === null) hostOrigin = e.origin;
    else if (e.origin !== hostOrigin) return;
    if (typeof msg.id !== 'number' || typeof msg.cmd !== 'string') return;

    let res: EmbedResponseMsg;
    try {
      const result = await handleCommand(msg.cmd, msg.payload);
      res = { channel: EMBED_CHANNEL, kind: 'res', id: msg.id, ok: true, result };
    } catch (err) {
      res = {
        channel: EMBED_CHANNEL,
        kind: 'res',
        id: msg.id,
        ok: false,
        error: err instanceof Error ? err.message : String(err),
      };
    }
    try {
      window.parent.postMessage(res, hostOrigin);
    } catch (err) {
      // hasil tidak bisa di-clone (mis. nilai aneh di snapshot) — tetap balas dengan galat
      window.parent.postMessage(
        { channel: EMBED_CHANNEL, kind: 'res', id: msg.id, ok: false, error: String(err) } satisfies EmbedResponseMsg,
        hostOrigin,
      );
    }
  };

  window.addEventListener('message', onMessage);

  const unsubLab = useLab.subscribe((s, prev) => {
    if (s.running !== prev.running) postEvent('runningChange', { running: s.running });
    if (s.stepsDone !== prev.stepsDone) postEvent('stepsChange', { stepsDone: s.stepsDone });
    if (s.error !== prev.error) postEvent('error', s.error);
    if (s.gradeResult && s.gradeResult !== prev.gradeResult) postEvent('grade', s.gradeResult);
  });

  const unsubSim = sim.subscribe({
    onSerial: (text) => postEvent('serial', { text }),
    onWifiTx: (info) => postEvent('wifiTx', info),
  });

  postEvent('ready', { missionId: useLab.getState().missionId, challengeId: useLab.getState().challengeId });

  return () => {
    window.removeEventListener('message', onMessage);
    unsubLab();
    unsubSim();
  };
}

// Jembatan postMessage di dalam iframe Lab Robotika saat dijalankan dengan ?embed=1.
import { autoWireInstant } from '../lab/steps';
import { useLab } from '../lab/store';
import { sim } from '../sim/sim';
import {
  EMBED_CHANNEL,
  type EmbedCommandMap,
  type EmbedEventMap,
  type EmbedEventMsg,
  type EmbedRequestMsg,
  type EmbedResponseMsg,
  type EmbedUiMode,
} from './protocol';

function postEvent<K extends keyof EmbedEventMap>(event: K, data: EmbedEventMap[K]) {
  if (typeof window === 'undefined' || window.parent === window) return;
  const msg: EmbedEventMsg<K> = { channel: EMBED_CHANNEL, kind: 'evt', event, data };
  window.parent.postMessage(msg, '*');
}

function parseBool(v: string | null): boolean {
  return v === '1' || v === 'true';
}

function parseUiMode(v: string | null): EmbedUiMode {
  return v === 'compact' || v === 'stage' ? v : 'full';
}

async function handleCommand<K extends keyof EmbedCommandMap>(
  cmd: K,
  payload: EmbedCommandMap[K]['req'],
): Promise<EmbedCommandMap[K]['res']> {
  const s = useLab.getState();
  switch (cmd) {
    case 'loadMission': {
      const p = payload as EmbedCommandMap['loadMission']['req'];
      s.loadMission(p.missionId);
      return undefined as any;
    }
    case 'loadCustomMission': {
      const p = payload as EmbedCommandMap['loadCustomMission']['req'];
      s.loadCustomMission(p.mission);
      return undefined as any;
    }
    case 'setCode': {
      const p = payload as EmbedCommandMap['setCode']['req'];
      s.setCode(p.code);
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
      const p = payload as EmbedCommandMap['sendSerial']['req'];
      sim.send(p.text);
      return undefined as any;
    }
    case 'setProp': {
      const p = payload as EmbedCommandMap['setProp']['req'];
      s.setProp(p.partId, p.key, p.value);
      return undefined as any;
    }
    case 'setLight': {
      const p = payload as EmbedCommandMap['setLight']['req'];
      s.setLight(p.light);
      return undefined as any;
    }
    case 'setView': {
      const p = payload as EmbedCommandMap['setView']['req'];
      s.setView(p.view);
      return undefined as any;
    }
    case 'reframe': {
      const p = payload as EmbedCommandMap['reframe']['req'];
      s.reframe(p?.keys ?? null);
      return undefined as any;
    }
    case 'getSnapshot':
      return sim.snapshot() as any;
    default:
      throw new Error(`Perintah embed tidak dikenal: ${String(cmd)}`);
  }
}

export function initEmbedBridge(): () => void {
  if (typeof window === 'undefined') return () => {};
  const params = new URLSearchParams(window.location.search);
  if (!parseBool(params.get('embed'))) return () => {};

  const ui = parseUiMode(params.get('ui'));
  const readonly = parseBool(params.get('readonly'));
  const hideMissions = parseBool(params.get('hideMissions'));
  const mission = params.get('mission');
  const autoWire = parseBool(params.get('autoWire'));
  const autoRun = parseBool(params.get('autoRun'));
  const lightStr = params.get('light');
  const light = lightStr !== null ? Number(lightStr) : NaN;

  const st = useLab.getState();
  st.setEmbed({ active: true, ui, readonly, hideMissions });
  useLab.setState({ screen: 'lab' });
  if (mission) st.loadMission(mission);
  if (ui === 'compact') useLab.setState({ railMin: true });
  else if (ui === 'stage') useLab.setState({ railMin: true, panelMin: true });
  if (Number.isFinite(light)) useLab.getState().setLight(light);
  if (autoWire) autoWireInstant();
  if (autoRun) sim.start();

  const onMessage = async (e: MessageEvent) => {
    const msg = e.data as EmbedRequestMsg | undefined;
    if (!msg || typeof msg !== 'object' || msg.channel !== EMBED_CHANNEL || msg.kind !== 'req') return;
    const replyTarget = (e.source as Window | null) ?? window.parent;
    const targetOrigin = e.origin && e.origin !== 'null' ? e.origin : '*';
    try {
      const result = await handleCommand(msg.cmd, msg.payload);
      const res: EmbedResponseMsg = { channel: EMBED_CHANNEL, kind: 'res', id: msg.id, ok: true, result };
      replyTarget.postMessage(res, targetOrigin);
    } catch (err) {
      const res: EmbedResponseMsg = {
        channel: EMBED_CHANNEL,
        kind: 'res',
        id: msg.id,
        ok: false,
        error: err instanceof Error ? err.message : String(err),
      };
      replyTarget.postMessage(res, targetOrigin);
    }
  };

  window.addEventListener('message', onMessage);

  const unsubLab = useLab.subscribe((s, prev) => {
    if (s.running !== prev.running) postEvent('runningChange', { running: s.running });
    if (s.stepsDone !== prev.stepsDone) postEvent('stepsChange', { stepsDone: s.stepsDone });
    if (s.error !== prev.error) postEvent('error', s.error);
  });

  const unsubSim = sim.subscribe({
    onSerial: (text) => postEvent('serial', { text }),
    onWifiTx: (info) => postEvent('wifiTx', info),
  });

  postEvent('ready', { missionId: useLab.getState().missionId });

  return () => {
    window.removeEventListener('message', onMessage);
    unsubLab();
    unsubSim();
  };
}

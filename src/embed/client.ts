// Client SDK untuk menyematkan Lab Robotika via iframe + postMessage (tanpa dependensi runtime).
import {
  EMBED_CHANNEL,
  type EmbedCommandMap,
  type EmbedEventMap,
  type EmbedOptions,
  type EmbedRequestMsg,
  type RoboticsLabHandle,
} from './protocol';

export function mountRoboticsLab(
  container: HTMLElement,
  options: EmbedOptions = {},
): Promise<RoboticsLabHandle> {
  const url = new URL(options.baseUrl ?? `${window.location.origin}/`, window.location.href);
  url.searchParams.set('embed', '1');
  if (options.mission) url.searchParams.set('mission', options.mission);
  if (options.ui) url.searchParams.set('ui', options.ui);
  if (options.readonly) url.searchParams.set('readonly', '1');
  if (options.hideMissions) url.searchParams.set('hideMissions', '1');
  if (options.light !== undefined) url.searchParams.set('light', String(options.light));
  if (!options.customMission) {
    if (options.autoWire) url.searchParams.set('autoWire', '1');
    if (options.autoRun) url.searchParams.set('autoRun', '1');
  }

  const targetOrigin = options.targetOrigin ?? (url.origin === 'null' ? '*' : url.origin);
  const iframe = document.createElement('iframe');
  iframe.title = options.title ?? 'DEV-IO 3D';
  iframe.style.width = options.width ?? '100%';
  iframe.style.height = options.height ?? '100%';
  iframe.style.border = '0';
  iframe.allow = 'autoplay';

  let seq = 1;
  let destroyed = false;
  const pending = new Map<number, { resolve: (v: any) => void; reject: (e: Error) => void }>();
  const listeners = new Map<keyof EmbedEventMap, Set<(data: any) => void>>();

  const call = <K extends keyof EmbedCommandMap>(
    cmd: K,
    payload: EmbedCommandMap[K]['req'],
  ): Promise<EmbedCommandMap[K]['res']> => {
    if (destroyed) return Promise.reject(new Error('RoboticsLab embed telah dihancurkan.'));
    const win = iframe.contentWindow;
    if (!win) return Promise.reject(new Error('Iframe belum siap.'));
    const id = seq++;
    const msg: EmbedRequestMsg<K> = { channel: EMBED_CHANNEL, kind: 'req', id, cmd, payload };
    return new Promise((resolve, reject) => {
      pending.set(id, { resolve, reject });
      win.postMessage(msg, targetOrigin);
    });
  };

  const handle: RoboticsLabHandle = {
    iframe,
    loadMission: (missionId) => call('loadMission', { missionId }),
    loadCustomMission: (mission) => call('loadCustomMission', { mission }),
    setCode: (code) => call('setCode', { code }),
    getCode: () => call('getCode', undefined),
    autoWire: () => call('autoWire', undefined),
    clearWires: () => call('clearWires', undefined),
    start: () => call('start', undefined),
    stop: () => call('stop', undefined),
    sendSerial: (text) => call('sendSerial', { text }),
    setProp: (partId, key, value) => call('setProp', { partId, key, value }),
    setLight: (light) => call('setLight', { light }),
    setView: (view) => call('setView', { view }),
    reframe: (keys = null) => call('reframe', { keys }),
    getSnapshot: () => call('getSnapshot', undefined),
    on(event, cb) {
      let set = listeners.get(event);
      if (!set) {
        set = new Set();
        listeners.set(event, set);
      }
      set.add(cb);
      return () => {
        set?.delete(cb);
      };
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      window.removeEventListener('message', onMessage);
      for (const p of pending.values()) p.reject(new Error('RoboticsLab embed dihancurkan.'));
      pending.clear();
      listeners.clear();
      iframe.remove();
    },
  };

  let onMessage: (e: MessageEvent) => void;

  return new Promise<RoboticsLabHandle>((resolveMount, rejectMount) => {
    let mounted = false;

    onMessage = (e: MessageEvent) => {
      if (e.source !== iframe.contentWindow) return;
      if (options.targetOrigin && options.targetOrigin !== '*' && e.origin !== options.targetOrigin) return;
      const msg = e.data;
      if (!msg || typeof msg !== 'object' || msg.channel !== EMBED_CHANNEL) return;

      if (msg.kind === 'res') {
        const p = pending.get(msg.id);
        if (!p) return;
        pending.delete(msg.id);
        if (msg.ok) p.resolve(msg.result);
        else p.reject(new Error(msg.error || 'Perintah embed gagal.'));
        return;
      }

      if (msg.kind === 'evt') {
        if (msg.event === 'ready' && !mounted) {
          mounted = true;
          const finish = async () => {
            if (options.customMission) {
              await handle.loadCustomMission(options.customMission);
              if (options.autoWire) await handle.autoWire();
              if (options.autoRun) await handle.start();
            }
          };
          finish().then(
            () => resolveMount(handle),
            (err) => rejectMount(err instanceof Error ? err : new Error(String(err))),
          );
        }
        const set = listeners.get(msg.event);
        if (set) {
          for (const cb of set) cb(msg.data);
        }
      }
    };

    window.addEventListener('message', onMessage);
    iframe.src = url.toString();
    container.appendChild(iframe);
  });
}

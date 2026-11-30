// Client SDK untuk menyematkan Lab Robotika via iframe + postMessage (tanpa dependensi runtime).
import {
  EMBED_CHANNEL,
  type EmbedCommandMap,
  type EmbedEventMap,
  type EmbedOptions,
  type EmbedRequestMsg,
  type RoboticsLabHandle,
} from './protocol';

const DEFAULT_TIMEOUT_MS = 10_000;
const DEFAULT_READY_TIMEOUT_MS = 20_000;

interface Pending {
  resolve: (v: any) => void;
  reject: (e: Error) => void;
  timer: ReturnType<typeof setTimeout> | null;
}

export function mountRoboticsLab(
  container: HTMLElement,
  options: EmbedOptions = {},
): Promise<RoboticsLabHandle> {
  if (!container || typeof (container as HTMLElement).appendChild !== 'function') {
    return Promise.reject(new Error('mountRoboticsLab: `container` harus berupa elemen DOM.'));
  }
  let url: URL;
  try {
    url = new URL(options.baseUrl ?? `${window.location.origin}/`, window.location.href);
  } catch {
    return Promise.reject(new Error(`mountRoboticsLab: baseUrl tidak valid: ${String(options.baseUrl)}`));
  }
  url.searchParams.set('embed', '1');
  if (window.location.origin && window.location.origin !== 'null') {
    url.searchParams.set('parentOrigin', window.location.origin);
  }
  if (options.mission) url.searchParams.set('mission', options.mission);
  if (options.challenge) url.searchParams.set('challenge', options.challenge);
  if (options.ui) url.searchParams.set('ui', options.ui);
  if (options.readonly) url.searchParams.set('readonly', '1');
  if (options.hideMissions === false) url.searchParams.set('hideMissions', '0');
  if (options.light !== undefined) url.searchParams.set('light', String(options.light));
  if (!options.customMission) {
    if (options.autoWire) url.searchParams.set('autoWire', '1');
    if (options.autoRun) url.searchParams.set('autoRun', '1');
  }

  const frameOrigin = url.origin === 'null' ? null : url.origin;
  /** origin tujuan postMessage & origin yang diterima dari iframe */
  const targetOrigin = options.targetOrigin ?? frameOrigin ?? '*';
  const acceptOrigin = targetOrigin === '*' ? null : targetOrigin;
  const callTimeout = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const readyTimeout = options.readyTimeoutMs ?? DEFAULT_READY_TIMEOUT_MS;

  const iframe = document.createElement('iframe');
  iframe.title = options.title ?? 'DEV-IO 3D';
  iframe.style.width = options.width ?? '100%';
  iframe.style.height = options.height ?? '100%';
  iframe.style.border = '0';
  iframe.allow = 'autoplay';

  let seq = 1;
  let destroyed = false;
  /** iframe sudah mengirim `ready` dan siap menerima perintah */
  let ready = false;
  const pending = new Map<number, Pending>();
  const listeners = new Map<keyof EmbedEventMap, Set<(data: any) => void>>();

  const rejectAll = (reason: string) => {
    for (const p of pending.values()) {
      if (p.timer) clearTimeout(p.timer);
      p.reject(new Error(reason));
    }
    pending.clear();
  };

  const call = <K extends keyof EmbedCommandMap>(
    cmd: K,
    payload: EmbedCommandMap[K]['req'],
    timeoutMs = callTimeout,
  ): Promise<EmbedCommandMap[K]['res']> => {
    if (destroyed) return Promise.reject(new Error('RoboticsLab embed telah dihancurkan.'));
    const win = iframe.contentWindow;
    if (!win || !ready) return Promise.reject(new Error('Iframe belum siap.'));
    const id = seq++;
    const msg: EmbedRequestMsg<K> = { channel: EMBED_CHANNEL, kind: 'req', id, cmd, payload };
    return new Promise((resolve, reject) => {
      const timer =
        timeoutMs > 0
          ? setTimeout(() => {
              pending.delete(id);
              reject(new Error(`Perintah embed "${String(cmd)}" melewati batas waktu ${timeoutMs} ms.`));
            }, timeoutMs)
          : null;
      pending.set(id, { resolve, reject, timer });
      try {
        win.postMessage(msg, targetOrigin);
      } catch (err) {
        if (timer) clearTimeout(timer);
        pending.delete(id);
        reject(err instanceof Error ? err : new Error(String(err)));
      }
    });
  };

  const emit = <K extends keyof EmbedEventMap>(event: K, data: EmbedEventMap[K]) => {
    const set = listeners.get(event);
    if (!set) return;
    for (const cb of [...set]) {
      try {
        cb(data);
      } catch (err) {
        console.error(`[RoboticsLab] listener "${String(event)}" galat:`, err);
      }
    }
  };

  let onMessage: (e: MessageEvent) => void = () => {};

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
    loadChallenge: (challengeId) => call('loadChallenge', { challengeId }),
    // penilaian menjalankan beberapa detik simulasi: beri batas waktu lebih longgar
    grade: () => call('grade', undefined, callTimeout > 0 ? Math.max(callTimeout, 30_000) : 0),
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
      ready = false;
      window.removeEventListener('message', onMessage);
      rejectAll('RoboticsLab embed dihancurkan.');
      listeners.clear();
      iframe.remove();
    },
  };

  /** muat ulang misi kustom & opsi awal (saat pertama siap atau setelah iframe dimuat ulang) */
  const applyInitial = async () => {
    if (!options.customMission) return;
    await handle.loadCustomMission(options.customMission);
    if (options.autoWire) await handle.autoWire();
    if (options.autoRun) await handle.start();
  };

  return new Promise<RoboticsLabHandle>((resolveMount, rejectMount) => {
    let mounted = false;
    let settled = false;
    const fail = (err: unknown) => {
      if (settled) return;
      settled = true;
      clearTimeout(readyTimer);
      handle.destroy();
      rejectMount(err instanceof Error ? err : new Error(String(err)));
    };
    const readyTimer = setTimeout(
      () =>
        fail(
          new Error(
            `Iframe Lab Robotika tidak merespons dalam ${readyTimeout} ms. ` +
              `Periksa baseUrl (${url.origin}) dan kebijakan frame-ancestors/X-Frame-Options.`,
          ),
        ),
      readyTimeout,
    );

    onMessage = (e: MessageEvent) => {
      if (destroyed || e.source !== iframe.contentWindow) return;
      if (acceptOrigin && e.origin !== acceptOrigin) return;
      const msg = e.data;
      if (!msg || typeof msg !== 'object' || msg.channel !== EMBED_CHANNEL) return;

      if (msg.kind === 'res') {
        const p = pending.get(msg.id);
        if (!p) return;
        pending.delete(msg.id);
        if (p.timer) clearTimeout(p.timer);
        if (msg.ok) p.resolve(msg.result);
        else p.reject(new Error(msg.error || 'Perintah embed gagal.'));
        return;
      }

      if (msg.kind !== 'evt' || typeof msg.event !== 'string') return;
      if (msg.event === 'ready') {
        if (mounted) {
          // iframe dimuat ulang: perintah lama tidak akan pernah dibalas
          rejectAll('Iframe Lab Robotika dimuat ulang sebelum perintah selesai.');
        }
        ready = true;
        const first = !mounted;
        mounted = true;
        applyInitial().then(
          () => {
            if (first && !settled) {
              settled = true;
              clearTimeout(readyTimer);
              resolveMount(handle);
            }
          },
          (err) => {
            if (first) fail(err);
            else console.error('[RoboticsLab] gagal menerapkan ulang misi kustom:', err);
          },
        );
      }
      emit(msg.event as keyof EmbedEventMap, msg.data);
    };

    window.addEventListener('message', onMessage);
    iframe.src = url.toString();
    try {
      container.appendChild(iframe);
    } catch (err) {
      fail(err);
    }
  });
}

// Pengendali simulasi: kompilasi sketsa, jalankan per frame, hubungkan ke rangkaian & UI.
import { useLab } from '../lab/store';
import { INPUT_PULLUP, OUTPUT, Runtime, WL_CONNECTED, makeHost, type BoardKind } from './arduino';
import { audio } from './audio';
import { Circuit } from './circuit';
import { compile, Interp } from './interp';
import { SketchError } from './lexer';
import { WALLED_MISSIONS, isTrackMission, resetRobot, robot, stepRobot } from './robot';
import { manualRpm, resetDrive } from './car';
import { WorldRunner, type WorldPart } from './world';
import { worldById } from './worlds';
import type { SimSnapshot } from '../core/session';
import { appendTail } from '../core/buffer';
import { PowerMeter, estimatePower } from './power';
import { LogicRecorder } from './logic';
import { SketchDebugger } from './debug';

/** Keadaan langsung yang dibaca model 3D tiap frame (di luar React). */
export const live = {
  running: false,
  /** jam simulasi (µs) */
  clock: 0,
  /** keluaran per komponen: kecerahan, sudut, rpm, … */
  parts: {} as Record<string, Record<string, any>>,
  uno: { on: 0, l: 0, tx: 0, rx: 0 },
  esp32: { on: 0, led: 0, wifi: 0, tx: 0, sleep: 0 },
  /** waktu (ms) ping ultrasonik terakhir per sensor */
  pings: {} as Record<string, number>,
  /** kecepatan simulasi relatif waktu nyata */
  speed: 1,
};

export interface SimListener {
  onSerial?: (text: string) => void;
  onWifiTx?: (info: { url: string; payload: string; count: number }) => void;
}

const EMPTY: Record<string, any> = {};

/** flash NVS ESP32 (Preferences) disimpan di browser agar bertahan setelah halaman dimuat ulang */
const NVS_KEY = 'devio:nvs-esp32';
function loadNvs(rt: Runtime) {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(NVS_KEY) : null;
    if (!raw) return;
    const data = JSON.parse(raw) as Record<string, Record<string, { t: string; v: number | string }>>;
    for (const [ns, keys] of Object.entries(data)) {
      if (typeof ns !== 'string' || ns.length > 15 || !keys || typeof keys !== 'object') continue;
      const m = new Map<string, { t: string; v: number | string }>();
      for (const [k, e] of Object.entries(keys)) {
        if (k.length > 15 || !e || typeof e.t !== 'string' || (typeof e.v !== 'number' && typeof e.v !== 'string')) continue;
        m.set(k, { t: e.t, v: typeof e.v === 'string' ? e.v.slice(0, 4000) : e.v });
      }
      rt.nvs.set(ns, m);
    }
  } catch {
    /* data rusak: mulai dengan flash kosong */
  }
}
function saveNvs(rt: Runtime) {
  try {
    const out: Record<string, Record<string, { t: string; v: number | string }>> = {};
    for (const [ns, m] of rt.nvs) out[ns] = Object.fromEntries(m);
    localStorage.setItem(NVS_KEY, JSON.stringify(out));
  } catch {
    /* penyimpanan penuh / diblokir */
  }
}

/** dunia Mode Dunia yang sedang aktif (null = meja kerja biasa) */
export const world = new WorldRunner(() => {
  const st = useLab.getState();
  const parts: WorldPart[] = [];
  for (const id of st.order) {
    const p = st.parts[id];
    if (p) parts.push({ id: p.id, type: p.type, props: p.props });
  }
  return { parts, out: live.parts, powered: sim.running };
});

class Sim {
  rt: Runtime;
  circuit: Circuit;
  /** perekam penganalisis logika (tab Logika); hanya aktif saat tab terbuka */
  logic: LogicRecorder;
  running = false;
  private it: Interp | null = null;
  private gen: Generator<void, void, void> | null = null;
  private target = 0;
  private outBuf = '';
  private serialBuf = '';
  private lastFlush = 0;
  private lastTx = 0;
  private txUntil = 0;
  private rxUntil = 0;
  private lastWifiTx = 0;
  private wifiTxUntil = 0;
  private listeners = new Set<SimListener>();
  /** masalah rangkaian yang sudah dilaporkan selama sesi berjalan (agar tidak berulang) */
  private reported = new Set<string>();
  private savedNvs = 0;
  /** pencatat daya (perkiraan arus papan + modul) */
  readonly power = new PowerMeter();
  /** debugger sketsa (titik henti & langkah); panelnya ada di tab Kode */
  readonly debug = new SketchDebugger();
  private lastStop: unknown = null;
  private nvsSaveAt = 0;

  /** hapus seluruh isi flash NVS ESP32 (tombol di Inspector) */
  clearNvs() {
    this.rt.nvs.clear();
    this.rt.nvsVersion++;
  }

  constructor() {
    this.rt = new Runtime(
      null as any,
      (s) => { this.outBuf += s; },
      (msg) => { this.flush(); useLab.getState().pushLog('warn', msg); },
    );
    this.circuit = new Circuit(
      this.rt.board,
      (id) => world.props(id, this.baseProps(id)),
      () => ({ light: world.envLight(useLab.getState().light) }),
      (id) => { live.pings[id] = performance.now(); },
    );
    this.rt.io = this.circuit;
    this.logic = new LogicRecorder(this.rt.board, {
      readInput: (p) => {
        const net = this.circuit.nets.find((n) => n.uno.includes(p));
        const v = net ? this.circuit.volt(net, false) : null;
        return v === null ? 0 : v / this.rt.board.logicV;
      },
    });
    world.physReset = (id) => this.circuit.physReset(id);
    this.circuit.alert = (msg, key) => this.rt.warn(msg, 'lab:' + key);
    loadNvs(this.rt);
    this.savedNvs = this.rt.nvsVersion;
    this.debug.subscribe(() => {
      // berhenti di titik henti: tampilkan tab Kode agar baris yang disorot terlihat
      const stop = this.debug.stop;
      if (!stop || stop === this.lastStop) return;
      this.lastStop = stop;
      this.flush();
      const st = useLab.getState();
      if (st.panelMin) st.togglePanel();
      if (st.tab !== 'code') st.setTab('code');
    });
    this.rebuild();
    audio.setMuted(!useLab.getState().sound);
    useLab.subscribe((s, p) => {
      // Daya dimatikan dari luar (beranda, misi lain, USB dicabut, store): hentikan langsung,
      // jangan menunggu frame berikutnya — kanvas 3D mungkin sudah tidak dirender.
      if (this.running && ((p.running && !s.running) || (p.usb && !s.usb) || (s.screen !== p.screen && s.screen === 'landing'))) {
        this.halt();
        if (s.running) useLab.getState().setRunning(false);
      }
      if (p.car.on && !s.car.on) {
        // keluar Mode Mobil (tombol keluar / ganti misi): lepaskan setir & pagar lintasan
        robot.walls = false;
        resetDrive();
      }
      if (s.worldMode.id !== p.worldMode.id) {
        // pasang/lepas dunia: sensor kembali ke nilai meja saat keluar
        world.attach(worldById(s.worldMode.id) ?? null);
        this.circuit.update(0, live.parts);
      }
      if (s.wires !== p.wires || s.order !== p.order) this.rebuild();
      if (s.missionId !== p.missionId) {
        this.stop();
        robot.track = isTrackMission(s.missionId) || WALLED_MISSIONS.has(s.missionId);
        if (WALLED_MISSIONS.has(s.missionId)) robot.walls = true;
        else if (WALLED_MISSIONS.has(p.missionId)) robot.walls = false;
        if (robot.track) robot.arena = false;
        resetRobot();
        live.parts = {};
        this.circuit.school.reset();
      }
      if (s.sound !== p.sound) audio.setMuted(!s.sound);
    });
  }

  /** props komponen termasuk sensor robot virtual (sebelum override Mode Dunia) */
  private baseProps(id: string): Record<string, any> {
    const st = useLab.getState();
    const p = st.parts[id];
    if (!p) return EMPTY;
    if (p.type === 'ultrasonic' && robot.bounded && this.motors()) return { ...p.props, distance: robot.dist };
    if (p.type === 'ir' && robot.track && this.motors()) {
      if (id.includes('kiri')) return { ...p.props, onLine: robot.lineL };
      if (id.includes('kanan')) return { ...p.props, onLine: robot.lineR };
      const irs = st.order.filter((oid) => st.parts[oid]?.type === 'ir');
      if (irs.length >= 2) return { ...p.props, onLine: irs[0] === id ? robot.lineL : robot.lineR };
      return { ...p.props, onLine: robot.lineL || robot.lineR };
    }
    return p.props;
  }

  rebuild() {
    const s = useLab.getState();
    this.circuit.rebuild(s.order.map((id) => s.parts[id]).filter(Boolean), s.wires);
    for (const id of Object.keys(live.parts)) if (!s.parts[id]) delete live.parts[id];
    audio.prune(new Set(s.order.filter((id) => s.parts[id]?.type === 'buzzer')));
    audio.silence();
    if (this.running) this.recheck();
  }

  /** periksa ulang rangkaian saat kabel berubah ketika simulasi berjalan */
  private recheck() {
    const st = useLab.getState();
    // pin OUTPUT yang kini beradu dengan rel daya/pin lain karena kabel baru
    this.flush();
    this.rt.checkShorts();
    const { errors, warnings } = this.circuit.check();
    if (errors.length) {
      // korsleting dll. saat daya menyala: matikan seperti papan sungguhan yang drop
      this.halt();
      for (const m of errors) st.pushLog('err', m);
      st.pushLog('sys', 'Daya dimatikan karena masalah rangkaian');
      st.showToast('err', errors[0]);
      st.setRunning(false);
      return;
    }
    const fresh = warnings.filter((m) => !this.reported.has(m));
    for (const m of fresh) {
      this.reported.add(m);
      st.pushLog('warn', m);
    }
    if (fresh.length) st.showToast('warn', fresh[0]);
  }

  /** [kiri, kanan] id motor untuk robot virtual, atau null */
  motors(): [string, string] | null {
    const s = useLab.getState();
    const ms = s.order.filter((id) => s.parts[id]?.type === 'motor');
    if (ms.length < 2) return null;
    const l = ms.includes('kiri') ? 'kiri' : ms[0];
    const r = ms.includes('kanan') ? 'kanan' : ms.find((m) => m !== l)!;
    return [l, r];
  }

  start(): boolean {
    const st = useLab.getState();
    const kind: BoardKind = st.order.some((id) => st.parts[id]?.type === 'esp32') ? 'esp32' : 'uno';
    if (!st.usb) {
      const mcuName = kind === 'esp32' ? 'ESP32' : 'Arduino';
      st.showToast('warn', `Kabel USB belum terpasang — klik colokan USB di ${mcuName} untuk menyambungkannya.`);
      st.setRunning(false);
      return false;
    }
    audio.resume();
    if (this.running) this.halt();
    this.rt.reset(kind);
    this.logic.clear();
    const host = makeHost(this.rt);
    let prog;
    try {
      prog = compile(st.code, host);
    } catch (e) {
      if (e instanceof SketchError) {
        st.setError({ line: e.line, msg: e.message });
        st.pushLog('err', `Sketsa gagal dikompilasi — baris ${e.line}: ${e.message}`);
        st.showToast('err', `Baris ${e.line}: ${e.message}`);
        st.setTab('code');
        st.setRunning(false);
        return false;
      }
      throw e;
    }
    st.setError(null);
    const { errors, warnings } = this.circuit.check();
    if (errors.length) {
      for (const m of errors) st.pushLog('err', m);
      st.showToast('err', errors[0]);
      st.setRunning(false);
      return false;
    }
    st.clearLog();
    st.pushLog('sys', 'Sketsa terunggah · daya menyala');
    for (const m of warnings) st.pushLog('warn', m);
    this.reported = new Set(warnings);
    if (warnings.length) st.showToast('warn', warnings[0]);
    else st.dismissToast();

    this.it = new Interp(prog, host);
    this.gen = this.it.main();
    this.debug.attach(this.it);
    this.power.reset();
    this.target = 0;
    this.outBuf = '';
    this.serialBuf = '';
    this.lastTx = 0;
    this.lastWifiTx = 0;
    this.wifiTxUntil = 0;
    this.circuit.powered = true;
    this.running = true;
    live.running = true;
    live.clock = 0;
    resetRobot();
    st.setRunning(true);
    return true;
  }

  private halt() {
    this.flush();
    this.running = false;
    this.debug.detach();
    this.it = null;
    this.gen = null;
    this.circuit.powered = false;
    this.rt.board.reset();
    live.running = false;
    audio.silence();
  }

  stop() {
    if (!this.running) return;
    this.halt();
    const st = useLab.getState();
    st.pushLog('sys', 'Daya dimatikan');
    st.setRunning(false);
  }

  toggle() {
    if (this.running) this.stop();
    else this.start();
  }

  /** kirim teks ke Serial (seperti kotak masukan Serial Monitor) */
  send(text: string) {
    if (!this.running) return;
    this.flush();
    this.rt.feed(text);
    this.rxUntil = performance.now() + 70;
    useLab.getState().pushLog('sys', `» ${text.replace(/\n/g, '⏎')}`);
  }

  subscribe(listener: SimListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  snapshot(): SimSnapshot {
    const st = useLab.getState();
    const b = this.rt.board;
    const parts: Record<string, Record<string, any>> = {};
    for (const [k, v] of Object.entries(live.parts)) parts[k] = { ...v };
    return {
      missionId: st.missionId,
      running: this.running,
      clockUs: live.clock,
      boardKind: b.kind,
      board: {
        uno: { ...live.uno },
        esp32: { ...live.esp32, boots: this.running ? this.rt.sleep.boots : 0 },
        lcd: {
          on: b.lcd.on,
          backlight: b.lcd.backlight,
          rows: [b.lcd.rows[0], b.lcd.rows[1]],
        },
        wifi: {
          status: b.wifi.status,
          ssid: b.wifi.ssid,
          ip: b.wifi.ip,
          rssi: b.wifi.rssi,
          txCount: b.wifi.txCount,
          lastUrl: b.wifi.lastUrl,
          lastPayload: b.wifi.lastPayload,
        },
      },
      parts,
      robot: this.motors() ? robot.snapshot() : null,
      power: { ma: this.running ? this.power.now.ma : 0, avgMa: this.power.avgMa, peakMa: this.power.peak, mAh: this.power.mAh },
      stepsDone: [...st.stepsDone],
      serial: appendTail(this.serialBuf, this.outBuf),
      warnings: st.log.filter((l) => l.kind === 'warn').map((l) => l.text),
    };
  }

  private flush() {
    if (!this.outBuf) return;
    const s = this.outBuf;
    this.outBuf = '';
    this.serialBuf = appendTail(this.serialBuf, s);
    useLab.getState().pushLog('out', s);
    for (const l of this.listeners) l.onSerial?.(s);
  }

  private fail(e: unknown) {
    const st = useLab.getState();
    this.halt();
    if (e instanceof SketchError) {
      st.setError({ line: e.line, msg: e.message });
      st.pushLog('err', `Sketsa berhenti — baris ${e.line}: ${e.message}`);
      st.showToast('err', `Baris ${e.line}: ${e.message}`);
    } else {
      console.error(e);
      st.pushLog('err', `Simulator mengalami galat: ${(e as Error)?.message ?? e}`);
    }
    st.setRunning(false);
  }

  /** dipanggil sekali per frame render; dt dalam detik */
  frame(dt: number) {
    if (this.running && (!useLab.getState().running || !useLab.getState().usb)) {
      this.halt();
    }
    const now = performance.now();
    // debugger berhenti: jam simulasi, dunia, robot, dan suara membeku; adegan 3D tetap digambar
    const frozen = this.running && this.debug.paused;
    const step = frozen ? 0 : Math.min(dt, 0.05);
    // Mode Dunia: dunia menggerakkan sensor sebelum sketsa membaca nilainya pada frame ini
    if (world.logic && !frozen) world.step(step);
    let simDt = 0;
    if (this.running && this.it && this.gen && !frozen) {
      const it = this.it;
      const t0 = this.target;
      this.target += step * 1e6;
      it.deadline = this.target;
      try {
        while (it.clock < this.target) {
          it.budget = 4000;
          if (this.gen.next().done) break;
          if (this.debug.paused) {
            // titik henti: jam berhenti tepat di pernyataan ini
            this.target = Math.max(t0, Math.min(this.target, it.clock));
            break;
          }
          if (performance.now() - now > 9) {
            // sketsa terlalu berat untuk waktu nyata: perlambat jam simulasi
            if (it.clock < this.target) this.target = Math.max(it.clock, t0 + 1);
            break;
          }
        }
      } catch (e) {
        this.fail(e);
      }
      if (this.running) {
        this.rt.wifiTick(this.target);
        this.rt.board.frame(t0, this.target);
        this.rt.wifiTick(this.target);
        live.clock = this.target;
        live.speed = (this.target - t0) / (step * 1e6);
        simDt = (this.target - t0) / 1e6;
      }
    }

    this.circuit.update(step, live.parts);

    const b = this.rt.board;
    const s = useLab.getState();
    if (this.running) {
      if (this.rt.txCount !== this.lastTx) {
        this.lastTx = this.rt.txCount;
        this.txUntil = now + 45;
      }
      if (b.wifi.txCount !== this.lastWifiTx) {
        this.lastWifiTx = b.wifi.txCount;
        this.wifiTxUntil = now + 140;
        const info = { url: b.wifi.lastUrl, payload: b.wifi.lastPayload, count: b.wifi.txCount };
        for (const l of this.listeners) l.onWifiTx?.(info);
      }
      live.uno.on = 1;
      live.uno.l = b.mode[13] === OUTPUT ? b.avg[13] : b.mode[13] === INPUT_PULLUP ? 0.03 : 0;
      live.uno.tx = now < this.txUntil ? 1 : 0;
      live.uno.rx = now < this.rxUntil ? 1 : 0;
      live.esp32.on = 1;
      live.esp32.led = b.mode[2] === OUTPUT ? b.avg[2] : b.mode[2] === INPUT_PULLUP ? 0.03 : 0;
      live.esp32.wifi = b.wifi.status === WL_CONNECTED ? 1 : b.wifi.connectAt >= 0 ? 0.5 : 0;
      live.esp32.tx = now < this.wifiTxUntil ? 1 : 0;
      live.esp32.sleep = this.rt.sleep.active ? 1 : 0;
      const parts = s.order.map((id) => s.parts[id]).filter(Boolean) as { id: string; type: string; props: Record<string, any> }[];
      if (!frozen) {
        const pw = estimatePower(this.rt, true, parts as any, live.parts, (id) => this.circuit.fromBattery(id), now < this.wifiTxUntil);
        this.power.add(simDt, { ...pw, ma: pw.ma + this.circuit.analog.supplyMa });
      }
      if (this.rt.events.length) {
        this.flush();
        for (const e of this.rt.events.splice(0)) s.pushLog('sys', e.msg);
      }
    } else {
      live.uno.on = 0;
      live.uno.l = 0;
      live.uno.tx = 0;
      live.uno.rx = 0;
      live.esp32.on = 0;
      live.esp32.led = 0;
      live.esp32.wifi = 0;
      live.esp32.tx = 0;
      live.esp32.sleep = 0;
    }
    if (this.rt.nvsVersion !== this.savedNvs && now > this.nvsSaveAt) {
      this.savedNvs = this.rt.nvsVersion;
      this.nvsSaveAt = now + 500;
      saveNvs(this.rt);
    }

    // suara buzzer
    for (const id of s.order) {
      const p = s.parts[id];
      if (p?.type !== 'buzzer') continue;
      const o = live.parts[id];
      audio.set(id, o?.hz ?? 0, this.running && !frozen ? o?.vol ?? 0 : 0);
    }

    // robot virtual
    const ms = this.motors();
    if (ms && frozen) {
      // robot ikut berhenti selama debugger berhenti
    } else if (ms) {
      const car = s.car;
      if (car.on && car.control === 'manual') {
        // setir manual mengambil alih motor (seperti remote RC), sketsa tetap berjalan
        const [l, r] = manualRpm(step);
        stepRobot(step, l, r);
      } else {
        stepRobot(step, live.parts[ms[0]]?.rpm ?? 0, live.parts[ms[1]]?.rpm ?? 0);
      }
    } else {
      resetDrive();
    }

    if (this.outBuf && now - this.lastFlush > 90) {
      this.lastFlush = now;
      this.flush();
    }
  }
}

export const sim = new Sim();

// Suara buzzer piezo lewat WebAudio: satu osilator kotak per buzzer.

interface Voice {
  osc: OscillatorNode;
  gain: GainNode;
  on: boolean;
}

class BuzzerAudio {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private voices = new Map<string, Voice>();
  private muted = false;

  /** harus dipanggil dari aksi pengguna (klik Jalankan) */
  resume() {
    if (typeof window === 'undefined') return;
    if (!this.ctx) {
      const AC: typeof AudioContext | undefined = window.AudioContext ?? (window as any).webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      // tabung resonansi piezo: tonjolkan 2–4 kHz, redam bas
      const hp = this.ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 180;
      const pk = this.ctx.createBiquadFilter();
      pk.type = 'peaking';
      pk.frequency.value = 2700;
      pk.Q.value = 1.1;
      pk.gain.value = 7;
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.07;
      hp.connect(pk).connect(this.master).connect(this.ctx.destination);
      (this as any).input = hp;
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
  }

  setMuted(m: boolean) {
    this.muted = m;
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(m ? 0 : 0.07, this.ctx.currentTime, 0.02);
  }

  /** atur nada buzzer `id`; vol 0 = diam */
  set(id: string, hz: number, vol: number) {
    const ctx = this.ctx;
    if (!ctx) return;
    let v = this.voices.get(id);
    if (!v) {
      if (vol <= 0) return;
      const osc = ctx.createOscillator();
      osc.type = 'square';
      const gain = ctx.createGain();
      gain.gain.value = 0;
      osc.connect(gain).connect((this as any).input as AudioNode);
      osc.start();
      v = { osc, gain, on: false };
      this.voices.set(id, v);
    }
    const t = ctx.currentTime;
    if (vol > 0) {
      v.osc.frequency.setValueAtTime(Math.max(40, Math.min(12000, hz)), t);
      if (!v.on) {
        v.gain.gain.cancelScheduledValues(t);
        v.gain.gain.setTargetAtTime(vol, t, 0.004);
        v.on = true;
      }
    } else if (v.on) {
      v.gain.gain.cancelScheduledValues(t);
      v.gain.gain.setTargetAtTime(0, t, 0.006);
      v.on = false;
    }
  }

  /** hapus suara buzzer yang komponennya sudah tidak ada di meja */
  prune(keep: Set<string>) {
    for (const [id, v] of this.voices) {
      if (keep.has(id)) continue;
      try {
        v.osc.stop();
      } catch {
        /* sudah berhenti */
      }
      v.osc.disconnect();
      v.gain.disconnect();
      this.voices.delete(id);
    }
  }

  silence() {
    const ctx = this.ctx;
    if (!ctx) return;
    for (const v of this.voices.values()) {
      v.gain.gain.cancelScheduledValues(ctx.currentTime);
      v.gain.gain.setTargetAtTime(0, ctx.currentTime, 0.006);
      v.on = false;
    }
  }
}

export const audio = new BuzzerAudio();

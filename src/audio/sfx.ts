// Tiny WebAudio synth — every sound is generated in code, no audio assets, no requests.

export type SoundName = 'click' | 'swipe' | 'keep' | 'mistake' | 'combo' | 'mom' | 'alarm' | 'stamp' | 'alert' | 'blip' | 'chai';

export class Sfx {
  private ctx: AudioContext | null = null;
  private noiseBuf: AudioBuffer | null = null;
  private _muted = false;

  get muted(): boolean {
    return this._muted;
  }

  setMuted(muted: boolean): void {
    this._muted = muted;
  }

  /** Call from a user gesture to satisfy autoplay policies. Safe to call repeatedly. */
  unlock(): void {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') void this.ctx.resume().catch(() => {});
      return;
    }
    try {
      const Ctor: typeof AudioContext | undefined =
        window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return;
      const ctx = new Ctor();
      const length = Math.floor(ctx.sampleRate * 0.4);
      const buf = ctx.createBuffer(1, length, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
      this.ctx = ctx;
      this.noiseBuf = buf;
    } catch {
      this.ctx = null;
    }
  }

  private tone(
    freq: number,
    dur: number,
    opts: { type?: OscillatorType; gain?: number; when?: number; slideTo?: number } = {},
  ): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const t0 = ctx.currentTime + (opts.when ?? 0);
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = opts.type ?? 'sine';
    osc.frequency.setValueAtTime(Math.max(20, freq), t0);
    if (opts.slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, opts.slideTo), t0 + dur);
    const peak = opts.gain ?? 0.05;
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(peak, t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g).connect(ctx.destination);
    osc.start(t0);
    osc.stop(t0 + dur + 0.03);
  }

  private noise(dur: number, opts: { gain?: number; from?: number; to?: number; when?: number } = {}): void {
    const ctx = this.ctx;
    if (!ctx || !this.noiseBuf) return;
    const t0 = ctx.currentTime + (opts.when ?? 0);
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = 0.8;
    filter.frequency.setValueAtTime(opts.from ?? 1200, t0);
    filter.frequency.exponentialRampToValueAtTime(Math.max(60, opts.to ?? 400), t0 + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(opts.gain ?? 0.04, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(filter).connect(g).connect(ctx.destination);
    src.start(t0);
    src.stop(t0 + dur + 0.02);
  }

  play(name: SoundName, step = 0): void {
    if (this._muted) return;
    this.unlock();
    if (!this.ctx) return;
    try {
      switch (name) {
        case 'click':
          this.tone(660, 0.05, { type: 'triangle', gain: 0.04 });
          break;
        case 'swipe':
          this.noise(0.16, { gain: 0.05, from: 2000, to: 420 });
          this.tone(430, 0.12, { gain: 0.03, slideTo: 170 });
          break;
        case 'keep':
          this.tone(523, 0.09, { gain: 0.05 });
          this.tone(784, 0.13, { gain: 0.05, when: 0.07 });
          break;
        case 'mistake':
          this.tone(185, 0.3, { type: 'sawtooth', gain: 0.06, slideTo: 62 });
          this.noise(0.2, { gain: 0.05, from: 320, to: 110 });
          break;
        case 'combo': {
          const s = Math.min(step, 8);
          this.tone(520 + s * 65, 0.08, { type: 'square', gain: 0.025 });
          this.tone(780 + s * 65, 0.09, { gain: 0.04, when: 0.05 });
          break;
        }
        case 'mom':
          this.tone(880, 0.15, { gain: 0.045 });
          this.tone(1100, 0.15, { gain: 0.045, when: 0.2 });
          this.tone(880, 0.15, { gain: 0.045, when: 0.4 });
          this.tone(1100, 0.2, { gain: 0.045, when: 0.6 });
          break;
        case 'alarm':
          this.tone(140, 0.22, { type: 'square', gain: 0.05 });
          this.tone(140, 0.22, { type: 'square', gain: 0.05, when: 0.28 });
          break;
        case 'stamp':
          this.tone(110, 0.26, { gain: 0.09, slideTo: 50 });
          this.noise(0.12, { gain: 0.06, from: 900, to: 200 });
          break;
        case 'alert':
          this.tone(440, 0.11, { type: 'triangle', gain: 0.04 });
          this.tone(660, 0.14, { type: 'triangle', gain: 0.04, when: 0.1 });
          break;
        case 'blip': {
          // per-sender blip: each sender_type has its own pitch step
          const s = Math.max(0, Math.min(8, step));
          this.tone(300 + s * 68, 0.055, { type: 'square', gain: 0.018 });
          break;
        }
        case 'chai':
          this.tone(392, 0.08, { type: 'triangle', gain: 0.04 });
          this.tone(523, 0.1, { type: 'triangle', gain: 0.04, when: 0.08 });
          this.tone(659, 0.16, { type: 'triangle', gain: 0.045, when: 0.16 });
          break;
      }
    } catch {
      // audio is never allowed to break gameplay
    }
  }
}

export const sfx = new Sfx();

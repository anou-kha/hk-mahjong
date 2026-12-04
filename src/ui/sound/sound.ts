/**
 * Sound effects, synthesised with the Web Audio API (no audio files).
 *
 * Tile sounds are short filtered noise bursts (a "clack" is mostly a bright
 * click plus a lower knock); musical cues are bell-like tones on a pentatonic
 * scale. The AudioContext is created lazily on the first sound after a user
 * gesture, as browsers require.
 */

import type { Cue } from './cues';

type Ctx = AudioContext;

const rand = (lo: number, hi: number) => lo + Math.random() * (hi - lo);

/** Pentatonic notes (Hz) for the musical cues. */
const NOTE = { C4: 261.6, E4: 329.6, G4: 392.0, C5: 523.3, D5: 587.3, E5: 659.3, G5: 784.0, A5: 880.0, C6: 1046.5, D6: 1174.7, E6: 1318.5, G6: 1568.0 };

class SoundEngine {
  private ctx: Ctx | null = null;
  private master: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private enabled = true;
  private volume = 0.6;

  configure(enabled: boolean, volume: number): void {
    this.enabled = enabled;
    this.volume = Math.max(0, Math.min(1, volume));
    if (this.master) this.master.gain.value = this.volume;
  }

  private ensure(): Ctx | null {
    if (!this.enabled || this.volume === 0 || typeof window === 'undefined') return null;
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return null;
    if (!this.ctx) {
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.volume;
      // A gentle compressor keeps stacked sounds (a kong slam) from clipping.
      const comp = this.ctx.createDynamicsCompressor();
      this.master.connect(comp).connect(this.ctx.destination);
      const len = Math.floor(this.ctx.sampleRate * 0.5);
      this.noise = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = this.noise.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
    return this.ctx;
  }

  /** A filtered noise burst: the basis of every tile sound. */
  private click(ctx: Ctx, at: number, freq: number, q: number, gain: number, decay: number): void {
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    src.playbackRate.value = rand(0.9, 1.1);
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = freq;
    filter.Q.value = q;
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, at);
    env.gain.exponentialRampToValueAtTime(gain, at + 0.002);
    env.gain.exponentialRampToValueAtTime(0.0001, at + decay);
    src.connect(filter).connect(env).connect(this.master!);
    src.start(at, rand(0, 0.3));
    src.stop(at + decay + 0.02);
  }

  /** A tile hitting the table: bright click, wooden knock, small bounce. */
  private clack(ctx: Ctx, at: number, loud = 1): void {
    this.click(ctx, at, rand(2000, 2600), 2.2, 0.9 * loud, 0.05);
    this.click(ctx, at, rand(800, 1000), 3, 0.5 * loud, 0.08);
    this.click(ctx, at + rand(0.035, 0.05), rand(2400, 2900), 2.5, 0.18 * loud, 0.03);
  }

  /** A bell-like tone: a sine plus inharmonic partials that die away quickly. */
  private bell(ctx: Ctx, at: number, freq: number, gain: number, length = 0.9): void {
    const partials: [number, number, number][] = [
      [1, 1, length],
      [2.76, 0.35, length * 0.45],
      [5.4, 0.15, length * 0.25],
    ];
    for (const [ratio, g, dur] of partials) {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = freq * ratio;
      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, at);
      env.gain.exponentialRampToValueAtTime(gain * g, at + 0.006);
      env.gain.exponentialRampToValueAtTime(0.0001, at + dur);
      osc.connect(env).connect(this.master!);
      osc.start(at);
      osc.stop(at + dur + 0.05);
    }
  }

  /** A soft sliding tone (for the "wah-wah" of dealing in). */
  private slide(ctx: Ctx, at: number, from: number, to: number, gain: number, dur: number): void {
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(from, at);
    osc.frequency.exponentialRampToValueAtTime(to, at + dur);
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, at);
    env.gain.exponentialRampToValueAtTime(gain, at + 0.03);
    env.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    osc.connect(env).connect(this.master!);
    osc.start(at);
    osc.stop(at + dur + 0.05);
  }

  play(cue: Cue | 'select' | 'tick', delay = 0): void {
    const ctx = this.ensure();
    if (!ctx) return;
    const t = ctx.currentTime + 0.01 + delay;
    switch (cue) {
      case 'select':
        this.click(ctx, t, 4200, 3, 0.14, 0.02);
        break;
      case 'tick':
        this.click(ctx, t, 1500, 6, 0.35, 0.03);
        break;
      case 'draw':
        this.click(ctx, t, rand(2800, 3300), 2.5, 0.3, 0.035);
        this.click(ctx, t + 0.05, rand(2500, 3000), 2.5, 0.22, 0.03);
        break;
      case 'discard':
        this.clack(ctx, t);
        break;
      case 'shuffle':
        // A rattle of tiles being mixed, then the wall being squared up.
        for (let i = 0; i < 22; i++) this.click(ctx, t + i * rand(0.025, 0.045), rand(1400, 3200), 2, rand(0.12, 0.3), 0.04);
        this.clack(ctx, t + 0.9, 0.6);
        this.clack(ctx, t + 1.02, 0.6);
        break;
      case 'chow':
        this.clack(ctx, t, 1.1);
        break;
      case 'pung':
        this.clack(ctx, t, 1.1);
        this.clack(ctx, t + 0.11, 1.2);
        break;
      case 'kong':
        this.clack(ctx, t, 1.1);
        this.clack(ctx, t + 0.1, 1.15);
        this.clack(ctx, t + 0.2, 1.25);
        this.click(ctx, t + 0.2, 220, 1.5, 0.9, 0.18); // the thump
        break;
      case 'flower':
        this.bell(ctx, t, NOTE.E6, 0.12, 0.5);
        this.bell(ctx, t + 0.07, NOTE.G6, 0.1, 0.6);
        break;
      case 'prompt':
        this.bell(ctx, t, NOTE.A5, 0.16, 0.6);
        this.bell(ctx, t + 0.09, NOTE.E6, 0.12, 0.7);
        break;
      case 'winMine': {
        const run = [NOTE.C5, NOTE.D5, NOTE.E5, NOTE.G5, NOTE.A5, NOTE.C6];
        run.forEach((f, i) => this.bell(ctx, t + i * 0.085, f, 0.22, 1.1));
        [NOTE.C5, NOTE.E5, NOTE.G5, NOTE.C6].forEach((f) => this.bell(ctx, t + 0.6, f, 0.14, 1.8));
        break;
      }
      case 'winLimit': {
        const run = [NOTE.C5, NOTE.D5, NOTE.E5, NOTE.G5, NOTE.A5, NOTE.C6, NOTE.D6, NOTE.E6, NOTE.G6];
        run.forEach((f, i) => this.bell(ctx, t + i * 0.07, f, 0.22, 1.2));
        [NOTE.C5, NOTE.E5, NOTE.G5, NOTE.C6, NOTE.E6].forEach((f) => this.bell(ctx, t + 0.7, f, 0.15, 2.4));
        for (let i = 0; i < 6; i++) this.bell(ctx, t + 1.0 + i * 0.06, NOTE.G6 * (1 + i * 0.12), 0.05, 0.4);
        break;
      }
      case 'winOther':
        this.bell(ctx, t, NOTE.G5, 0.14, 0.8);
        this.bell(ctx, t + 0.14, NOTE.E5, 0.12, 1.0);
        break;
      case 'dealtIn':
        this.slide(ctx, t, NOTE.E4, NOTE.E4 * 0.94, 0.16, 0.3);
        this.slide(ctx, t + 0.3, NOTE.C4 * 1.02, NOTE.C4 * 0.88, 0.16, 0.6);
        break;
      case 'exhausted':
        this.bell(ctx, t, NOTE.E5, 0.12, 0.9);
        this.bell(ctx, t + 0.2, NOTE.C5, 0.12, 1.2);
        break;
    }
  }
}

/** The app-wide sound engine. */
export const sound = new SoundEngine();

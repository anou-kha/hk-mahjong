/**
 * Sound effects with the Web Audio API.
 *
 * Most are synthesised: tile sounds are short filtered noise bursts (a
 * "clack" is mostly a bright click plus a lower knock); musical cues are
 * bell-like tones on a pentatonic scale; the swell, phoenix, choir, wind and
 * whooshes are built from oscillators and noise. The gongs, thunder and the
 * dragons' roars are recordings (samples/, see CREDITS.md), loaded once the
 * first sound plays; until they arrive, synthesised stand-ins play instead.
 * Everything big goes through a synthesised hall reverb.
 *
 * Two paths: `play` for the sounds of play itself, and `fx` for the
 * theatrical ones, which go through their own bus so a skipped finale can
 * fade its sound out too (`hush`).
 *
 * The AudioContext is created lazily on the first sound after a user gesture,
 * as browsers require.
 */

import type { Cue } from './cues';
import gongUrl from './samples/gong.mp3';
import gongSoftUrl from './samples/gong-soft.mp3';
import roarCrimsonUrl from './samples/roar-crimson.mp3';
import roarUrl from './samples/roar.mp3';
import templeBellUrl from './samples/temple-bell.mp3';
import thunder1Url from './samples/thunder-1.mp3';
import thunder2Url from './samples/thunder-2.mp3';

const SAMPLES = {
  gong: gongUrl,
  gongSoft: gongSoftUrl,
  templeBell: templeBellUrl,
  roar: roarUrl,
  roarCrimson: roarCrimsonUrl,
  thunder1: thunder1Url,
  thunder2: thunder2Url,
};
type Sample = keyof typeof SAMPLES;

type Ctx = BaseAudioContext;

/** The big sounds, for the visual effects to call at the right moments. */
export type Big =
  | 'gong'
  | 'gongSoft'
  | 'templeBell'
  | 'roar'
  | 'roarCrimson'
  | 'thunder'
  | 'impact'
  | 'rumble'
  | 'swell'
  | 'phoenix'
  | 'choir'
  | 'whoosh'
  | 'fire'
  | 'wind'
  | 'charge'
  | 'chime'
  | 'jade'
  | 'stamp'
  | 'twinkle'
  | 'winMine'
  | 'winLimit'
  | 'winOther'
  | 'dealtIn'
  | 'exhausted';

export interface BigOptions {
  /** Seconds from now. */
  delay?: number;
  /** For sounds that last as long as their moment (swell, wind, charge, whoosh), seconds. */
  length?: number;
  /** Stereo position, -1 (left) to 1 (right); a whoosh moves from `pan` to `panTo`. */
  pan?: number;
  panTo?: number;
}

const rand = (lo: number, hi: number) => lo + Math.random() * (hi - lo);

/** Pentatonic notes (Hz) for the musical cues. */
const NOTE = {
  C3: 130.8,
  G3: 196.0,
  C4: 261.6,
  E4: 329.6,
  G4: 392.0,
  A4: 440.0,
  C5: 523.3,
  D5: 587.3,
  E5: 659.3,
  G5: 784.0,
  A5: 880.0,
  C6: 1046.5,
  D6: 1174.7,
  E6: 1318.5,
  G6: 1568.0,
  A6: 1760.0,
};

/** Where a voice goes: straight to the speakers, and how much into the hall. */
interface Bus {
  dry: AudioNode;
  verb: AudioNode;
}

export class SoundEngine {
  private ctx: Ctx | null = null;
  private master: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private drive: Float32Array<ArrayBuffer> | null = null;
  private main: Bus | null = null;
  private big: { dry: GainNode; verb: GainNode } | null = null;
  private verbIn: AudioNode | null = null;
  private out: AudioNode | null = null;
  private samples = new Map<Sample, AudioBuffer>();
  private loading: Promise<void> | null = null;
  private enabled = true;
  private volume = 0.6;

  /** `make` builds the context (an OfflineAudioContext, for measuring). */
  constructor(private make?: () => Ctx) {}

  configure(enabled: boolean, volume: number): void {
    this.enabled = enabled;
    this.volume = Math.max(0, Math.min(1, volume));
    if (this.master) this.master.gain.value = this.volume;
    if (!enabled) this.hush();
  }

  /** The context, once a sound has been played. */
  get context(): Ctx | null {
    return this.ctx;
  }

  private ensure(force = false): Ctx | null {
    if ((!force && (!this.enabled || this.volume === 0)) || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!this.make && !AC) return null;
      const ctx = this.make ? this.make() : new AC();
      this.ctx = ctx;
      this.master = ctx.createGain();
      this.master.gain.value = this.volume;
      // A gentle compressor keeps stacked sounds (a kong slam, a finale) from clipping.
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -14;
      comp.knee.value = 12;
      comp.ratio.value = 4;
      this.master.connect(comp).connect(ctx.destination);
      this.out = comp;

      const len = Math.floor(ctx.sampleRate * 1.5);
      this.noise = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = this.noise.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;

      // Soft saturation, for the roar's grit.
      this.drive = new Float32Array(1024);
      for (let i = 0; i < 1024; i++) this.drive[i] = Math.tanh(((i / 1023) * 2 - 1) * 3);

      // A hall: a convolver with decaying stereo noise for its impulse.
      const verb = ctx.createConvolver();
      verb.buffer = this.hall(ctx, 2.6);
      const verbOut = ctx.createGain();
      verbOut.gain.value = 0.8;
      verb.connect(verbOut).connect(this.master);
      this.verbIn = verb;
      this.main = { dry: this.master, verb };
      this.newBigBus();
      this.loading = this.load(ctx);
    }
    if (this.ctx instanceof AudioContext && this.ctx.state === 'suspended') void this.ctx.resume();
    return this.ctx;
  }

  /** Fetch and decode the recordings (each failure just leaves its stand-in). */
  private async load(ctx: Ctx): Promise<void> {
    await Promise.all(
      (Object.entries(SAMPLES) as [Sample, string][]).map(async ([name, url]) => {
        try {
          const data = await (await fetch(url)).arrayBuffer();
          this.samples.set(name, await ctx.decodeAudioData(data));
        } catch {
          // Offline, or an old browser: the synthesised version plays.
        }
      }),
    );
  }

  /** Resolves once the recordings have loaded (or failed to). */
  ready(): Promise<void> {
    this.ensure(true);
    return this.loading ?? Promise.resolve();
  }

  /**
   * Play a recording; false if it hasn't loaded. `length` cuts it short with
   * a fade, `rate` plays it slower and lower (or faster and higher), and
   * `lowpass` muffles it (for distance).
   */
  private sample(
    ctx: Ctx,
    name: Sample,
    at: number,
    out: AudioNode,
    o: { gain: number; rate?: number; length?: number; lowpass?: number },
  ): boolean {
    const buffer = this.samples.get(name);
    if (!buffer) return false;
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.playbackRate.value = o.rate ?? 1;
    const g = ctx.createGain();
    g.gain.setValueAtTime(o.gain, at);
    const full = buffer.duration / (o.rate ?? 1);
    const cut = !!o.length && o.length < full;
    if (cut) {
      const fade = Math.min(0.6, o.length! * 0.35);
      g.gain.setValueAtTime(o.gain, at + o.length! - fade);
      g.gain.linearRampToValueAtTime(0, at + o.length!);
    }
    let node: AudioNode = src;
    if (o.lowpass) {
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = o.lowpass;
      node = node.connect(lp);
    }
    node.connect(g).connect(out);
    src.start(at);
    // A source can only be told when to stop once it has been started.
    if (cut) src.stop(at + o.length! + 0.02);
    return true;
  }

  private hall(ctx: Ctx, seconds: number): AudioBuffer {
    const len = Math.floor(ctx.sampleRate * seconds);
    const ir = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = ir.getChannelData(ch);
      for (let i = 0; i < len; i++) {
        const t = i / ctx.sampleRate;
        d[i] = (Math.random() * 2 - 1) * Math.exp(-t * 2.4) * Math.min(1, t / 0.012);
      }
    }
    return ir;
  }

  private newBigBus(): void {
    const ctx = this.ctx!;
    const dry = ctx.createGain();
    const verb = ctx.createGain();
    dry.connect(this.master!);
    verb.connect(this.verbIn!);
    this.big = { dry, verb };
  }

  /** Fade out every big sound now playing (a finale was skipped). */
  hush(): void {
    const ctx = this.ctx;
    const big = this.big;
    if (!ctx || !big) return;
    const now = ctx.currentTime;
    for (const g of [big.dry, big.verb]) {
      g.gain.cancelScheduledValues(now);
      g.gain.setValueAtTime(g.gain.value, now);
      g.gain.linearRampToValueAtTime(0, now + 0.15);
    }
    this.newBigBus();
    setTimeout(() => {
      big.dry.disconnect();
      big.verb.disconnect();
    }, 400);
  }

  /** An input for one sound: dry to `bus`, plus `wet` of it into the hall. */
  private voice(bus: Bus, wet: number, gain = 1): GainNode {
    const ctx = this.ctx!;
    const g = ctx.createGain();
    g.gain.value = gain;
    g.connect(bus.dry);
    if (wet > 0) {
      const send = ctx.createGain();
      send.gain.value = wet;
      g.connect(send).connect(bus.verb);
    }
    return g;
  }

  /** Looping noise from a random point. */
  private noiseSource(ctx: Ctx, at: number, stop: number): AudioBufferSourceNode {
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    src.start(at, rand(0, 1.2));
    src.stop(stop);
    return src;
  }

  private osc(ctx: Ctx, type: OscillatorType, freq: number, at: number, stop: number): OscillatorNode {
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, at);
    o.start(at);
    o.stop(stop);
    return o;
  }

  /** A gain that rises over `attack` s to `peak`, then dies away by `end`. */
  private env(ctx: Ctx, at: number, peak: number, attack: number, end: number): GainNode {
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(Math.max(peak, 0.0002), at + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, end);
    return g;
  }

  /* ---------- Tile sounds ---------- */

  /** A filtered noise burst: the basis of every tile sound. */
  private click(ctx: Ctx, at: number, freq: number, q: number, gain: number, decay: number, out: AudioNode = this.master!, type: BiquadFilterType = 'bandpass'): void {
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    src.playbackRate.value = rand(0.9, 1.1);
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = freq;
    filter.Q.value = q;
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, at);
    env.gain.exponentialRampToValueAtTime(gain, at + 0.002);
    env.gain.exponentialRampToValueAtTime(0.0001, at + decay);
    src.connect(filter).connect(env).connect(out);
    src.start(at, rand(0, 1));
    src.stop(at + decay + 0.02);
  }

  /** A tile hitting the table: bright click, wooden knock, small bounce. */
  private clack(ctx: Ctx, at: number, loud = 1, out?: AudioNode): void {
    this.click(ctx, at, rand(2000, 2600), 2.2, 0.9 * loud, 0.05, out);
    this.click(ctx, at, rand(800, 1000), 3, 0.5 * loud, 0.08, out);
    this.click(ctx, at + rand(0.035, 0.05), rand(2400, 2900), 2.5, 0.18 * loud, 0.03, out);
  }

  /** A stone on stone: a duller, heavier clack. */
  private stone(ctx: Ctx, at: number, loud = 1): void {
    this.click(ctx, at, rand(1500, 1800), 2, 0.8 * loud, 0.05);
    this.click(ctx, at, rand(450, 550), 2.5, 0.6 * loud, 0.1);
  }

  /** A low thud under the table, felt more than heard. */
  private thud(ctx: Ctx, at: number, gain: number, out: AudioNode = this.master!): void {
    const o = this.osc(ctx, 'sine', 140, at, at + 0.25);
    o.frequency.exponentialRampToValueAtTime(70, at + 0.15);
    o.connect(this.env(ctx, at, gain, 0.004, at + 0.18)).connect(out);
  }

  /* ---------- Musical voices ---------- */

  /** A bell-like tone: a sine plus inharmonic partials that die away quickly. */
  private bell(ctx: Ctx, at: number, freq: number, gain: number, length = 0.9, out: AudioNode = this.master!): void {
    const partials: [number, number, number][] = [
      [1, 1, length],
      [2.76, 0.35, length * 0.45],
      [5.4, 0.15, length * 0.25],
    ];
    for (const [ratio, g, dur] of partials) {
      const osc = this.osc(ctx, 'sine', freq * ratio, at, at + dur + 0.05);
      osc.connect(this.env(ctx, at, gain * g, 0.006, at + dur)).connect(out);
    }
  }

  /** A soft sliding tone (for the "wah-wah" of dealing in). */
  private slide(ctx: Ctx, at: number, from: number, to: number, gain: number, dur: number, out: AudioNode = this.master!): void {
    const osc = this.osc(ctx, 'triangle', from, at, at + dur + 0.05);
    osc.frequency.exponentialRampToValueAtTime(to, at + dur);
    osc.connect(this.env(ctx, at, gain, 0.03, at + dur)).connect(out);
  }

  /**
   * A gong: inharmonic partials, each a slowly beating pair, the upper ones
   * blooming a moment after the strike, over a soft mallet thump.
   */
  private gong(ctx: Ctx, at: number, out: AudioNode, base: number, gain: number, length: number): void {
    const ratios = [1, 1.51, 2.04, 2.47, 2.96, 3.58, 4.23, 5.37];
    const amps = [1, 0.55, 0.5, 0.42, 0.32, 0.24, 0.18, 0.1];
    ratios.forEach((r, i) => {
      for (const beat of [-0.4, 0.4]) {
        const f = base * r + beat * (1 + i * 0.4);
        const o = this.osc(ctx, 'sine', f * 1.012, at, at + length + 0.1);
        o.frequency.exponentialRampToValueAtTime(f, at + 0.5);
        const bloom = i >= 3 ? 0.08 + i * 0.05 : 0.005;
        o.connect(this.env(ctx, at, gain * amps[i] * 0.3, bloom, at + length * (1 - i * 0.09))).connect(out);
      }
    });
    this.click(ctx, at, 320, 0.8, gain * 1.1, 0.2, out, 'lowpass');
  }

  /**
   * A dragon's roar: two sawtooth growls and breath noise, driven into soft
   * saturation, through a "mouth" filter that opens and closes, with a fast
   * flutter in the throat.
   */
  private roar(ctx: Ctx, at: number, out: AudioNode, gain: number, length: number, pitch: number): void {
    const end = at + length;
    const shaper = ctx.createWaveShaper();
    shaper.curve = this.drive;
    const mouth = ctx.createBiquadFilter();
    mouth.type = 'lowpass';
    mouth.Q.value = 3;
    mouth.frequency.setValueAtTime(220, at);
    mouth.frequency.exponentialRampToValueAtTime(1900 * pitch, at + length * 0.3);
    mouth.frequency.exponentialRampToValueAtTime(260, end);
    const throat = ctx.createGain();
    throat.gain.value = 0.7;
    const flutter = this.osc(ctx, 'sine', 24, at, end);
    const depth = ctx.createGain();
    depth.gain.value = 0.3;
    flutter.connect(depth).connect(throat.gain);
    const amp = ctx.createGain();
    amp.gain.setValueAtTime(0.0001, at);
    amp.gain.exponentialRampToValueAtTime(gain, at + 0.16);
    amp.gain.exponentialRampToValueAtTime(gain * 0.75, at + length * 0.6);
    amp.gain.exponentialRampToValueAtTime(0.0001, end);
    for (const [f, type] of [
      [70, 'sawtooth'],
      [106, 'sawtooth'],
      [141, 'square'],
    ] as const) {
      const o = this.osc(ctx, type, f * pitch * 0.85, at, end + 0.05);
      o.frequency.exponentialRampToValueAtTime(f * pitch * 1.3, at + length * 0.3);
      o.frequency.exponentialRampToValueAtTime(f * pitch * 0.7, end);
      const g = ctx.createGain();
      g.gain.value = type === 'square' ? 0.2 : 0.45;
      o.connect(g).connect(shaper);
    }
    const breath = ctx.createBiquadFilter();
    breath.type = 'bandpass';
    breath.frequency.value = 700;
    breath.Q.value = 0.7;
    const bg = ctx.createGain();
    bg.gain.value = 0.9;
    this.noiseSource(ctx, at, end + 0.05).connect(breath).connect(bg).connect(shaper);
    shaper.connect(mouth).connect(throat).connect(amp).connect(out);
  }

  /** Thunder: a crack, then a long rumble that rolls in uneven waves. */
  private thunder(ctx: Ctx, at: number, out: AudioNode, gain: number, length: number): void {
    this.click(ctx, at, 2200, 0.7, gain * 0.9, 0.14, out, 'highpass');
    this.click(ctx, at + 0.05, 900, 0.8, gain * 0.6, 0.3, out);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 170;
    lp.Q.value = 0.9;
    const g = ctx.createGain();
    const n = 96;
    const knots = Array.from({ length: 13 }, () => Math.random());
    const curve = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const x = i / (n - 1);
      const k = x * 12;
      const lo = Math.floor(k);
      const wobble = knots[lo] + (knots[Math.min(lo + 1, 12)] - knots[lo]) * (k - lo);
      curve[i] = Math.max(0.0001, gain * 2.4 * Math.exp(-2.4 * x) * (1 - Math.exp(-x * 25)) * (0.45 + 0.55 * wobble));
    }
    curve[n - 1] = 0.0001;
    g.gain.setValueAtTime(0.0001, at);
    g.gain.setValueCurveAtTime(curve, at + 0.02, length);
    this.noiseSource(ctx, at, at + length + 0.1).connect(lp).connect(g).connect(out);
  }

  /** A deep impact: a falling sine (a big drum), its octave for small speakers, and a dull thump. */
  private impact(ctx: Ctx, at: number, out: AudioNode, gain: number): void {
    const low = this.osc(ctx, 'sine', 95, at, at + 0.9);
    low.frequency.exponentialRampToValueAtTime(36, at + 0.55);
    low.connect(this.env(ctx, at, gain, 0.005, at + 0.85)).connect(out);
    const mid = this.osc(ctx, 'triangle', 190, at, at + 0.5);
    mid.frequency.exponentialRampToValueAtTime(72, at + 0.4);
    mid.connect(this.env(ctx, at, gain * 0.35, 0.005, at + 0.45)).connect(out);
    this.click(ctx, at, 220, 0.8, gain * 0.9, 0.3, out, 'lowpass');
  }

  /** An ominous rumble: low noise and two close, beating low notes, swelling and fading. */
  private rumble(ctx: Ctx, at: number, out: AudioNode, gain: number, length: number): void {
    const end = at + length;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 110;
    lp.Q.value = 2;
    this.noiseSource(ctx, at, end + 0.05).connect(lp).connect(this.env(ctx, at, gain * 1.6, length * 0.35, end)).connect(out);
    for (const [f, type, g] of [
      [55, 'sine', 0.5],
      [58.3, 'sine', 0.45],
      [110, 'triangle', 0.12],
      [116.5, 'triangle', 0.1],
    ] as const) {
      this.osc(ctx, type, f, at, end + 0.05).connect(this.env(ctx, at, gain * g, length * 0.4, end)).connect(out);
    }
  }

  /**
   * A string swell: a wide C major chord of detuned sawtooths, the filter
   * opening and the volume rising until `length`, then a short release.
   */
  private swell(ctx: Ctx, at: number, out: AudioNode, gain: number, length: number, notes: number[]): void {
    const end = at + length;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.Q.value = 0.8;
    lp.frequency.setValueAtTime(300, at);
    lp.frequency.exponentialRampToValueAtTime(4200, end);
    const amp = ctx.createGain();
    amp.gain.setValueAtTime(0.0001, at);
    amp.gain.exponentialRampToValueAtTime(gain, end);
    amp.gain.exponentialRampToValueAtTime(0.0001, end + 0.7);
    const vibrato = this.osc(ctx, 'sine', 5, at, end + 0.8);
    const vd = ctx.createGain();
    vd.gain.value = 6;
    vibrato.connect(vd);
    for (const f of notes) {
      for (const cents of [-8, 8]) {
        const o = this.osc(ctx, 'sawtooth', f, at, end + 0.8);
        o.detune.value = cents;
        vd.connect(o.detune);
        const g = ctx.createGain();
        g.gain.value = 1 / (notes.length * 2);
        o.connect(g).connect(lp);
      }
    }
    lp.connect(amp).connect(out);
  }

  /** A bird's call: a trilled glide up, then falling away. */
  private cry(ctx: Ctx, at: number, out: AudioNode, gain: number, f0: number, length: number): void {
    const end = at + length;
    const trill = this.osc(ctx, 'sine', 30, at, end);
    const td = ctx.createGain();
    td.gain.value = 55;
    trill.connect(td);
    for (const [mult, type, g] of [
      [1, 'triangle', 1],
      [2, 'sine', 0.3],
    ] as const) {
      const o = this.osc(ctx, type, f0 * 0.8 * mult, at, end + 0.05);
      o.frequency.exponentialRampToValueAtTime(f0 * 1.5 * mult, at + 0.1);
      o.frequency.exponentialRampToValueAtTime(f0 * 1.15 * mult, at + length * 0.6);
      o.frequency.exponentialRampToValueAtTime(f0 * 0.75 * mult, end);
      td.connect(o.detune);
      o.connect(this.env(ctx, at, gain * g, 0.03, end)).connect(out);
    }
  }

  /** A choir's "ah": detuned voices with vibrato through the vowel's formants. */
  private choir(ctx: Ctx, at: number, out: AudioNode, gain: number, length: number, notes: number[]): void {
    const end = at + length;
    const sum = ctx.createGain();
    sum.gain.value = 1 / notes.length;
    const vibrato = this.osc(ctx, 'sine', 5.2, at, end + 0.1);
    const vd = ctx.createGain();
    vd.gain.value = 16;
    vibrato.connect(vd);
    for (const f of notes)
      for (const cents of [-9, 0, 9]) {
        const o = this.osc(ctx, 'sawtooth', f, at, end + 0.1);
        o.detune.value = cents;
        vd.connect(o.detune);
        o.connect(sum);
      }
    const amp = ctx.createGain();
    amp.gain.setValueAtTime(0.0001, at);
    amp.gain.exponentialRampToValueAtTime(gain, at + 0.5);
    amp.gain.setValueAtTime(gain, end - 1);
    amp.gain.exponentialRampToValueAtTime(0.0001, end);
    for (const [freq, q, g] of [
      [800, 6, 1],
      [1150, 8, 0.5],
      [2900, 10, 0.25],
    ]) {
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = freq;
      bp.Q.value = q;
      const fg = ctx.createGain();
      fg.gain.value = g * 2.2;
      sum.connect(bp).connect(fg).connect(amp);
    }
    amp.connect(out);
  }

  /** Air rushing past: noise through a sweeping band, panning across. */
  private whoosh(ctx: Ctx, at: number, out: AudioNode, gain: number, length: number, from: number, to: number, pan: number, panTo: number): void {
    const end = at + length;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.value = 1.4;
    bp.frequency.setValueAtTime(from, at);
    bp.frequency.exponentialRampToValueAtTime(to, at + length * 0.55);
    bp.frequency.exponentialRampToValueAtTime(from * 1.3, end);
    const amp = ctx.createGain();
    amp.gain.setValueAtTime(0.0001, at);
    amp.gain.exponentialRampToValueAtTime(gain, at + length * 0.5);
    amp.gain.exponentialRampToValueAtTime(0.0001, end);
    let node: AudioNode = this.noiseSource(ctx, at, end + 0.05).connect(bp).connect(amp);
    if ('createStereoPanner' in ctx) {
      const p = ctx.createStereoPanner();
      p.pan.setValueAtTime(pan, at);
      p.pan.linearRampToValueAtTime(panTo, end);
      node = node.connect(p);
    }
    node.connect(out);
  }

  /** Wind over empty hills: slowly wandering filtered noise. */
  private wind(ctx: Ctx, at: number, out: AudioNode, gain: number, length: number): void {
    const end = at + length;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.value = 0.9;
    bp.frequency.value = 480;
    const lfo = this.osc(ctx, 'sine', 0.35, at, end);
    const depth = ctx.createGain();
    depth.gain.value = 260;
    lfo.connect(depth).connect(bp.frequency);
    const amp = ctx.createGain();
    amp.gain.setValueAtTime(0.0001, at);
    amp.gain.exponentialRampToValueAtTime(gain, at + Math.min(1, length * 0.35));
    amp.gain.setValueAtTime(gain, end - Math.min(1, length * 0.35));
    amp.gain.exponentialRampToValueAtTime(0.0001, end);
    this.noiseSource(ctx, at, end + 0.05).connect(bp).connect(amp).connect(out);
  }

  /** Gathering power: a low hum rising in pitch and brightness. */
  private charge(ctx: Ctx, at: number, out: AudioNode, gain: number, length: number): void {
    const end = at + length;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.Q.value = 6;
    lp.frequency.setValueAtTime(180, at);
    lp.frequency.exponentialRampToValueAtTime(1500, end);
    const amp = ctx.createGain();
    amp.gain.setValueAtTime(0.0001, at);
    amp.gain.exponentialRampToValueAtTime(gain, end);
    amp.gain.exponentialRampToValueAtTime(0.0001, end + 0.06);
    for (const [f, cents] of [
      [55, -6],
      [55, 6],
      [110, 0],
    ]) {
      const o = this.osc(ctx, 'sawtooth', f, at, end + 0.1);
      o.detune.value = cents;
      o.frequency.exponentialRampToValueAtTime(f * 2, end);
      o.connect(lp);
    }
    lp.connect(amp).connect(out);
  }

  /** A clack and a bell at `volume`, whatever the saved settings (the volume slider). */
  preview(volume: number): void {
    const ctx = this.ensure(true);
    if (!ctx || volume <= 0) return;
    const t = ctx.currentTime + 0.01;
    const g = ctx.createGain();
    g.gain.value = volume;
    g.connect(this.out!);
    this.clack(ctx, t, 1, g);
    this.bell(ctx, t + 0.18, NOTE.E5, 0.16, 0.9, g);
  }

  /* ---------- Playing ---------- */

  /** A sound of play: clacks, claims, prompts, and the plain result chimes. */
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
        this.thud(ctx, t, 0.22);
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
        // Three rapid stone impacts.
        this.stone(ctx, t, 1);
        this.stone(ctx, t + 0.075, 1.1);
        this.stone(ctx, t + 0.15, 1.2);
        break;
      case 'kong':
        this.stone(ctx, t, 1);
        this.stone(ctx, t + 0.08, 1.1);
        this.stone(ctx, t + 0.16, 1.2);
        this.stone(ctx, t + 0.24, 1.3);
        this.impact(ctx, t + 0.24, this.master!, 0.22);
        break;
      default:
        this.music(ctx, cue, t, this.voice(this.main!, 0.25));
    }
  }

  /** The bell cues, on whichever bus. */
  private music(ctx: Ctx, cue: Cue | Big, t: number, out: AudioNode): void {
    switch (cue) {
      case 'flower':
        this.bell(ctx, t, NOTE.E6, 0.12, 0.5, out);
        this.bell(ctx, t + 0.07, NOTE.G6, 0.1, 0.6, out);
        break;
      case 'prompt':
        this.bell(ctx, t, NOTE.A5, 0.16, 0.6, out);
        this.bell(ctx, t + 0.09, NOTE.E6, 0.12, 0.7, out);
        break;
      case 'winMine': {
        const run = [NOTE.C5, NOTE.D5, NOTE.E5, NOTE.G5, NOTE.A5, NOTE.C6];
        run.forEach((f, i) => this.bell(ctx, t + i * 0.085, f, 0.22, 1.1, out));
        [NOTE.C5, NOTE.E5, NOTE.G5, NOTE.C6].forEach((f) => this.bell(ctx, t + 0.6, f, 0.14, 1.8, out));
        break;
      }
      case 'winLimit': {
        const run = [NOTE.C5, NOTE.D5, NOTE.E5, NOTE.G5, NOTE.A5, NOTE.C6, NOTE.D6, NOTE.E6, NOTE.G6];
        run.forEach((f, i) => this.bell(ctx, t + i * 0.07, f, 0.22, 1.2, out));
        [NOTE.C5, NOTE.E5, NOTE.G5, NOTE.C6, NOTE.E6].forEach((f) => this.bell(ctx, t + 0.7, f, 0.15, 2.4, out));
        for (let i = 0; i < 6; i++) this.bell(ctx, t + 1.0 + i * 0.06, NOTE.G6 * (1 + i * 0.12), 0.05, 0.4, out);
        break;
      }
      case 'winOther':
        this.bell(ctx, t, NOTE.G5, 0.14, 0.8, out);
        this.bell(ctx, t + 0.14, NOTE.E5, 0.12, 1.0, out);
        break;
      case 'dealtIn':
        this.slide(ctx, t, NOTE.E4, NOTE.E4 * 0.94, 0.16, 0.3, out);
        this.slide(ctx, t + 0.3, NOTE.C4 * 1.02, NOTE.C4 * 0.88, 0.16, 0.6, out);
        break;
      case 'exhausted':
        this.bell(ctx, t, NOTE.E5, 0.12, 0.9, out);
        this.bell(ctx, t + 0.2, NOTE.C5, 0.12, 1.2, out);
        break;
    }
  }

  /** A big sound, for an effect. Faded out by `hush`. */
  fx(name: Big, o: BigOptions = {}): void {
    const ctx = this.ensure();
    if (!ctx) return;
    const t = ctx.currentTime + 0.01 + (o.delay ?? 0);
    const big = { dry: this.big!.dry, verb: this.big!.verb };
    const v = (wet: number, gain = 1) => this.voice(big, wet, gain);
    const len = o.length;
    switch (name) {
      // Recordings where they've loaded; synthesised stand-ins until then.
      case 'gong':
        if (!this.sample(ctx, 'gong', t, v(0.35), { gain: 0.8 })) this.gong(ctx, t, v(0.5), 98, 0.55, 4.5);
        break;
      case 'gongSoft':
        if (!this.sample(ctx, 'gongSoft', t, v(0.35), { gain: 0.6 })) this.gong(ctx, t, v(0.5), 131, 0.3, 3.2);
        break;
      case 'templeBell':
        // Far away: muffled, and mostly hall.
        if (!this.sample(ctx, 'templeBell', t, v(1.3), { gain: 0.22, lowpass: 2200 })) this.gong(ctx, t, v(1.4, 0.45), 165, 0.4, 3.5);
        break;
      case 'roar':
        if (!this.sample(ctx, 'roar', t, v(0.3), { gain: 0.75, length: len })) this.roar(ctx, t, v(0.3), 0.32, len ?? 1.4, 1);
        break;
      case 'roarCrimson':
        if (!this.sample(ctx, 'roarCrimson', t, v(0.35), { gain: 0.8, length: len })) this.roar(ctx, t, v(0.35), 0.36, len ?? 1.6, 0.8);
        break;
      case 'thunder':
        if (!this.sample(ctx, Math.random() < 0.5 ? 'thunder1' : 'thunder2', t, v(0.3), { gain: 0.65, length: len }))
          this.thunder(ctx, t, v(0.35), 0.85, len ?? 2.6);
        break;
      case 'impact':
        this.impact(ctx, t, v(0.25), 0.6);
        break;
      case 'rumble':
        this.rumble(ctx, t, v(0.2), 0.35, len ?? 2);
        break;
      case 'swell':
        this.swell(ctx, t, v(0.35), 0.42, len ?? 1.2, [NOTE.C3, NOTE.G3, NOTE.C4, NOTE.E4, NOTE.G4, NOTE.C5]);
        break;
      case 'phoenix':
        this.cry(ctx, t, v(0.5), 0.16, 1500, 0.6);
        this.cry(ctx, t + 0.5, v(0.5), 0.12, 1250, 0.45);
        this.cry(ctx, t + 0.85, v(0.5), 0.15, 1700, 0.8);
        break;
      case 'choir':
        this.choir(ctx, t, v(0.7), 0.2, len ?? 2.6, [NOTE.C4, NOTE.E4, NOTE.G4, NOTE.C5]);
        break;
      case 'whoosh':
        this.whoosh(ctx, t, v(0.2), 0.5, len ?? 0.9, 300, 2400, o.pan ?? -0.6, o.panTo ?? 0.6);
        break;
      case 'fire':
        this.whoosh(ctx, t, v(0.25), 0.45, len ?? 1.1, 200, 1200, o.pan ?? 0, o.panTo ?? 0);
        this.click(ctx, t, 400, 0.6, 0.35, 0.5, v(0.2), 'lowpass');
        break;
      case 'wind':
        this.wind(ctx, t, v(0.4), 0.16, len ?? 2.2);
        break;
      case 'charge':
        this.charge(ctx, t, v(0.2), 0.16, len ?? 1);
        this.whoosh(ctx, t, v(0.2), 0.14, len ?? 1, 250, 1800, 0, 0);
        break;
      case 'chime':
        this.bell(ctx, t, NOTE.C6, 0.045, 0.5, v(0.5));
        this.bell(ctx, t + 0.05, NOTE.G6, 0.03, 0.7, v(0.5));
        break;
      case 'jade':
        this.bell(ctx, t, NOTE.A5, 0.1, 1.4, v(0.55));
        this.bell(ctx, t + 0.04, NOTE.E6, 0.07, 1.2, v(0.55));
        this.bell(ctx, t + 0.08, NOTE.A6, 0.04, 0.8, v(0.55));
        break;
      case 'stamp':
        this.impact(ctx, t, v(0.2), 0.3);
        this.click(ctx, t, 650, 1, 0.45, 0.07, v(0.2));
        this.bell(ctx, t + 0.05, NOTE.C5, 0.06, 0.9, v(0.5));
        break;
      case 'twinkle': {
        const notes = [NOTE.A5, NOTE.C6, NOTE.D6, NOTE.E6, NOTE.G6, NOTE.A6];
        for (let i = 0; i < 9; i++) this.bell(ctx, t + i * 0.07 + rand(0, 0.02), notes[Math.floor(rand(0, notes.length))], 0.035, 0.45, v(0.5));
        break;
      }
      default:
        this.music(ctx, name, t, v(0.35));
    }
  }
}

/** The app-wide sound engine. */
export const sound = new SoundEngine();

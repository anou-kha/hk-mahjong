import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SoundEngine, type Big } from './sound';

/**
 * A stand-in for an AudioContext, strict where browsers are strict: a
 * scheduled source can't be stopped before it's started, or started twice.
 */
function fakeContext() {
  const sources: { started: boolean; stopped: boolean }[] = [];
  const param = () => ({
    value: 0,
    setValueAtTime() {},
    linearRampToValueAtTime() {},
    exponentialRampToValueAtTime() {},
    setTargetAtTime() {},
    setValueCurveAtTime() {},
    cancelScheduledValues() {},
  });
  const node = (extra: object = {}): object =>
    new Proxy(
      { connect: (n: unknown) => n, disconnect() {}, ...extra },
      { get: (t, k) => (k in t ? t[k as keyof typeof t] : typeof k === 'string' ? param() : undefined) },
    );
  const source = () => {
    const s = { started: false, stopped: false };
    sources.push(s);
    return node({
      buffer: null,
      start() {
        if (s.started) throw new Error('start called twice');
        s.started = true;
      },
      stop() {
        if (!s.started) throw new Error('cannot call stop without calling start first');
        s.stopped = true;
      },
    });
  };
  const buffer = (channels: number, length: number, sampleRate: number) => ({
    duration: length / sampleRate,
    numberOfChannels: channels,
    length,
    sampleRate,
    getChannelData: () => new Float32Array(length),
  });
  const ctx = {
    currentTime: 0,
    sampleRate: 8000,
    destination: node(),
    createBuffer: buffer,
    createBufferSource: source,
    createOscillator: source,
    createConstantSource: source,
    decodeAudioData: async () => buffer(1, 8000 * 3, 8000),
  };
  return {
    sources,
    ctx: new Proxy(ctx, { get: (t, k) => (k in t ? t[k as keyof typeof t] : () => node()) }),
  };
}

describe('sound engine', () => {
  beforeEach(() => {
    // The engine only runs in a browser; give it enough of one.
    vi.stubGlobal('window', {});
    vi.stubGlobal('AudioContext', class {});
    vi.stubGlobal('fetch', async () => ({ arrayBuffer: async () => new ArrayBuffer(8) }));
  });
  afterEach(() => vi.unstubAllGlobals());

  const BIG: Big[] = ['gong', 'gongSoft', 'templeBell', 'roar', 'roarCrimson', 'thunder', 'impact', 'rumble', 'swell', 'phoenix', 'choir', 'whoosh', 'fire', 'wind', 'charge', 'chime', 'jade', 'stamp', 'twinkle', 'winMine', 'winLimit', 'winOther', 'dealtIn', 'exhausted'];

  it.each([
    ['synthesised', false],
    ['recorded', true],
  ])('plays every big sound, cut short or not (%s)', async (_, recorded) => {
    const fake = fakeContext();
    const engine = new SoundEngine(() => fake.ctx as unknown as AudioContext);
    if (recorded) await engine.ready();
    for (const name of BIG) {
      expect(() => engine.fx(name), name).not.toThrow();
      expect(() => engine.fx(name, { length: 0.5, delay: 0.2, pan: -0.5, panTo: 0.5 }), `${name}, cut short`).not.toThrow();
    }
    expect(fake.sources.length).toBeGreaterThan(BIG.length);
    expect(fake.sources.every((s) => s.started)).toBe(true);
  });

  it('plays the sounds of play', () => {
    const fake = fakeContext();
    const engine = new SoundEngine(() => fake.ctx as unknown as AudioContext);
    for (const cue of ['draw', 'discard', 'chow', 'pung', 'kong', 'flower', 'prompt', 'shuffle'] as const) {
      expect(() => engine.play(cue), cue).not.toThrow();
    }
  });

  it('stays silent when sound is off', () => {
    const fake = fakeContext();
    const engine = new SoundEngine(() => fake.ctx as unknown as AudioContext);
    engine.configure(false, 0.6);
    engine.fx('gong');
    engine.play('draw');
    expect(fake.sources).toHaveLength(0);
    expect(engine.context).toBeNull();
  });
});

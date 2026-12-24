import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SoundFrame } from '../../domain/sound/sound-frame';
import { WebAudioOutput } from './web-audio-output';

const frame = {} as SoundFrame;

/** Un contexte audio de papier : il note les demandes, et ne démarre que si `allowed`. */
function fakeContext() {
  const targets: number[] = [];
  const c = {
    state: 'suspended',
    allowed: true,
    currentTime: 0,
    destination: {},
    targets,
    resume: vi.fn(async () => {
      if (!c.allowed) return new Promise<void>(() => {}); // comme Chrome hors d'un geste : sans réponse
      c.state = 'running';
    }),
    suspend: vi.fn(async () => void (c.state = 'suspended')),
    close: vi.fn(async () => {}),
    createGain: () => ({ gain: { value: 1, setTargetAtTime: (v: number) => void targets.push(v) }, connect: () => {} }),
    createWaveShaper: () => ({ curve: null, connect: () => {} }),
  };
  return c;
}

describe('WebAudioOutput', () => {
  let ctx: ReturnType<typeof fakeContext>;
  let applied: number;
  let logs: string[];
  const make = (o: { open?: () => AudioContext; apply?: () => void } = {}) =>
    new WebAudioOutput({
      open: o.open ?? (() => ctx as unknown as AudioContext),
      voices: () => ({ apply: o.apply ?? (() => void applied++) }),
      log: (m) => void logs.push(m),
    });

  beforeEach(() => {
    vi.useFakeTimers();
    ctx = fakeContext();
    applied = 0;
    logs = [];
  });
  afterEach(() => void vi.useRealTimers());

  it('se débloque au premier geste, puis dort tant que rien ne joue', async () => {
    const out = make();
    out.unlock();
    await vi.advanceTimersByTimeAsync(0);
    expect(ctx.state).toBe('running');
    await vi.advanceTimersByTimeAsync(2000);
    expect(ctx.state).toBe('suspended');
    out.unlock(); // les gestes suivants ne le réveillent pas pour rien
    expect(ctx.resume).toHaveBeenCalledTimes(1);
  });

  it('refusé hors d’un geste, il attend le suivant sans harceler le navigateur', async () => {
    ctx.allowed = false;
    const out = make();
    for (let i = 0; i < 20; i++) out.play(frame);
    expect(ctx.resume).toHaveBeenCalledTimes(1);
    ctx.allowed = true;
    out.unlock();
    await vi.advanceTimersByTimeAsync(0);
    expect(ctx.state).toBe('running');
  });

  it('interrompu par un appel, il reprend au pas suivant', async () => {
    const out = make();
    out.play(frame);
    await vi.advanceTimersByTimeAsync(0);
    ctx.state = 'interrupted';
    out.play(frame);
    await vi.advanceTimersByTimeAsync(0);
    expect(ctx.state).toBe('running');
  });

  it('fond vers le silence, puis rend l’audio au système ; une reprise l’annule', async () => {
    const out = make();
    out.setVolume(0.5);
    out.play(frame);
    out.hush();
    expect(ctx.targets).toEqual([0.25, 0]);
    out.play(frame);
    await vi.advanceTimersByTimeAsync(3000);
    expect(ctx.suspend).not.toHaveBeenCalled();
    out.hush();
    await vi.advanceTimersByTimeAsync(3000);
    expect(ctx.suspend).toHaveBeenCalledTimes(1);
  });

  it('le volume change en jouant ; au repos, il attend', () => {
    const out = make();
    out.setVolume(1);
    expect(ctx.targets).toEqual([]);
    out.play(frame);
    out.setVolume(0.1);
    expect(ctx.targets.at(-1)).toBeCloseTo(0.01);
  });

  it('sans Web Audio, on roule sans son et on ne le dit qu’une fois', () => {
    const out = make({
      open: () => {
        throw new Error('absent');
      },
    });
    out.unlock();
    out.play(frame);
    out.play(frame);
    out.hush();
    expect(logs).toEqual(['son indisponible : absent']);
  });

  it('une voix qui casse coupe le son, pas la sortie', () => {
    const out = make({
      apply: () => {
        throw new Error('valeur refusée');
      },
    });
    expect(() => {
      out.play(frame);
      out.play(frame);
    }).not.toThrow();
    expect(logs).toHaveLength(1);
  });
});

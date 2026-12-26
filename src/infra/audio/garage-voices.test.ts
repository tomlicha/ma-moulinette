import { beforeEach, describe, expect, it } from 'vitest';
import type { GarageMix } from '../../domain/sound/garage-mix';
import { GARAGE_PARTS, GarageVoices } from './garage-voices';

const step: GarageMix = { roll: 0, hits: [{ sound: 'step', level: 1, pan: -0.4 }], outside: 0 };
const rolling: GarageMix = { roll: 1, hits: [], outside: 0 };

describe('GarageVoices', () => {
  let started: { at: number; offset: number }[];
  let stops: number[];
  let asked: number;
  let offline: boolean;
  let logs: string[];
  let ctx: { currentTime: number };
  let voices: GarageVoices;

  beforeEach(() => {
    [started, stops, asked, offline, logs] = [[], [], 0, false, []];
    const node = (extra: object) => ({ connect: (n: unknown) => n, ...extra });
    const param = () => ({ value: 0, setTargetAtTime: () => {}, cancelScheduledValues: () => {} });
    const fake = {
      currentTime: 0,
      decodeAudioData: async () => ({}),
      createBufferSource: () => node({ playbackRate: param(), start: (at: number, offset: number) => void started.push({ at, offset }), stop: (at: number) => void stops.push(at) }),
      createGain: () => node({ gain: param() }),
      createStereoPanner: () => node({ pan: param() }),
    };
    ctx = fake;
    voices = new GarageVoices(
      fake as unknown as BaseAudioContext,
      {} as AudioNode,
      async () => {
        asked++;
        if (offline) throw new Error('hors ligne');
        return new ArrayBuffer(0);
      },
      (m) => void logs.push(m),
    );
  });

  it('en sortie, l’enregistrement n’est jamais demandé', () => {
    voices.apply(undefined);
    expect(asked).toBe(0);
  });

  it('se charge au premier bruit, une seule fois ; ce qui précède est perdu, sans retard', async () => {
    voices.apply(step);
    voices.apply(step);
    await Promise.resolve();
    expect(asked).toBe(1);
    await voices.load();
    expect(started).toEqual([]);
    voices.apply(step, 1);
    expect(started).toHaveLength(1);
  });

  it('deux pas de suite ne sont jamais le même', async () => {
    await voices.load();
    for (let i = 1; i <= 30; i++) voices.apply(step, i);
    const offsets = started.map((s) => s.offset);
    expect(new Set(offsets).size).toBe(GARAGE_PARTS.step.length);
    expect(offsets.some((o, i) => o === offsets[i - 1])).toBe(false);
  });

  it('le pied qui se clipse après l’autre attend son moment', async () => {
    await voices.load();
    voices.apply({ roll: 0, hits: [{ sound: 'clip', level: 1, pan: 0, delayS: 0.25 }], outside: 0 }, 2);
    expect(started).toEqual([{ at: 2.25, offset: GARAGE_PARTS.clip[0]![0] }]);
  });

  it('contexte en veille (horloge arrêtée) : un seul bruit attend, pas une pile', async () => {
    await voices.load();
    for (let i = 0; i < 5; i++) voices.apply(step);
    expect(started).toHaveLength(1);
  });

  it('le rideau garde le même défilement tant qu’il bouge, et se tait seul ensuite', async () => {
    await voices.load();
    for (const at of [1, 1.1, 1.2]) voices.apply(rolling, at);
    expect(started).toHaveLength(1);
    expect(stops.at(-1)).toBeGreaterThan(1.2);
    expect(stops.at(-1)).toBeLessThan(1.8);
    voices.apply(rolling, 5);
    expect(started).toHaveLength(2);
  });

  it('hors ligne : muet, une ligne au journal, redemandé plus tard', async () => {
    offline = true;
    await voices.load();
    expect(logs).toHaveLength(1);
    voices.apply(step);
    expect(asked).toBe(1);
    offline = false;
    ctx.currentTime = 61;
    voices.apply(step);
    expect(asked).toBe(2);
  });
});

import { beforeEach, describe, expect, it } from 'vitest';
import { placeMix, type Place } from '../../domain/sound/places';
import { PlaceVoices } from './place-voices';

const nowhere = placeMix(undefined, 'asphalt');
const lake = placeMix({ trees: 0, city: 0, water: 1, waterPan: 0.5, winter: 0, night: false }, 'asphalt');
const settle = () => new Promise((r) => setTimeout(r));

describe('PlaceVoices', () => {
  let ctx: { currentTime: number };
  let asked: Place[];
  let offline: boolean;
  let gains: { value: number }[];
  let pans: { value: number }[];
  let stopped: number;
  let voices: PlaceVoices;
  let logs: string[];

  beforeEach(() => {
    [asked, gains, pans, logs, stopped, offline] = [[], [], [], [], 0, false];
    const param = (list: { value: number }[]) => {
      const p = { value: 0, setTargetAtTime: (v: number) => void (p.value = v) };
      list.push(p);
      return p;
    };
    const node = (extra: object) => ({ connect: (n: unknown) => n, disconnect: () => {}, ...extra });
    const buffer = (length: number) => ({ numberOfChannels: 1, sampleRate: 100, length, getChannelData: () => new Float32Array(length), copyToChannel: () => {} });
    const fake = {
      currentTime: 0,
      decodeAudioData: async () => buffer(2000),
      createBuffer: (_: number, length: number) => buffer(length),
      createBufferSource: () => node({ start: () => {}, stop: () => void stopped++ }),
      createGain: () => node({ gain: param(gains) }),
      createStereoPanner: () => node({ pan: param(pans) }),
    };
    ctx = fake;
    voices = new PlaceVoices(
      fake as unknown as BaseAudioContext,
      {} as AudioNode,
      async (p) => {
        asked.push(p);
        if (offline) throw new Error('hors ligne');
        return new ArrayBuffer(0);
      },
      (m) => void logs.push(m),
    );
  });

  it('ne télécharge que le lieu où l’on arrive, une seule fois', async () => {
    voices.apply(nowhere);
    expect(asked).toEqual([]);
    for (let i = 0; i < 5; i++) voices.apply(lake);
    await settle();
    voices.apply(lake);
    expect(asked).toEqual(['water']);
    expect(voices.ready).toEqual(['water']);
    expect(gains[0]!.value).toBeGreaterThan(0);
    expect(pans[0]!.value).toBe(0.5);
  });

  it('s’éteint en le quittant, puis rend sa mémoire', async () => {
    voices.apply(lake);
    await settle();
    voices.apply(lake);
    ctx.currentTime = 10;
    voices.apply(nowhere);
    expect(gains[0]!.value).toBe(0);
    expect(pans[0]!.value).toBe(0.5);
    expect(stopped).toBe(0);
    ctx.currentTime = 70;
    voices.apply(nowhere);
    expect(stopped).toBe(1);
    expect(voices.ready).toEqual([]);
  });

  it('hors ligne, le lieu reste muet et se redemande plus tard', async () => {
    offline = true;
    voices.apply(lake);
    await settle();
    voices.apply(lake);
    expect(asked).toHaveLength(1);
    expect(logs).toEqual(['lieu sans son : hors ligne']);
    offline = false;
    ctx.currentTime = 61;
    voices.apply(lake);
    await settle();
    expect(voices.ready).toEqual(['water']);
  });
});

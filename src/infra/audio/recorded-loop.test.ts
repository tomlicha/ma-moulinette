import { beforeEach, describe, expect, it } from 'vitest';
import { RecordedLoop } from './recorded-loop';

const settle = () => new Promise((r) => setTimeout(r));

describe('RecordedLoop', () => {
  let ctx: { currentTime: number };
  let asked: number;
  let started: number;
  let offline: boolean;
  let gain: { value: number };
  let rate: { value: number };
  let loop: RecordedLoop;
  let logs: string[];

  beforeEach(() => {
    [asked, started, offline, logs] = [0, 0, false, []];
    const param = () => {
      const p = { value: 0, setTargetAtTime: (v: number) => void (p.value = v) };
      return p;
    };
    [gain, rate] = [param(), param()];
    const node = (extra: object) => ({ connect: (n: unknown) => n, ...extra });
    const buffer = (length: number) => ({ numberOfChannels: 2, sampleRate: 100, length, getChannelData: () => new Float32Array(length), copyToChannel: () => {} });
    const fake = {
      currentTime: 0,
      decodeAudioData: async () => buffer(2000),
      createBuffer: (_: number, length: number) => buffer(length),
      createBufferSource: () => node({ start: () => void started++, playbackRate: rate }),
      createGain: () => node({ gain }),
    };
    ctx = fake;
    loop = new RecordedLoop(
      fake as unknown as BaseAudioContext,
      {} as AudioNode,
      async () => {
        asked++;
        if (offline) throw new Error('hors ligne');
        return new ArrayBuffer(0);
      },
      (m) => void logs.push(m),
      'essai',
    );
  });

  it('ne télécharge que lorsqu’on veut l’entendre, une seule fois', async () => {
    loop.apply(0, 1, 0, 0.1);
    expect(asked).toBe(0);
    for (let i = 0; i < 5; i++) loop.apply(0.5, 1, 0, 0.1);
    await settle();
    loop.apply(0.5, 1, 0, 0.1);
    expect([asked, started, loop.ready]).toEqual([1, 1, true]);
  });

  it('va vers le niveau et la vitesse demandés ; il s’éteint à la vitesse qu’il avait', async () => {
    loop.apply(0.5, 1.2, 0, 0.1);
    await settle();
    loop.apply(0.5, 1.2, 0, 0.1);
    expect([gain.value, rate.value]).toEqual([0.5, 1.2]);
    loop.apply(0, 0.6, 0, 0.1);
    expect([gain.value, rate.value]).toEqual([0, 1.2]);
  });

  it('hors ligne, il reste muet et se redemande plus tard', async () => {
    offline = true;
    loop.apply(1, 1, 0, 0.1);
    await settle();
    loop.apply(1, 1, 0, 0.1);
    expect(asked).toBe(1);
    expect(logs).toEqual(['essai sans son : hors ligne']);
    offline = false;
    ctx.currentTime = 61;
    loop.apply(1, 1, ctx.currentTime, 0.1);
    await settle();
    expect(loop.ready).toBe(true);
  });
});

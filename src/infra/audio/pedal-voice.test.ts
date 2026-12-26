import { beforeEach, describe, expect, it } from 'vitest';
import { PedalVoice } from './pedal-voice';

const settle = () => new Promise((r) => setTimeout(r));
const still = { pedal: 0, pedalRate: 0.7, strokeHz: 0 };
const riding = { pedal: 1, pedalRate: 1, strokeHz: 3 };

describe('PedalVoice', () => {
  let ctx: { currentTime: number };
  let asked: number;
  let offline: boolean;
  let gain: { value: number };
  let rate: { value: number };
  let beat: { value: number };
  let oscillators: number;
  let modulated: unknown[];
  let tone: { frequency: { value: number }; Q: { value: number }; type: string };
  let started: number;
  let voice: PedalVoice;
  let logs: string[];

  beforeEach(() => {
    [asked, started, offline, logs] = [0, 0, false, []];
    const param = () => {
      const p = { value: 0, setTargetAtTime: (v: number) => void (p.value = v) };
      return p;
    };
    [gain, rate, beat, oscillators] = [param(), param(), param(), 0];
    let gains = 0;
    modulated = [];
    tone = { frequency: param(), Q: param(), type: '' };
    const node = (extra: object) => ({ connect: (n: unknown) => (modulated.push(n), n), ...extra });
    const buffer = (length: number) => ({ numberOfChannels: 2, sampleRate: 100, length, getChannelData: () => new Float32Array(length), copyToChannel: () => {} });
    const fake = {
      currentTime: 0,
      decodeAudioData: async () => buffer(2000),
      createBuffer: (_: number, length: number) => buffer(length),
      createBufferSource: () => node({ start: () => void started++, playbackRate: rate }),
      // Le premier gain est celui du niveau ; les deux suivants font le battement.
      createGain: () => node({ gain: gains++ % 3 === 0 ? gain : param() }),
      createBiquadFilter: () => Object.assign(tone, node({})),
      createOscillator: () => (oscillators++, node({ frequency: beat, start: () => {} })),
    };
    ctx = fake;
    voice = new PedalVoice(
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

  it('ne télécharge qu’au premier coup de pédale, une seule fois', async () => {
    voice.apply(still);
    expect(asked).toBe(0);
    for (let i = 0; i < 5; i++) voice.apply(riding);
    await settle();
    voice.apply(riding);
    expect([asked, started, voice.ready]).toEqual([1, 1, true]);
  });

  it('suit le niveau et la vitesse du pédalage, très léger, et se tait quand il cesse', async () => {
    voice.apply(riding);
    await settle();
    voice.apply(riding);
    expect(gain.value).toBeGreaterThan(0);
    expect(gain.value).toBeLessThan(0.6);
    expect(rate.value).toBe(1);
    voice.apply(still);
    expect(gain.value).toBe(0);
  });

  it('bat au rythme des poussées, et garde son rythme quand les jambes s’arrêtent', async () => {
    voice.apply(riding);
    await settle();
    voice.apply(riding);
    expect([oscillators, beat.value]).toEqual([1, 3]);
    voice.apply({ ...riding, strokeHz: 2 });
    expect(beat.value).toBe(2);
    voice.apply(still);
    expect(beat.value).toBe(2);
  });

  it('la chaîne s’éclaircit à chaque poussée : le battement agit aussi sur le filtre', async () => {
    voice.apply(riding);
    await settle();
    expect(tone.type).toBe('lowpass');
    expect(modulated).toContain(tone.frequency);
  });

  it('hors ligne, il reste muet et se redemande plus tard', async () => {
    offline = true;
    voice.apply(riding);
    await settle();
    voice.apply(riding);
    expect(asked).toBe(1);
    expect(logs).toEqual(['pédalage sans son : hors ligne']);
    offline = false;
    ctx.currentTime = 61;
    voice.apply(riding);
    await settle();
    expect(voice.ready).toBe(true);
  });
});

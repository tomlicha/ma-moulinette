import { describe, expect, it } from 'vitest';
import { FreewheelVoice } from './freewheel-voice';

describe('FreewheelVoice', () => {
  it('sonne en roue libre, discrètement, à la vitesse de la roue, et se tait quand les jambes repartent', async () => {
    const param = () => {
      const p = { value: 0, setTargetAtTime: (v: number) => void (p.value = v) };
      return p;
    };
    const [gain, rate] = [param(), param()];
    const node = (extra: object) => ({ connect: (n: unknown) => n, ...extra });
    const buffer = (length: number) => ({ numberOfChannels: 1, sampleRate: 100, length, getChannelData: () => new Float32Array(length), copyToChannel: () => {} });
    const fake = {
      currentTime: 0,
      decodeAudioData: async () => buffer(2000),
      createBuffer: (_: number, length: number) => buffer(length),
      createBufferSource: () => node({ start: () => {}, playbackRate: rate }),
      createGain: () => node({ gain }),
    };
    const voice = new FreewheelVoice(fake as unknown as BaseAudioContext, {} as AudioNode, async () => new ArrayBuffer(0), () => {});
    await voice.load();
    voice.apply({ freewheel: 1, freewheelRate: 1.1 });
    expect(gain.value).toBeGreaterThan(0);
    expect(gain.value).toBeLessThan(0.6);
    expect(rate.value).toBe(1.1);
    voice.apply({ freewheel: 0, freewheelRate: 1 });
    expect(gain.value).toBe(0);
  });
});

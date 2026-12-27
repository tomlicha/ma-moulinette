import { describe, expect, it } from 'vitest';
import { TyreVoice } from './tyre-voice';

function graph() {
  const param = () => {
    const p = { value: 0, setTargetAtTime: (v: number) => void (p.value = v) };
    return p;
  };
  const [gain, rate] = [param(), param()];
  const made: number[] = [];
  const node = (extra: object) => ({ connect: (n: unknown) => n, ...extra });
  const fake = {
    currentTime: 0,
    sampleRate: 8000,
    createBuffer: (_: number, length: number) => (made.push(length), { getChannelData: () => new Float32Array(length) }),
    createBufferSource: () => node({ start: () => {}, playbackRate: rate }),
    createGain: () => node({ gain }),
  };
  return { gain, rate, made, voice: new TyreVoice(fake as unknown as BaseAudioContext, {} as AudioNode) };
}

describe('TyreVoice', () => {
  it('sonne quand le vélo roule, à la vitesse de la roue, et se tait à l’arrêt', () => {
    const { gain, rate, voice } = graph();
    voice.apply({ tyre: 1, tyreRate: 1.2 });
    expect(gain.value).toBeGreaterThan(0);
    expect(rate.value).toBe(1.2);
    voice.apply({ tyre: 0, tyreRate: 0.7 });
    expect(gain.value).toBe(0);
    expect(rate.value).toBe(1.2); // il s'éteint à la vitesse qu'il avait
  });

  it('ne calcule sa boucle qu’au premier tour de roue, et une seule fois', () => {
    const { made, voice } = graph();
    voice.apply({ tyre: 0, tyreRate: 1 });
    expect(made).toHaveLength(0);
    expect(voice.ready).toBe(false);
    voice.apply({ tyre: 0.5, tyreRate: 1 });
    voice.apply({ tyre: 1, tyreRate: 1 });
    expect(made).toHaveLength(1);
    expect(voice.ready).toBe(true);
  });
});

import { describe, expect, it } from 'vitest';
import { RIDE_GAIN, RideBus } from './ride-bus';

describe('RideBus', () => {
  function make() {
    const set: number[] = [];
    const wired: unknown[] = [];
    const gain = { value: 1, setTargetAtTime: (v: number) => void set.push(v) };
    const node = { gain, connect: (n: unknown) => void wired.push(n) };
    const out = {} as AudioNode;
    const bus = new RideBus({ currentTime: 0, createGain: () => node } as unknown as BaseAudioContext, out);
    return { bus, set, wired, out, node };
  }

  it('en sortie tout est amplifié ; au garage les sons gardent leur niveau', () => {
    const { bus, set, wired, out, node } = make();
    expect(bus.input).toBe(node);
    expect(wired).toEqual([out]);
    bus.apply({});
    bus.apply({ garage: { roll: 0, hits: [], outside: 0 } });
    expect(set).toEqual([RIDE_GAIN, 1]);
    expect(RIDE_GAIN).toBeGreaterThan(2);
  });
});

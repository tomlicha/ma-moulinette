import { describe, expect, it, vi } from 'vitest';
import type { Steps } from '../../shared/util/background';
import { overFrames } from './over-frames';

/** `n` étapes de `ms` millisecondes chacune, sur une horloge tenue à la main. */
function* busy(n: number, ms: number, clock: { now: number }, log: number[], frame: { index: number }): Steps {
  for (let i = 0; i < n; i++) {
    clock.now += ms;
    log.push(frame.index);
    yield;
  }
}

/** Déroule `n` étapes de `ms` ms et rend l'image de chacune. */
async function framesOf(n: number, ms: number) {
  const clock = { now: 0 };
  const frame = { index: 0 };
  const spy = vi.spyOn(performance, 'now').mockImplementation(() => clock.now);
  const log: number[] = [];
  await overFrames(busy(n, ms, clock, log, frame), 4, async () => void frame.index++);
  spy.mockRestore();
  return log;
}

describe('overFrames', () => {
  it('une étape lourde a son image à elle', async () => {
    expect(await framesOf(3, 30)).toEqual([1, 2, 3]);
  });

  it('les étapes légères s’enchaînent jusqu’au budget de l’image', async () => {
    expect(await framesOf(6, 1.5)).toEqual([1, 1, 1, 2, 2, 2]);
  });

  it('rien ne se fait avant la première image', () => {
    const next = vi.fn(() => ({ done: true, value: undefined }));
    void overFrames({ next } as unknown as Steps, 4, () => new Promise(() => {}));
    expect(next).not.toHaveBeenCalled();
  });

  it('abandonné en route, il se termine sans rien faire de plus ; en échec, il rejette', async () => {
    const clock = { now: 0 };
    const spy = vi.spyOn(performance, 'now').mockImplementation(() => clock.now);
    const log: number[] = [];
    const steps = busy(9, 10, clock, log, { index: 0 });
    let frames = 0;
    await overFrames(steps, 4, async () => void (++frames === 3 && steps.return()));
    expect(log).toHaveLength(2);
    spy.mockRestore();
    function* broken(): Steps {
      yield;
      throw new Error('perdu');
    }
    await expect(overFrames(broken(), 4, async () => {})).rejects.toThrow('perdu');
  });
});

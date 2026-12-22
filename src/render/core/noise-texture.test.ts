import { describe, expect, it } from 'vitest';
import { bakeNoise } from './noise-texture';

describe('bakeNoise', () => {
  it('rend la main assez souvent pour qu\'une tranche reste courte : 8 rangées du plan, 2 tranches du cube', () => {
    const steps = bakeNoise();
    let pauses = 0;
    let r = steps.next();
    while (!r.done) {
      pauses++;
      r = steps.next();
    }
    // 512 rangées / 8 + 64 tranches / 2 ; avant : 16 + 8 pauses, des tranches de 9 à 29 ms (la première, à froid).
    expect(pauses).toBe(64 + 32);
  });

  it('ne recalcule rien la seconde fois (une seule fois pour toute la page)', () => {
    const steps = bakeNoise();
    expect(steps.next().done).toBe(true);
  });
});

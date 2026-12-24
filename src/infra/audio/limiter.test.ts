import { describe, expect, it } from 'vitest';
import { limited } from './limiter';

describe('limited', () => {
  it('laisse passer les niveaux ordinaires et ne sature jamais', () => {
    for (const x of [0, 0.3, -0.6]) expect(limited(x)).toBe(x);
    for (const x of [0.8, 1.5, 4]) {
      expect(limited(x)).toBeLessThan(1);
      expect(limited(-x)).toBe(-limited(x));
    }
  });

  it('monte toujours, sans marche au coude', () => {
    for (let x = 0; x < 2; x += 0.01) expect(limited(x + 0.01)).toBeGreaterThanOrEqual(limited(x));
    expect(limited(0.601) - limited(0.6)).toBeLessThan(0.0011);
  });
});

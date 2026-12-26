import { describe, expect, it } from 'vitest';
import { chasePull } from './chase-pack';

describe('chasePull', () => {
  it('recule en douceur quand du monde est derrière, puis revient', () => {
    expect(chasePull(0, true, 0.1)).toBeGreaterThan(0);
    expect(chasePull(0, true, 0.1)).toBeLessThan(0.15);
    expect(chasePull(0, true, 10)).toBeGreaterThan(0.99);
    expect(chasePull(1, false, 10)).toBeLessThan(0.01);
  });

  it('ne dépasse jamais sa butée après une image figée', () => {
    expect(chasePull(0, true, 1000)).toBeLessThanOrEqual(1);
    expect(chasePull(1, false, 1000)).toBeGreaterThanOrEqual(0);
  });
});

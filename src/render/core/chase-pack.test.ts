import { describe, expect, it } from 'vitest';
import { chasePull, clearOfCamera, PACK_BACK_M } from './chase-pack';
import { CHASE_BACK_M } from './ride-feel';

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

describe('clearOfCamera', () => {
  it('laisse le premier rang de derrière là où il est, et renvoie les suivants derrière la caméra', () => {
    for (const shown of [3, 0, -2.2, -2.6, -3.2]) expect(clearOfCamera(shown)).toBe(shown);
    for (const row of [-4.4, -5.2, -6.4, -9.6]) expect(clearOfCamera(row)).toBeLessThan(-(CHASE_BACK_M + PACK_BACK_M) - 2);
  });

  it('sans saut ni retour en arrière', () => {
    for (let x = 0; x > -12; x -= 0.01) {
      const step = clearOfCamera(x) - clearOfCamera(x - 0.01);
      expect(step).toBeGreaterThan(0);
      expect(step).toBeLessThan(0.06);
    }
  });
});

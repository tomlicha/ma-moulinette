import { describe, expect, it } from 'vitest';
import { CORNER_M, SHARP_CORNER_M, cornerReach } from './track';

const deg = (d: number) => (d * Math.PI) / 180;

describe('cornerReach', () => {
  it('garde le coin court jusqu’à l’angle droit', () => {
    expect(cornerReach(deg(45))).toBe(CORNER_M);
    expect(cornerReach(deg(-90))).toBeCloseTo(CORNER_M);
  });

  it('prend plus large un coin serré, sans dépasser les 20 m plats', () => {
    expect(cornerReach(deg(110))).toBeCloseTo((CORNER_M + SHARP_CORNER_M) / 2);
    expect(cornerReach(deg(-160))).toBe(SHARP_CORNER_M);
    expect(SHARP_CORNER_M).toBeLessThan(20);
  });
});

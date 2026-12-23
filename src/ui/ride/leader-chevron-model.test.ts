import { describe, expect, it } from 'vitest';
import { placeChevron, turnTo } from './leader-chevron-model';

describe('placeChevron', () => {
  it('derrière : en bas, au-dessus du bandeau', () => {
    const p = placeChevron(180, 844, 390, [{ x: 0, y: 315, w: 844, h: 75 }]);
    expect(p.x).toBeCloseTo(422);
    expect(p.y + 23).toBeLessThanOrEqual(310);
    expect(p.labelY).toBeLessThan(p.y);
  });

  it('à droite : contre le panneau, pas dessus', () => {
    const p = placeChevron(90, 844, 390, [{ x: 670, y: 52, w: 168, h: 244 }]);
    expect(p.x + 23).toBeLessThanOrEqual(665);
    expect(p.x).toBeGreaterThan(600);
  });

  it('sans place libre, reste à l’écran', () => {
    const p = placeChevron(45, 844, 390, [{ x: 0, y: 0, w: 844, h: 390 }]);
    for (const [v, max] of [[p.x, 844], [p.y, 390]] as const) {
      expect(v).toBeGreaterThanOrEqual(31);
      expect(v).toBeLessThanOrEqual(max - 31);
    }
  });
});

describe('placeChevron, long nom', () => {
  it('le nom s’écarte assez pour ne pas passer sur le chevron, et reste à l’écran', () => {
    const p = placeChevron(90, 844, 390, [], 144);
    expect(p.x - p.labelX).toBeGreaterThanOrEqual(23 + 72);
    expect(p.labelX + 72).toBeLessThanOrEqual(836);
  });
});

describe('turnTo', () => {
  it('tourne par le plus court', () => {
    expect(turnTo(350, 10)).toBe(370);
    expect(turnTo(-170, 170)).toBe(-190);
    expect(turnTo(725, 0)).toBe(720);
  });
});

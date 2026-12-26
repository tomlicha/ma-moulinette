import { describe, expect, it } from 'vitest';
import { placeChevron, turnTo, type Box } from './leader-chevron-model';

/** Recouvrements du chevron (46 × 46) ou de son nom (58 × 34) avec les panneaux, ou débordements de l’écran. */
function faults(width: number, height: number, panels: readonly Box[]): number[] {
  const out: number[] = [];
  for (let bearing = -180; bearing < 180; bearing++) {
    const p = placeChevron(bearing, width, height, panels);
    const bad = [{ x: p.x, y: p.y, w: 46, h: 46 }, { x: p.labelX, y: p.labelY, w: 58, h: 34 }].some(
      (r) =>
        r.x - r.w / 2 < 0 || r.y - r.h / 2 < 0 || r.x + r.w / 2 > width || r.y + r.h / 2 > height ||
        panels.some((b) => r.x + r.w / 2 > b.x && r.x - r.w / 2 < b.x + b.w && r.y + r.h / 2 > b.y && r.y - r.h / 2 < b.y + b.h),
    );
    if (bad) out.push(bearing);
  }
  return out;
}

/** La sortie sur un téléphone de 844 × 390 : encart de séance, puissance, pastille, encart des coureurs, bandeau. */
const PHONE: Box[] = [
  { x: 4, y: 6, w: 176, h: 142 },
  { x: 322, y: 6, w: 201, h: 132 },
  { x: 596, y: 6, w: 244, h: 36 },
  { x: 637, y: 48, w: 160, h: 226 },
  { x: 4, y: 339, w: 836, h: 46 },
];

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

describe('placeChevron, petit écran chargé', () => {
  it('avec un message de séance, ne recouvre aucun panneau, quel que soit le cap', () => {
    expect(faults(844, 390, [...PHONE, { x: 272, y: 144, w: 300, h: 34 }])).toEqual([]);
  });

  it('au carrefour, ne recouvre aucun panneau, quel que soit le cap', () => {
    expect(faults(844, 390, [...PHONE, { x: 204, y: 144, w: 580, h: 53 }])).toEqual([]);
  });

  it('devant avec le carrefour ouvert : reste en haut, près de la direction', () => {
    const p = placeChevron(0, 844, 390, [...PHONE, { x: 204, y: 144, w: 580, h: 53 }]);
    expect(p.y).toBeLessThan(100);
    expect(Math.abs(p.x - 422)).toBeLessThan(160);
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

  it('garde son angle quand le cap n’est pas un nombre : une image ratée ne bloque pas le chevron pour toute la sortie', () => {
    const after = turnTo(180, NaN);
    expect(after).toBe(180);
    expect(turnTo(after, 10)).toBe(10);
  });
});

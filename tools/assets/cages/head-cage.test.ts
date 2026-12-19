import { describe, expect, it } from 'vitest';
import { tuckCage } from './head-cage.ts';
import { HEAD_F } from './head-f.ts';

/** Cou droit de 44 mm de rayon, d'axe vertical en z = 0 (repère de la tête) : celui du coureur, à peu près. */
const neck = (x: number, _y: number, z: number) => Math.hypot(x, z) - 0.044;

describe('tuckCage', () => {
  const tucked = tuckCage(HEAD_F, neck);

  it('rentre la fermeture à 18 mm dans le cou', () => {
    for (const r of [0, 1])
      for (const [c, p] of tucked[r]!.entries()) expect(-neck(...p), `rangée ${r}, colonne ${c}`).toBeGreaterThan(0.0175);
  });

  it('ne touche pas au reste de la cage', () => {
    for (const [r, row] of tucked.entries()) if (r >= 2) expect(row, `rangée ${r}`).toEqual(HEAD_F[r]);
  });

  it("garde à la fermeture sa forme d'anneau : ses points ne s'écrasent pas en un seul", () => {
    const ring = tucked[0]!;
    const span = Math.max(...ring.map((p) => p[0])) - Math.min(...ring.map((p) => p[0]));
    expect(span).toBeGreaterThan(0.005);
  });
});

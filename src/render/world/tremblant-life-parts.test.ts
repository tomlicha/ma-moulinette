import { describe, expect, it } from 'vitest';
import { lifeGeometry } from './tremblant-life-parts';
import { LIFE_RADIUS, type LifePart } from './tremblant-spots';

const PARTS = Object.keys(LIFE_RADIUS) as LifePart[];

describe('les formes de la rue de Tremblant', () => {
  it('se tiennent au sol et dans la place qu’on leur réserve', () => {
    for (const part of PARTS) {
      const g = lifeGeometry(part);
      g.computeBoundingBox();
      const box = g.boundingBox!;
      expect(box.min.y, part).toBeGreaterThan(-0.1);
      expect(box.min.y, part).toBeLessThan(0.05);
      expect(Math.max(box.max.z, -box.min.z), part).toBeLessThanOrEqual(LIFE_RADIUS[part] + 0.15);
      expect(g.getAttribute('color'), part).toBeDefined();
    }
  });

  it('ne laissent pas la neige se poser sur les bûches à l’abri du toit', () => {
    const g = lifeGeometry('woodpile');
    const at = g.getAttribute('position');
    const normal = g.getAttribute('normal');
    // Sous le toit (0,9 m), rien ne regarde assez le ciel pour blanchir (`ROOF_SNOW` : à partir de 0,7).
    for (let i = 0; i < at.count; i++) if (at.getY(i) < 0.9) expect(normal.getY(i)).toBeLessThan(0.7);
  });

  it('restent légères', () => {
    for (const part of PARTS) expect(lifeGeometry(part).getAttribute('position').count / 3, part).toBeLessThan(700);
  });
});

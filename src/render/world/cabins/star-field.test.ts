import { describe, expect, it } from 'vitest';
import { uniform } from 'three/tsl';
import { buildStarField, MILKY_WAY, STAR_COUNT, starCatalog } from './star-field';

describe('les étoiles du trajet', () => {
  const { place } = starCatalog();
  const stars = Array.from({ length: place.length / 4 }, (_, i) => ({ x: place[i * 4]!, y: place[i * 4 + 1]!, z: place[i * 4 + 2]!, light: place[i * 4 + 3]! }));

  it('beaucoup de faibles, très peu de vives : un ciel qui a de la profondeur, pas un semis régulier', () => {
    expect(stars).toHaveLength(STAR_COUNT);
    expect(stars.filter((s) => s.light < 0.3).length / STAR_COUNT).toBeGreaterThan(0.75);
    const bright = stars.filter((s) => s.light > 0.9).length / STAR_COUNT;
    expect(bright).toBeGreaterThan(0.003);
    expect(bright).toBeLessThan(0.03);
  });

  it('toutes sur la voûte, aucune loin sous l’horizon', () => {
    for (const s of stars) {
      expect(Math.hypot(s.x, s.y, s.z)).toBeCloseTo(1, 5);
      expect(s.y).toBeGreaterThan(-0.3);
    }
  });

  it('plus serrées le long de la Voie lactée', () => {
    const near = stars.filter((s) => Math.abs(s.x * MILKY_WAY.x + s.y * MILKY_WAY.y + s.z * MILKY_WAY.z) < 0.15).length;
    expect(near / STAR_COUNT).toBeGreaterThan(0.35);
  });

  it('les mêmes à chaque trajet', () => {
    expect(starCatalog().place).toEqual(place);
  });

  it('un seul appel de dessin, sans masquer ce qui est transparent devant', () => {
    const sprite = buildStarField(uniform(1));
    expect(sprite.count).toBe(STAR_COUNT);
    expect(sprite.renderOrder).toBeLessThan(0);
    expect(sprite.material.depthWrite).toBe(false);
  });
});

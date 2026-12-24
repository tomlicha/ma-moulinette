import { describe, expect, it } from 'vitest';
import type { CityBuilding } from '../../domain/course/courses/montreal-city';
import { bayCount, kindOf, partsOf, streetFace, type PartName, type Placement, type Site } from './city-layout';

const b = (o: Partial<CityBuilding> = {}): CityBuilding => ({ x: 0, z: 0, w: 22, d: 12, angle: 0, wallM: 9.5, wall: -1, flat: false, ...o });
/** Terrain plat ; la route le long de x, à z = 20 (devant la face +z). */
const flatSite: Site = { groundAt: () => 0, baseY: -0.5, distToRoad: (_x, z) => Math.abs(z - 20) };
const of = (list: Placement[], part: PartName) => list.filter((p) => p.part === part);

describe('les volumes d’un immeuble de Montréal', () => {
  it('classe : maison basse, plex, grand immeuble', () => {
    expect(kindOf(b({ wallM: 6 }))).toBe('house');
    expect(kindOf(b())).toBe('plex');
    expect(kindOf(b({ wallM: 20, flat: true }))).toBe('block');
    expect(kindOf(b({ w: 60, d: 30, flat: true }))).toBe('block');
  });

  it('coupe une façade en logements de 6 à 9 m', () => {
    for (const w of [12, 22, 71.5, 150]) {
      expect(w / bayCount(w)).toBeGreaterThanOrEqual(6);
      expect(w / bayCount(w)).toBeLessThanOrEqual(9);
    }
    expect(bayCount(4)).toBe(1);
  });

  it('choisit la façade la plus proche de la route', () => {
    expect(streetFace(b(), flatSite.distToRoad)).toBe(0);
    expect(streetFace(b(), (x) => Math.abs(x + 30))).toBe(3);
  });

  it('un plex : un mur par logement, un toit plat à corniche, sans pignon', () => {
    const p = partsOf(b(), flatSite);
    expect(of(p, 'wall')).toHaveLength(3);
    expect(of(p, 'gable')).toHaveLength(0);
    expect(of(p, 'trim')).toHaveLength(6); // un toit et une corniche par logement
    expect(of(p, 'windows').length).toBeGreaterThanOrEqual(3 * 3 * 2); // devant et derrière, à chaque étage
  });

  it('réserve le pignon aux maisons basses', () => {
    const p = partsOf(b({ wallM: 6, w: 10 }), flatSite);
    expect(of(p, 'wall')).toHaveLength(1);
    expect(of(p, 'gable')).toHaveLength(1);
  });

  it('pose chaque logement sur son propre sol', () => {
    const p = partsOf(b(), { ...flatSite, groundAt: (x) => x * 0.1, baseY: -2 });
    const tops = of(p, 'wall').map((w) => w.y + w.sy);
    expect(new Set(tops.map((t) => t.toFixed(1))).size).toBe(3);
  });

  it('est reproductible', () => {
    expect(partsOf(b(), flatSite)).toEqual(partsOf(b(), flatSite));
  });
});

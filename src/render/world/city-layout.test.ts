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

describe('les détails sur rue', () => {
  it('un plex de trois étages : deux portes, un escalier et un balcon par logement', () => {
    const p = partsOf(b(), flatSite);
    expect(of(p, 'door')).toHaveLength(6);
    expect(of(p, 'stair')).toHaveLength(3);
    expect(of(p, 'balcony')).toHaveLength(3);
  });

  it('un seul étage : ni escalier ni porte à l’étage', () => {
    const p = partsOf(b({ wallM: 3.5, flat: true }), flatSite);
    expect(of(p, 'stair')).toHaveLength(0);
    expect(of(p, 'door')).toHaveLength(3);
    expect(of(p, 'door').every((d) => d.y < 0.3)).toBe(true);
  });

  it('pas d’escalier quand la façade touche presque la route', () => {
    // La façade +z est à z = 6 ; la route à z = 13 : 7 m.
    const p = partsOf(b(), { ...flatSite, distToRoad: (_x, z) => Math.abs(z - 13) });
    expect(of(p, 'stair')).toHaveLength(0);
    expect(of(p, 'door')).toHaveLength(3);
  });

  it('pose les escaliers au sol de leur logement', () => {
    const site = { ...flatSite, groundAt: (x: number) => x * 0.1, baseY: -2 };
    const stairs = of(partsOf(b(), site), 'stair');
    expect(stairs).toHaveLength(3);
    for (const s of stairs) expect(Math.abs(s.y - site.groundAt(s.x))).toBeLessThan(0.3);
  });

  it('donne à un grand immeuble une entrée sur la rue', () => {
    const doors = of(partsOf(b({ w: 40, d: 30, wallM: 20, flat: true }), flatSite), 'door');
    expect(doors).toHaveLength(1);
    expect(doors[0]!.z).toBeGreaterThan(14.9);
  });

  it('met les portes sur la façade qui regarde la route', () => {
    const p = partsOf(b(), { ...flatSite, distToRoad: (x) => Math.abs(x + 30) });
    expect(of(p, 'door').length).toBeGreaterThan(0);
    for (const d of of(p, 'door')) expect(d.x).toBeLessThan(-10.9);
  });
});

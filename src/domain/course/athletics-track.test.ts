import { describe, expect, it } from 'vitest';
import { ATHLETICS, ATHLETICS_STRAIGHT_M, athleticsPoint } from './athletics-track';
import { WORLDS } from './courses/worlds';
import { COL_DES_ERABLES } from './courses/col-des-erables';
import { validateNetwork } from './network-check';

describe('la piste d’athlétisme', () => {
  it('a la forme officielle : 400 m à la corde, 4 couloirs, virages de 36,5 m', () => {
    expect(ATHLETICS.lanes).toBe(4);
    expect(ATHLETICS.radiusM).toBe(36.5);
    expect(ATHLETICS_STRAIGHT_M).toBeCloseTo(84.39, 2);
  });

  it('part de la ligne d’arrivée et tourne à gauche', () => {
    const r = ATHLETICS.radiusM + ATHLETICS.lineM;
    const start = athleticsPoint(0);
    expect(start.x).toBeCloseTo(12, 6); // face à la ligne d'arrivée du vélodrome
    expect(start.z).toBe(r);
    expect(athleticsPoint(60).z).toBeLessThan(r); // premier virage : vers le nord
    expect(athleticsPoint(60).x).toBeGreaterThan(ATHLETICS_STRAIGHT_M / 2);
    const half = athleticsPoint(200);
    expect(half.x).toBeCloseTo(-12, 6);
    expect(half.z).toBeCloseTo(-r, 6);
    expect(athleticsPoint(400).x).toBeCloseTo(start.x, 6);
  });

  it('fait un parcours « Stade » de 400 m, réservé à la course, sans carrefour', () => {
    const course = WORLDS.course('stade')!;
    expect(course).toMatchObject({ id: 'stade', name: 'Stade', sport: 'run', guide: ['stade-1', 'stade-2'] });
    expect(WORLDS.courseStats(course).lengthM).toBeCloseTo(400, 0);
    for (const { edge } of WORLDS.courseLegs(course)) {
      expect(edge.def).toMatchObject({ surface: 'athletics', laneM: 0, oneWay: true });
      expect(WORLDS.incident(edge.from.id)).toHaveLength(2);
    }
  });

  it('reste cohérente avec le réseau, et ne décale le rang d’aucune route', () => {
    expect(validateNetwork(COL_DES_ERABLES)).toEqual([]);
    expect([...WORLDS.edges.keys()].slice(-2)).toEqual(['stade-1', 'stade-2']);
    expect(WORLDS.courses.at(-1)!.id).toBe('stade');
  });

  it('tient entre les bords de la piste du vélodrome', () => {
    const site = WORLDS.velodromes[0]!;
    const outer = ATHLETICS.radiusM + ATHLETICS.lanes * ATHLETICS.laneM;
    for (let s = 0; s < 400; s += 2) {
      const p = athleticsPoint(s, outer);
      expect(site.track.locate(p.x, p.z).u).toBeLessThan(0); // en dedans du pied de la bande bleue
    }
  });
});

import { describe, expect, it } from 'vitest';
import { COL_DES_ERABLES as network } from '../../domain/course/courses/col-des-erables';
import { CORNER_M, trackPoint, type Leg } from '../../domain/course/track';
import { skyCornerPoint, skyCorners, skyRibbonSpan } from './sky-corners';

const corners = skyCorners(network);
const edge = (id: string) => network.edges.get(id)!;

describe('coins ronds de la Route arc-en-ciel', () => {
  it('relie les routes du ciel qui s’enchaînent, la route du parcours au-dessus à la fourche', () => {
    expect(corners.map((c) => `${c.into.id}>${c.out.id}`).sort()).toEqual(['arche>spirale', 'crete>plongee', 'envol>spirale', 'spirale>crete']);
    expect(corners.find((c) => c.into.id === 'arche')!.drop).toBe(0);
    expect(corners.find((c) => c.into.id === 'envol')!.drop).toBeGreaterThan(0);
  });

  it('raccourcit les rubans d’autant que les coins couvrent, sauf au pied de la Gare et au Sommet', () => {
    expect(skyRibbonSpan(corners, edge('spirale'))).toEqual({ from: CORNER_M, to: edge('spirale').lengthM - CORNER_M });
    expect(skyRibbonSpan(corners, edge('arche'))).toEqual({ from: 0, to: edge('arche').lengthM - CORNER_M });
    expect(skyRibbonSpan(corners, edge('plongee'))).toEqual({ from: CORNER_M, to: edge('plongee').lengthM });
  });

  it('suit exactement la trajectoire du cycliste', () => {
    for (const c of corners) {
      const into: Leg = { edge: c.into, forward: true, startM: 0, lengthM: c.into.lengthM };
      const next: Leg = { edge: c.out, forward: true, startM: c.into.lengthM, lengthM: c.out.lengthM };
      for (const t of [0, 0.25, 0.5, 0.75, 0.999]) {
        const d = c.into.lengthM - CORNER_M + t * 2 * CORNER_M;
        const rider = trackPoint((x) => (x < c.into.lengthM ? into : next), d);
        const road = skyCornerPoint(c, t);
        expect(Math.hypot(rider.x - road.x, rider.z - road.z)).toBeLessThan(0.05);
        expect(rider.y).toBeCloseTo(road.altitude, 6);
      }
    }
  });
});

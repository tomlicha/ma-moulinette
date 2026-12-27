import { describe, expect, it } from 'vitest';
import { WORLDS } from '../course/courses/worlds';
import { SEGMENTS, segmentById, segmentGainM, segmentGradePct, segmentLengthM } from './catalog';

describe('le catalogue des segments', () => {
  it('fige longueurs et dénivelés : une route qui change impose un nouvel identifiant', () => {
    const measured = Object.fromEntries(SEGMENTS.map((s) => [s.id, [Math.round(segmentLengthM(s)), Math.round(segmentGainM(s))]]));
    expect(measured).toMatchObject({
      'alpe-dhuez': [13270, 1115], col: [6190, 354], spirale: [3120, 193], camillien: [1580, 124], collines: [1450, 91],
      mur: [1300, 94], polytechnique: [650, 39], pagnuelo: [490, 40], duplessis: [380, 31], 'tour-velodrome': [503, 0],
    });
    expect(SEGMENTS).toHaveLength(16);
    expect(new Set(SEGMENTS.map((s) => s.id)).size).toBe(16);
  });

  it('les sprints sont plats, les montées montent', () => {
    for (const s of SEGMENTS) expect([s.id, Math.abs(segmentGradePct(s)) < 1.5]).toEqual([s.id, s.kind === 'sprint']);
  });

  it('chaque tronçon tient dans sa route, et les routes d’un segment se suivent', () => {
    for (const s of SEGMENTS) {
      for (const leg of s.legs) {
        const edge = WORLDS.edges.get(leg.edgeId);
        expect([s.id, leg.edgeId, edge !== undefined]).toEqual([s.id, leg.edgeId, true]);
        expect(leg.from).toBeGreaterThanOrEqual(0);
        expect(leg.to).toBeGreaterThan(leg.from);
        expect(leg.to).toBeLessThanOrEqual(edge!.lengthM + 1e-6);
      }
      for (let i = 1; i < s.legs.length; i++) {
        const [a, b] = [s.legs[i - 1]!, s.legs[i]!];
        const end = WORLDS.edges.get(a.edgeId)![a.forward ? 'to' : 'from'].id;
        const start = WORLDS.edges.get(b.edgeId)![b.forward ? 'from' : 'to'].id;
        expect(start).toBe(end);
      }
    }
  });

  it('deux segments ne se chevauchent jamais', () => {
    const legs = SEGMENTS.flatMap((s) => s.legs.map((l) => ({ id: s.id, ...l })));
    for (const a of legs)
      for (const b of legs)
        if (a.id < b.id && a.edgeId === b.edgeId) expect([a.id, b.id, a.from < b.to && b.from < a.to]).toEqual([a.id, b.id, false]);
  });

  it('retrouve un segment par son identifiant', () => {
    expect(segmentById('mur')?.name).toBe('Le Mur');
    expect(segmentById('inconnu')).toBeUndefined();
  });
});

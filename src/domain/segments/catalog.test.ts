import { describe, expect, it } from 'vitest';
import { WORLDS } from '../course/courses/worlds';
import { findHairpins } from '../course/hairpins';
import { LAP_LINE_M, SEGMENTS, segmentById, segmentGainM, segmentGradePct, segmentLengthM } from './catalog';

describe('le catalogue des segments', () => {
  it('fige longueurs et dénivelés : une route qui change impose un nouvel identifiant', () => {
    const measured = Object.fromEntries(SEGMENTS.map((s) => [s.id, [Math.round(segmentLengthM(s)), Math.round(segmentGainM(s))]]));
    expect(measured).toMatchObject({
      col: [6190, 354], spirale: [3120, 193], camillien: [1580, 124], collines: [1450, 91],
      mur: [1300, 94], polytechnique: [650, 39], pagnuelo: [490, 40], duplessis: [380, 31], 'tour-velodrome': [503, 0],
    });
    expect(SEGMENTS).toHaveLength(39);
    expect(new Set(SEGMENTS.map((s) => s.id)).size).toBe(39);
  });

  it('la montée de l’Alpe est celle des courses : 13,8 km de la vraie D 211, sous un nouvel identifiant', () => {
    expect(segmentById('alpe-dhuez')).toBeUndefined();
    const climb = segmentById('alpe-dhuez-21')!;
    expect(segmentLengthM(climb)).toBe(13_810);
    expect(segmentGainM(climb)).toBeGreaterThan(1090);
    expect(segmentGainM(climb)).toBeLessThan(1130);
  });

  it('les virages de l’Alpe : 21 secteurs qui se suivent, d’un panneau au suivant, jusqu’à l’arrivée de la montée', () => {
    const bends = SEGMENTS.filter((s) => s.kind === 'bend');
    expect(bends.map((s) => s.id)).toEqual(Array.from({ length: 21 }, (_, i) => `alpe-virage-${21 - i}`));
    expect([bends[0]!.name, bends[19]!.name, bends[20]!.name]).toEqual(['Virage 21 → 20', 'Virage 2 → 1', 'Virage 1 → arrivée']);
    const pins = findHairpins(WORLDS.edges.get('alpe-d211')!).slice(0, 21);
    bends.forEach((bend, i) => {
      expect(Math.abs(bend.legs[0]!.from - pins[i]!.s)).toBeLessThan(5);
      expect(bend.legs[0]!.to).toBe(bends[i + 1]?.legs[0]!.from ?? segmentById('alpe-dhuez-21')!.legs[0]!.to);
    });
  });

  it('les tours complets suivent leur parcours, de la ligne à la même ligne', () => {
    for (const [id, courseId] of [['tour-gp-montreal', 'montreal'], ['tour-tremblant', 'tremblant']] as const) {
      const lap = segmentById(id)!;
      expect(lap.kind).toBe('lap');
      const guide = WORLDS.course(courseId)!.guide;
      expect(lap.legs.map((l) => `${l.forward ? '' : '-'}${l.edgeId}`)).toEqual([...guide, guide[0]]);
      const [first, last] = [lap.legs[0]!, lap.legs.at(-1)!];
      expect([first.from, last.to, last.edgeId]).toEqual([LAP_LINE_M, LAP_LINE_M, first.edgeId]);
      // La ligne est sous une arche du parcours.
      expect(WORLDS.landmarks.filter((l) => l.kind === 'arch' && l.edge === first.edgeId && l.s === LAP_LINE_M)).toHaveLength(1);
      expect(segmentGainM(lap)).toBeCloseTo(0, 0);
    }
    // Les longueurs sont figées : les temps gardés s'y rapportent.
    expect(['tour-gp-montreal', 'tour-tremblant'].map((id) => Math.round(segmentLengthM(segmentById(id)!) / 100) / 10)).toEqual([12.6, 90.7]);
  });

  it('les sprints sont plats, les montées et les virages montent', () => {
    for (const s of SEGMENTS.filter((s) => s.kind !== 'lap')) expect([s.id, Math.abs(segmentGradePct(s)) < 1.5]).toEqual([s.id, s.kind === 'sprint']);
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

  it.each([
    ['les montées et les sprints', ['climb', 'sprint']],
    ['les virages entre eux', ['bend']],
  ])('%s ne se chevauchent jamais : un seul chrono les suit', (_, kinds) => {
    const legs = SEGMENTS.filter((s) => kinds.includes(s.kind)).flatMap((s) => s.legs.map((l) => ({ id: s.id, ...l })));
    for (const a of legs)
      for (const b of legs)
        if (a.id < b.id && a.edgeId === b.edgeId) expect([a.id, b.id, a.from < b.to && b.from < a.to]).toEqual([a.id, b.id, false]);
  });

  it('retrouve un segment par son identifiant', () => {
    expect(segmentById('mur')?.name).toBe('Le Mur');
    expect(segmentById('inconnu')).toBeUndefined();
  });
});

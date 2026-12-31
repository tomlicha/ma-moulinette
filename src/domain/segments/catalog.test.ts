import { describe, expect, it } from 'vitest';
import { WORLDS } from '../course/courses/worlds';
import { findHairpins } from '../course/hairpins';
import { LAP_LINE_M, SEGMENTS, segmentById, segmentGainM, segmentGradePct, segmentLengthM } from './catalog';

describe('le catalogue des segments', () => {
  it('fige longueurs et dénivelés : une route qui change impose un nouvel identifiant', () => {
    const measured = Object.fromEntries(SEGMENTS.map((s) => [s.id, [Math.round(segmentLengthM(s)), Math.round(segmentGainM(s))]]));
    expect(measured).toMatchObject({
      col: [6190, 354], spirale: [3120, 193], camillien: [1580, 124], collines: [1450, 91],
      mur: [1300, 94], polytechnique: [650, 39], pagnuelo: [490, 40], 'tour-velodrome': [503, 0],
      'duplessis-montee': [3480, 87], 'duplessis-raidillon': [180, 15], 'cote-117': [2040, 96], 'cote-ryan': [700, 33],
      'secteur-117-labelle': [21_610, 6], 'secteur-117-tremblant': [21_610, -6], 'secteur-ryan-117': [9240, -11], 'secteur-ryan-village': [9240, 11],
      'duplessis-demi-tour': [8750, 106], 'duplessis-aller-retour': [17_593, 0],
      'descente-117': [2040, -96], 'descente-ryan': [700, -33], 'descente-duplessis': [2720, -84],
    });
    expect(SEGMENTS).toHaveLength(51);
    expect(new Set(SEGMENTS.map((s) => s.id)).size).toBe(51);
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

  it('Tremblant : la côte du chemin Duplessis est celle que les cyclistes chronomètrent, 3,5 km à l’aller', () => {
    // L'ancien segment (380 m au milieu de la côte) n'était pas le bon : nouvel identifiant.
    expect(segmentById('duplessis')).toBeUndefined();
    expect(segmentById('duplessis-montee')!.legs).toEqual([{ edgeId: 'tremblant-duplessis', forward: true, from: 1870, to: 5350 }]);
    expect(segmentById('duplessis-raidillon')!.legs).toEqual([{ edgeId: 'tremblant-duplessis', forward: false, from: 5520, to: 5700 }]);
  });

  it('Tremblant : l’aller-retour du Duplessis va au bout du chemin et revient à la ligne de départ', () => {
    const { legs } = segmentById('duplessis-aller-retour')!;
    const end = WORLDS.edges.get('tremblant-duplessis')!.lengthM;
    expect(legs).toEqual([
      { edgeId: 'tremblant-duplessis', forward: true, from: 30, to: end },
      { edgeId: 'tremblant-duplessis', forward: false, from: 30, to: end },
    ]);
  });

  it('les sprints et les secteurs sont plats, les montées et les virages montent, les descentes descendent', () => {
    const slope = (pct: number) => (pct > 1.5 ? 'up' : pct < -1.5 ? 'down' : 'flat');
    const expected = { climb: 'up', bend: 'up', sprint: 'flat', sector: 'flat', descent: 'down', 'round-trip': 'flat' } as const;
    for (const s of SEGMENTS) if (s.kind !== 'lap') expect([s.id, slope(segmentGradePct(s))]).toEqual([s.id, expected[s.kind]]);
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
    ['les secteurs entre eux', ['sector']],
    ['les descentes entre elles', ['descent']],
    ['les allers-retours entre eux', ['round-trip']],
  ])('%s ne se chevauchent jamais : un seul chrono les suit', (_, kinds) => {
    const legs = SEGMENTS.filter((s) => kinds.includes(s.kind)).flatMap((s) => s.legs.map((l) => ({ id: s.id, ...l })));
    for (const a of legs)
      for (const b of legs)
        if (a.id < b.id && a.edgeId === b.edgeId && a.forward === b.forward) expect([a.id, b.id, a.from < b.to && b.from < a.to]).toEqual([a.id, b.id, false]);
  });

  it('retrouve un segment par son identifiant', () => {
    expect(segmentById('mur')?.name).toBe('Le Mur');
    expect(segmentById('inconnu')).toBeUndefined();
  });
});

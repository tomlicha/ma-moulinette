import { describe, expect, it } from 'vitest';
import type { CourseLoop } from './course-loops';
import { highlightsOf, weekOf } from './highlights';
import { bestPowers, scoreRides } from './score';
import { rideFixture } from './ride-fixture';

const loop: CourseLoop = { id: 'col', name: 'Col', roads: ['>a', '>b', '<c'] };

describe('barème', () => {
  it('paie l’effort au plein tarif jusqu’à 150 par jour, au quart au-delà, sur le cumul du jour', () => {
    const scored = scoreRides([rideFixture(1, { load: 100.4 }), rideFixture(2, { load: 100.4, day: '2027-01-01' }), rideFixture(3, { load: 60 })], []);
    expect(scored.map((s) => s.points)).toEqual([100, 63, 60]);
    expect(scored.at(-1)!.total).toBe(223);
  });

  it('paie une séance faite le jour prévu et ses blocs tous tenus, une fois par jour', () => {
    const done = { name: 'Seuil', plannedDay: '2027-01-01', completed: true, efforts: { held: 2, total: 2 } };
    const scored = scoreRides([rideFixture(1, { workouts: [done] }), rideFixture(2, { day: '2027-01-01', workouts: [done] })], []);
    expect(scored[0]!.gains.map((g) => g.kind)).toEqual(['planned', 'blocks']);
    expect(scored[0]!.points).toBe(60);
    expect(scored[1]!.gains).toEqual([]);
  });

  it('ne paie ni la séance faite un autre jour, ni arrêtée, ni les blocs manqués', () => {
    const scored = scoreRides(
      [
        rideFixture(1, { workouts: [{ name: 'A', plannedDay: '2027-01-02', completed: true }] }),
        rideFixture(2, { workouts: [{ name: 'B', plannedDay: '2027-01-02', completed: false, efforts: { held: 1, total: 1 } }] }),
        rideFixture(3, { workouts: [{ name: 'C', completed: true, efforts: { held: 1, total: 2 } }] }),
      ],
      [],
    );
    expect(scored.map((s) => s.points)).toEqual([0, 0, 0]);
  });

  it('paie les records à partir de la quatrième sortie, trois au plus', () => {
    const best = (w: number) => ({ best: { s5: w * 4, s60: w * 3, s300: w * 2, s1200: w } });
    const scored = scoreRides([rideFixture(1, best(100)), rideFixture(2, best(110)), rideFixture(3, best(100)), rideFixture(4, best(120))], []);
    expect(scored[1]!.points).toBe(0);
    expect(scored[1]!.records).toHaveLength(4);
    expect(scored[3]!.gains.map((g) => g.kind === 'record' && g.window)).toEqual(['s1200', 's300', 's60']);
    expect(scored[3]!.points).toBe(75);
    expect(bestPowers(scored)).toEqual({ s5: 480, s60: 360, s300: 240, s1200: 120 });
  });

  it('paie un parcours bouclé la première fois seulement, même pris en route', () => {
    const scored = scoreRides(
      [rideFixture(1, { roads: ['>a', '>b'] }), rideFixture(2, { roads: ['>x', '<c', '>a', '>b'] }), rideFixture(3, { roads: ['>a', '>b', '<c'] })],
      [loop],
    );
    expect(scored.map((s) => s.points)).toEqual([0, 50, 0]);
    expect(scored[1]!.newLoops).toEqual(['col']);
  });

  it('paie dix minutes à plusieurs, cumulées, une fois par jour', () => {
    const scored = scoreRides(
      [rideFixture(1, { togetherS: 400 }), rideFixture(2, { togetherS: 300, day: '2027-01-01' }), rideFixture(3, { togetherS: 900, day: '2027-01-01' })],
      [],
    );
    expect(scored.map((s) => s.points)).toEqual([0, 30, 0]);
  });

  it('range les sorties par départ et oublie le trainer simulé', () => {
    const scored = scoreRides([rideFixture(2, { load: 20 }), rideFixture(3, { load: 99, simulated: true }), rideFixture(1, { load: 10 })], []);
    expect(scored.map((s) => [s.ride.id, s.rank, s.totalBefore, s.total])).toEqual([
      ['r1', 1, 0, 10],
      ['r2', 2, 10, 30],
    ]);
  });
});

describe('faits marquants', () => {
  it('donne toujours un fait simple', () => {
    expect(highlightsOf(scoreRides([rideFixture(1, { distanceM: 5000 })], []), 0)).toEqual([{ kind: 'ridden', distanceM: 5000, totalM: 5000 }]);
  });

  it('en garde trois, records d’abord', () => {
    const quiet = { best: { s300: 150, s1200: 120 }, distanceM: 30_000 };
    const scored = scoreRides(
      [
        rideFixture(1, quiet),
        rideFixture(2, quiet),
        rideFixture(3, quiet),
        rideFixture(4, { best: { s300: 160, s1200: 124 }, distanceM: 40_000, roads: ['>a', '>b', '<c'] }),
      ],
      [loop],
    );
    expect(highlightsOf(scored, 3)).toEqual([
      { kind: 'record', window: 's1200', watts: 124, gainW: 4 },
      { kind: 'record', window: 's300', watts: 160, gainW: 10 },
      { kind: 'loop', courseId: 'col' },
    ]);
    expect(highlightsOf(scored, 2)).toEqual([{ kind: 'week', rides: 3, movingS: 5400 }]);
  });

  it('signale le meilleur effort des 90 derniers jours quand le record, plus ancien, tient toujours', () => {
    const at = (n: number, day: string, w: number) => rideFixture(n, { day, startMs: Date.parse(`${day}T12:00:00Z`), best: { s60: w }, distanceM: 1000 });
    const scored = scoreRides([at(1, '2027-01-04', 400), at(2, '2027-06-01', 300), at(3, '2027-06-08', 290), at(4, '2027-06-16', 320)], []);
    expect(highlightsOf(scored, 3)).toContainEqual({ kind: 'recent', window: 's60', watts: 320 });
  });

  it('marque les paliers de distance et commence la semaine le lundi', () => {
    const scored = scoreRides([rideFixture(1, { distanceM: 90_000 }), rideFixture(2, { distanceM: 15_000 })], []);
    expect(highlightsOf(scored, 1)[0]).toEqual({ kind: 'distanceMark', markKm: 100, totalM: 105_000 });
    expect([weekOf('2027-01-03'), weekOf('2027-01-04'), weekOf('2027-01-10')]).toEqual(['2026-12-28', '2027-01-04', '2027-01-04']);
  });
});

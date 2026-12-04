import { describe, expect, it } from 'vitest';
import { gainsBetween, overviewOf } from './overview';
import { rideFixture } from './ride-fixture';
import { scoreRides } from './score';

const scored = scoreRides(
  [rideFixture(1, { load: 80, distanceM: 20_000, best: { s60: 300 } }), rideFixture(4, { load: 30, distanceM: 10_000 }), rideFixture(5, { load: 40, distanceM: 5_000 })],
  [],
);
const at = (n: number) => scored[n]!.ride;

describe('points d’un récapitulatif', () => {
  it('prend la sortie qui recouvre la période, avec le niveau gagné', () => {
    expect(gainsBetween(scored, at(1).startMs + 1000, at(1).endMs)).toMatchObject({ points: 30, level: { level: 2 }, levelUp: true });
  });

  it('additionne une sortie arrêtée puis reprise, et ne garde pas le fait par défaut quand il y en a un vrai', () => {
    const both = gainsBetween(scored, at(1).startMs, at(2).endMs)!;
    expect(both.points).toBe(70);
    expect(both.gains).toHaveLength(2);
    expect(both.highlights.map((h) => h.kind)).toEqual(['week']);
  });

  it('ne trouve rien hors du carnet', () => {
    expect(gainsBetween(scored, 0, 1000)).toBeUndefined();
  });
});

describe('vue d’ensemble', () => {
  it('compte la semaine en cours, la distance et les dernières sorties', () => {
    const view = overviewOf(scored, '2027-01-06', at(2).endMs, 2);
    expect(view).toMatchObject({ total: 150, weekPoints: 70, distanceM: 35_000, level: { level: 2, into: 50 }, bestEver: { s60: 300 }, bestRecent: { s60: 300 } });
    // Le 4 et le 5 janvier 2027 : lundi et mardi.
    expect(view.weekDays[0]! + view.weekDays[1]!).toBe(70);
    expect(view.weekDays.slice(2)).toEqual([0, 0, 0, 0, 0]);
    expect(view.recent.map((s) => s.ride.id)).toEqual(['r5', 'r4']);
  });

  it('part de zéro sans sortie', () => {
    expect(overviewOf([], '2027-01-06', 0, 5)).toMatchObject({ total: 0, level: { level: 1, into: 0, span: 100 }, recent: [], bestEver: {} });
  });
});

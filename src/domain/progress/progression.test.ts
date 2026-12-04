import { describe, expect, it } from 'vitest';
import { progressionOf, rewardsOf, unlockedBetween } from './progression';
import { rideFixture } from './ride-fixture';

describe('progression avec les défis', () => {
  const rides = [rideFixture(1, { load: 40 }), rideFixture(2, { load: 40, climbM: 300, maxSpeedKmh: 61 }), rideFixture(3, { load: 40 })];
  const p = progressionOf(rides, []);

  it('ajoute les points d’un défi à la sortie qui l’a réussi, et les reporte sur les totaux suivants', () => {
    expect(p.scored.map((s) => [s.points, s.totalBefore, s.total])).toEqual([
      [40, 0, 40],
      [140, 40, 180],
      [40, 180, 220],
    ]);
    expect(p.scored[1]!.gains.filter((g) => g.kind === 'challenge')).toHaveLength(2);
  });

  it('donne les pièces des défis réussis', () => {
    expect(rewardsOf(p.challenges).sort()).toEqual(['casque-profile', 'chaussettes-erable']);
  });

  it('dit quels défis un récapitulatif découvre', () => {
    const at = (n: number) => rides[n]!.startMs;
    expect(unlockedBetween(p, at(1), at(1) + 1000).map((c) => c.challenge.id)).toEqual(['mont-royal', 'plein-vent']);
    expect(unlockedBetween(p, at(2), at(2) + 1000)).toEqual([]);
  });
});

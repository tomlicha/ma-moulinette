import { describe, expect, it } from 'vitest';
import type { Challenge } from './challenges/model';
import { liveLevel } from './live-level';
import { rideFixture } from './ride-fixture';

/** Un défi d'essai, rempli par la sortie `rideId` (50 points). */
const challenge = (rideId: string, atEnd: boolean): Challenge => ({
  id: 'essai',
  title: 'Essai',
  family: 'style',
  rarity: 'common',
  order: 1,
  riddle: '?',
  condition: 'Essai.',
  target: 1,
  atEnd,
  reward: 'aucune',
  counter: () => (s) => (s.ride.id === rideId ? 1 : 0),
});

const before = rideFixture(1, { load: 99 });
const live = (past = [before], current = rideFixture(2, { load: 5 }), challenges: Challenge[] = []) => liveLevel(past, current, [], challenges);

describe('le niveau en direct', () => {
  it('sans sortie en cours : le total du carnet, rien de passé', () => {
    expect(liveLevel([before], undefined, [], [])).toEqual({ level: { level: 1, into: 99, span: 100 }, passed: [] });
  });

  it('la sortie en cours fait passer un niveau', () => {
    expect(live()).toEqual({ level: { level: 2, into: 4, span: 130 }, passed: [2] });
  });

  it('deux niveaux d’un coup', () => {
    expect(live([before], rideFixture(2, { load: 150 })).passed).toEqual([2, 3]);
  });

  it('la version écrite au carnet de la sortie en cours est remplacée', () => {
    expect(live([before, rideFixture(2, { load: 3 })]).level.into).toBe(4);
  });

  it('une sortie au trainer simulé ne compte pas', () => {
    expect(live([before], rideFixture(2, { load: 50, simulated: true }))).toEqual({ level: { level: 1, into: 99, span: 100 }, passed: [] });
  });

  it('un défi jugé à l’arrivée n’ajoute rien en route', () => {
    const current = rideFixture(2, { load: 5 });
    expect(live([before], current, [challenge('r2', true)])).toEqual(live([before], current));
  });

  it('le même défi réussi par une sortie passée compte', () => {
    const result = live([before], rideFixture(2, { load: 5 }), [challenge('r1', true)]);
    expect(result).toEqual({ level: { level: 2, into: 54, span: 130 }, passed: [] });
  });

  it('un défi annoncé en route compte aussitôt', () => {
    expect(live([before], rideFixture(2, { load: 5 }), [challenge('r2', false)]).level.into).toBe(54);
  });
});

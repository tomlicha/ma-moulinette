import { describe, expect, it } from 'vitest';
import type { Challenge } from '../challenges/model';
import type { CourseLoop } from '../course-loops';
import { progressionOf } from '../progression';
import { rideFixture } from '../ride-fixture';
import type { RideEntry } from '../ride-entry';
import { creditsBetween, earningsOf, totalCredits } from './earnings';

const LOOP: CourseLoop = { id: 'a', name: 'A', roads: ['>x'] };
/** Les gouttes de chaque sortie ; sans défi sauf mention. */
const earn = (rides: RideEntry[], loops: CourseLoop[] = [], list: Challenge[] = []) => earningsOf(progressionOf(rides, loops, list).scored, loops);
const credits = (rides: RideEntry[], loops?: CourseLoop[]) => earn(rides, loops).map((r) => r.credits);
/** Une sortie sans pédalage, pour ne compter que le reste. */
const still = (n: number, over: Partial<RideEntry> = {}) => rideFixture(n, { pedalingS: 0, ...over });
const sameDay = (n: number, over: Partial<RideEntry>) => rideFixture(n, { day: '2027-01-01', ...over });
const timed = (n: number, ...times: [string, number][]) => still(n, { segments: times.map(([id, s]) => ({ id, ms: s * 1000 })) });

describe('les gouttes', () => {
  it('une goutte par minute de pédalage, 180 au plus par jour', () => {
    expect(credits([sameDay(1, { pedalingS: 7200 }), sameDay(2, { pedalingS: 7200 })])).toEqual([120, 60]);
  });

  it('arrondit sur le cumul du jour : deux sorties valent ce qu’aurait valu une seule', () => {
    expect(credits([sameDay(1, { pedalingS: 90 }), sameDay(2, { pedalingS: 90 })])).toEqual([1, 2]);
  });

  it('un parcours bouclé : 100 la première fois, puis 20 une fois par jour', () => {
    const loop = (n: number, day: string) => still(n, { day, roads: ['>x'] });
    expect(credits([loop(1, '2027-01-01'), loop(2, '2027-01-01'), loop(3, '2027-01-02'), loop(4, '2027-01-02')], [LOOP])).toEqual([100, 0, 20, 0]);
  });

  it('un record sur segment : battre son meilleur temps, jamais le premier passage', () => {
    expect(credits([timed(1, ['s', 100]), timed(2, ['s', 90]), timed(3, ['s', 95]), timed(4, ['s', 90])])).toEqual([0, 30, 0, 0]);
  });

  it('compte le record battu au second passage de la même sortie', () => {
    expect(credits([timed(1, ['s', 100], ['s', 90])])).toEqual([30]);
  });

  it('trois records au plus par sortie', () => {
    const all = (s: number) => ['a', 'b', 'c', 'd'].map((id) => [id, s] as [string, number]);
    expect(credits([timed(1, ...all(100)), timed(2, ...all(90))])).toEqual([0, 90]);
  });

  it('un défi réussi rapporte sa rareté, en gouttes comme en points', () => {
    const challenge: Challenge = { id: 't', title: 'T', family: 'style', rarity: 'rare', order: 1, riddle: '', condition: '', target: 1, reward: 'x', counter: () => () => 1 };
    expect(earn([still(1)], [], [challenge])[0]).toMatchObject({ credits: 150, gains: [{ kind: 'challenge', credits: 150 }] });
  });

  it('le trainer simulé ne rapporte rien', () => {
    expect(earn([rideFixture(1, { simulated: true })])).toEqual([]);
  });

  it('additionne le tout, et la seule période d’un récapitulatif', () => {
    const rides = [rideFixture(1), rideFixture(2)];
    const all = earn(rides);
    expect(totalCredits(all)).toBe(60);
    expect(creditsBetween(all, rides[1]!.startMs, rides[1]!.endMs)).toBe(30);
    expect(creditsBetween(all, 0, 1)).toBe(0);
  });
});

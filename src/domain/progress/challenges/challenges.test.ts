import { describe, expect, it } from 'vitest';
import { WORLDS } from '../../course/courses/worlds';
import { courseLoops } from '../course-loops';
import type { RideEntry } from '../ride-entry';
import { rideFixture } from '../ride-fixture';
import { scoreRides } from '../score';
import { PIECES } from '../wardrobe/pieces';
import { CHALLENGES, challengeStates } from './challenges';

const loops = courseLoops(WORLDS);
const loopRoads = (id: string) => loops.find((l) => l.id === id)!.roads;
const times = (n: number, roads: string[]) => Array.from({ length: n }, () => roads).flat();
const on = (day: string): Partial<RideEntry> => ({ day, startMs: Date.parse(`${day}T12:00:00Z`), endMs: Date.parse(`${day}T13:00:00Z`) });

const stateOf = (id: string, ...rides: Partial<RideEntry>[]) =>
  challengeStates(scoreRides(rides.map((over, i) => rideFixture(i + 1, over)), loops), { loops }).find((s) => s.challenge.id === id)!;

describe('catalogue des défis', () => {
  it('chaque défi donne sa propre pièce, qui existe', () => {
    const rewards = CHALLENGES.map((c) => c.reward);
    expect(new Set(rewards).size).toBe(rewards.length);
    for (const reward of rewards) expect(PIECES.find((p) => p.id === reward)?.from, reward).toBe('challenge');
  });

  it('chaque pièce de défi a son défi', () => {
    for (const p of PIECES.filter((p) => p.from === 'challenge')) expect(CHALLENGES.some((c) => c.reward === p.id), p.id).toBe(true);
  });

  it('les routes et les parcours nommés par les défis existent', () => {
    for (const id of ['velodrome-piste-2', 'alpe-d211', 'ascenseur']) expect(WORLDS.edges.has(id), id).toBe(true);
    for (const id of ['arc-en-ciel', 'montreal']) expect(loops.some((l) => l.id === id), id).toBe(true);
    expect(CHALLENGES.find((c) => c.id === 'tour-du-proprietaire')!.target).toBe(loops.length);
  });

  it('sans sortie, rien n’est réussi', () => {
    expect(challengeStates([], { loops }).every((s) => !s.done && s.value === 0 && !s.hinted)).toBe(true);
  });
});

describe('montagnes', () => {
  it('cumule le dénivelé et dit quelle sortie a passé le sommet', () => {
    expect(stateOf('mont-royal', { climbM: 100 }, { climbM: 140 }, { climbM: 500 })).toMatchObject({ done: true, value: 233, unlockedBy: { rideId: 'r2', day: '2027-01-02' } });
  });

  it('donne l’indice à mi-chemin, pas avant', () => {
    expect(stateOf('everest', { climbM: 4000 }).hinted).toBe(false);
    expect(stateOf('everest', { climbM: 4500 })).toMatchObject({ done: false, hinted: true, value: 4500 });
  });

  it('ne compte pas une sortie au trainer simulé', () => {
    expect(stateOf('mont-royal', { climbM: 900, simulated: true }).done).toBe(false);
  });
});

describe('lieux', () => {
  it('compte les tours du vélodrome d’une sortie à l’autre', () => {
    const half = times(50, loopRoads('velodrome'));
    expect(stateOf('enfer-du-nord', { roads: half }).value).toBe(50);
    expect(stateOf('enfer-du-nord', { roads: half }, { roads: half }).done).toBe(true);
  });

  it('veut la descente de l’Alpe après sa montée, dans la même sortie', () => {
    expect(stateOf('sans-les-cables', { roads: ['>alpe-d211', '<alpe-d211'] }).done).toBe(true);
    expect(stateOf('sans-les-cables', { roads: ['<alpe-d211', '>alpe-d211'] }).done).toBe(false);
    expect(stateOf('sans-les-cables', { roads: ['>alpe-d211'] }, { roads: ['<alpe-d211'] }).done).toBe(false);
  });

  it('veut les cinq tours de Montréal d’une traite, même pris en route', () => {
    const lap = loopRoads('montreal');
    expect(stateOf('tournee-mont-royal', { roads: times(3, lap) }, { roads: times(2, lap) })).toMatchObject({ done: false, value: 3 });
    expect(stateOf('tournee-mont-royal', { roads: times(5, [...lap.slice(2), ...lap.slice(0, 2)]) }).done).toBe(true);
  });

  it('compte la Route arc-en-ciel en entier seulement', () => {
    const lap = loopRoads('arc-en-ciel');
    expect(stateOf('chasseur-arc-en-ciel', { roads: [...times(4, lap), ...lap.slice(0, -1)] }).value).toBe(4);
    expect(stateOf('chasseur-arc-en-ciel', { roads: times(5, lap) }).done).toBe(true);
  });

  it('veut les sept parcours', () => {
    const all = loops.map((l) => ({ roads: l.roads }));
    expect(stateOf('tour-du-proprietaire', ...all).done).toBe(true);
    expect(stateOf('tour-du-proprietaire', ...all.slice(1)).done).toBe(false);
  });
});

describe('façon de rouler, calendrier, entraînement', () => {
  it.each([
    ['moulinette', { spinS: 300 }, { spinS: 299 }],
    ['plein-vent', { maxSpeedKmh: 60 }, { maxSpeedKmh: 59.9 }],
    ['pi', { distanceM: 31_416 }, { distanceM: 31_500 }],
    ['aube', { startMinute: 359 }, { startMinute: 360 }],
    ['lutin', on('2027-12-25'), on('2027-12-24')],
    ['reveillon', on('2027-12-31'), on('2028-01-01')],
    ['bissextile', on('2028-02-29'), on('2028-02-28')],
  ] as const)('%s', (id, yes, no) => {
    expect(stateOf(id, yes).done).toBe(true);
    expect(stateOf(id, no).done).toBe(false);
  });

  it('quatre saisons : la même année', () => {
    expect(stateOf('quatre-saisons', on('2027-01-10'), on('2027-04-10'), on('2027-07-10'), on('2027-10-10')).done).toBe(true);
    expect(stateOf('quatre-saisons', on('2027-04-10'), on('2027-07-10'), on('2027-10-10'), on('2028-01-10')).done).toBe(false);
  });

  it('sans faute : cinq efforts au moins, tous tenus, séance menée au bout', () => {
    const workout = (held: number, total: number, completed = true) => ({ workouts: [{ name: 'S', completed, efforts: { held, total } }] });
    expect(stateOf('sans-faute', workout(5, 5)).done).toBe(true);
    expect(stateOf('sans-faute', workout(4, 4)).done).toBe(false);
    expect(stateOf('sans-faute', workout(5, 6)).done).toBe(false);
    expect(stateOf('sans-faute', workout(5, 5, false)).done).toBe(false);
  });

  it('le retour : trois semaines entre deux sorties', () => {
    expect(stateOf('le-retour', on('2027-01-01'), on('2027-01-22')).done).toBe(true);
    expect(stateOf('le-retour', on('2027-01-01'), on('2027-01-21')).done).toBe(false);
  });

  it('carré d’as : les quatre records le même mois, à partir de la quatrième sortie', () => {
    const low = { best: { s5: 100, s60: 100, s300: 100, s1200: 100 } };
    const high = { best: { s5: 200, s60: 200, s300: 200, s1200: 200 } };
    expect(stateOf('carre-d-as', low, low, low, high).done).toBe(true);
    expect(stateOf('carre-d-as', low, high, low, low).done).toBe(false);
    expect(stateOf('carre-d-as', low, low, low, { best: { s5: 200, s60: 200 } })).toMatchObject({ done: false, value: 2 });
  });
});

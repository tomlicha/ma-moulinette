import { describe, expect, it } from 'vitest';
import { WORLDS } from '../course/courses/worlds';
import { FTP_LIMITS, MASS_LIMITS } from '../sim/rider-limits';
import { checkRideEntry, RIDE_LIMITS } from './ride-entry';
import { RideTally } from './ride-tally';

const START = Date.UTC(2026, 11, 4, 12);
const base = (ftpW = 200, massKg = 75) =>
  new RideTally({ id: 'r1', startMs: START, day: '2026-12-04', startMinute: 720, courseId: 'col', ftpW, massKg }).entry(START);
const edges = [...WORLDS.edges.keys()];

describe('contrôle d’une entrée du carnet', () => {
  it('la plus longue sortie, sur les routes au nom le plus long, passe', () => {
    const longest = edges.reduce((a, b) => (b.length > a.length ? b : a));
    const roads = new Array<string>(RIDE_LIMITS.roads).fill(`>${longest}`);
    expect(checkRideEntry({ ...base(), roads })).toBeDefined();
  });

  it('accepte chaque route du réseau et les réglages extrêmes du coureur', () => {
    expect(edges.length).toBeGreaterThan(10);
    expect(checkRideEntry({ ...base(), roads: edges.map((e) => `<${e}`) })).toBeDefined();
    expect(checkRideEntry(base(FTP_LIMITS.min, MASS_LIMITS.min))).toBeDefined();
    expect(checkRideEntry(base(FTP_LIMITS.max, MASS_LIMITS.max))).toBeDefined();
  });

  it('ne garde que les champs connus', () => {
    expect(checkRideEntry({ ...base(), heartRate: 150 })).toEqual(base());
  });

  it('refuse une entrée abîmée', () => {
    for (const broken of [{ v: 2 }, { id: 'a b' }, { startMs: 0 }, { endMs: 0 }, { day: 'hier' }, { load: Number.NaN }, { best: { s5: -1 } }, { roads: ['col'] }, { workouts: [{}] }]) {
      expect(checkRideEntry({ ...base(), ...broken })).toBeUndefined();
    }
    expect(checkRideEntry(null)).toBeUndefined();
  });
});

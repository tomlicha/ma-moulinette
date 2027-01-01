import { describe, expect, it } from 'vitest';
import { parseWorkout } from '../workout/runner';
import { checkRideEntry } from './ride-entry';
import { RideTally, type TallySecond } from './ride-tally';

const START = Date.UTC(2026, 11, 4, 12);
const T0 = START / 1000;
const tally = (ftpW = 200) => new RideTally({ id: 'r1', startMs: START, day: '2026-12-04', startMinute: 720, courseId: 'col', ftpW, massKg: 75 });

/** `n` secondes à partir de la seconde `from`, à 36 km/h. */
function ride(t: RideTally, from: number, n: number, over: Partial<TallySecond> | ((i: number) => Partial<TallySecond>) = {}) {
  for (let i = from; i < from + n; i++) {
    t.add({
      t: T0 + i,
      powerW: 200,
      cadenceRpm: 90,
      speedKmh: 36,
      distanceM: i * 10,
      altitudeM: 100,
      together: false,
      simulated: false,
      roads: () => [],
      ...(typeof over === 'function' ? over(i) : over),
    });
  }
}

describe('compte d’une sortie', () => {
  it('une heure à la FTP vaut 100, et l’entrée passe le contrôle', () => {
    const t = tally();
    ride(t, 0, 3600);
    const e = t.entry(START + 3_600_000);
    expect(e).toMatchObject({ movingS: 3600, pedalingS: 3600, distanceM: 35_990, workKj: 720, avgPowerW: 200, normalizedW: 200, load: 100, maxSpeedKmh: 36 });
    expect(e.best).toEqual({ s5: 200, s60: 200, s300: 200, s1200: 200 });
    expect(e.endMs).toBe(START + 3_600_000);
    expect(checkRideEntry(e)).toEqual(e);
  });

  it('ne compte pas l’arrêt, mais compte la roue libre', () => {
    const t = tally();
    ride(t, 0, 60);
    ride(t, 60, 30, { powerW: 0, cadenceRpm: 0 }); // roue libre : encore 36 km/h
    ride(t, 90, 30, { powerW: 0, cadenceRpm: 0, speedKmh: 0, distanceM: 899 });
    expect(t.entry(START)).toMatchObject({ movingS: 90, pedalingS: 60 });
  });

  it('cumule la montée et ignore un saut de distance', () => {
    const t = tally();
    ride(t, 0, 11, (i) => ({ altitudeM: 100 + i }));
    // Rattrapage d'un groupe : 5 km d'un coup, ni distance ni montée.
    ride(t, 11, 1, { distanceM: 5000, altitudeM: 400 });
    ride(t, 12, 1, { distanceM: 5010, altitudeM: 401 });
    expect(t.entry(START)).toMatchObject({ climbM: 11, distanceM: 110 });
  });

  it('trajet déplacé : pas de dénivelé ajouté, les routes du nouveau trajet comptent', () => {
    const t = tally();
    ride(t, 0, 10, { roads: () => ['>a'] });
    t.relocated();
    ride(t, 10, 10, { altitudeM: 400, roads: () => ['>b'] });
    expect(t.entry(0)).toMatchObject({ climbM: 0, distanceM: 190, roads: ['>a', '>b'] });
  });

  it('après le déplacement, la montée du nouveau trajet compte', () => {
    const t = tally();
    ride(t, 0, 5);
    t.relocated();
    ride(t, 5, 5, (i) => ({ altitudeM: 400 + i }));
    expect(t.entry(START)).toMatchObject({ climbM: 4 });
  });

  it('garde les meilleurs efforts d’un seul tenant', () => {
    const t = tally();
    ride(t, 0, 40, { powerW: 300 });
    ride(t, 100, 40, { powerW: 300, distanceM: 400 }); // une minute d'arrêt entre les deux
    ride(t, 140, 30, (i) => ({ powerW: 100, distanceM: 400 + (i - 139) * 10 }));
    expect(t.entry(START).best).toEqual({ s5: 300, s60: 233 });
  });

  it('retient la plus longue série au-dessus de 100 tours par minute', () => {
    const t = tally();
    ride(t, 0, 20, { cadenceRpm: 105 });
    ride(t, 20, 5, { cadenceRpm: 100 });
    ride(t, 25, 8, { cadenceRpm: 110 });
    expect(t.entry(START).spinS).toBe(20);
  });

  it('garde les routes bouclées dans l’ordre, sans recompter un trajet rejoué', () => {
    const t = tally();
    ride(t, 0, 1, { roads: () => [] });
    ride(t, 1, 1, { roads: () => ['>a'] });
    ride(t, 2, 1, { roads: () => ['>a', '<b'] });
    ride(t, 3, 1, { distanceM: 0, roads: () => [] }); // le trajet repart du début
    ride(t, 4, 1, { distanceM: 10, roads: () => ['>a'] });
    ride(t, 5, 1, { distanceM: 20, roads: () => ['>a', '<b', '>c'] });
    expect(t.entry(START).roads).toEqual(['>a', '<b', '>c']);
  });

  it('un pic aberrant du capteur ne fait pas refuser la sortie', () => {
    const t = tally();
    ride(t, 0, 20, { powerW: 65_535 });
    const e = t.entry(START);
    expect(e.best.s5).toBe(3000);
    expect(checkRideEntry(e)).toBeDefined();
  });

  it('une seconde de simulateur suffit à écarter la sortie, le groupe se compte', () => {
    const t = tally();
    ride(t, 0, 10, { together: true });
    ride(t, 10, 1, { simulated: true });
    expect(t.entry(START)).toMatchObject({ togetherS: 10, simulated: true });
  });

  it('résume la séance roulée : menée au bout, blocs tenus, jour prévu', () => {
    const workout = parseWorkout('x.erg', '[COURSE HEADER]\nMINUTES WATTS\n[END COURSE HEADER]\n[COURSE DATA]\n0 200\n1 200\n[END COURSE DATA]\n');
    const t = tally();
    t.workoutStarted(workout, 200, '2026-12-04');
    t.workoutTarget(200, 0);
    ride(t, 0, 60);
    t.workoutEnded(true);
    ride(t, 60, 10);
    expect(t.entry(START).workouts).toEqual([{ name: workout.name, plannedDay: '2026-12-04', completed: true, efforts: { held: 1, total: 1 } }]);
  });

  it('garde, sans doublon et triés, les comptes des coureurs du groupe pendant qu’on roule avec eux', () => {
    const t = tally();
    ride(t, 0, 5, { together: true, companions: ['u-b', 'u-a'] });
    ride(t, 5, 5, { together: true, companions: ['u-a'] });
    ride(t, 10, 5, { together: false, companions: ['u-seul'] });
    const e = t.entry(START + 15_000);
    expect(e.companions).toEqual(['u-a', 'u-b']);
    expect(checkRideEntry(e)).toEqual(e);
  });

  it('sans groupe, l’entrée n’a pas de champ des compagnons', () => {
    const t = tally();
    ride(t, 0, 5);
    expect(t.entry(START + 5000)).not.toHaveProperty('companions');
  });

  it('garde les temps de segment menés au bout, à la milliseconde près', () => {
    const t = tally();
    ride(t, 0, 60);
    expect(t.entry(START)).not.toHaveProperty('segments');
    t.segmentDone('alpe-dhuez-21', 61_234.6);
    const e = t.entry(START + 60_000);
    expect(e.segments).toEqual([{ id: 'alpe-dhuez-21', ms: 61_235 }]);
    expect(checkRideEntry(e)).toEqual(e);
  });

  it('écarte un temps que le carnet refuserait, et borne leur nombre : la sortie reste écrite', () => {
    const t = tally();
    ride(t, 0, 60);
    t.segmentDone('a', 500);
    t.segmentDone('x y', 5000);
    for (let i = 0; i < 401; i++) t.segmentDone('a', 5000);
    const e = t.entry(START + 60_000);
    expect(e.segments).toHaveLength(400);
    expect(checkRideEntry(e)).toEqual(e);
  });
});

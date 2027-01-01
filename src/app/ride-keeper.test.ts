import { describe, expect, it } from 'vitest';
import type { RideEntry } from '../domain/progress/ride-entry';
import { MIN_PEDALING_S, RideKeeper, SAVE_EVERY_S, type RideMoment } from './ride-keeper';

function setup() {
  let now = Date.UTC(2026, 11, 4, 12);
  const saved: RideEntry[] = [];
  let ids = 0;
  const told: string[] = [];
  const shown: RideEntry[] = [];
  const keeper = new RideKeeper({ save: (e) => saved.push(e), progressed: (id) => told.push(id), live: (e) => shown.push(e), clock: () => now, random: () => `x${++ids}` });
  const moment = (distanceM: number): RideMoment => ({
    powerW: 150,
    cadenceRpm: 85,
    speedKmh: 30,
    distanceM,
    altitudeM: 100,
    together: false,
    simulated: false,
    roads: () => [],
  });
  let d = 0;
  /** `s` secondes de sortie, dix pas par seconde comme la vraie. */
  const pedal = (s: number) => {
    for (let i = 0; i < s * 10; i++) {
      keeper.tick(() => moment((d += 0.8)));
      now += 100;
    }
  };
  const open = () => keeper.open({ courseId: 'col', ftpW: 220, massKg: 70 });
  return { keeper, saved, told, shown, pedal, open };
}

describe('tenue de la sortie en cours', () => {
  it('donne l’identifiant de la sortie en cours, rien en dehors', () => {
    const { keeper, saved, pedal, open } = setup();
    expect(keeper.rideId).toBeUndefined();
    open();
    pedal(MIN_PEDALING_S + 1);
    const id = keeper.rideId;
    keeper.close();
    expect([id, keeper.rideId]).toEqual([saved.at(-1)!.id, undefined]);
  });

  it('compte une fois par seconde et écrit à la fin', () => {
    const { keeper, saved, pedal, open } = setup();
    open();
    pedal(MIN_PEDALING_S + 10);
    keeper.close();
    expect(saved.at(-1)).toMatchObject({ movingS: MIN_PEDALING_S + 10, ftpW: 220, massKg: 70, courseId: 'col' });
  });

  it('écrit la sortie en route, sous le même identifiant', () => {
    const { saved, pedal, open } = setup();
    open();
    pedal(SAVE_EVERY_S * 3);
    expect(saved.map((e) => e.movingS)).toEqual([30, 60, 90]);
    expect(new Set(saved.map((e) => e.id)).size).toBe(1);
  });

  it('montre la sortie toutes les 5 s sans l’écrire', () => {
    const { saved, shown, pedal, open } = setup();
    open();
    pedal(45);
    expect(shown.map((e) => e.movingS)).toEqual([30, 35, 40, 45]);
    expect(saved.map((e) => e.movingS)).toEqual([30]);
  });

  it('signale les écritures en route, pas celle de la fin', () => {
    const { keeper, saved, told, pedal, open } = setup();
    open();
    pedal(SAVE_EVERY_S * 2 + 5);
    keeper.close();
    expect(saved).toHaveLength(3);
    expect(told).toEqual([saved[0]!.id, saved[0]!.id]);
  });

  it('un départ sans suite ne va pas au carnet', () => {
    const { keeper, saved, pedal, open } = setup();
    open();
    pedal(MIN_PEDALING_S - 1);
    keeper.close();
    expect(saved).toEqual([]);
  });

  it('une nouvelle sortie a sa propre entrée, et rien ne s’écrit entre deux', () => {
    const { keeper, saved, pedal, open } = setup();
    open();
    pedal(40);
    keeper.close();
    const before = saved.length;
    pedal(40);
    keeper.save();
    expect(saved.length).toBe(before);
    open();
    pedal(40);
    keeper.close();
    expect(new Set(saved.map((e) => e.id)).size).toBe(2);
  });

  it('une séance démarrée avant la sortie y figure', () => {
    const { keeper, saved, pedal, open } = setup();
    keeper.workoutStarted({ name: 'Sweet spot', steps: [], warnings: [] } as never, 220);
    open();
    pedal(40);
    keeper.workoutEnded(false);
    expect(saved.at(-1)!.workouts).toEqual([{ name: 'Sweet spot', completed: false }]);
  });

  it('trajet déplacé : la seconde suivante ne compte pas de dénivelé', () => {
    let now = Date.UTC(2026, 11, 4, 12);
    const saved: RideEntry[] = [];
    const keeper = new RideKeeper({ save: (e) => saved.push(e), clock: () => now, random: () => 'x' });
    keeper.open({ courseId: 'col', ftpW: 220, massKg: 70 });
    let d = 0;
    const second = (altitudeM: number) => {
      keeper.tick(() => ({ powerW: 150, cadenceRpm: 85, speedKmh: 30, distanceM: (d += 8), altitudeM, together: false, simulated: false, roads: () => [] }));
      now += 1000;
    };
    for (let i = 0; i < MIN_PEDALING_S; i++) second(100);
    keeper.relocated();
    second(400);
    keeper.close();
    expect(saved.at(-1)).toMatchObject({ climbM: 0 });
  });

  it('un temps de segment va à la sortie ouverte, et à aucune autre', () => {
    const { keeper, saved, pedal, open } = setup();
    keeper.segmentDone('a', 5000);
    open();
    pedal(MIN_PEDALING_S + 1);
    keeper.segmentDone('b', 6000);
    keeper.close();
    expect(saved.at(-1)!.segments).toEqual([{ id: 'b', ms: 6000 }]);
  });
});

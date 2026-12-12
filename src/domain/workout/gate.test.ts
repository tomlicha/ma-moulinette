import { describe, expect, it } from 'vitest';
import { upcomingGates } from './gate';
import type { Workout } from './model';
import { WorkoutRunner } from './runner';

const workout: Workout = {
  name: 'test',
  messages: [],
  warnings: [],
  steps: [
    { kind: 'warmup', durationS: 600, target: { kind: 'ftp', from: 0.5, to: 0.5 } },
    { kind: 'on', durationS: 20, target: { kind: 'ftp', from: 1.1, to: 1.1 } },
    { kind: 'free', durationS: 20, target: { kind: 'free' } },
  ],
};

describe('portes de séance à portée de vue', () => {
  it("n'en montre aucune tant que la première limite est au-delà de la portée", () => {
    const r = new WorkoutRunner(workout, 200);
    expect(upcomingGates(r.state(), r, 36)).toEqual([]); // 600 s à 10 m/s
  });

  it('montre chaque limite à portée, à sa distance et à la couleur de sa zone, jusqu’à la porte d’arrivée', () => {
    const r = new WorkoutRunner(workout, 200);
    expect(upcomingGates(r.advance(590), r, 36)).toEqual([
      { key: 1, zone: 'z5', aheadM: 100 },
      { key: 2, zone: 'free', aheadM: 300 },
      { key: 3, zone: 'free', aheadM: 500, finish: true },
    ]);
  });

  it('se fonde sur la distance visible, pas sur un délai', () => {
    const r = new WorkoutRunner(workout, 200);
    const s = r.advance(540); // 60 s avant le changement
    expect(upcomingGates(s, r, 36).map((g) => g.aheadM)).toEqual([600]);
    expect(upcomingGates(s, r, 72)).toEqual([]); // 1 200 m : hors de vue
  });

  it("garde une avance minimale à l'arrêt", () => {
    const r = new WorkoutRunner(workout, 200);
    expect(upcomingGates(r.advance(590), r, 0)[0]!.aheadM).toBe(20);
  });

  it('suit l’intensité réglée en cours de route', () => {
    const r = new WorkoutRunner(workout, 200, 0.8); // 110 % × 0,8 = 88 % : tempo
    expect(upcomingGates(r.advance(590), r, 36)[0]!.zone).toBe('z3');
  });

  it('ne garde que l’arrivée sur le dernier palier, rien en pause ni une fois la séance finie', () => {
    const r = new WorkoutRunner(workout, 200);
    const s = r.advance(630);
    expect(upcomingGates(s, r, 36)).toEqual([{ key: 3, zone: 'free', aheadM: 100, finish: true }]);
    expect(upcomingGates(s, r, 36, true)).toEqual([]);
    expect(upcomingGates(r.advance(60), r, 36)).toEqual([]);
  });

  it('en course, prend la distance exacte des paliers à la distance', () => {
    const run: Workout = {
      ...workout,
      sport: 'run',
      steps: [
        { kind: 'on', durationS: 100, distanceM: 400, target: { kind: 'ftp', from: 1, to: 1 } },
        { kind: 'off', durationS: 60, distanceM: 200, target: { kind: 'ftp', from: 0.7, to: 0.7 } },
      ],
    };
    const r = new WorkoutRunner(run, 200);
    expect(upcomingGates(r.advance(10, 100), r, 3).map((g) => g.aheadM)).toEqual([300, 500]);
  });
});

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Workout } from '../domain/workout/model';
import { WorkoutSession } from './workout-session';

const workout: Workout = {
  name: 'Test background',
  steps: [{ kind: 'steady', durationS: 60, target: { kind: 'ftp', from: 0.8, to: 0.8 } }],
  messages: [],
  warnings: [],
};

describe('WorkoutSession — retour au premier plan', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('rattrape le temps écoulé et renvoie la consigne du palier courant', async () => {
    const trainer = {
      connected: true,
      ergActive: false,
      setErgActive: vi.fn(async (_on: boolean) => {}),
      setTargetPower: vi.fn(async (_w: number) => {}),
      releaseErg: vi.fn(),
    };
    let now = 10_000;
    const session = new WorkoutSession({
      trainer,
      ftpW: () => 200,
      rideActive: () => false,
      manualGradePct: () => 0,
      log: vi.fn(),
      clock: () => now,
    });
    session.select(workout);
    session.start();
    await Promise.resolve();
    trainer.setTargetPower.mockClear();

    // Simule une suspension complète : aucun callback d'intervalle n'est exécuté.
    now += 12_500;
    session.resumeAfterBackground();

    expect(session.state?.elapsedS).toBe(12.5);
    expect(session.state?.stepIndex).toBeGreaterThanOrEqual(0);
    expect(trainer.setTargetPower).toHaveBeenCalledTimes(1);
    expect(trainer.setTargetPower).toHaveBeenCalledWith(expect.any(Number));
  });

  it('ne démarre pas le chronomètre différé avant le premier coup de pédale', () => {
    const trainer = {
      connected: true,
      ergActive: false,
      setErgActive: vi.fn(),
      setTargetPower: vi.fn(async (_w: number) => {}),
      releaseErg: vi.fn(),
    };
    let now = 1_000;
    const workout = SAMPLE_WORKOUTS.find((s) => s.id === 'sweet-spot')!;
    const session = new WorkoutSession({
      trainer,
      ftpW: () => 200,
      rideActive: () => false,
      manualGradePct: () => 0,
      log: vi.fn(),
      clock: () => now,
    });
    session.select(parseWorkout(workout.fileName, workout.text));
    session.start(undefined, true);
    now += 60_000;
    session.resumeAfterBackground();
    expect(session.state?.elapsedS).toBe(0);
    session.onMeasurement({ powerW: 150 });
    expect(session.state?.elapsedS).toBe(0);
  });
});

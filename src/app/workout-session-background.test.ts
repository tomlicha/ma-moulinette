import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Workout } from '../domain/workout/model';
import { WorkoutSession } from './workout-session';

const workout: Workout = {
  name: 'Test background',
  steps: [
    { kind: 'steady', durationS: 10, target: { kind: 'watts', from: 100, to: 100 } },
    { kind: 'steady', durationS: 20, target: { kind: 'watts', from: 200, to: 200 } },
    { kind: 'steady', durationS: 30, target: { kind: 'watts', from: 150, to: 150 } },
  ],
  messages: [],
  warnings: [],
};

describe('WorkoutSession — retour au premier plan', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('rattrape une suspension qui traverse un changement de palier et renvoie la bonne puissance', async () => {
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
    await vi.advanceTimersByTimeAsync(0);
    trainer.setTargetPower.mockClear();

    // Simule une suspension complète : aucun callback d'intervalle n'est exécuté.
    now += 12_500;
    session.resumeAfterBackground();
    await vi.advanceTimersByTimeAsync(0);

    expect(session.state?.elapsedS).toBe(12.5);
    expect(session.state?.stepIndex).toBe(1);
    expect(trainer.setTargetPower).toHaveBeenCalledTimes(1);
    expect(trainer.setTargetPower).toHaveBeenCalledWith(200);
  });


  it('utilise les mesures BLE pour faire avancer la séance lorsque les timers de page sont ralentis', async () => {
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
    await vi.advanceTimersByTimeAsync(0);
    expect(trainer.setTargetPower).toHaveBeenLastCalledWith(100);
    trainer.setTargetPower.mockClear();

    // Aucun callback de setInterval : seule une notification BLE réveille le code applicatif.
    now += 10_250;
    session.onMeasurement({ powerW: 150, cadenceRpm: 80 });
    await vi.advanceTimersByTimeAsync(0);

    expect(session.state?.elapsedS).toBe(10.25);
    expect(session.state?.stepIndex).toBe(1);
    expect(trainer.setTargetPower).toHaveBeenCalledTimes(1);
    expect(trainer.setTargetPower).toHaveBeenCalledWith(200);
  });

  it('continue la chronologie pendant une suspension même si le trainer est déconnecté', async () => {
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
    await vi.advanceTimersByTimeAsync(0);
    trainer.setTargetPower.mockClear();

    session.setBackgrounded(true);
    trainer.connected = false;
    now += 12_500;
    // Le timer et les notifications BLE sont indisponibles pendant cette suspension.
    session.resumeAfterBackground();

    expect(session.state?.elapsedS).toBe(12.5);
    expect(session.state?.stepIndex).toBe(1);
    expect(trainer.setTargetPower).not.toHaveBeenCalled();

    // À la reconnexion, la cible courante est envoyée sans rejouer l'ancien palier.
    trainer.connected = true;
    session.tick();
    await vi.advanceTimersByTimeAsync(0);
    expect(trainer.setTargetPower).toHaveBeenCalledTimes(1);
    expect(trainer.setTargetPower).toHaveBeenCalledWith(200);
  });

  it('termine la séance si son dernier palier expire pendant que la page est suspendue', () => {
    const shortWorkout: Workout = {
      name: 'Test background finish',
      steps: [{ kind: 'steady', durationS: 8, target: { kind: 'watts', from: 100, to: 100 } }],
      messages: [],
      warnings: [],
    };
    const trainer = {
      connected: true,
      ergActive: false,
      setErgActive: vi.fn(),
      setTargetPower: vi.fn(async (_w: number) => {}),
      releaseErg: vi.fn(),
    };
    let now = 1_000;
    const session = new WorkoutSession({
      trainer,
      ftpW: () => 200,
      rideActive: () => false,
      manualGradePct: () => 0,
      log: vi.fn(),
      clock: () => now,
    });
    const ended = vi.fn();
    session.on('ended', ended);
    session.select(shortWorkout);
    session.start();
    session.setBackgrounded(true);
    trainer.connected = false;
    now += 9_000;

    session.resumeAfterBackground();

    expect(session.running).toBe(false);
    expect(ended).toHaveBeenCalledTimes(1);
    expect(ended.mock.calls[0]?.[0].completed?.workout).toBe(shortWorkout);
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
    const session = new WorkoutSession({
      trainer,
      ftpW: () => 200,
      rideActive: () => false,
      manualGradePct: () => 0,
      log: vi.fn(),
      clock: () => now,
    });
    session.select(workout);
    session.start(undefined, true);
    session.setBackgrounded(true);
    now += 60_000;
    session.resumeAfterBackground();
    expect(session.state?.elapsedS).toBe(0);
    session.onMeasurement({ powerW: 150 });
    expect(session.state?.elapsedS).toBe(0);
  });
});

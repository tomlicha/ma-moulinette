import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { COL_DES_ERABLES } from '../domain/course/courses/col-des-erables';
import { Journey } from '../domain/sim/journey';
import { composeRun } from './run';
import type { Wiring } from './wiring';

const COURSE = COL_DES_ERABLES.courses[0]!.id;

/** La course branchée sur la vraie session, avec une salle qui note ce qu'elle reçoit et une sortie à vélo qu'on démarre à part. */
async function setup() {
  const update = vi.fn();
  const rideSession = { active: false };
  const w = {
    journey: new Journey(COL_DES_ERABLES),
    world: { update },
    rideSession,
    runSensors: async () => ({ reading: () => ({ speedMs: 3, cadenceSpm: 170 }) }),
    rideViews: { on: vi.fn() },
    devicesView: { sport: 'run' },
    devices: { on: vi.fn() },
    autoStart: { disarm: vi.fn() },
    home: { selectedCourseId: () => COURSE },
    riderInputs: { rideMassKg: 70, lockMass: vi.fn() },
    settings: { runPace: () => 300 },
    exporter: { setSport: vi.fn(), onRun: vi.fn() },
    workoutSession: { running: false, onRunMeasurement: vi.fn() },
    rideControls: { showRideActive: vi.fn() },
    syncViewWorld: vi.fn(),
    refreshRideBlock: vi.fn(),
    log: vi.fn(),
  } as unknown as Wiring;
  composeRun(w);
  await w.startRun();
  return { w, update, rideSession };
}

describe('composeRun : ce que la salle reçoit d’une course', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('envoie la position à chaque pas, puis la même place à l’arrêt, forcée', async () => {
    const { w, update } = await setup();
    await vi.advanceTimersByTimeAsync(2000);
    expect(update).toHaveBeenLastCalledWith(expect.objectContaining({ cadenceRpm: 170, riding: true }));
    expect(update.mock.lastCall![0].speedMs).toBeGreaterThan(0);
    const pos = update.mock.lastCall![0].pos;
    w.stopRun();
    expect(update).toHaveBeenLastCalledWith({ pos, speedMs: 0, powerW: 0, cadenceRpm: 0, riding: false }, true);
  });

  it('se tait pendant une sortie à vélo, au pas comme à l’arrêt : la salle ne suit qu’un seul coureur', async () => {
    const { w, update, rideSession } = await setup();
    rideSession.active = true;
    await vi.advanceTimersByTimeAsync(2000);
    w.stopRun();
    expect(update).not.toHaveBeenCalled();
  });
});

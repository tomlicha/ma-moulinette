import { describe, expect, it, vi } from 'vitest';
import { AutoStart } from '../app/auto-start';
import type { GroupPlan } from '../app/group-session';
import type { RidePacing } from '../domain/group/group-pace';
import type { Workout } from '../domain/workout/model';
import { createGroupRideKit } from './group-ride-kit';
import type { Wiring } from './wiring';

const solo = { name: 'Solo', steps: [], warnings: [] } as unknown as Workout;
const group = { name: 'Groupe', steps: [], warnings: [] } as unknown as Workout;
const plan: GroupPlan = { id: 'g1', name: 'Séance de Léa', workout: group, courseId: 'col', ref: { ftpW: 250, massKg: 75 } };

describe('la bascule branchée sur la page', () => {
  it('déjà sur la Sortie sans rouler : la séance d’avant ne part pas toute seule à la fin de la séance du groupe', () => {
    const rideSession = { active: false, on: () => {}, start: () => void (rideSession.active = true), switchToGroup: () => {} };
    const workoutSession = {
      running: false,
      workout: solo as Workout | undefined,
      stop: () => void (workoutSession.running = false),
      select: (chosen: Workout | undefined) => ((workoutSession.workout = chosen), true),
      start: () => void (workoutSession.running = true),
    };
    const startWorkout = vi.fn();
    const autoStart = new AutoStart({
      rideSession,
      workoutSession,
      trainer: { connected: true },
      rideScreenOpen: () => true,
      workoutBlocked: () => false,
      startWorkout,
      startRide: vi.fn(),
      log: () => {},
    });
    const w = {
      group: { on: () => {}, elapsedS: () => 0 },
      trainerCtl: { connected: true },
      runActive: () => false,
      rideSession,
      workoutSession,
      autoStart,
      follow: { stop: () => {} },
      riderInputs: { rideMassKg: 75 },
      exporter: { carriedM: () => 0 },
      journey: { setGroupRouting: () => {} },
      recap: { withdraw: () => {} },
      // Déjà sur la Sortie, le routeur applique l'écran tout de suite, et la Sortie arme le départ automatique (screens.ts).
      router: { go: () => autoStart.arm() },
    } as unknown as Wiring;

    const out = createGroupRideKit(w, () => ({}) as RidePacing, () => {}).depart(plan);
    expect(out).toMatchObject({ ok: true, before: solo });

    // La séance du groupe finie, on remet celle d'avant (online-kit.ts) ; le cycliste pédale toujours.
    workoutSession.stop();
    workoutSession.select(solo);
    autoStart.onMeasurement({ powerW: 150 });
    expect(startWorkout).not.toHaveBeenCalled();
  });
});

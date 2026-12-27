import { describe, expect, it, vi } from 'vitest';
import { baladeWorkout } from '../domain/group/balade';
import type { RidePacing } from '../domain/group/group-pace';
import type { Workout } from '../domain/workout/model';
import { GroupDeparture, type GroupDepartureDeps } from './group-departure';
import { GroupSession, type GroupPlan, type GroupWorld } from './group-session';

const solo = { name: 'Solo', steps: [], warnings: [] } as unknown as Workout;
const group = { name: 'Groupe', steps: [], warnings: [] } as unknown as Workout;
const plan: GroupPlan = { id: 'g1', name: 'Séance de Léa', workout: group, courseId: 'col', ref: { ftpW: 250, massKg: 75 } };
const pacing = {} as RidePacing;

interface Over {
  trainerConnected?: boolean;
  runActive?: boolean;
  rideActive?: boolean;
  soloRunning?: boolean;
  carriedM?: number;
  massKg?: number;
}

/** Des faux qui notent leur nom dans `calls`, dans l'ordre où ils sont appelés. */
function setup(over: Over = {}) {
  const calls: string[] = [];
  const spy = (name: string) => vi.fn((..._args: unknown[]) => void calls.push(name));
  const workout = {
    running: over.soloRunning ?? false,
    workout: solo as Workout | undefined,
    stop: vi.fn((_why?: string) => {
      calls.push('workout.stop');
      workout.running = false;
    }),
    select: vi.fn((chosen: Workout | undefined) => {
      calls.push('select');
      workout.workout = chosen;
      return true;
    }),
    start: vi.fn((_clockS?: () => number) => {
      calls.push('workout.start');
      workout.running = true;
    }),
  };
  const ride = { active: over.rideActive ?? false, start: spy('ride.start'), switchToGroup: spy('switchToGroup'), joinCourse: spy('joinCourse') };
  const deps = {
    trainerConnected: () => over.trainerConnected ?? true,
    runActive: () => over.runActive ?? false,
    workout,
    ride,
    stopFollowing: spy('stopFollowing'),
    massKg: () => over.massKg ?? 75,
    carriedM: () => over.carriedM ?? 0,
    pace: vi.fn(() => pacing),
    elapsedS: () => 12,
    enterRide: spy('enterRide'),
  } satisfies GroupDepartureDeps;
  return { departure: new GroupDeparture(deps), deps, workout, ride, calls };
}

describe('GroupDeparture', () => {
  it('bascule une sortie libre', () => {
    const { departure, ride, workout, calls, deps } = setup({ rideActive: true });
    expect(departure.depart(plan)).toEqual({ ok: true, before: solo, over: false });
    expect(calls).toEqual(['stopFollowing', 'select', 'enterRide', 'switchToGroup', 'workout.start']);
    expect(ride.switchToGroup).toHaveBeenCalledWith('col', pacing);
    expect(ride.start).not.toHaveBeenCalled();
    expect(deps.pace).toHaveBeenCalledWith(plan);
    expect(workout.select).toHaveBeenCalledWith(group);
    // La séance suit l'horloge du groupe.
    const clockS = workout.start.mock.calls[0]![0] as () => number;
    expect(clockS()).toBe(12);
  });

  it("arrête d'abord une séance solo", () => {
    const { departure, workout, calls } = setup({ soloRunning: true, rideActive: true });
    let during: boolean | undefined;
    workout.stop.mockImplementation(() => {
      calls.push('workout.stop');
      during = departure.departing;
    });
    expect(departure.departing).toBe(false);
    expect(departure.depart(plan)).toEqual({ ok: true, before: solo, over: false });
    expect(workout.stop).toHaveBeenCalledWith('départ du groupe');
    expect(calls.indexOf('workout.stop')).toBeLessThan(calls.indexOf('select'));
    expect(during).toBe(true);
    expect(departure.departing).toBe(false);
  });

  it('arrivé après la fin de la séance : elle se termine dans le départ même, et c’est dit', () => {
    const { departure, workout } = setup();
    // La vraie séance, déjà finie à son horloge, se termine dans `start` : elle ne tourne pas après.
    workout.start.mockImplementation(() => {});
    expect(departure.depart(plan)).toEqual({ ok: true, before: solo, over: true });
  });

  it('part avec la distance déjà enregistrée', () => {
    const { departure, ride } = setup({ carriedM: 3200, massKg: 72 });
    departure.depart(plan);
    expect(ride.start).toHaveBeenCalledWith(72, 'col', undefined, pacing, 3200);
    expect(ride.switchToGroup).not.toHaveBeenCalled();
  });

  it('sans trainer : manqué, rien ne bouge', () => {
    const { departure, calls } = setup({ trainerConnected: false, rideActive: true });
    expect(departure.depart(plan)).toEqual({ ok: false, reason: 'missed' });
    expect(calls).toEqual([]);
  });

  it('course à pied en cours', () => {
    const { departure, calls } = setup({ runActive: true });
    expect(departure.depart(plan)).toEqual({ ok: false, reason: 'run' });
    expect(calls).toEqual([]);
  });

  it('course à pied sans home trainer : la raison dite est la course', () => {
    const { departure } = setup({ runActive: true, trainerConnected: false });
    expect(departure.depart(plan)).toEqual({ ok: false, reason: 'run' });
  });

  it('un départ qui échoue en route ne laisse pas `departing` levé', () => {
    const { departure, ride } = setup();
    ride.start.mockImplementation(() => {
      throw new Error('boum');
    });
    expect(() => departure.depart(plan)).toThrow('boum');
    expect(departure.departing).toBe(false);
  });
});

describe('une sortie ou une séance qui s’arrête, en groupe', () => {
  const NOW = 1_000_000;

  /** Un groupe rejoint, son horloge mesurée ; `t0` avant `NOW` : il est déjà parti. */
  function inGroup(t0: number) {
    const world = { who: vi.fn(), ping: vi.fn(), createGroup: vi.fn(), joinGroup: vi.fn(), leaveGroup: vi.fn(), routeGroup: vi.fn(), resumeGroup: vi.fn(), startGroupNow: vi.fn(), openEvent: vi.fn(), eventCancelled: vi.fn() } satisfies GroupWorld;
    const session = new GroupSession({ world, now: () => NOW, setTimer: () => 0, clearTimer: () => {} });
    session.handle({ type: 'groupState', group: { id: 'g1', name: 'Séance de Léa', workout: group, courseId: 'col', t0, members: [], ftpW: 250, massKg: 75, leader: 1, routes: [] } });
    session.handle({ type: 'time', c: NOW, s: NOW });
    return { session, world };
  }

  it('échauffement arrêté avant le départ : on garde son groupe', () => {
    const { session, world } = inGroup(NOW + 60_000);
    setup().departure.leaveIfOver(session);
    expect(session.pending).toBe(true);
    expect(world.leaveGroup).not.toHaveBeenCalled();
  });

  it('séance partie : on quitte le groupe', () => {
    const { session, world } = inGroup(NOW - 1000);
    expect(session.running).toBe(true);
    setup().departure.leaveIfOver(session);
    expect(session.group).toBeUndefined();
    expect(world.leaveGroup).toHaveBeenCalledTimes(1);
  });

  it('un arrêt provoqué par la bascule ne fait pas quitter', () => {
    const { session, world } = inGroup(NOW - 1000);
    const { departure, ride } = setup();
    ride.start.mockImplementation(() => {
      departure.leaveIfOver(session);
    });
    departure.depart(plan);
    expect(session.running).toBe(true);
    expect(world.leaveGroup).not.toHaveBeenCalled();
  });
});

describe('GroupDeparture : une balade', () => {
  const balade: GroupPlan = { ...plan, workout: baladeWorkout(3600) };

  it('ne choisit ni ne lance de séance, n’impose aucun rythme ; le suivi et la séance en cours s’arrêtent', () => {
    const { departure, ride, workout, calls, deps } = setup({ soloRunning: true, rideActive: true, massKg: 72 });
    expect(departure.departBalade(balade, 0)).toEqual({ ok: true });
    expect(calls).toEqual(['stopFollowing', 'workout.stop', 'enterRide', 'joinCourse']);
    expect(ride.joinCourse).toHaveBeenCalledWith('col', 72, 0);
    expect(deps.pace).not.toHaveBeenCalled();
    expect(workout.start).not.toHaveBeenCalled();
    expect(departure.departing).toBe(false);
  });

  it('sans sortie en cours : en démarre une, là où est le groupe', () => {
    const { departure, ride } = setup({ carriedM: 3200, massKg: 72 });
    departure.departBalade(balade, 850);
    expect(ride.start).toHaveBeenCalledWith(72, 'col', undefined, undefined, 3200, 850);
    expect(ride.joinCourse).not.toHaveBeenCalled();
  });

  it('sans trainer ou pendant une course : rien ne bouge', () => {
    expect(setup({ trainerConnected: false }).departure.departBalade(balade, 0)).toEqual({ ok: false, reason: 'missed' });
    expect(setup({ runActive: true }).departure.departBalade(balade, 0)).toEqual({ ok: false, reason: 'run' });
  });
});

import { afterEach, describe, expect, it, vi } from 'vitest';
import { AutoStart } from '../app/auto-start';
import { baladeWorkout } from '../domain/group/balade';
import type { GroupPlan } from '../app/group-session';
import type { RidePacing } from '../domain/group/group-pace';
import type { PackZone } from '../domain/group/effort-zone';
import type { Workout, WorkoutStep } from '../domain/workout/model';
import type { PackInfo } from '../render/riders/group-formation';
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

/** Une séance de groupe qui roule : FTP 200, palier à 100 %, et une salle qui retient la place qu'on lui dit. */
function ticking() {
  let nowMs = 0;
  vi.spyOn(performance, 'now').mockImplementation(() => nowMs);
  const self: { slot: number; name: string; zone?: PackZone } = { slot: 1, name: 'Léa' };
  const handlers: Record<string, (e: unknown) => void> = {};
  const w = {
    group: { on: () => {}, elapsedS: () => 0, running: true, formed: true, update: () => {}, members: () => [self] },
    world: { slot: 1, zoneGroup: vi.fn((zone: PackZone) => void (self.zone = zone)) },
    rideSession: { on: (name: string, fn: (e: unknown) => void) => void (handlers[name] = fn) },
    workoutSession: {
      workout: { name: 'x', steps: [], messages: [], warnings: [] } as Workout,
      state: { done: false, stepElapsedS: 100, step: { kind: 'steady', durationS: 600, target: { kind: 'ftp', from: 1, to: 1 } } } as { done: boolean; stepElapsedS: number; step: WorkoutStep } | undefined,
      runner: { ftpW: 200 },
    },
    ridersHere: () => [],
    journey: { pointAt: () => ({ x: 0, y: 0, z: 0, heading: 0, edgeId: 'e' }) },
    packInfo: () => ({ elapsedS: 0, selfRank: 0, selfSlot: 1, workout: { name: 'x', steps: [], messages: [], warnings: [] } as Workout, ftpW: 250 }) as PackInfo | undefined,
  };
  createGroupRideKit(w as unknown as Wiring, () => ({}) as RidePacing, () => {});
  const tick = (seconds: number, powerW: number) => {
    for (let i = 0; i < seconds; i++) {
      nowMs += 1000;
      handlers.tick!({ snapshot: { distanceM: 0 }, powerW });
    }
  };
  return { tick, w, self };
}

describe('ma place dans le peloton, annoncée au groupe', () => {
  afterEach(() => void vi.restoreAllMocks());

  it('quand elle change, redite si la salle l’a oubliée, retirée à la fin de la séance', () => {
    const { tick, w, self } = ticking();
    tick(20, 210);
    expect(w.world.zoneGroup.mock.calls).toEqual([['front']]);
    expect(w.packInfo()?.selfZone).toBe('front');
    self.zone = undefined; // recalage : la salle a oublié
    tick(2, 210);
    expect(w.world.zoneGroup.mock.calls).toEqual([['front'], ['front']]);
    w.workoutSession.state!.done = true;
    tick(2, 210);
    expect(w.world.zoneGroup.mock.calls.at(-1)).toEqual(['pack']);
  });

  it('en course à pied, on reste dedans', () => {
    const { tick, w } = ticking();
    w.workoutSession.workout = { ...w.workoutSession.workout, sport: 'run' };
    tick(20, 400);
    expect(w.world.zoneGroup).not.toHaveBeenCalled();
  });
});

describe('en balade, rien de la séance de groupe ne s’applique', () => {
  afterEach(() => void vi.restoreAllMocks());

  it('ni place selon l’effort, ni dérive', () => {
    const { tick, w } = ticking();
    w.group.formed = false;
    const members = vi.spyOn(w.group, 'members');
    tick(20, 400);
    expect(w.world.zoneGroup).not.toHaveBeenCalled();
    expect(members).not.toHaveBeenCalled();
  });

  it('ni recalage sur un rythme, ni choix de route', () => {
    const handlers: Record<string, (plan: GroupPlan) => void> = {};
    let routing: { decides: boolean; fixed?: boolean } | undefined;
    const rideSession = { active: false, on: () => {}, start: vi.fn(), repace: vi.fn() };
    const group_ = { on: (name: string, fn: (plan: GroupPlan) => void) => void (handlers[name] = fn), elapsedS: () => 0, running: true, formed: false, isLeader: true, group: { workout: baladeWorkout(3600) } };
    const w = {
      group: group_,
      trainerCtl: { connected: true },
      runActive: () => false,
      rideSession,
      workoutSession: { running: false, workout: undefined, stop: () => {} },
      autoStart: { disarm: () => {} },
      follow: { stop: () => {} },
      riderInputs: { rideMassKg: 75 },
      exporter: { carriedM: () => 0 },
      journey: { setGroupRouting: (r: typeof routing) => void (routing = r), refreshRouting: vi.fn() },
      recap: { withdraw: () => {} },
      router: { go: () => {} },
      followNotice: vi.fn(),
      log: () => {},
    };
    const departure = createGroupRideKit(w as unknown as Wiring, () => ({}) as RidePacing, () => {});
    departure.departBalade({ ...plan, workout: baladeWorkout(3600) }, 0);
    expect(routing?.decides).toBe(false);
    expect(routing?.fixed).toBe(true);
    handlers.resync!({ ...plan, workout: baladeWorkout(3600) });
    expect(rideSession.repace).not.toHaveBeenCalled();
    expect(w.followNotice).not.toHaveBeenCalled();
  });
});

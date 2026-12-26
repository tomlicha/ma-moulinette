import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GroupPlan } from '../app/group-session';
import { baladeWorkout } from '../domain/group/balade';
import type { ServerGroupMessage } from '../infra/net/group-protocol';
import { createBaladeKit, JOIN_WAIT_MS, SETTLE_MS } from './balade-kit';
import type { Wiring } from './wiring';

const plan: GroupPlan = { id: 'g1', name: 'Balade de Léa', workout: baladeWorkout(1800), courseId: 'col', ref: { ftpW: 250, massKg: 75 } };

function setup(out: { ok: true } | { ok: false; reason: 'missed' | 'run' } = { ok: true }, slots = [1, 2, 3]) {
  let elapsedS = 0;
  const handlers: Record<string, (...args: never[]) => void> = {};
  const on = (name: string, fn: (...args: never[]) => void) => void (handlers[name] = fn);
  const emit = (name: string, ...args: unknown[]) => (handlers[name] as ((...a: unknown[]) => void) | undefined)?.(...args);
  const groups = {
    group: { id: 'g1' } as { id: string } | undefined,
    elapsedS: () => elapsedS,
    members: () => slots.map((slot) => ({ slot })),
    leave: vi.fn((reason: string) => {
      groups.group = undefined;
      emit('group:left', reason, plan.name);
    }),
    on: (name: string, fn: (...args: never[]) => void) => on(`group:${name}`, fn),
  };
  const departure = { departBalade: vi.fn((_plan: GroupPlan, _atM: number) => out), departing: false };
  const w = {
    group: groups,
    world: { slot: 1, sayDistance: vi.fn(), onGroup: undefined as ((msg: ServerGroupMessage) => void) | undefined },
    rideSession: { on: (name: string, fn: (...args: never[]) => void) => on(`ride:${name}`, fn) },
    workoutSession: { running: false, on: (name: string, fn: (...args: never[]) => void) => on(`workout:${name}`, fn) },
    ridePanel: { setFollowEnabled: vi.fn() },
    crowd: { setGroupLine: vi.fn() },
    log: () => {},
    boost: undefined as (() => number) | undefined,
  };
  const clicks: (() => void)[] = [];
  const leaveButton = { hidden: true, addEventListener: (_type: 'click', fn: () => void) => void clicks.push(fn) };
  const kit = createBaladeKit(w as unknown as Wiring, departure, leaveButton);
  const hear = (slot: number, distanceM: number) => w.world.onGroup!({ type: 'groupDistance', slot, distanceM, pedalling: true });
  const tick = (distanceM: number, powerW = 200) => emit('ride:tick', { snapshot: { distanceM }, powerW });
  return { kit, w, groups, departure, hear, tick, emit, leaveButton, click: () => clicks.forEach((c) => c()), elapse: (s: number) => (elapsedS = s) };
}

describe('la balade branchée sur la page', () => {
  beforeEach(() => vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance', 'Date'] }));
  afterEach(() => vi.useRealTimers());

  it('à l’heure : part de la ligne, coupe le suivi ; derrière, l’aide arrive dans la simulation et à l’écran', () => {
    const { kit, w, departure, hear, tick } = setup();
    kit.start(plan);
    expect(departure.departBalade).toHaveBeenCalledWith(plan, 0);
    expect(w.ridePanel.setFollowEnabled).toHaveBeenLastCalledWith(false);
    expect(w.crowd.setGroupLine).toHaveBeenLastCalledWith('Balade · 3');
    expect(w.boost!()).toBe(1);
    hear(2, 600);
    hear(3, 600);
    tick(500);
    expect(w.boost!()).toBe(1.5);
    expect(w.world.sayDistance).toHaveBeenCalledWith(500, true);
    expect(w.crowd.setGroupLine).toHaveBeenLastCalledWith('Balade · 3 · −100 m · Aide +50 %');
  });

  it('au bout de la durée choisie, le groupe se défait et l’aide tombe', () => {
    const { kit, w, groups, hear, tick, elapse } = setup();
    kit.start(plan);
    hear(2, 600);
    hear(3, 600);
    tick(500);
    elapse(1800);
    tick(600);
    expect(groups.leave).toHaveBeenCalledWith('ended');
    expect(w.boost).toBeUndefined();
    expect(w.ridePanel.setFollowEnabled).toHaveBeenLastCalledWith(true);
  });

  it('en retard : on attend d’avoir entendu tout le monde, l’échappé qui parle le premier ne nous emporte pas', () => {
    const { kit, departure, hear, elapse } = setup({ ok: true }, [1, 2, 3, 4]);
    elapse(120);
    kit.start(plan);
    hear(3, 6000);
    vi.advanceTimersByTime(300);
    expect(departure.departBalade).not.toHaveBeenCalled();
    hear(2, 4000);
    hear(4, 4010);
    vi.advanceTimersByTime(300);
    expect(departure.departBalade).toHaveBeenCalledExactlyOnceWith(plan, 4010);
  });

  it('en retard, un membre muet : on part avec ceux entendus, une seconde et demie après le premier', () => {
    const { kit, departure, hear, elapse } = setup();
    elapse(120);
    kit.start(plan);
    hear(2, 800);
    vi.advanceTimersByTime(SETTLE_MS - 100);
    expect(departure.departBalade).not.toHaveBeenCalled();
    vi.advanceTimersByTime(600);
    expect(departure.departBalade).toHaveBeenCalledExactlyOnceWith(plan, 800);
  });

  it('en balade, un bouton la quitte sur l’écran de la sortie ; il disparaît ensuite', () => {
    const { kit, groups, leaveButton, click } = setup();
    expect(leaveButton.hidden).toBe(true);
    kit.start(plan);
    expect(leaveButton.hidden).toBe(false);
    click();
    expect(groups.leave).toHaveBeenCalledWith('manual');
    expect(leaveButton.hidden).toBe(true);
  });

  it('en retard sans rien recevoir : on part de zéro au bout de 3 s', () => {
    const { kit, departure, elapse } = setup();
    elapse(120);
    kit.start(plan);
    vi.advanceTimersByTime(JOIN_WAIT_MS - 300);
    expect(departure.departBalade).not.toHaveBeenCalled();
    vi.advanceTimersByTime(600);
    expect(departure.departBalade).toHaveBeenCalledExactlyOnceWith(plan, 0);
  });

  it('quitté pendant l’attente : on ne part pas', () => {
    const { kit, groups, departure, elapse } = setup();
    elapse(120);
    kit.start(plan);
    groups.leave('manual');
    vi.advanceTimersByTime(JOIN_WAIT_MS * 2);
    expect(departure.departBalade).not.toHaveBeenCalled();
  });

  it('départ manqué : on quitte, avec la raison', () => {
    const { kit, w, groups } = setup({ ok: false, reason: 'missed' });
    kit.start(plan);
    expect(groups.leave).toHaveBeenCalledWith('missed');
    expect(w.boost).toBeUndefined();
  });

  it('lancer une séance fait quitter la balade', () => {
    const { kit, groups, emit } = setup();
    emit('workout:started', 'avant');
    expect(groups.leave).not.toHaveBeenCalled(); // pas encore en balade
    kit.start(plan);
    emit('workout:started', 'Sweet spot');
    expect(groups.leave).toHaveBeenCalledWith('manual');
  });

  it('passé dans un autre groupe sans un au revoir : la balade s’efface', () => {
    const { kit, w, groups, tick } = setup();
    kit.start(plan);
    groups.group = { id: 'g2' };
    tick(100);
    expect(w.boost).toBeUndefined();
    expect(w.world.sayDistance).not.toHaveBeenCalled();
  });
});

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SavedWorkout } from '../domain/workout/library';
import { createTodayKit } from './today-kit';
import type { Wiring } from './wiring';

const planned: SavedWorkout = { id: 'w1', name: 'Seuil', blocks: [], source: { provider: 'nolio', externalId: 'w1', scheduledAt: '2026-12-24' }, updatedAt: 0 };

let back: () => void;
const home = { hidden: false };

beforeEach(() => {
  vi.useFakeTimers({ now: new Date(2026, 11, 24, 12) });
  home.hidden = false;
  vi.stubGlobal('document', { querySelector: () => home });
  vi.stubGlobal(
    'MutationObserver',
    class {
      constructor(cb: () => void) {
        back = cb;
      }
      observe(): void {}
    },
  );
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** L'application au repos, sur l'accueil, une séance prévue aujourd'hui. */
function setup() {
  const stored = new Map<string, string>();
  const state = { choice: '', ride: false, run: false, workout: false, group: false, departure: 'idle', screen: 'accueil' };
  const chooseWorkout = vi.fn((value: string) => void (state.choice = value));
  const refreshWorkoutChoices = vi.fn();
  const w = {
    prefs: { getItem: (k: string) => stored.get(k) ?? null, setItem: (k: string, v: string) => void stored.set(k, v), removeItem: (k: string) => void stored.delete(k) },
    devicesView: { sport: 'ride' },
    library: { list: () => [planned] },
    catalog: { resolve: () => ({}) },
    homeWorkouts: { get choice() { return state.choice; } },
    rideSession: { get active() { return state.ride; } },
    runActive: () => state.run,
    workoutSession: { get running() { return state.workout; } },
    group: { get group() { return state.group ? {} : undefined; } },
    departure: { get phase() { return state.departure; } },
    router: { current: () => state.screen },
    chooseWorkout,
    refreshWorkoutChoices,
  } as unknown as Wiring;
  return { w, state, chooseWorkout, refreshWorkoutChoices };
}

describe('la séance du jour branchée sur l’application', () => {
  it('au repos, choisit la séance prévue aujourd’hui et le dit', () => {
    const t = setup();
    const kit = createTodayKit(t.w, undefined);
    kit.apply();
    expect(t.chooseWorkout).toHaveBeenCalledWith('lib:w1');
    expect(kit.lead()).toBe('Prévu aujourd’hui : ');
  });

  it.each([
    ['une sortie', { ride: true }],
    ['une course', { run: true }],
    ['une séance', { workout: true }],
    ['un groupe', { group: true }],
    ['un départ', { departure: 'walking' }],
    ['l’écran Sortie', { screen: 'sortie' }],
  ])('ne change rien pendant %s', (_, busy) => {
    const t = setup();
    Object.assign(t.state, busy);
    createTodayKit(t.w, undefined).apply();
    expect(t.chooseWorkout).not.toHaveBeenCalled();
  });

  it.each(['', 'sample:sweet-spot'])('garde le choix « %s » fait avant l’arrivée du module', (early) => {
    const t = setup();
    t.state.choice = early;
    const kit = createTodayKit(t.w, early);
    kit.apply();
    expect(t.chooseWorkout).not.toHaveBeenCalled();
    expect(kit.lead()).toBe('avec ');
  });

  it('de retour à l’accueil, relit le choix ; pas en pleine séance, ni quand l’accueil se cache', () => {
    const t = setup();
    createTodayKit(t.w, undefined);
    back();
    expect(t.refreshWorkoutChoices).toHaveBeenCalledTimes(1);
    t.state.workout = true;
    back();
    t.state.workout = false;
    home.hidden = true;
    back();
    expect(t.refreshWorkoutChoices).toHaveBeenCalledTimes(1);
  });
});

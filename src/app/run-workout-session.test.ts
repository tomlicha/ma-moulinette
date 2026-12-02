import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { blocksToWorkout, syncRunDurations } from '../domain/workout/blocks';
import { WorkoutLibrary } from '../domain/workout/library';
import type { KeyValueStore } from '../shared/util/key-value-store';
import { EditorSession } from './editor-session';
import { WorkoutCatalog } from './workout-catalog';
import { AUTO_PAUSE_MS, WorkoutSession } from './workout-session';

const PACE = 300;

/** Un stockage en mémoire, à la place de celui du navigateur. */
function memory(): KeyValueStore {
  const data = new Map<string, string>();
  return { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v), removeItem: (k) => void data.delete(k) };
}
const runWorkout = () =>
  blocksToWorkout(
    'Course',
    undefined,
    syncRunDurations(
      [
        { type: 'steady', durationS: 60, power: 0.8 },
        { type: 'steady', durationS: 0, power: 1, distanceM: 500 },
      ],
      PACE,
    ),
    'run',
  );

function setup() {
  let now = 0;
  const trainer = { connected: false, ergActive: false, setErgActive: vi.fn(), setTargetPower: vi.fn(async () => {}), releaseErg: vi.fn() };
  let run: { distanceM: number } | undefined = { distanceM: 0 };
  const session = new WorkoutSession({
    trainer,
    ftpW: () => 250,
    rideActive: () => false,
    manualGradePct: () => 0,
    log: vi.fn(),
    clock: () => now,
    run: () => run,
    thresholdPace: () => PACE,
  });
  const ended: unknown[] = [];
  session.on('ended', (e) => ended.push(e));
  return {
    session,
    trainer,
    ended,
    /** `s` secondes de course à `kmh`, pas à pas de 250 ms. */
    runFor(s: number, kmh: number) {
      for (let t = 0; t < s * 4; t++) {
        now += 250;
        if (run) run.distanceM += (kmh / 3.6) * 0.25;
        session.onRunMeasurement(kmh);
        session.tick();
      }
    },
    stopRun: () => (run = undefined),
  };
}

describe('WorkoutSession, séance de course', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('attend la première foulée, suit le temps puis la distance, sans jamais toucher au trainer', () => {
    const { session, trainer, runFor, ended } = setup();
    session.select(runWorkout());
    expect(session.isRun).toBe(true);
    session.start(undefined, true);
    runFor(5, 0); // bande arrêtée : rien ne compte
    expect(session.state?.elapsedS).toBe(0);
    runFor(61, 9.6);
    expect(session.state?.stepIndex).toBe(1);
    runFor(30, 12); // 100 m de plus à 3,33 m/s
    expect(session.state?.stepRemainingM).toBeLessThan(410);
    expect(session.state?.stepRemainingM).toBeGreaterThan(390);
    runFor(130, 12);
    expect(ended).toHaveLength(1);
    expect(trainer.setTargetPower).not.toHaveBeenCalled();
    expect(trainer.releaseErg).not.toHaveBeenCalled();
  });

  it('se met en pause quand la bande s’arrête, et repart avec elle', () => {
    const { session, runFor } = setup();
    session.select(runWorkout());
    session.start(undefined, true);
    runFor(2, 10);
    runFor(AUTO_PAUSE_MS / 1000 + 1, 0);
    expect(session.autoPaused).toBe(true);
    runFor(1, 10);
    expect(session.autoPaused).toBe(false);
  });

  it('s’arrête quand la course s’arrête (rien ne la fait plus avancer)', () => {
    const { session, runFor, stopRun } = setup();
    session.select(runWorkout());
    session.start(undefined, true);
    runFor(10, 10);
    const at = session.state!.elapsedS;
    stopRun();
    runFor(10, 10);
    expect(session.state!.elapsedS).toBe(at);
  });
});

describe('séances de course dans la bibliothèque et l’éditeur', () => {
  it('le catalogue ne propose que les séances du sport du garage', () => {
    const library = new WorkoutLibrary(memory(), () => 'id1');
    library.save({ name: 'Course', blocks: [{ type: 'steady', durationS: 60, power: 1 }], sport: 'run' });
    const catalog = new WorkoutCatalog({ library, log: vi.fn() });
    const run = catalog.choices('run');
    expect(run.mine.map((c) => c.label)).toEqual(['Course']);
    expect(run.samples.every((c) => c.value.startsWith('sample:course-'))).toBe(true);
    expect(catalog.choices('ride').mine).toEqual([]);
    expect(catalog.resolve('lib:id1')?.sport).toBe('run');
  });

  it('l’éditeur garde le sport, recalcule les durées à la distance et enregistre la séance de course', () => {
    const library = new WorkoutLibrary(memory(), () => 'w1');
    const session = new EditorSession({ library, ftp: () => 250, thresholdPace: () => PACE, sport: () => 'run', log: vi.fn(), confirmDiscard: () => true });
    session.open({ name: 'Seuil', description: '', blocks: [{ type: 'steady', durationS: 1, power: 1, distanceM: 2000 }], sport: 'run' }, true);
    expect(session.draft!.blocks[0]).toMatchObject({ durationS: 600 });
    expect(session.scale().sport).toBe('run');
    session.updateSelected((b) => ({ ...b, power: 1.2 } as typeof b));
    expect(session.draft!.blocks[0]).toMatchObject({ durationS: 500 });
    const r = session.save();
    expect(r?.kind).toBe('saved');
    expect(library.get('w1')?.sport).toBe('run');
  });

  it('sans rien d’ouvert, propose un modèle du sport du garage', () => {
    const library = new WorkoutLibrary(memory());
    const session = new EditorSession({ library, ftp: () => 250, sport: () => 'run', log: vi.fn(), confirmDiscard: () => true });
    session.openFallback(false);
    expect(session.draft?.sport).toBe('run');
    expect(session.draft?.sampleId).toMatch(/^course-/);
  });
});

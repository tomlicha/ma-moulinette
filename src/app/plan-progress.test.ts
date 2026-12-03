import { describe, expect, it, vi } from 'vitest';
import { WorkoutLibrary } from '../domain/workout/library';
import { PlanProgressTracker } from './plan-progress';

const TODAY = '2026-12-03';

function setup() {
  const data = new Map<string, string>();
  let n = 0;
  const library = new WorkoutLibrary({ getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v), removeItem: (k) => void data.delete(k) }, () => `w${++n}`);
  const planned = library.save({ name: 'Seuil', blocks: [], source: { provider: 'intervals', externalId: '11', scheduledAt: TODAY } });
  const mine = library.save({ name: 'À moi', blocks: [] });
  const changed = vi.fn();
  const tracker = new PlanProgressTracker({ library, today: () => TODAY, log: () => {}, changed });
  return { library, planned, mine, tracker, changed };
}

describe('PlanProgressTracker', () => {
  it('archive une séance planifiée menée au bout, et permet d’annuler', () => {
    const { library, planned, tracker, changed } = setup();
    tracker.track(planned.id);
    tracker.finish(true);
    expect(library.get(planned.id)?.progress).toEqual({ doneOn: TODAY });
    expect(tracker.state.kind).toBe('archived');
    expect(changed).toHaveBeenLastCalledWith(planned.id, true);
    tracker.toggle();
    expect(library.get(planned.id)?.progress).toEqual({ restoredOn: TODAY });
    expect(tracker.state.kind).toBe('offer');
  });

  it('garde à faire une séance interrompue, avec le temps atteint', () => {
    const { library, planned, tracker } = setup();
    tracker.track(planned.id);
    tracker.progress(1860.4);
    tracker.finish(false);
    expect(library.get(planned.id)?.progress).toEqual({ stoppedAtS: 1860 });
    tracker.toggle();
    expect(library.get(planned.id)?.progress).toEqual({ doneOn: TODAY });
  });

  it('ignore un arrêt dans la première minute et les séances sans date', () => {
    const { library, planned, mine, tracker, changed } = setup();
    tracker.track(planned.id);
    tracker.progress(30);
    tracker.finish(false);
    tracker.track(mine.id);
    tracker.finish(true);
    expect(library.get(planned.id)?.progress).toBeUndefined();
    expect(library.get(mine.id)?.progress).toBeUndefined();
    expect(changed).not.toHaveBeenCalled();
  });
});

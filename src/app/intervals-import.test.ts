import { describe, expect, it } from 'vitest';
import { importIntervalsWorkouts } from './intervals-import';
import type { SavedWorkout } from '../domain/workout/library';

const memoryLibrary = () => {
  const items: SavedWorkout[] = [];
  return {
    items,
    list: () => items,
    save: (w: Omit<SavedWorkout, 'updatedAt'> & { updatedAt?: number }) => { const i = items.findIndex((x) => x.id === w.id); const full = { ...w, updatedAt: 1 } as SavedWorkout; if (i >= 0) items[i] = full; else items.push(full); return full; },
    remove: (id: string) => { const i = items.findIndex((x) => x.id === id); if (i >= 0) items.splice(i, 1); },
  };
};
const imported = (key: string, name = 'Seuil') => ({
  workout: { name, steps: [{ kind: 'steady' as const, durationS: 600, target: { kind: 'ftp' as const, from: 0.95, to: 0.95 } }], messages: [], warnings: [] },
  source: { provider: 'intervals' as const, workoutKey: key, scheduledAt: '2026-11-26' },
});

describe('import des séances intervals.icu', () => {
  it('crée la séance, puis la reconnaît sans doublon et la met à jour si elle change', () => {
    const library = memoryLibrary();
    expect(importIntervalsWorkouts({ library, workouts: [imported('11')], ftpW: 250 })).toMatchObject({ created: 1, updated: 0, unchanged: 0 });
    expect(library.items[0]).toMatchObject({ source: { provider: 'intervals', externalId: '11', scheduledAt: '2026-11-26' } });
    expect(library.items[0]!.id).toMatch(/^icu-/);
    expect(importIntervalsWorkouts({ library, workouts: [imported('11')], ftpW: 250 })).toMatchObject({ created: 0, unchanged: 1 });
    expect(importIntervalsWorkouts({ library, workouts: [imported('11', 'Seuil bis')], ftpW: 250 })).toMatchObject({ updated: 1 });
    expect(library.items).toHaveLength(1);
  });

  it('ignore une séance sans identifiant', () => {
    const library = memoryLibrary();
    const item = imported('x');
    delete (item.source as { workoutKey?: string }).workoutKey;
    expect(importIntervalsWorkouts({ library, workouts: [item], ftpW: 250 }).skipped).toBe(1);
  });
});

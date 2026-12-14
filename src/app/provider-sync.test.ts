import { describe, expect, it } from 'vitest';
import { synchronizeProvider } from './provider-sync';

describe('synchronizeProvider', () => {
  it('attend un import chargé à la demande avant de rendre le bilan', async () => {
    const result = await synchronizeProvider({
      fetchWorkouts: async () => ({ workouts: [1, 2], errors: ['une erreur'] }),
      importWorkouts: async (workouts) => ({ created: workouts.length, updated: 0, unchanged: 0, skipped: 0 }),
      now: new Date(2026, 11, 13),
    });
    expect(result).toEqual({ created: 2, updated: 0, unchanged: 0, skipped: 0, errors: ['une erreur'], startDate: '2026-12-13', endDate: '2026-12-26' });
  });
});

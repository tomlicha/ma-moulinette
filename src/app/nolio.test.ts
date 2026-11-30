import { describe, expect, it, vi } from 'vitest';
import { WorkoutLibrary } from '../domain/workout/library';
import type { Workout } from '../domain/workout/model';
import { importNolioWorkouts } from './nolio-import';
import { NolioSender } from './nolio-send';
import { purgeProviderWorkouts } from './provider-purge';

const workout: Workout = { name: 'Seuil', steps: [{ kind: 'steady', durationS: 600, target: { kind: 'ftp', from: 0.95, to: 0.95 } }], messages: [], warnings: [] };
const library = () => {
  const data = new Map<string, string>();
  return new WorkoutLibrary({ getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v), removeItem: (k) => void data.delete(k) });
};

describe('Nolio côté application', () => {
  it('importe sans doublon, puis retire les seules séances de Nolio quand l’accès est coupé', () => {
    const lib = library();
    lib.save({ name: 'À moi', blocks: [] });
    const workouts = [{ workout, source: { provider: 'nolio' as const, workoutKey: 'ptrn_1', scheduledAt: '2026-11-30' } }];
    expect(importNolioWorkouts({ library: lib, workouts, ftpW: 250 })).toMatchObject({ created: 1 });
    expect(importNolioWorkouts({ library: lib, workouts, ftpW: 250 })).toMatchObject({ created: 0, unchanged: 1 });
    expect(purgeProviderWorkouts(lib, 'nolio')).toBe(1);
    expect(lib.list().map((w) => w.name)).toEqual(['À moi']);
  });

  it('envoie la séance sans ses messages, et annonce ce qui change', async () => {
    const port = { status: vi.fn(), send: vi.fn(async (_input: { workout: Workout; date: string }) => ({ date: '2026-12-01' })) };
    const sender = new NolioSender({ port, log: vi.fn() });
    expect(sender.preview(workout)).toEqual({ ok: true, notes: ['Les pourcentages de FTP suivent la FTP réglée dans Nolio.'] });
    await sender.send({ ...workout, messages: [{ atS: 0, text: 'Go', durationS: 5 }] }, '2026-12-01');
    expect(port.send.mock.calls[0]![0].workout.messages).toEqual([]);
    expect(sender.preview({ ...workout, steps: [] })).toMatchObject({ ok: false });
  });
});

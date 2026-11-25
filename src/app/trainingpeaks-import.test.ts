import { describe, expect, it, vi } from 'vitest';
import type { Workout } from '../domain/workout/model';
import type { SavedWorkout } from '../domain/workout/library';
import { importTrainingPeaksWorkouts } from './trainingpeaks-import';
import { importFinalSurgeWorkouts } from './final-surge-import';

const workout = (name = 'Seuil'): Workout => ({
  name, warnings: [], messages: [],
  steps: [{ kind: 'steady', durationS: 600, target: { kind: 'ftp', from: 0.95, to: 0.95 } }],
} as Workout);
const item = (name = 'Seuil', key = '11') => ({ workout: workout(name), source: { provider: 'trainingpeaks' as const, workoutKey: key, scheduledAt: '2026-11-26' } });
function setup(initial: SavedWorkout[] = []) {
  const records = [...initial];
  const save = vi.fn((w: Omit<SavedWorkout, 'id' | 'updatedAt'> & { id?: string }) => {
    const saved: SavedWorkout = { ...w, id: w.id ?? `id-${records.length + 1}`, updatedAt: Date.now() };
    const i = records.findIndex((x) => x.id === saved.id);
    if (i >= 0) records[i] = saved; else records.unshift(saved);
    return saved;
  });
  const remove = vi.fn((id: string) => { const i = records.findIndex((x) => x.id === id); if (i >= 0) records.splice(i, 1); });
  return { records, library: { list: () => [...records], save, remove } };
}

describe('importTrainingPeaksWorkouts', () => {
  it('crée la séance avec un identifiant stable préfixé tp- et sa provenance', () => {
    const s = setup();
    expect(importTrainingPeaksWorkouts({ library: s.library, workouts: [item()], ftpW: 250 })).toMatchObject({ created: 1, updated: 0 });
    expect(s.records[0]!.id).toMatch(/^tp-[a-f0-9]{32}$/);
    expect(s.records[0]!.source).toEqual({ provider: 'trainingpeaks', externalId: '11', scheduledAt: '2026-11-26' });
  });

  it('une deuxième synchronisation ne change rien', () => {
    const s = setup();
    importTrainingPeaksWorkouts({ library: s.library, workouts: [item()], ftpW: 250 });
    expect(importTrainingPeaksWorkouts({ library: s.library, workouts: [item()], ftpW: 250 })).toMatchObject({ created: 0, updated: 0, unchanged: 1 });
  });

  it('met à jour une séance renommée sans la dupliquer', () => {
    const s = setup();
    importTrainingPeaksWorkouts({ library: s.library, workouts: [item()], ftpW: 250 });
    expect(importTrainingPeaksWorkouts({ library: s.library, workouts: [item('Seuil 2x20')], ftpW: 250 })).toMatchObject({ updated: 1 });
    expect(s.records).toHaveLength(1);
  });

  it('ne confond pas deux fournisseurs qui auraient le même identifiant externe', () => {
    const s = setup();
    importTrainingPeaksWorkouts({ library: s.library, workouts: [item('Seuil', '11')], ftpW: 250 });
    importFinalSurgeWorkouts({ library: s.library, workouts: [{ workout: workout('Autre'), source: { provider: 'final-surge', workoutKey: '11' } }], ftpW: 250 });
    expect(s.records).toHaveLength(2);
    expect(s.records.map((r) => r.source?.provider).sort()).toEqual(['final-surge', 'trainingpeaks']);
  });

  it('ignore une séance sans identifiant', () => {
    const s = setup();
    const noKey = { workout: workout(), source: { provider: 'trainingpeaks' as const } };
    expect(importTrainingPeaksWorkouts({ library: s.library, workouts: [noKey], ftpW: 250 })).toMatchObject({ skipped: 1 });
  });

  it('nomme TrainingPeaks, et non Final Surge, dans les avertissements', () => {
    const s = setup();
    const w = workout();
    w.steps = [{ kind: 'on', durationS: 60, target: { kind: 'ftp', from: 1, to: 1 } }] as Workout['steps'];
    importTrainingPeaksWorkouts({ library: s.library, workouts: [{ ...item(), workout: w }], ftpW: 250 });
    expect(s.records[0]!.description).toContain('TrainingPeaks');
    expect(s.records[0]!.description).not.toContain('Final Surge');
  });
});

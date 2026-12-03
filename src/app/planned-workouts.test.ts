import { describe, expect, it } from 'vitest';
import { WorkoutLibrary } from '../domain/workout/library';
import { checkItem } from '../infra/sync/protocol';
import { workoutBody } from '../domain/workout/library';
import { EditorSession } from './editor-session';
import { importProviderWorkouts, type ImportedWorkout } from './provider-import';
import { WorkoutCatalog } from './workout-catalog';

const TODAY = '2026-12-03';

function library() {
  const data = new Map<string, string>();
  let n = 0;
  return new WorkoutLibrary({ getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v), removeItem: (k) => void data.delete(k) }, () => `w${++n}`);
}

const imported = (scheduledAt: string): ImportedWorkout => ({
  workout: { name: 'Seuil', steps: [{ kind: 'steady', durationS: 600, target: { kind: 'ftp', from: 0.9, to: 0.9 } }], messages: [], warnings: [] },
  source: { provider: 'intervals', workoutKey: '11', scheduledAt },
});
const sync = (lib: WorkoutLibrary, day: string) =>
  importProviderWorkouts({ profile: { provider: 'intervals', idPrefix: 'icu', label: 'intervals.icu' }, library: lib, workouts: [imported(day)], ftpW: 200 });

const session = (lib: WorkoutLibrary) => new EditorSession({ library: lib, ftp: () => 200, today: () => TODAY, log: () => {}, confirmDiscard: () => true });

describe('séances planifiées : ce qui les relie à la bibliothèque', () => {
  it('la resynchronisation garde une séance faite dans l’archive, sauf si la plateforme la déplace', () => {
    const lib = library();
    sync(lib, TODAY);
    const id = lib.list()[0]!.id;
    lib.setProgress(id, { doneOn: TODAY });
    sync(lib, TODAY);
    expect(lib.get(id)?.progress).toEqual({ doneOn: TODAY });
    sync(lib, '2026-12-06');
    expect(lib.get(id)?.progress).toBeUndefined();
  });

  it('enregistrer une séance importée garde sa plateforme et sa date', () => {
    const lib = library();
    sync(lib, TODAY);
    const id = lib.list()[0]!.id;
    const s = session(lib);
    s.openKey(`lib:${id}`);
    s.draft!.name = 'Seuil retouché';
    s.save();
    expect(lib.get(id)?.source?.scheduledAt).toBe(TODAY);
  });

  it('une séance archivée s’ouvre en lecture seule, puis se remet à faire', () => {
    const lib = library();
    sync(lib, '2026-11-01');
    const id = lib.list()[0]!.id;
    const s = session(lib);
    s.openKey(`lib:${id}`);
    expect(s.draft).toMatchObject({ readOnly: true, archived: true });
    expect(s.restore()).toBe(true);
    expect(s.draft?.readOnly).toBeUndefined();
    expect(lib.get(id)?.progress).toEqual({ restoredOn: TODAY });
  });

  it('l’accueil ne propose pas l’archive, sauf la séance choisie pour la refaire', () => {
    const lib = library();
    sync(lib, '2026-11-01');
    const id = lib.list()[0]!.id;
    const catalog = new WorkoutCatalog({ library: lib, today: () => TODAY, log: () => {} });
    expect(catalog.choices('ride').mine).toEqual([]);
    expect(catalog.choices('ride', `lib:${id}`).mine.map((c) => c.value)).toEqual([`lib:${id}`]);
  });

  it('le suivi voyage avec la séance synchronisée', () => {
    const lib = library();
    sync(lib, TODAY);
    const w = lib.list()[0]!;
    const item = { kind: 'workout', id: w.id, updatedAt: 1, body: workoutBody({ ...w, progress: { doneOn: TODAY, stoppedAtS: 90 } }) };
    expect(checkItem(item)).toBeDefined();
    expect(checkItem({ ...item, body: { ...item.body, progress: { doneOn: 'hier' } } })).toBeUndefined();
  });
});

import { afterEach, describe, expect, it, vi } from 'vitest';
import { connectTrainingPeaks, disconnectTrainingPeaks, importTrainingPeaksWorkouts, trainingPeaksStatus } from '../infra/net/trainingpeaks';
import { synchronizeProvider } from '../app/provider-sync';
import { importTrainingPeaksWorkouts as saveTrainingPeaksWorkouts } from '../app/trainingpeaks-import';
import type { SavedWorkout } from '../domain/workout/library';
import { trainingPeaksHandler } from '../server/testing/trainingpeaks-fakes';

/**
 * Contrat page ↔ serveur : le vrai client du navigateur (infra/net/trainingpeaks.ts) parle au vrai gestionnaire du Worker
 * (server/trainingpeaks.ts), seul TrainingPeaks est simulé. Un champ renommé d'un côté seulement (« email » devenu
 * « username »), un en-tête oublié ou une forme de réponse changée casse ce test ; aucun test d'un seul côté ne le voit.
 */
function plug(options: Parameters<typeof trainingPeaksHandler>[0] = {}) {
  const app = trainingPeaksHandler(options);
  vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
    const response = await app.handler(new Request(new URL(String(input), 'https://moulinette.test'), init));
    return response ?? new Response('not found', { status: 404 });
  });
  return app;
}

afterEach(() => vi.unstubAllGlobals());

const WINDOW = ['2026-11-24', '2026-12-07'] as const;

describe('contrat du client TrainingPeaks avec le Worker', () => {
  it('connecte, annonce l’état, puis déconnecte', async () => {
    const app = plug();
    expect(await trainingPeaksStatus()).toEqual({ connected: false });
    expect(await connectTrainingPeaks('athlete42', 'very-secret-password')).toEqual({ connected: true });
    expect(await trainingPeaksStatus()).toEqual({ connected: true });
    expect(app.stored).toBeTruthy();
    expect(await disconnectTrainingPeaks()).toEqual({ connected: false });
    expect(await trainingPeaksStatus()).toEqual({ connected: false });
    expect(app.stored).toBeUndefined();
  });

  it('remonte le message de TrainingPeaks quand la connexion est refusée', async () => {
    const app = plug({ loginOk: false });
    await expect(connectTrainingPeaks('athlete42', 'mauvais')).rejects.toThrow('identifiant ou mot de passe incorrect');
    expect(app.stored).toBeUndefined();
  });

  it('refuse sans compte Ma Moulinette', async () => {
    plug({ signedIn: false });
    await expect(trainingPeaksStatus()).rejects.toThrow('compte Ma Moulinette');
    await expect(connectTrainingPeaks('athlete42', 'x')).rejects.toThrow('compte Ma Moulinette');
  });

  it('lit les séances sous la forme que l’import attend', async () => {
    plug();
    await connectTrainingPeaks('athlete42', 'secret');
    const { workouts, errors } = await importTrainingPeaksWorkouts(...WINDOW);
    expect(workouts).toHaveLength(1);
    expect(workouts[0]).toMatchObject({
      workout: { name: 'Seuil', steps: [{ kind: 'steady', durationS: 600, target: { kind: 'ftp', from: 0.95, to: 0.95 } }] },
      source: { provider: 'trainingpeaks', workoutKey: '11', scheduledAt: '2026-11-26' },
    });
    expect(errors).toEqual(['Une séance sans identifiant a été ignorée.']);
  });

  it('refuse de lire les séances tant que le compte n’est pas connecté', async () => {
    plug();
    await expect(importTrainingPeaksWorkouts(...WINDOW)).rejects.toThrow('TrainingPeaks n’est pas connecté');
  });

  it('chaîne complète : la synchronisation crée la séance, puis ne change plus rien', async () => {
    plug();
    await connectTrainingPeaks('athlete42', 'secret');
    const records: SavedWorkout[] = [];
    const library = {
      list: () => [...records],
      save: (w: Omit<SavedWorkout, 'id' | 'updatedAt'> & { id?: string }) => {
        const saved: SavedWorkout = { ...w, id: w.id ?? `local-${records.length}`, updatedAt: 1 };
        const i = records.findIndex((r) => r.id === saved.id);
        if (i >= 0) records[i] = saved; else records.push(saved);
        return saved;
      },
      remove: (id: string) => { const i = records.findIndex((r) => r.id === id); if (i >= 0) records.splice(i, 1); },
    };
    const sync = () => synchronizeProvider({
      fetchWorkouts: importTrainingPeaksWorkouts,
      importWorkouts: (workouts) => saveTrainingPeaksWorkouts({ library, workouts, ftpW: 250 }),
    });
    expect(await sync()).toMatchObject({ created: 1, updated: 0, unchanged: 0, errors: ['Une séance sans identifiant a été ignorée.'] });
    expect(records).toHaveLength(1);
    expect(records[0]).toMatchObject({ name: 'Seuil', source: { provider: 'trainingpeaks', externalId: '11' } });
    expect(await sync()).toMatchObject({ created: 0, updated: 0, unchanged: 1 });
    expect(records).toHaveLength(1);
  });
});

/** Doublures de test de l'intégration TrainingPeaks : un faux site TrainingPeaks (connexion, jeton, athlète, séances), un coffre et des comptes
 * en mémoire. Partagées par les tests du serveur (src/server/trainingpeaks.test.ts) et le test de contrat page ↔ serveur
 * (src/integration/trainingpeaks-contract.test.ts). Jamais importées par le code de l'application. */
import { CSRF_HEADER } from '../../shared/protocol/csrf.ts';
import { createTrainingPeaks } from '../trainingpeaks.ts';

export const TEST_SECRET = 'a-test-encryption-secret-that-is-long-enough';

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

/** Séances planifiées renvoyées par le faux TrainingPeaks : une séance vélo structurée, une sortie de course, une séance sans identifiant. */
export const PLANNED_WORKOUTS = [
  {
    workoutId: 11, workoutDay: '2026-11-26T00:00:00', title: 'Seuil', workoutTypeValueId: 2,
    structure: { primaryIntensityMetric: 'percentOfFtp', structure: [{ type: 'step', length: { value: 1, unit: 'repetition' }, steps: [{ name: 'Palier', length: { value: 600, unit: 'second' }, targets: [{ minValue: 95 }], intensityClass: 'active' }] }] },
  },
  { workoutId: 12, workoutDay: '2026-11-27T00:00:00', title: 'Footing', workoutTypeValueId: 3 },
  { title: 'Sans identifiant', workoutTypeValueId: 2 },
];

/** Un dépôt de fichier reçu par le faux TrainingPeaks. */
export interface FakeUpload { path: string; authorization: string | null; body: Record<string, unknown> }

/**
 * Le site de TrainingPeaks : n'ouvre une session que pour `loginOk`, sinon renvoie la page de connexion avec son message d'erreur.
 * Les dépôts de fichiers sont rangés dans `uploads` ; `uploadRefusal` fait refuser le dépôt avec ce texte (HTTP 400).
 */
export function fakeTrainingPeaksSite(options: { loginOk?: boolean; uploads?: FakeUpload[]; uploadRefusal?: string } = {}): typeof fetch {
  const loginOk = options.loginOk ?? true;
  return (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    if (url.hostname === 'home.trainingpeaks.com') {
      if (init?.method === 'POST') {
        return loginOk
          ? new Response(null, { status: 302, headers: { 'set-cookie': 'Production_tpAuth=auth-1; path=/' } })
          : new Response('<p>The username or password you entered is incorrect.</p>', { status: 200 });
      }
      return new Response('<html></html>', { status: 200 });
    }
    if (url.pathname === '/users/v3/token') return json({ token: { access_token: 'bearer' } });
    if (url.pathname === '/users/v3/user') return json({ user: { personId: 7, athletes: [{ athleteId: 7 }] } });
    if (url.pathname.endsWith('/filedata') && init?.method === 'POST') {
      if (options.uploadRefusal) return new Response(options.uploadRefusal, { status: 400 });
      const authorization = new Headers(init.headers).get('authorization');
      options.uploads?.push({ path: url.pathname, authorization, body: JSON.parse(String(init.body)) as Record<string, unknown> });
      // Réponses vues dans leur application : une séance complétée (v6, sur une séance), des identifiants (v7, au jour).
      return url.pathname.startsWith('/fitness/v7/') ? json({ workoutIds: [99], activityWorkoutIds: [] }) : json([{ workoutId: 11 }]);
    }
    if (url.pathname.startsWith('/fitness/v6/athletes/7/workouts/')) return json(PLANNED_WORKOUTS);
    throw new Error(`requête inattendue ${url}`);
  }) as typeof fetch;
}

/** Le gestionnaire du Worker, avec un coffre en mémoire ; `signedIn: false` donne un visiteur sans compte. */
export function trainingPeaksHandler(options: { loginOk?: boolean; signedIn?: boolean; uploadRefusal?: string } = {}) {
  let stored: string | undefined;
  const uploads: FakeUpload[] = [];
  const store = {
    async load() { return stored; },
    async save(_userId: string, value: string) { stored = value; },
    async remove() { stored = undefined; },
  };
  const accounts = {
    async userOf() { return options.signedIn === false ? undefined : { id: 'user-1', displayName: 'Rider', nameConfirmed: true }; },
    mutating(req: Request) { return req.method === 'POST' && req.headers.has(CSRF_HEADER); },
  };
  return { handler: createTrainingPeaks(accounts, store, TEST_SECRET, fakeTrainingPeaksSite({ ...options, uploads })), uploads, get stored() { return stored; } };
}

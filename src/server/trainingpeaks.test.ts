import { describe, expect, it } from 'vitest';
import { createTrainingPeaks } from './trainingpeaks.ts';
import { CSRF_HEADER } from '../shared/protocol/csrf.ts';

const secret = 'a-test-encryption-secret-that-is-long-enough';
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const planned = [
  {
    workoutId: 11, workoutDay: '2026-11-26T00:00:00', title: 'Seuil', workoutTypeValueId: 2,
    structure: { primaryIntensityMetric: 'percentOfThresholdPower', structure: [{ type: 'step', length: { value: 1, unit: 'repetition' }, steps: [{ name: 'Palier', length: { value: 600, unit: 'second' }, targets: [{ minValue: 95, maxValue: 95 }], intensityClass: 'active' }] }] },
  },
  { workoutId: 12, workoutDay: '2026-11-27T00:00:00', title: 'Footing', workoutTypeValueId: 3 },
  { title: 'Sans identifiant', workoutTypeValueId: 2 },
];

function setup(overrides: { loginOk?: boolean } = {}) {
  const loginOk = overrides.loginOk ?? true;
  const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    if (url.hostname === 'home.trainingpeaks.com') {
      if (init?.method === 'POST') {
        return loginOk
          ? new Response(null, { status: 302, headers: { 'set-cookie': 'Production_tpAuth=auth-1; path=/' } })
          : new Response('refusé', { status: 200 });
      }
      return new Response('<html></html>', { status: 200 });
    }
    if (url.pathname === '/users/v3/token') return json({ token: { access_token: 'bearer' } });
    if (url.pathname === '/users/v3/user') return json({ user: { personId: 7 } });
    if (url.pathname.startsWith('/fitness/v6/athletes/7/workouts/')) return json(planned);
    throw new Error(`requête inattendue ${url}`);
  }) as typeof fetch;
  let stored: string | undefined;
  const store = {
    async load() { return stored; },
    async save(_userId: string, value: string) { stored = value; },
    async remove() { stored = undefined; },
  };
  const accounts = {
    async userOf() { return { id: 'user-1', displayName: 'Rider', nameConfirmed: true }; },
    mutating(req: Request) { return req.method === 'POST' && req.headers.has(CSRF_HEADER); },
  };
  return { handler: createTrainingPeaks(accounts, store, secret, fetchImpl), get stored() { return stored; } };
}
const post = (path: string, body: unknown) => new Request(`https://moulinette.test/api/integrations/trainingpeaks/${path}`, {
  method: 'POST', headers: { [CSRF_HEADER]: '1', 'content-type': 'application/json' }, body: JSON.stringify(body),
});

describe('routes d’intégration TrainingPeaks', () => {
  it('vérifie les identifiants chez TrainingPeaks et ne garde que du texte chiffré', async () => {
    const app = setup();
    const response = await app.handler(post('connect', { username: 'athlete42', password: 'very-secret-password' }));
    expect(response?.status).toBe(200);
    expect(app.stored).toBeTruthy();
    expect(app.stored).not.toContain('very-secret-password');
    expect(app.stored).not.toContain('athlete42');
    const status = await app.handler(new Request('https://moulinette.test/api/integrations/trainingpeaks/status'));
    expect(await status?.json()).toEqual({ connected: true });
  });

  it('ne garde rien quand TrainingPeaks refuse la connexion', async () => {
    const app = setup({ loginOk: false });
    const response = await app.handler(post('connect', { username: 'athlete42', password: 'mauvais' }));
    expect(response?.status).toBe(401);
    expect(app.stored).toBeUndefined();
  });

  it('refuse les modifications sans l’en-tête anti-CSRF', async () => {
    const app = setup();
    const request = new Request('https://moulinette.test/api/integrations/trainingpeaks/connect', {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username: 'athlete42', password: 'x' }),
    });
    expect((await app.handler(request))?.status).toBe(403);
  });

  it('répond 503 quand la clé de chiffrement manque', async () => {
    const accounts = { async userOf() { return { id: 'u', displayName: 'R', nameConfirmed: true }; }, mutating: () => true };
    const handler = createTrainingPeaks(accounts, { load: async () => undefined, save: async () => {}, remove: async () => {} }, undefined);
    expect((await handler(post('connect', { username: 'athlete42', password: 'x' })))?.status).toBe(503);
  });

  it('efface les identifiants à la déconnexion', async () => {
    const app = setup();
    await app.handler(post('connect', { username: 'athlete42', password: 'secret' }));
    expect((await app.handler(post('disconnect', {})))?.status).toBe(200);
    expect(app.stored).toBeUndefined();
  });

  it('exige d’être connecté avant de lire les séances', async () => {
    const app = setup();
    expect((await app.handler(post('workouts', { startDate: '2026-11-24', endDate: '2026-12-07' })))?.status).toBe(409);
  });

  it('ne transmet que les séances vélo structurées et explique les autres', async () => {
    const app = setup();
    await app.handler(post('connect', { username: 'athlete42', password: 'secret' }));
    const response = await app.handler(post('workouts', { startDate: '2026-11-24', endDate: '2026-12-07' }));
    const body = await response!.json() as { workouts: Array<{ workout: { name: string; steps: unknown[] }; source: unknown }>; errors: string[]; diagnostics: { listedCount: number; workouts: Array<{ status: string; reason?: string }> } };
    expect(body.workouts).toHaveLength(1);
    expect(body.workouts[0]).toMatchObject({ workout: { name: 'Seuil' }, source: { provider: 'trainingpeaks', workoutKey: '11', scheduledAt: '2026-11-26' } });
    expect(body.errors).toEqual(['Une séance sans identifiant a été ignorée.']);
    expect(body.diagnostics.listedCount).toBe(3);
    expect(body.diagnostics.workouts.map((w) => w.reason ?? w.status)).toEqual(['accepted', 'not-cycling', 'missing-workout-key']);
  });

  it('refuse une plage de dates invalide', async () => {
    const app = setup();
    await app.handler(post('connect', { username: 'athlete42', password: 'secret' }));
    expect((await app.handler(post('workouts', { startDate: '2026-12-07', endDate: '2026-11-24' })))?.status).toBe(400);
  });
});

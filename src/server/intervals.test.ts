import { describe, expect, it } from 'vitest';
import { CSRF_HEADER } from '../shared/protocol/csrf.ts';
import { seal } from './credential-vault.ts';
import { GOOD_KEY, GOOD_TOKEN, ORIGIN, TEST_SECRET, intervalsHandler } from './testing/intervals-fakes.ts';

const BASE = 'https://moulinette.test/api/integrations/intervals/';
const post = (path: string, body: unknown) => new Request(`${BASE}${path}`, {
  method: 'POST', headers: { [CSRF_HEADER]: '1', 'content-type': 'application/json' }, body: JSON.stringify(body),
});
const get = (path: string, cookie?: string) => new Request(`${BASE}${path}`, cookie ? { headers: { cookie } } : undefined);
const range = { startDate: '2026-11-24', endDate: '2026-12-07' };
/** Le parcours entier : départ vers intervals.icu, puis retour avec le code. */
async function authorize(app: ReturnType<typeof intervalsHandler>, query = 'code=good-code') {
  const login = (await app.handler(get('login')))!;
  const cookie = login.headers.get('set-cookie')!.split(';')[0]!;
  const state = new URL(login.headers.get('location')!).searchParams.get('state')!;
  return (await app.handler(get(`callback?${query}&state=${state}`, cookie)))!;
}
const connected = async (options = {}) => { const app = intervalsHandler(options); await authorize(app); return app; };
const wire = (extra: object = {}) => ({
  name: 'Test', steps: [{ kind: 'steady', durationS: 600, target: { kind: 'ftp', from: 0.9, to: 0.9 } }], messages: [], warnings: [], ...extra,
});

describe('routes d’intégration intervals.icu', () => {
  it('envoie le cycliste autoriser l’application chez intervals.icu, avec état et défi PKCE', async () => {
    const response = (await intervalsHandler().handler(get('login')))!;
    expect(response.status).toBe(302);
    const to = new URL(response.headers.get('location')!);
    expect(to.origin + to.pathname).toBe('https://intervals.icu/oauth/authorize');
    expect(to.searchParams.get('client_id')).toBe('42');
    expect(to.searchParams.get('redirect_uri')).toBe(`${ORIGIN}/api/integrations/intervals/callback`);
    expect(to.searchParams.get('scope')).toBe('CALENDAR:WRITE,ACTIVITY:WRITE,SETTINGS:READ');
    expect(to.searchParams.get('code_challenge_method')).toBe('S256');
    expect(response.headers.get('set-cookie')).toMatch(/^mm_intervals=.+HttpOnly/);
  });

  it('échange le code avec le secret et ne garde que du texte chiffré', async () => {
    const app = intervalsHandler();
    const response = await authorize(app);
    expect(response.status).toBe(200);
    expect(await response.text()).toContain('intervals-connected');
    expect(app.calls[0]?.body).toMatchObject({ client_id: '42', client_secret: 'client-secret', code: 'good-code' });
    expect(app.stored).toBeTruthy();
    expect(app.stored).not.toContain(GOOD_TOKEN);
    expect(await (await app.handler(get('status')))?.json()).toEqual({ configured: true, connected: true });
  });

  it('refuse un retour dont l’état ne correspond pas, sans appeler intervals.icu', async () => {
    const app = intervalsHandler();
    expect((await app.handler(get('callback?code=good-code&state=autre', 'mm_intervals=etat.verifieur')))?.status).toBe(400);
    expect(app.calls).toHaveLength(0);
    expect(app.stored).toBeUndefined();
  });

  it('ne garde rien quand le cycliste refuse ou quand le code est mauvais', async () => {
    const app = intervalsHandler();
    expect((await authorize(app, 'error=access_denied')).status).toBe(400);
    expect((await authorize(app, 'code=mauvais')).status).toBe(502);
    expect(app.stored).toBeUndefined();
  });

  it('refuse un accès à moitié et le retire chez intervals.icu', async () => {
    const app = intervalsHandler({ scope: 'CALENDAR:WRITE' });
    const response = await authorize(app);
    expect(response.status).toBe(400);
    expect(await response.text()).toContain('intervals-failed');
    expect(app.calls.at(-1)).toMatchObject({ method: 'DELETE', path: '/api/v1/disconnect-app' });
    expect(app.stored).toBeUndefined();
  });

  it('refuse les modifications sans l’en-tête anti-CSRF et les visiteurs sans compte', async () => {
    expect((await intervalsHandler().handler(new Request(`${BASE}disconnect`, { method: 'POST' })))?.status).toBe(403);
    expect((await intervalsHandler({ signedIn: false }).handler(post('disconnect', {})))?.status).toBe(401);
    const login = (await intervalsHandler({ signedIn: false }).handler(get('login')))!;
    expect(login.headers.get('content-type')).toContain('text/html');
  });

  it('dit « non configuré » sans les secrets, mais répond à l’état', async () => {
    for (const app of [intervalsHandler({ secret: null }), intervalsHandler({ clientId: null })]) {
      expect(await (await app.handler(get('status')))?.json()).toEqual({ configured: false, connected: false });
      expect((await app.handler(get('login')))?.status).toBe(503);
    }
  });

  it('prévient intervals.icu et efface le jeton à la déconnexion', async () => {
    const app = await connected();
    expect(await (await app.handler(post('disconnect', {})))?.json()).toEqual({ connected: false, notified: true });
    expect(app.calls.at(-1)).toMatchObject({ method: 'DELETE', path: '/api/v1/disconnect-app', auth: `Bearer ${GOOD_TOKEN}` });
    expect(app.stored).toBeUndefined();
  });

  it('à l’effacement du compte sans configuration, oublie l’accès et dit qu’intervals.icu n’a pas été prévenu', async () => {
    const app = intervalsHandler({ clientId: null, stored: 'x' });
    await expect(app.handler.release('user-1')).rejects.toThrow('non configuré');
    expect(app.stored).toBeUndefined();
    await expect(app.handler.release('user-1')).resolves.toBeUndefined();
  });

  it('efface le jeton même quand intervals.icu ne peut pas être prévenu', async () => {
    const app = await connected({ apiStatus: 500 });
    expect(await (await app.handler(post('disconnect', {})))?.json()).toEqual({ connected: false, notified: false });
    expect(app.stored).toBeUndefined();
  });

  it('oublie un accès retiré chez intervals.icu', async () => {
    const app = await connected({ apiStatus: 401 });
    const response = await app.handler(post('workouts', range));
    expect(await response?.json()).toEqual({ error: 'intervals_authentication_failed' });
    expect(app.stored).toBeUndefined();
  });

  it('continue de servir un compte relié par clé d’API avant OAuth', async () => {
    const app = intervalsHandler({ stored: await seal(JSON.stringify({ apiKey: GOOD_KEY }), TEST_SECRET, 'INTERVALS_ENCRYPTION_KEY') });
    expect((await app.handler(post('workouts', range)))?.status).toBe(200);
    expect(app.calls.at(-1)?.auth).toBe(`Basic ${btoa(`API_KEY:${GOOD_KEY}`)}`);
    await app.handler(post('disconnect', {}));
    expect(app.calls.some((c) => c.method === 'DELETE')).toBe(false);
    expect(app.stored).toBeUndefined();
  });

  it('exige d’être connecté avant de lire, d’envoyer ou de déposer', async () => {
    const app = intervalsHandler();
    expect((await app.handler(post('workouts', { startDate: '2026-11-24', endDate: '2026-12-07' })))?.status).toBe(409);
    expect((await app.handler(post('send', { workout: wire(), date: '2026-11-30' })))?.status).toBe(409);
    expect((await app.handler(post('upload', {})))?.status).toBe(409);
  });

  it('ne transmet que les séances vélo structurées et explique les autres', async () => {
    const app = await connected();
    const response = await app.handler(post('workouts', { startDate: '2026-11-24', endDate: '2026-12-07' }));
    const body = await response!.json() as { workouts: Array<{ workout: { name: string }; source: unknown }>; errors: string[]; diagnostics: { listedCount: number; workouts: Array<{ status: string; reason?: string }> } };
    expect(body.workouts).toHaveLength(1);
    expect(body.workouts[0]).toMatchObject({ workout: { name: 'Seuil' }, source: { provider: 'intervals', workoutKey: '11', scheduledAt: '2026-11-26' } });
    expect(body.errors).toEqual(['Une séance sans identifiant a été ignorée.']);
    expect(body.diagnostics.workouts.map((w) => w.reason ?? w.status)).toEqual(['accepted', 'not-cycling', 'missing-workout-key']);
    expect(app.calls.at(-1)?.path).toBe('/api/v1/athlete/0/events?oldest=2026-11-24&newest=2026-12-07&category=WORKOUT');
  });

  it('refuse une plage de dates invalide', async () => {
    const app = await connected();
    expect((await app.handler(post('workouts', { startDate: '2026-12-07', endDate: '2026-11-24' })))?.status).toBe(400);
  });

  it('place une séance au calendrier, en texte intervals.icu', async () => {
    const app = await connected();
    const response = await app.handler(post('send', { workout: wire(), date: '2026-11-30' }));
    expect(response?.status).toBe(200);
    expect(await response?.json()).toMatchObject({ sent: true, eventId: '9001', date: '2026-11-30' });
    expect(app.calls.at(-1)?.body).toEqual({ category: 'WORKOUT', type: 'Ride', start_date_local: '2026-11-30T00:00:00', name: 'Test', description: '- 10m 90%' });
  });

  it('refuse une séance invalide ou une date absente', async () => {
    const app = await connected();
    expect((await app.handler(post('send', { workout: { name: 'x' }, date: '2026-11-30' })))?.status).toBe(400);
    expect((await app.handler(post('send', { workout: wire() })))?.status).toBe(400);
    expect((await app.handler(post('send', { workout: wire({ steps: [] }), date: '2026-11-30' })))?.status).toBe(400);
  });

  it('dépose la sortie FIT et donne le lien de l’activité', async () => {
    const app = await connected();
    const request = new Request(`${BASE}upload?name=Ma%20sortie&externalId=mm-1`, { method: 'POST', headers: { [CSRF_HEADER]: '1' }, body: new Uint8Array([1, 2, 3]) });
    const response = await app.handler(request);
    expect(await response?.json()).toEqual({ created: true, activityId: 'i55', activityUrl: 'https://intervals.icu/activities/i55' });
    expect(app.calls.at(-1)?.path).toBe('/api/v1/athlete/0/activities?name=Ma+sortie&external_id=mm-1');
  });

  it('signale un fichier déjà connu (200) sans le compter comme créé', async () => {
    const app = await connected({ uploadStatus: 200 });
    const response = await app.handler(new Request(`${BASE}upload`, { method: 'POST', headers: { [CSRF_HEADER]: '1' }, body: new Uint8Array([1]) }));
    expect(await response?.json()).toMatchObject({ created: false });
  });

  it('refuse un dépôt vide', async () => {
    const app = await connected();
    expect((await app.handler(new Request(`${BASE}upload`, { method: 'POST', headers: { [CSRF_HEADER]: '1' } })))?.status).toBe(400);
  });
});

describe('zones cardiaques', () => {
  it('rend les zones par sport des réglages', async () => {
    const response = (await (await connected()).handler(post('zones', {})))!;
    expect(await response.json()).toEqual({ zones: { run: [140, 160] } });
  });

  it('un accès donné sans les réglages demande à être renouvelé, sans être oublié', async () => {
    const app = await connected({ settingsStatus: 403 });
    const response = (await app.handler(post('zones', {})))!;
    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ error: 'scope_missing' });
    expect(app.stored).toBeTruthy();
  });
});

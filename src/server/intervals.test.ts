import { describe, expect, it } from 'vitest';
import { CSRF_HEADER } from '../shared/protocol/csrf.ts';
import { GOOD_KEY, intervalsHandler } from './testing/intervals-fakes.ts';

const BASE = 'https://moulinette.test/api/integrations/intervals/';
const post = (path: string, body: unknown) => new Request(`${BASE}${path}`, {
  method: 'POST', headers: { [CSRF_HEADER]: '1', 'content-type': 'application/json' }, body: JSON.stringify(body),
});
const connected = async (options = {}) => { const app = intervalsHandler(options); await app.handler(post('connect', { apiKey: GOOD_KEY })); return app; };
const wire = (extra: object = {}) => ({
  name: 'Test', steps: [{ kind: 'steady', durationS: 600, target: { kind: 'ftp', from: 0.9, to: 0.9 } }], messages: [], warnings: [], ...extra,
});

describe('routes d’intégration intervals.icu', () => {
  it('vérifie la clé chez intervals.icu et ne garde que du texte chiffré', async () => {
    const app = intervalsHandler();
    const response = await app.handler(post('connect', { apiKey: GOOD_KEY }));
    expect(response?.status).toBe(200);
    expect(await response?.json()).toEqual({ connected: true, athlete: 'Tom' });
    expect(app.stored).toBeTruthy();
    expect(app.stored).not.toContain(GOOD_KEY);
    const status = await app.handler(new Request(`${BASE}status`));
    expect(await status?.json()).toEqual({ configured: true, connected: true });
  });

  it('ne garde rien quand intervals.icu refuse la clé', async () => {
    const app = intervalsHandler();
    const response = await app.handler(post('connect', { apiKey: 'mauvaise' }));
    expect(response?.status).toBe(401);
    expect(await response?.json()).toEqual({ error: 'intervals_authentication_failed' });
    expect(app.stored).toBeUndefined();
  });

  it('refuse une clé vide ou mal formée avant tout appel', async () => {
    const app = intervalsHandler();
    expect((await app.handler(post('connect', { apiKey: '  ' })))?.status).toBe(400);
    expect((await app.handler(post('connect', { apiKey: 'a b' })))?.status).toBe(400);
    expect(app.calls).toHaveLength(0);
  });

  it('refuse les modifications sans l’en-tête anti-CSRF et les visiteurs sans compte', async () => {
    const app = intervalsHandler();
    const noCsrf = new Request(`${BASE}connect`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ apiKey: GOOD_KEY }) });
    expect((await app.handler(noCsrf))?.status).toBe(403);
    expect((await intervalsHandler({ signedIn: false }).handler(post('connect', { apiKey: GOOD_KEY })))?.status).toBe(401);
  });

  it('dit « non configuré » sans la clé de chiffrement, mais répond à l’état', async () => {
    const app = intervalsHandler({ secret: null });
    expect(await (await app.handler(new Request(`${BASE}status`)))?.json()).toEqual({ configured: false, connected: false });
    expect((await app.handler(post('connect', { apiKey: GOOD_KEY })))?.status).toBe(503);
  });

  it('efface la clé à la déconnexion', async () => {
    const app = await connected();
    expect((await app.handler(post('disconnect', {})))?.status).toBe(200);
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

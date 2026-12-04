import { describe, expect, it } from 'vitest';
import { CSRF_HEADER } from '../shared/protocol/csrf.ts';
import { nolioHandler, ORIGIN, type SiteOptions } from './testing/nolio-fakes.ts';

const BASE = 'https://moulinette.test/api/integrations/nolio/';
const post = (path: string, body: unknown) => new Request(`${BASE}${path}`, {
  method: 'POST', headers: { [CSRF_HEADER]: '1', 'content-type': 'application/json' }, body: JSON.stringify(body),
});
const upload = (externalId: string) => new Request(`${BASE}upload?name=Sortie&externalId=${externalId}`, {
  method: 'POST', headers: { [CSRF_HEADER]: '1' }, body: new Uint8Array([1, 2, 3]),
});
const get = (path: string, cookie?: string) => new Request(`${BASE}${path}`, cookie ? { headers: { cookie } } : undefined);
const range = { startDate: '2026-11-29', endDate: '2026-12-12' };

async function authorize(app: ReturnType<typeof nolioHandler>, query = 'code=good-code') {
  const login = (await app.handler(get('login')))!;
  const cookie = login.headers.get('set-cookie')!.split(';')[0]!;
  const state = new URL(login.headers.get('location')!).searchParams.get('state')!;
  return (await app.handler(get(`callback?${query}&state=${state}`, cookie)))!;
}
const connected = async (options: SiteOptions = {}) => { const app = nolioHandler(options); await authorize(app); return app; };
const body = async (res: Response | undefined) => res!.json() as Promise<Record<string, unknown>>;
const wire = { name: 'Test', steps: [{ kind: 'steady', durationS: 600, target: { kind: 'ftp', from: 0.9, to: 0.9 } }], messages: [], warnings: [] };

describe('routes d’intégration Nolio', () => {
  it('envoie le cycliste autoriser l’application chez Nolio, avec état et défi PKCE', async () => {
    const response = (await nolioHandler().handler(get('login')))!;
    const to = new URL(response.headers.get('location')!);
    expect(to.origin + to.pathname).toBe('https://www.nolio.io/api/authorize/');
    expect(to.searchParams.get('response_type')).toBe('code');
    expect(to.searchParams.get('redirect_uri')).toBe(`${ORIGIN}/api/integrations/nolio/callback`);
    expect(to.searchParams.get('code_challenge_method')).toBe('S256');
    expect(response.headers.get('set-cookie')).toMatch(/^mm_nolio=.+HttpOnly/);
  });

  it('échange le code avec le secret et ne garde que du texte chiffré', async () => {
    const app = nolioHandler();
    expect(await (await authorize(app)).text()).toContain('nolio-connected');
    expect(app.site.calls[0]?.body).toMatchObject({ grant_type: 'authorization_code', client_secret: 'client-secret' });
    expect(app.stored).not.toContain('access-1');
    expect(await body(await app.handler(get('status')))).toEqual({ configured: true, connected: true });
  });

  it('ne garde rien : refus, mauvais code, état étranger, droits incomplets', async () => {
    const app = nolioHandler();
    expect((await authorize(app, 'error=access_denied')).status).toBe(400);
    expect((await authorize(app, 'code=mauvais')).status).toBe(502);
    expect((await app.handler(get('callback?code=good-code&state=autre', 'mm_nolio=etat.verifieur')))?.status).toBe(400);
    expect(app.stored).toBeUndefined();
    const partial = nolioHandler({ scope: 'planned:read' });
    expect((await authorize(partial)).status).toBe(400);
    expect(partial.site.calls.at(-1)?.path).toBe('/api/deauthorize/');
    expect(partial.stored).toBeUndefined();
  });

  it('reste caché sans identifiants et refuse les visiteurs ou les requêtes sans anti-CSRF', async () => {
    for (const app of [nolioHandler({ secret: null }), nolioHandler({ clientId: null })]) {
      expect(await body(await app.handler(get('status')))).toEqual({ configured: false, connected: false });
      expect((await app.handler(post('workouts', range)))?.status).toBe(503);
    }
    expect((await nolioHandler().handler(new Request(`${BASE}disconnect`, { method: 'POST' })))?.status).toBe(403);
    expect((await nolioHandler({ signedIn: false }).handler(post('workouts', range)))?.status).toBe(401);
  });

  it('n’importe que les séances vélo structurées', async () => {
    const app = await connected();
    const out = await body(await app.handler(post('workouts', range)));
    expect(out.workouts).toMatchObject([{ source: { provider: 'nolio', workoutKey: 'ptrn_1', scheduledAt: '2026-11-30' } }]);
    expect(out.diagnostics).toMatchObject({ listedCount: 3, workouts: [{ status: 'accepted' }, { reason: 'not-cycling' }, { reason: 'no-structure' }] });
  });

  it('place la séance au vélo virtuel, ou au sport suivant s’il est désactivé', async () => {
    const app = await connected({ disabledSports: ['spt_virtual'] });
    const out = await body(await app.handler(post('send', { workout: wire, date: '2026-12-01' })));
    expect(out).toMatchObject({ sent: true, eventId: 'ptrn_new', date: '2026-12-01' });
    const created = app.site.calls.filter((c) => c.method === 'POST' && c.path === '/api/v2/planned/trainings/');
    expect(created.map((c) => (c.body as { sport: string }).sport)).toEqual(['spt_virtual', 'spt_road']);
    expect(created[1]?.body).toMatchObject({ date_start: '2026-12-01', name: 'Test', workout: [{ kind: 'step' }] });
  });

  it('ne dépose jamais deux fois la même sortie', async () => {
    const app = await connected();
    expect(await body(await app.handler(upload('mm-1')))).toEqual({ created: true });
    expect(await body(await app.handler(upload('mm-1')))).toEqual({ created: false });
    const imports = app.site.calls.filter((c) => c.path === '/api/v2/real/trainings/import/');
    expect(imports).toHaveLength(1);
    expect(imports[0]?.body).toEqual({ format: 'fit', data: 'AQID', title: 'Sortie' });
  });

  it('renouvelle le jeton : avant son expiration, ou quand Nolio le refuse', async () => {
    const early = await connected({ expiresIn: 10 });
    expect((await early.handler(post('workouts', range)))?.status).toBe(200);
    expect(early.site.calls.filter((c) => c.path === '/api/token/')[1]?.body).toMatchObject({ grant_type: 'refresh_token', refresh_token: 'refresh-1' });

    const refused = await connected();
    refused.site.expireAccess();
    expect((await refused.handler(upload('mm-2')))?.status).toBe(200);
    expect(refused.site.calls.at(-1)?.auth).toBe('Bearer access-2');
  });

  it('oublie le compte quand l’accès a été retiré chez Nolio', async () => {
    const app = await connected({ revoked: true });
    app.site.expireAccess();
    const res = (await app.handler(post('workouts', range)))!;
    expect(res.status).toBe(401);
    expect(await body(res)).toEqual({ error: 'nolio_authentication_failed' });
    expect(app.stored).toBeUndefined();
  });

  it('dit la limite de requêtes et garde le compte', async () => {
    const app = await connected({ apiStatus: 429 });
    expect((await app.handler(post('workouts', range)))?.status).toBe(429);
    expect(app.stored).toBeTruthy();
  });

  it('déconnecte : prévient Nolio, efface les jetons et la liste des sorties', async () => {
    const app = await connected();
    await app.handler(upload('mm-3'));
    expect(await body(await app.handler(post('disconnect', {})))).toEqual({ connected: false, notified: true });
    expect(app.site.calls.at(-1)?.path).toBe('/api/deauthorize/');
    expect(app.stored).toBeUndefined();
    expect(app.uploads.size).toBe(0);
  });

  it('à la suppression du compte : retire l’accès chez Nolio, et dit s’il n’a pas pu être prévenu', async () => {
    const app = await connected();
    await app.handler.release('user-1');
    expect(app.site.calls.at(-1)?.path).toBe('/api/deauthorize/');
    expect(app.stored).toBeUndefined();

    const down = await connected({ deauthorizeFails: true });
    await expect(down.handler.release('user-1')).rejects.toThrow();
    expect(down.stored).toBeUndefined();
  });
});

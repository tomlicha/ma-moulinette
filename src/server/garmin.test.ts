import { describe, expect, it } from 'vitest';
import { CSRF_HEADER } from '../shared/protocol/csrf.ts';
import { createGarmin, type GarminRecord, type GarminStore, type GarminTokens } from './garmin.ts';
import { unseal } from './credential-vault.ts';

const ORIGIN = 'https://moulinette.test';
const SECRET = 'une-cle-maitre-de-plus-de-trente-deux-caracteres';
const USER = { id: 'u1', displayName: 'Rider', nameConfirmed: true };

interface Call { url: string; method: string; headers: Record<string, string>; body: string }

function setup(o: { signedIn?: boolean; permissions?: string[]; now?: number; configured?: boolean; garmin?: (call: Call) => Response | undefined } = {}) {
  const rows = new Map<string, GarminRecord>();
  const calls: Call[] = [];
  let now = o.now ?? 1_000_000;
  const store: GarminStore = {
    async load(id) { return rows.get(id); },
    async save(id, r) { rows.set(id, r); },
    async remove(id) { rows.delete(id); },
    async removeByGarminUser(g) { for (const [k, v] of rows) if (v.garminUserId === g) rows.delete(k); },
    async setPermissions(g, permissions) { for (const [k, v] of rows) if (v.garminUserId === g) rows.set(k, { ...v, permissions }); },
  };
  const garminFetch: typeof fetch = async (input, init) => {
    const call: Call = { url: String(input), method: init?.method ?? 'GET', headers: Object.fromEntries(new Headers(init?.headers).entries()), body: String(init?.body ?? '') };
    calls.push(call);
    const custom = o.garmin?.(call);
    if (custom) return custom;
    if (call.url.endsWith('/oauth/token')) {
      const refresh = call.body.includes('grant_type=refresh_token');
      return Response.json({ access_token: refresh ? 'access-2' : 'access-1', refresh_token: refresh ? 'refresh-2' : 'refresh-1', expires_in: 86400, refresh_token_expires_in: 7_775_998 });
    }
    if (call.url.endsWith('/user/id')) return Response.json({ userId: 'garmin-user-1' });
    if (call.url.endsWith('/user/permissions')) return Response.json({ permissions: o.permissions ?? ['ACTIVITY_EXPORT', 'WORKOUT_IMPORT'] });
    if (call.url.endsWith('/workout/v2')) return Response.json({ workoutId: 4242 });
    if (call.url.endsWith('/schedule/')) return Response.json({ scheduleId: 7 });
    if (call.url.endsWith('/user/registration')) return new Response(null, { status: 204 });
    return new Response('?', { status: 404 });
  };
  const accounts = {
    userOf: async () => (o.signedIn === false ? undefined : USER),
    mutating: (req: Request) => req.method === 'POST' && req.headers.get(CSRF_HEADER) === '1',
    originOf: () => ORIGIN,
  };
  const handler = createGarmin(accounts, store, {
    clientId: o.configured === false ? undefined : 'client-id', clientSecret: o.configured === false ? undefined : 'client-secret', secret: SECRET,
    fetch: garminFetch, now: () => now,
  });
  const get = (path: string, cookie?: string) => handler(new Request(`${ORIGIN}/api/garmin/${path}`, cookie ? { headers: { cookie } } : undefined));
  const post = (path: string, body: unknown = {}, csrf = true) => handler(new Request(`${ORIGIN}/api/garmin/${path}`, {
    method: 'POST', headers: { 'content-type': 'application/json', ...(csrf ? { [CSRF_HEADER]: '1' } : {}) }, body: JSON.stringify(body),
  }));
  /** Parcourt login puis callback : le cycliste est connecté à Garmin. */
  async function connect() {
    const login = (await get('login'))!;
    const cookie = login.headers.get('set-cookie')!.split(';')[0]!;
    const state = new URL(login.headers.get('location')!).searchParams.get('state')!;
    const res = (await get(`callback?code=abc&state=${state}`, cookie))!;
    return { login, res, cookie, state };
  }
  return { handler, calls, rows, get, post, connect, tick: (s: number) => { now += s; } };
}

const WORKOUT = { name: 'Seuil', steps: [{ kind: 'steady', durationS: 600, target: { kind: 'ftp', from: 0.95, to: 0.95 } }], messages: [] };
const tokensOf = async (app: ReturnType<typeof setup>) => JSON.parse(await unseal(app.rows.get('u1')!.encrypted, SECRET, 'GARMIN_ENCRYPTION_KEY')) as GarminTokens;

describe('routes Garmin Connect', () => {
  it('ne répond pas aux adresses qui ne sont pas les siennes', async () => {
    expect(await setup().handler(new Request(`${ORIGIN}/api/auth/me`))).toBeUndefined();
  });

  it('dit « non configurée » sans clés, sans rien casser', async () => {
    const app = setup({ configured: false });
    expect(await (await app.get('status'))!.json()).toEqual({ configured: false, connected: false, canSend: false });
    expect((await app.post('send', { workout: WORKOUT }))!.status).toBe(503);
  });

  it('exige un compte Ma Moulinette', async () => {
    const app = setup({ signedIn: false });
    expect((await app.get('status'))!.status).toBe(401);
    expect((await app.post('send', { workout: WORKOUT }))!.status).toBe(401);
  });

  it('envoie le cycliste chez Garmin avec PKCE (S256), l’adresse de retour et un état', async () => {
    const app = setup();
    const { login } = await app.connect();
    expect(login.status).toBe(302);
    const to = new URL(login.headers.get('location')!);
    expect(`${to.origin}${to.pathname}`).toBe('https://connect.garmin.com/oauth2Confirm');
    expect(to.searchParams.get('response_type')).toBe('code');
    expect(to.searchParams.get('client_id')).toBe('client-id');
    expect(to.searchParams.get('code_challenge_method')).toBe('S256');
    expect(to.searchParams.get('redirect_uri')).toBe(`${ORIGIN}/api/garmin/callback`);
    const verifier = login.headers.get('set-cookie')!.split(';')[0]!.split('=')[1]!.split('.')[1]!;
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
    const expected = btoa(String.fromCharCode(...new Uint8Array(digest))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    expect(to.searchParams.get('code_challenge')).toBe(expected);
    expect(verifier.length).toBeGreaterThanOrEqual(43);
    expect(login.headers.get('set-cookie')).toMatch(/HttpOnly/);
  });

  it('échange le code côté serveur avec le secret et le vérificateur, et ne garde que du texte chiffré', async () => {
    const app = setup();
    const { res } = await app.connect();
    expect(res.status).toBe(200);
    expect(await res.text()).toContain('garmin-connected');
    const exchange = app.calls.find((c) => c.url.endsWith('/oauth/token'))!;
    expect(exchange.body).toContain('grant_type=authorization_code');
    expect(exchange.body).toContain('client_secret=client-secret');
    expect(exchange.body).toContain('code_verifier=');
    const stored = app.rows.get('u1')!;
    expect(stored.encrypted).not.toContain('access-1');
    expect(stored.encrypted).not.toContain('refresh-1');
    expect(stored.garminUserId).toBe('garmin-user-1');
    expect(await tokensOf(app)).toMatchObject({ accessToken: 'access-1', refreshToken: 'refresh-1' });
    expect(await (await app.get('status'))!.json()).toEqual({ configured: true, connected: true, canSend: true });
  });

  it('refuse un retour dont l’état ne correspond pas, ou qui vient d’un autre navigateur', async () => {
    const app = setup();
    const { cookie } = await app.connect();
    app.rows.clear();
    expect((await app.get('callback?code=abc&state=autre', cookie))!.status).toBe(400);
    expect((await app.get('callback?code=abc&state=autre'))!.status).toBe(400);
    expect(app.rows.size).toBe(0);
  });

  it('ne garde rien quand le cycliste refuse chez Garmin', async () => {
    const app = setup();
    const login = (await app.get('login'))!;
    const cookie = login.headers.get('set-cookie')!.split(';')[0]!;
    const state = new URL(login.headers.get('location')!).searchParams.get('state')!;
    const res = (await app.get(`callback?error=access_denied&state=${state}`, cookie))!;
    expect(res.status).toBe(400);
    expect(app.rows.size).toBe(0);
  });

  it('crée la séance puis la place à la date choisie', async () => {
    const app = setup();
    await app.connect();
    const res = (await app.post('send', { workout: WORKOUT, date: '2026-12-01', ftpW: 200 }))!;
    expect(res.status).toBe(200);
    const body = await res.json() as { sent: boolean; workoutId: number; date: string; notes: string[] };
    expect(body).toMatchObject({ sent: true, workoutId: 4242, date: '2026-12-01' });
    expect(body.notes.join(' ')).toMatch(/200 W/);
    const create = app.calls.find((c) => c.url.endsWith('/workout/v2'))!;
    expect(create.method).toBe('POST');
    expect(create.headers.authorization).toBe('Bearer access-1');
    const sent = JSON.parse(create.body);
    expect(sent).toMatchObject({ sport: 'CYCLING', workoutName: 'Seuil' });
    expect(sent.segments[0].steps[0]).toMatchObject({ targetType: 'POWER', targetValueLow: 184, targetValueHigh: 196, durationValue: 600 });
    const schedule = app.calls.find((c) => c.url.endsWith('/schedule/'))!;
    expect(JSON.parse(schedule.body)).toEqual({ workoutId: 4242, date: '2026-12-01' });
  });

  it('crée la séance sans la planifier quand aucune date n’est donnée', async () => {
    const app = setup();
    await app.connect();
    expect((await app.post('send', { workout: WORKOUT, ftpW: 200 }))!.status).toBe(200);
    expect(app.calls.some((c) => c.url.endsWith('/schedule/'))).toBe(false);
  });

  it('refuse une séance mal formée, une mauvaise date, ou une séance sans FTP quand elle en demande une', async () => {
    const app = setup();
    await app.connect();
    expect((await app.post('send', { workout: { name: 'x', steps: [] } }))!.status).toBe(400);
    expect((await app.post('send', { workout: WORKOUT, date: '2026-13-45', ftpW: 200 }))!.status).toBe(400);
    expect((await app.post('send', { workout: WORKOUT }))!.status).toBe(422);
    expect(app.calls.some((c) => c.url.endsWith('/workout/v2'))).toBe(false);
  });

  it('refuse les envois sans l’en-tête anti-CSRF et sans connexion Garmin', async () => {
    const app = setup();
    expect((await app.post('send', { workout: WORKOUT, ftpW: 200 }, false))!.status).toBe(403);
    expect((await app.post('send', { workout: WORKOUT, ftpW: 200 }))!.status).toBe(409);
  });

  it('dit quand le cycliste n’a pas autorisé l’import de séances', async () => {
    const app = setup({ permissions: ['ACTIVITY_EXPORT'] });
    await app.connect();
    expect(await (await app.get('status'))!.json()).toEqual({ configured: true, connected: true, canSend: false });
    const res = (await app.post('send', { workout: WORKOUT, ftpW: 200 }))!;
    expect(res.status).toBe(412);
    expect(app.calls.some((c) => c.url.endsWith('/workout/v2'))).toBe(false);
  });

  it('renouvelle le jeton d’accès avant son échéance et garde le nouveau jeton de renouvellement', async () => {
    const app = setup();
    await app.connect();
    app.tick(86400 - 300);
    expect((await app.post('send', { workout: WORKOUT, ftpW: 200 }))!.status).toBe(200);
    const refresh = app.calls.filter((c) => c.url.endsWith('/oauth/token')).at(-1)!;
    expect(refresh.body).toContain('grant_type=refresh_token');
    expect(refresh.body).toContain('refresh_token=refresh-1');
    expect(app.calls.find((c) => c.url.endsWith('/workout/v2'))!.headers.authorization).toBe('Bearer access-2');
    expect(await tokensOf(app)).toMatchObject({ accessToken: 'access-2', refreshToken: 'refresh-2' });
  });

  it('demande de se reconnecter quand le jeton de renouvellement a expiré ou est refusé', async () => {
    const expired = setup();
    await expired.connect();
    expired.tick(7_775_998 + 10);
    expect((await expired.post('send', { workout: WORKOUT, ftpW: 200 }))!.status).toBe(409);
    expect(expired.rows.size).toBe(0);

    const refused = setup({ garmin: (c) => (c.body.includes('grant_type=refresh_token') ? new Response('invalid_grant', { status: 400 }) : undefined) });
    await refused.connect();
    refused.tick(86400);
    const res = (await refused.post('send', { workout: WORKOUT, ftpW: 200 }))!;
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: 'garmin_reconnect' });
    expect(refused.rows.size).toBe(0);
  });

  it('traduit les refus de Garmin en erreurs que l’application sait dire', async () => {
    const cases: [number, number, string][] = [[401, 409, 'garmin_reconnect'], [412, 412, 'garmin_permission'], [429, 429, 'garmin_rate_limited'], [400, 422, 'garmin_rejected'], [500, 502, 'garmin_unavailable']];
    for (const [garminStatus, status, error] of cases) {
      const app = setup({ garmin: (c) => (c.url.endsWith('/workout/v2') ? new Response('non', { status: garminStatus }) : undefined) });
      await app.connect();
      const res = (await app.post('send', { workout: WORKOUT, ftpW: 200 }))!;
      expect([garminStatus, res.status]).toEqual([garminStatus, status]);
      expect((await res.json() as { error: string }).error).toBe(error);
    }
  });

  it('prévient Garmin à la déconnexion, puis oublie les jetons', async () => {
    const app = setup();
    await app.connect();
    const res = (await app.post('disconnect'))!;
    expect(await res.json()).toEqual({ connected: false, notified: true });
    const call = app.calls.find((c) => c.url.endsWith('/user/registration'))!;
    expect(call.method).toBe('DELETE');
    expect(call.headers.authorization).toBe('Bearer access-1');
    expect(app.rows.size).toBe(0);
  });

  it('oublie les jetons même quand Garmin ne répond pas à la déconnexion, et le dit', async () => {
    const app = setup({ garmin: (c) => (c.url.endsWith('/user/registration') ? new Response('', { status: 500 }) : undefined) });
    await app.connect();
    expect(await (await app.post('disconnect'))!.json()).toEqual({ connected: false, notified: false });
    expect(app.rows.size).toBe(0);
  });

  it('à l’effacement du compte sans clés Garmin, oublie l’accès et dit que Garmin n’a pas été prévenu', async () => {
    const app = setup({ configured: false });
    app.rows.set('u1', { encrypted: 'x', garminUserId: 'g1', permissions: [] });
    await expect(app.handler.release('u1')).rejects.toThrow('non configuré');
    expect(app.rows.size).toBe(0);
    await expect(app.handler.release('u1')).resolves.toBeUndefined();
  });

  it('se déconnecte sans erreur quand rien n’était connecté', async () => {
    expect(await (await setup().post('disconnect'))!.json()).toEqual({ connected: false, notified: true });
  });

  it('suit les notifications de Garmin : déconnexion et changement de permissions, sans session', async () => {
    const app = setup({ signedIn: false });
    app.rows.set('u1', { encrypted: 'x', garminUserId: 'g1', permissions: ['WORKOUT_IMPORT'] });
    app.rows.set('u2', { encrypted: 'y', garminUserId: 'g2', permissions: ['WORKOUT_IMPORT'] });
    const hook = (body: unknown) => app.handler(new Request(`${ORIGIN}/api/garmin/webhook`, { method: 'POST', body: JSON.stringify(body) }));
    expect((await hook({ userPermissionsChange: [{ userId: 'g1', permissions: ['ACTIVITY_EXPORT'] }] }))!.status).toBe(200);
    expect(app.rows.get('u1')!.permissions).toEqual(['ACTIVITY_EXPORT']);
    expect((await hook({ deregistrations: [{ userId: 'g2' }] }))!.status).toBe(200);
    expect(app.rows.has('u2')).toBe(false);
    expect(app.rows.has('u1')).toBe(true);
    expect((await hook('pas du json'))!.status).toBe(200);
    expect((await hook({ deregistrations: [{ userId: 42 }, null] }))!.status).toBe(200);
  });
});

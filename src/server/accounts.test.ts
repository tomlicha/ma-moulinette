import { describe, expect, it } from 'vitest';
import { cleanName, createAccounts, CSRF_HEADER, readCookie, SESSION_COOKIE, sha256Hex, suggestedName, type AccountOptions } from './accounts';
import { createMemoryAccountStore } from './memory-store';
import { createUserStrava } from './user-strava';
import { APP_RETRY_MS, prefersStravaApp } from '../infra/net/account';

const ORIGIN = 'https://moulinette.example';
const NOW = 1_800_000_000;

function setup(over: Partial<AccountOptions> = {}, tokenResponse: () => Response = () => stravaTokens()) {
  const store = createMemoryAccountStore();
  const calls: string[] = [];
  const accounts = createAccounts({
    store,
    clientId: '123',
    clientSecret: 'secret',
    now: () => NOW,
    fetch: async (input) => {
      calls.push(String(input));
      return tokenResponse();
    },
    ...over,
  });
  return { store, accounts, calls };
}

const stravaTokens = (athlete: object = { id: 4242, firstname: 'tom', lastname: 'licha' }) =>
  new Response(JSON.stringify({ access_token: 'acc', refresh_token: 'ref', expires_at: NOW + 21600, athlete }), { status: 200 });

const setCookies = (res: Response) => res.headers.getSetCookie();
const cookieValue = (res: Response, name: string) =>
  setCookies(res)
    .map((c) => c.split(';')[0]!)
    .find((c) => c.startsWith(`${name}=`))
    ?.slice(name.length + 1);

/** Parcours complet : login → Strava → callback. Renvoie le cookie de session. */
async function signIn(accounts: ReturnType<typeof setup>['accounts']) {
  const login = (await accounts.handle(new Request(`${ORIGIN}/api/auth/login`)))!;
  const state = new URL(login.headers.get('location')!).searchParams.get('state')!;
  const oauth = cookieValue(login, 'mm_oauth')!;
  const cb = (await accounts.handle(
    new Request(`${ORIGIN}/api/auth/callback?state=${state}&code=abc&scope=read,activity:write`, {
      headers: { cookie: `mm_oauth=${oauth}` },
    }),
  ))!;
  return { cb, session: cookieValue(cb, SESSION_COOKIE) };
}

const post = (path: string, body: unknown, cookie?: string, headers: Record<string, string> = { [CSRF_HEADER]: '1' }) =>
  new Request(`${ORIGIN}${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: ORIGIN, ...(cookie ? { cookie } : {}), ...headers },
    body: JSON.stringify(body),
  });

describe('comptes par Strava', () => {
  it("envoie vers Strava avec l'adresse de retour publique et un état lié au navigateur", async () => {
    const { accounts } = setup({ publicOrigin: 'http://localhost:5173' });
    const res = (await accounts.handle(new Request('http://127.0.0.1:8787/api/auth/login')))!;
    expect(res.status).toBe(302);
    const to = new URL(res.headers.get('location')!);
    expect(to.origin + to.pathname).toBe('https://www.strava.com/oauth/authorize');
    expect(to.searchParams.get('redirect_uri')).toBe('http://localhost:5173/api/auth/callback');
    expect(cookieValue(res, 'mm_oauth')).toBe(to.searchParams.get('state'));
    expect(setCookies(res)[0]).toContain('HttpOnly');
  });

  it('crée le compte à la première connexion, avec un nom proposé à valider', async () => {
    const { accounts, store } = setup();
    const { cb, session } = await signIn(accounts);
    expect(cb.status).toBe(302);
    expect(cb.headers.get('location')).toBe('/');
    expect(session).toMatch(/^[0-9a-f]{64}$/);
    const me = await (await accounts.handle(new Request(`${ORIGIN}/api/auth/me`, { headers: { cookie: `${SESSION_COOKIE}=${session}` } })))!.json();
    expect(me.user).toMatchObject({ displayName: 'Tom L.', nameConfirmed: false });
    // Le nom complet de l'athlète a servi à proposer « Tom L. » ; il n'est pas gardé avec les jetons.
    expect(await store.loadStravaTokens(me.user.id)).toEqual({ accessToken: 'acc', refreshToken: 'ref', expiresAt: NOW + 21600, athleteId: '4242' });
  });

  it('retrouve le même compte à la connexion suivante, sans toucher au nom choisi', async () => {
    const { accounts, store } = setup();
    const first = await signIn(accounts);
    const cookie = `${SESSION_COOKIE}=${first.session}`;
    expect((await accounts.handle(post('/api/auth/profile', { displayName: '  Tom   la Fusée ' }, cookie)))!.status).toBe(200);
    const again = await signIn(accounts);
    expect(again.session).not.toBe(first.session);
    expect(store.users.size).toBe(1);
    const me = await (await accounts.handle(new Request(`${ORIGIN}/api/auth/me`, { headers: { cookie: `${SESSION_COOKIE}=${again.session}` } })))!.json();
    expect(me.user).toMatchObject({ displayName: 'Tom la Fusée', nameConfirmed: true });
  });

  it("refuse un retour de Strava sans l'état émis pour ce navigateur", async () => {
    const { accounts, calls } = setup();
    const res = (await accounts.handle(new Request(`${ORIGIN}/api/auth/callback?state=forged&code=abc`, { headers: { cookie: 'mm_oauth=other' } })))!;
    expect(res.status).toBe(400);
    expect(calls).toEqual([]); // jamais d'échange de code
  });

  it("explique quand l'application Strava n'a plus de place", async () => {
    const { accounts } = setup({}, () => new Response('{"message":"Limit of connected athletes exceeded"}', { status: 403 }));
    const { cb, session } = await signIn(accounts);
    expect(cb.status).toBe(403);
    expect(await cb.text()).toContain('places sont prises');
    expect(session).toBeUndefined();
  });

  it('sans session, me ne donne aucun coureur et la salle ne reconnaît personne', async () => {
    const { accounts } = setup();
    const me = (await accounts.handle(new Request(`${ORIGIN}/api/auth/me`)))!;
    expect(me.status).toBe(200);
    expect(await me.json()).toEqual({ user: null, methods: { strava: true, dev: false } });
    const forged = new Request(`${ORIGIN}/api/world/ws`, { headers: { cookie: `${SESSION_COOKIE}=${'a'.repeat(64)}` } });
    expect(await accounts.resolveUser(forged)).toBeUndefined();
  });

  describe('rester connecté', () => {
    const DAY = 24 * 3600;
    const me = (accounts: ReturnType<typeof setup>['accounts'], session: string) =>
      accounts.handle(new Request(`${ORIGIN}/api/auth/me`, { headers: { cookie: `${SESSION_COOKIE}=${session}` } }));

    it('chaque ouverture repousse la session et son cookie de 400 jours', async () => {
      let t = NOW;
      const { accounts } = setup({ now: () => t });
      const { cb, session } = await signIn(accounts);
      expect(setCookies(cb).find((c) => c.startsWith(`${SESSION_COOKIE}=`))).toContain(`Max-Age=${400 * DAY}`);
      t = NOW + 399 * DAY;
      const res = (await me(accounts, session!))!;
      expect(cookieValue(res, SESSION_COOKIE)).toBe(session);
      expect(res.headers.get('set-cookie')).toContain(`Max-Age=${400 * DAY}`);
      t += 399 * DAY;
      expect((await (await me(accounts, session!))!.json()).user).not.toBeNull();
    });

    it('une session expirée ne revient pas', async () => {
      let t = NOW;
      const { accounts } = setup({ now: () => t });
      const { session } = await signIn(accounts);
      t = NOW + 400 * DAY;
      const res = (await me(accounts, session!))!;
      expect((await res.json()).user).toBeNull();
      expect(setCookies(res)).toEqual([]);
    });

    it('le ticket de la coquille native, présenté comme cookie, n’est pas prolongé', async () => {
      let t = NOW;
      const { accounts, store } = setup({ now: () => t });
      const user = await store.createUser('strava', '7', 'A', true);
      const ticket = 'b'.repeat(64);
      await store.createSession(await sha256Hex(ticket), user.id, NOW + 120);
      expect(setCookies((await me(accounts, ticket))!)).toEqual([]);
      t = NOW + 121;
      expect((await (await me(accounts, ticket))!.json()).user).toBeNull();
    });
  });

  it('la déconnexion efface la session', async () => {
    const { accounts } = setup();
    const { session } = await signIn(accounts);
    const cookie = `${SESSION_COOKIE}=${session}`;
    const out = (await accounts.handle(post('/api/auth/logout', {}, cookie)))!;
    expect(out.headers.get('set-cookie')).toContain('Max-Age=0');
    expect(await accounts.resolveUser(new Request(`${ORIGIN}/x`, { headers: { cookie } }))).toBeUndefined();
  });

  it("refuse les modifications sans l'en-tête anti-CSRF ou depuis un autre site", async () => {
    const { accounts } = setup();
    const { session } = await signIn(accounts);
    const cookie = `${SESSION_COOKIE}=${session}`;
    expect((await accounts.handle(post('/api/auth/profile', { displayName: 'X' }, cookie, {})))!.status).toBe(403);
    expect((await accounts.handle(post('/api/auth/profile', { displayName: 'X' }, cookie, { [CSRF_HEADER]: '1', origin: 'https://evil.example' })))!.status).toBe(403);
    expect((await accounts.handle(post('/api/auth/profile', { displayName: '' }, cookie)))!.status).toBe(400);
  });

  it('la connexion de développement est fermée par défaut', async () => {
    const { accounts } = setup();
    expect((await accounts.handle(post('/api/auth/dev-login', { name: 'Bot' })))!.status).toBe(404);
    expect(await accounts.resolveUser(new Request(`${ORIGIN}/api/world/ws?dev=Bot`))).toBeUndefined();
  });

  it('la connexion de développement ouvre une session par nom', async () => {
    const { accounts } = setup({ devLogin: true });
    const res = (await accounts.handle(post('/api/auth/dev-login', { name: 'Robot 1' })))!;
    expect(res.status).toBe(200);
    const cookie = `${SESSION_COOKIE}=${cookieValue(res, SESSION_COOKIE)}`;
    const a = await accounts.resolveUser(new Request(`${ORIGIN}/x`, { headers: { cookie } }));
    const b = await accounts.resolveUser(new Request(`${ORIGIN}/api/world/ws?dev=Robot%201`));
    expect(a).toMatchObject({ displayName: 'Robot 1', nameConfirmed: true });
    expect(b!.id).toBe(a!.id);
  });
});

describe('appareil qui porte les données d’un autre compte', () => {
  async function devServer() {
    let t = 1000;
    const store = createMemoryAccountStore(() => ++t);
    const { accounts } = setup({ store, devLogin: true });
    const login = async (name: string) => {
      const res = (await accounts.handle(post('/api/auth/dev-login', { name })))!;
      return { id: ((await res.json()) as { user: { id: string } }).user.id, cookie: `${SESSION_COOKIE}=${cookieValue(res, SESSION_COOKIE)}` };
    };
    const me = async (query: string, cookie?: string) =>
      (await (await accounts.handle(new Request(`${ORIGIN}/api/auth/me${query}`, cookie ? { headers: { cookie } } : undefined)))!.json()) as { adoptDevice?: boolean };
    return { store, login, me, now: () => t };
  }

  it('ses données rejoignent le compte ouvert après la disparition de l’autre', async () => {
    const t = await devServer();
    const old = await t.login('Ancien');
    const since = t.now();
    await t.store.deleteUser(old.id);
    const again = await t.login('De retour');
    expect((await t.me(`?device=${old.id}&since=${since}`, again.cookie)).adoptDevice).toBe(true);
  });

  it('sont remplacées quand l’autre compte existe encore, ou quand le compte connecté était déjà là', async () => {
    const t = await devServer();
    const settled = await t.login('Déjà là');
    const other = await t.login('Autre');
    const since = t.now();
    const newer = await t.login('Neuf');
    expect((await t.me(`?device=${other.id}&since=${since}`, newer.cookie)).adoptDevice).toBeUndefined();
    await t.store.deleteUser(other.id);
    expect((await t.me(`?device=${other.id}&since=${since}`, settled.cookie)).adoptDevice).toBeUndefined();
  });

  it('ne dit rien sans session, sans date, pour le même compte ou sur une demande mal formée', async () => {
    const t = await devServer();
    const me = await t.login('Moi');
    expect((await t.me('?device=disparu&since=0')).adoptDevice).toBeUndefined();
    for (const query of ['', '?device=disparu', '?device=disparu&since=', '?device=disparu&since=-1', '?device=disparu&since=hier', `?device=${'x'.repeat(65)}&since=0`, `?device=${me.id}&since=0`]) {
      expect([query, (await t.me(query, me.cookie)).adoptDevice]).toEqual([query, undefined]);
    }
  });
});

describe('noms', () => {
  it('propose prénom et initiale, jamais le nom complet', () => {
    expect(suggestedName({ firstname: 'Tom', lastname: 'licha' })).toBe('Tom L.');
    expect(suggestedName({ firstname: 'Élodie' })).toBe('Élodie');
    expect(suggestedName({})).toBe('Coureur');
  });

  it('nettoie un nom saisi et refuse les noms vides ou trop longs', () => {
    expect(cleanName(' Tom​  L. \n')).toBe('Tom L.');
    expect(cleanName('a'.repeat(32))).toHaveLength(32);
    expect(cleanName('a'.repeat(33))).toBeUndefined();
    expect(cleanName('   ')).toBeUndefined();
    expect(cleanName(42)).toBeUndefined();
  });

  it('lit un cookie parmi d’autres', () => {
    const req = new Request(ORIGIN, { headers: { cookie: 'a=1; mm_session=xyz ; b=2' } });
    expect(readCookie(req, 'mm_session')).toBe('xyz');
    expect(readCookie(req, 'c')).toBeUndefined();
  });
});

describe('envoi à Strava sur le compte du coureur', () => {
  async function signedIn() {
    const uploads: string[] = [];
    const store = createMemoryAccountStore();
    const f = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const u = String(input);
      if (u.endsWith('/oauth/token')) return stravaTokens();
      if (u.endsWith('/uploads')) {
        uploads.push(new Headers(init?.headers).get('authorization') ?? '');
        return new Response(JSON.stringify({ id_str: '9', activity_id: 77, status: 'ready' }), { status: 201 });
      }
      return new Response('{}', { status: 404 });
    }) as typeof fetch;
    const accounts = createAccounts({ store, clientId: '123', clientSecret: 'secret', now: () => NOW, fetch: f });
    const strava = createUserStrava(accounts, { clientId: '123', clientSecret: 'secret', now: () => NOW, fetch: f, sleep: async () => {} });
    const { session } = await signIn(accounts);
    return { strava, uploads, cookie: `${SESSION_COOKIE}=${session}` };
  }

  it("sans compte, rien n'est proposé : seul l'export FIT reste", async () => {
    const { strava } = await signedIn();
    const status = await (await strava(new Request(`${ORIGIN}/api/strava/status`)))!.json();
    expect(status).toMatchObject({ configured: false, connected: false });
    const up = (await strava(post('/api/strava/upload', {})))!;
    expect(up.status).toBe(401);
  });

  it('connecté, la sortie part avec les jetons du coureur', async () => {
    const { strava, uploads, cookie } = await signedIn();
    const status = await (await strava(new Request(`${ORIGIN}/api/strava/status`, { headers: { cookie } })))!.json();
    expect(status).toMatchObject({ configured: true, connected: true });
    const req = new Request(`${ORIGIN}/api/strava/upload?name=Sortie&externalId=x1`, {
      method: 'POST',
      headers: { cookie, origin: ORIGIN, [CSRF_HEADER]: '1' },
      body: new Uint8Array([1, 2, 3]),
    });
    const res = (await strava(req))!;
    expect(await res.json()).toMatchObject({ activityId: '77' });
    expect(uploads).toEqual(['Bearer acc']);
  });

  it("un accès Strava à renouveler passe par la connexion des comptes, dans une fenêtre qui se referme", async () => {
    const { strava, cookie } = await signedIn();
    const res = (await strava(post('/api/strava/login', {}, cookie)))!;
    expect(await res.json()).toEqual({ url: `${ORIGIN}/api/auth/login?popup=1` });
  });

  it('la connexion en fenêtre prévient la page et ouvre la session', async () => {
    const { accounts } = setup();
    const login = (await accounts.handle(new Request(`${ORIGIN}/api/auth/login?popup=1`)))!;
    const state = new URL(login.headers.get('location')!).searchParams.get('state')!;
    const oauth = cookieValue(login, 'mm_oauth')!;
    expect(oauth).toBe(`${state}.p`);
    const cb = (await accounts.handle(
      new Request(`${ORIGIN}/api/auth/callback?state=${state}&code=abc`, { headers: { cookie: `mm_oauth=${oauth}` } }),
    ))!;
    expect(cb.status).toBe(200);
    expect(await cb.text()).toContain("postMessage('strava-connected'");
    expect(cookieValue(cb, SESSION_COOKIE)).toMatch(/^[0-9a-f]{64}$/);
  });
});

describe("connexion par l'app Strava (Android)", () => {
  it("?via=app envoie vers l'adresse mobile de Strava, que l'app intercepte", async () => {
    const { accounts } = setup();
    const app = (await accounts.handle(new Request(`${ORIGIN}/api/auth/login?via=app`)))!;
    expect(app.headers.get('location')).toMatch(/^https:\/\/www\.strava\.com\/oauth\/mobile\/authorize\?/);
    const web = (await accounts.handle(new Request(`${ORIGIN}/api/auth/login`)))!;
    expect(web.headers.get('location')).toMatch(/^https:\/\/www\.strava\.com\/oauth\/authorize\?/);
    // Jamais pour la fenêtre de renouvellement : l'app rendrait la main au navigateur, pas à elle.
    const popup = (await accounts.handle(new Request(`${ORIGIN}/api/auth/login?via=app&popup=1`)))!;
    expect(popup.headers.get('location')).toMatch(/\/oauth\/authorize\?/);
  });

  it('le retour dans un autre navigateur explique quoi faire', async () => {
    const { accounts } = setup();
    const res = (await accounts.handle(new Request(`${ORIGIN}/api/auth/callback?state=abc&code=x`)))!;
    expect(res.status).toBe(400);
    expect(await res.text()).toContain('autre navigateur');
  });

  it("ne passe par l'app que sur Android, et repasse par le web après un essai resté sans suite", () => {
    const android = { userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 Chrome/131 Mobile Safari/537.36' };
    const iphone = { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile Safari/604.1' };
    const desktop = { userAgent: 'Mozilla/5.0 (X11; Linux x86_64) Chrome/131 Safari/537.36', platform: 'Linux' };
    const now = 1_000_000_000;
    expect(prefersStravaApp(android, undefined, now)).toBe(true);
    expect(prefersStravaApp({ userAgent: '', platform: 'Android' }, undefined, now)).toBe(true);
    expect(prefersStravaApp(iphone, undefined, now)).toBe(false);
    expect(prefersStravaApp(desktop, undefined, now)).toBe(false);
    expect(prefersStravaApp(android, now - 60_000, now)).toBe(false); // essai il y a une minute, toujours pas connecté
    expect(prefersStravaApp(android, now - APP_RETRY_MS - 1, now)).toBe(true);
  });
});

describe('coquille native : connexion dans une session d’authentification système', () => {
  async function nativeSignIn(accounts: ReturnType<typeof setup>['accounts'], query = 'code=abc') {
    const login = (await accounts.handle(new Request(`${ORIGIN}/api/auth/login?native=1`)))!;
    const state = new URL(login.headers.get('location')!).searchParams.get('state')!;
    const oauth = cookieValue(login, 'mm_oauth')!;
    expect(oauth).toBe(`${state}.n`);
    return (await accounts.handle(new Request(`${ORIGIN}/api/auth/callback?state=${state}&${query}`, { headers: { cookie: `mm_oauth=${oauth}` } })))!;
  }

  it('rend un ticket à l’app, sans session dans le navigateur système ; le ticket ouvre une session une seule fois', async () => {
    const { accounts } = setup();
    const cb = await nativeSignIn(accounts);
    const to = new URL(cb.headers.get('location')!);
    expect(`${to.protocol}//${to.host}`).toBe('moulinette://auth');
    expect(cookieValue(cb, SESSION_COOKIE)).toBeUndefined();
    const ticket = to.searchParams.get('ticket')!;
    expect(ticket).toMatch(/^[0-9a-f]{64}$/);

    const res = (await accounts.handle(post('/api/auth/redeem', { ticket })))!;
    expect(res.status).toBe(200);
    const session = cookieValue(res, SESSION_COOKIE)!;
    expect(session).toMatch(/^[0-9a-f]{64}$/);
    expect(session).not.toBe(ticket);
    const me = await (await accounts.handle(new Request(`${ORIGIN}/api/auth/me`, { headers: { cookie: `${SESSION_COOKIE}=${session}` } })))!.json();
    expect(me.user).toBeTruthy();
    // Rejoué : refusé.
    expect((await accounts.handle(post('/api/auth/redeem', { ticket })))!.status).toBe(400);
  });

  it('refus chez Strava : l’app est prévenue', async () => {
    const { accounts } = setup();
    const cb = await nativeSignIn(accounts, 'error=access_denied');
    expect(cb.headers.get('location')).toBe('moulinette://auth?error=denied');
  });

  it('l’échange exige l’en-tête anti-CSRF et un ticket bien formé', async () => {
    const { accounts } = setup();
    expect((await accounts.handle(post('/api/auth/redeem', { ticket: 'a'.repeat(64) }, undefined, {})))!.status).toBe(403);
    expect((await accounts.handle(post('/api/auth/redeem', { ticket: 'pas un ticket' })))!.status).toBe(400);
    expect((await accounts.handle(post('/api/auth/redeem', { ticket: 'a'.repeat(64) })))!.status).toBe(400);
  });
});

describe('personnage proposé d’après Strava', () => {
  const athlete = (sex?: string) => ({ id: 4242, firstname: 'lea', lastname: 'martin', ...(sex ? { sex } : {}) });
  const userId = async (accounts: ReturnType<typeof setup>['accounts'], session: string | undefined) =>
    (await (await accounts.handle(new Request(`${ORIGIN}/api/auth/me`, { headers: { cookie: `${SESSION_COOKIE}=${session}` } })))!.json()).user.id as string;

  it('compte neuf : « f » si Strava dit F, « none » sinon ; le sexe n’est pas gardé avec les jetons', async () => {
    for (const [sex, hint] of [['F', 'f'], ['M', 'none'], [undefined, 'none']] as const) {
      const { accounts, store } = setup({}, () => stravaTokens(athlete(sex)));
      const { session } = await signIn(accounts);
      const id = await userId(accounts, session);
      expect(await store.figureHint(id)).toBe(hint);
      expect(await store.loadStravaTokens(id)).not.toHaveProperty('sex');
    }
  });

  it('compte existant jamais demandé : pris à la reconnexion ; déjà répondu : inchangé', async () => {
    let sex = 'M';
    const { accounts, store } = setup({}, () => stravaTokens(athlete(sex)));
    const id = await userId(accounts, (await signIn(accounts)).session);
    expect(await store.figureHint(id)).toBe('none');
    sex = 'F';
    await signIn(accounts);
    expect(await store.figureHint(id)).toBe('none'); // déjà décidé : rien ne change
    const fresh = setup({}, () => stravaTokens(athlete('F')));
    const created = await fresh.store.createUser('strava', '4242', 'Léa M.', true); // ouvert avant la proposition
    expect(await fresh.store.figureHint(created.id)).toBeNull();
    await signIn(fresh.accounts);
    expect(await fresh.store.figureHint(created.id)).toBe('f');
  });

  it('compte de développement : « sex: F » pose la proposition à la création', async () => {
    const { accounts, store } = setup({ devLogin: true });
    const res = (await accounts.handle(post('/api/auth/dev-login', { name: 'Léa', sex: 'F' })))!;
    const { user } = await res.json();
    expect(await store.figureHint(user.id)).toBe('f');
    const plain = await (await accounts.handle(post('/api/auth/dev-login', { name: 'Robot' })))!.json();
    expect(await store.figureHint(plain.user.id)).toBeNull();
  });
});

describe('GET / POST /api/strava/figure-hint', () => {
  async function withStrava(athleteRes: () => Response) {
    const store = createMemoryAccountStore();
    const calls: string[] = [];
    const f = (async (input: RequestInfo | URL) => {
      const url = String(input);
      calls.push(url);
      if (url.endsWith('/oauth/token')) return stravaTokens({ id: 4242, firstname: 'lea', lastname: 'martin' });
      if (url.endsWith('/api/v3/athlete')) return athleteRes();
      return new Response('{}', { status: 404 });
    }) as typeof fetch;
    const accounts = createAccounts({ store, clientId: '123', clientSecret: 'secret', now: () => NOW, fetch: f });
    const strava = createUserStrava(accounts, { clientId: '123', clientSecret: 'secret', now: () => NOW, fetch: f, sleep: async () => {} });
    const { session } = await signIn(accounts);
    const cookie = `${SESSION_COOKIE}=${session}`;
    const id = (await (await accounts.handle(new Request(`${ORIGIN}/api/auth/me`, { headers: { cookie } })))!.json()).user.id as string;
    const get = async () => (await strava(new Request(`${ORIGIN}/api/strava/figure-hint`, { headers: { cookie } })))!;
    return { store, strava, calls, cookie, id, get };
  }
  const athleteCalls = (calls: string[]) => calls.filter((c) => c.endsWith('/api/v3/athlete')).length;

  it('rend la proposition gardée sans appeler Strava', async () => {
    const s = await withStrava(() => new Response('{}', { status: 500 }));
    await s.store.setFigureHint(s.id, 'f');
    expect(await (await s.get()).json()).toEqual({ figure: 'f' });
    await s.store.setFigureHint(s.id, 'none');
    expect(await (await s.get()).json()).toEqual({ figure: null });
    expect(athleteCalls(s.calls)).toBe(0);
  });

  it('jamais demandé : lit le profil Strava une fois et le retient', async () => {
    const s = await withStrava(() => new Response(JSON.stringify({ id: 4242, sex: 'F' }), { status: 200 }));
    (s.store as unknown as { hints: Map<string, string> }).hints.delete(s.id);
    expect(await (await s.get()).json()).toEqual({ figure: 'f' });
    expect(await (await s.get()).json()).toEqual({ figure: 'f' });
    expect(athleteCalls(s.calls)).toBe(1);
    expect(await s.store.figureHint(s.id)).toBe('f');
  });

  it('Strava en erreur : rien à proposer, et la question reste ouverte', async () => {
    for (const status of [500, 401]) {
      const s = await withStrava(() => new Response('{}', { status }));
      (s.store as unknown as { hints: Map<string, string> }).hints.delete(s.id);
      const res = await s.get();
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ figure: null });
      expect(await s.store.figureHint(s.id)).toBeNull();
      expect(await s.store.loadStravaTokens(s.id)).toBeDefined(); // les jetons restent
    }
  });

  it('sans compte : 401 ; « déjà répondu » exige l’en-tête anti-CSRF', async () => {
    const s = await withStrava(() => new Response('{}', { status: 500 }));
    expect((await s.strava(new Request(`${ORIGIN}/api/strava/figure-hint`)))!.status).toBe(401);
    await s.store.setFigureHint(s.id, 'f');
    expect((await s.strava(post('/api/strava/figure-hint', {}, s.cookie, {})))!.status).toBe(403);
    expect(await s.store.figureHint(s.id)).toBe('f');
    const ok = (await s.strava(post('/api/strava/figure-hint', {}, s.cookie)))!;
    expect(await ok.json()).toEqual({ ok: true });
    expect(await s.store.figureHint(s.id)).toBe('none');
  });
});

describe('déménagement : la session suit le cycliste sur la nouvelle adresse', () => {
  const NEW = 'https://neuve.example';
  const visit = (url: string, cookie?: string) => new Request(url, cookie ? { headers: { cookie } } : {});

  /** Cycliste connecté à l'ancienne adresse, redirigé : la réponse de départ et l'adresse d'arrivée. */
  async function leaving(accounts: ReturnType<typeof setup>['accounts'], path = '/?renderer=webgl2') {
    const { session } = await signIn(accounts);
    const res = (await accounts.moveSession(visit(ORIGIN + path, `${SESSION_COOKIE}=${session}`), NEW))!;
    return { session: session!, res, to: res.headers.get('location')! };
  }
  const meOf = async (accounts: ReturnType<typeof setup>['accounts'], session: string | undefined) =>
    ((await (await accounts.handle(visit(`${NEW}/api/auth/me`, `${SESSION_COOKIE}=${session}`)))!.json()) as { user: unknown }).user;

  it('sans session, rien à emporter', async () => {
    const { accounts } = setup();
    expect(await accounts.moveSession(visit(`${ORIGIN}/`), NEW)).toBeUndefined();
    expect(await accounts.moveSession(visit(`${ORIGIN}/`, `${SESSION_COOKIE}=${'a'.repeat(64)}`), NEW)).toBeUndefined();
  });

  it('arrive connecté, à la même page, avec une session neuve', async () => {
    const { accounts } = setup();
    const { res, to, session } = await leaving(accounts);
    expect(res.status).toBe(302);
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(res.headers.get('referrer-policy')).toBe('no-referrer');
    expect(to.startsWith(`${NEW}/api/auth/move?ticket=`)).toBe(true);
    const arrived = (await accounts.handle(visit(to)))!;
    expect(arrived.status).toBe(302);
    expect(arrived.headers.get('location')).toBe('/?renderer=webgl2');
    expect(arrived.headers.get('cache-control')).toBe('no-store');
    const carried = cookieValue(arrived, SESSION_COOKIE);
    expect(carried).not.toBe(session);
    expect(await meOf(accounts, carried)).toMatchObject({ displayName: 'Tom L.' });
  });

  it('une seule fois par navigateur : après une déconnexion là-bas, l’ancien lien ne reconnecte pas', async () => {
    const { accounts } = setup();
    const { res, session } = await leaving(accounts);
    const moved = setCookies(res).find((c) => c.startsWith('mm_moved='))!;
    expect(moved).toContain('HttpOnly');
    expect(await accounts.moveSession(visit(`${ORIGIN}/`, `${SESSION_COOKIE}=${session}; mm_moved=1`), NEW)).toBeUndefined();
  });

  it('la session d’avant reste : un onglet en pleine sortie à l’ancienne adresse n’est pas déconnecté', async () => {
    const { accounts } = setup();
    const { session } = await leaving(accounts);
    expect(await meOf(accounts, session)).not.toBeNull();
  });

  it('le ticket ne sert qu’une fois, et jamais de session', async () => {
    const { accounts } = setup();
    const { to } = await leaving(accounts);
    const ticket = new URL(to).searchParams.get('ticket')!;
    expect(await meOf(accounts, ticket)).toBeNull();
    await accounts.handle(visit(to));
    const again = (await accounts.handle(visit(to)))!;
    expect(again.status).toBe(302);
    expect(cookieValue(again, SESSION_COOKIE)).toBeUndefined();
  });

  it('un ticket expiré (2 minutes) ne connecte pas', async () => {
    let time = NOW;
    const { accounts } = setup({ now: () => time });
    const { to } = await leaving(accounts);
    time += 121;
    expect(cookieValue((await accounts.handle(visit(to)))!, SESSION_COOKIE)).toBeUndefined();
  });

  it('une vraie session n’est pas un ticket : un lien ne peut pas en faire entrer une durablement', async () => {
    const { accounts } = setup();
    const { session } = await signIn(accounts);
    const res = (await accounts.handle(visit(`${NEW}/api/auth/move?ticket=${session}&to=/`)))!;
    expect(cookieValue(res, SESSION_COOKIE)).toBeUndefined();
    expect(await meOf(accounts, session)).not.toBeNull();
  });

  it('une base qui flanche à l’arrivée mène à l’application, et le ticket reste bon', async () => {
    const { accounts, store } = setup();
    const { to } = await leaving(accounts);
    const create = store.createSession;
    store.createSession = async () => Promise.reject(new Error('D1'));
    const failed = (await accounts.handle(visit(to)))!;
    expect(failed.status).toBe(302);
    expect(failed.headers.get('location')).toBe('/?renderer=webgl2');
    expect(cookieValue(failed, SESSION_COOKIE)).toBeUndefined();
    store.createSession = create;
    expect(cookieValue((await accounts.handle(visit(to)))!, SESSION_COOKIE)).toBeDefined();
  });

  it('ne remplace jamais une session déjà ouverte sur la nouvelle adresse', async () => {
    const { accounts } = setup();
    const { to } = await leaving(accounts);
    const mine = (await signIn(accounts)).session;
    const res = (await accounts.handle(visit(to, `${SESSION_COOKIE}=${mine}`)))!;
    expect(res.status).toBe(302);
    expect(cookieValue(res, SESSION_COOKIE)).toBeUndefined();
  });

  it('ne renvoie jamais hors du site', async () => {
    const { accounts } = setup();
    for (const to of ['//evil.example/x', '/.//evil.example/x', 'https://evil.example/x', '/\\evil.example/x', 'evil', '', '//', '///', '/\\', '//[']) {
      const res = (await accounts.handle(visit(`${NEW}/api/auth/move?ticket=nul&to=${encodeURIComponent(to)}`)))!;
      expect(res.headers.get('location'), to).toBe('/');
    }
  });
});

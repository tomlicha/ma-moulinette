/**
 * Comptes Ma Moulinette, ouverts par la connexion Strava : un compte par athlète Strava, une session par appareil.
 * Gestionnaire `Request` → `Response`, indépendant de l'hébergeur (le Worker lui donne D1 ; les tests, la mémoire).
 *
 * Le nom montré aux autres coureurs est celui du compte, pas celui de Strava : Strava le pré-remplit (« Tom L. »),
 * le coureur le valide ou le change. Les conditions de l'API Strava interdisent de montrer à un autre utilisateur les
 * données d'un athlète ; on ne montre donc ni photo ni activité Strava.
 */
import { homePath } from './home';
import { tr } from '../shared/i18n/tr';
import type { User } from '../shared/protocol/user';
import { authorizeUrl, exchangeCode, StravaError, type ClientConfig, type Fetch, type Tokens } from '../infra/export/strava/api';
import { hasCsrfHeader } from '../shared/protocol/csrf';

export const AUTH_PREFIX = '/api/auth/';
export const SESSION_COOKIE = 'mm_session';
const OAUTH_COOKIE = 'mm_oauth';
/** Posé à l'ancienne adresse : la session y a déjà été emportée, une fois (`moveSession`). */
const MOVED_COOKIE = 'mm_moved';
/** Sous ce préfixe, le ticket de déménagement ne vaut pas une session, et aucune session ne vaut un ticket. */
const MOVE_TICKET = 'move:';
/** Même en-tête anti-CSRF que la passerelle Strava et la synchronisation (src/shared/protocol/csrf.ts). */
export { CSRF_HEADER } from '../shared/protocol/csrf';
/**
 * Durée d'une session depuis la dernière ouverture de l'application (`/api/auth/me` la repousse) : le maximum qu'un
 * navigateur accorde à un cookie. Personne ne doit avoir à se reconnecter à la main en se servant de l'application.
 */
export const SESSION_TTL_S = 400 * 24 * 3600;
const OAUTH_TTL_S = 600;
/**
 * Coquille native : la connexion Strava se fait dans une session d'authentification système (Google refuse les WebView
 * intégrées), dont les cookies ne sont pas ceux de la WebView. Le retour rend donc à l'app un ticket à usage unique,
 * qu'elle échange contre sa session (`redeem`). Le ticket n'arrive qu'à la session qui a ouvert la connexion.
 */
export const NATIVE_RETURN = 'moulinette://auth';
const TICKET_TTL_S = 120;
export const NAME_MAX = 32;
/** En dessous, un code se devinerait : la démonstration reste fermée. */
export const DEMO_CODE_MIN = 16;
const DEMO_NAME = 'Coureur démo';

export type { User };

export type Provider = 'strava' | 'dev' | 'demo';

export interface AccountStore {
  userByIdentity(provider: Provider, subject: string): Promise<User | undefined>;
  createUser(provider: Provider, subject: string, displayName: string, nameConfirmed: boolean): Promise<User>;
  setDisplayName(userId: string, displayName: string): Promise<void>;
  createSession(tokenHash: string, userId: string, expiresAt: number): Promise<void>;
  /** Utilisateur d'une session encore valide à l'instant `now` (secondes epoch). */
  userBySession(tokenHash: string, now: number): Promise<User | undefined>;
  deleteSession(tokenHash: string): Promise<void>;
  /** Repousse à `expiresAt` une session encore valide à `validAt` ; `false` si elle ne l'est pas. */
  renewSession(tokenHash: string, validAt: number, expiresAt: number): Promise<boolean>;
  /** Date d'ouverture du compte, millisecondes epoch ; `undefined` s'il n'existe pas ou plus. */
  userCreatedAt(userId: string): Promise<number | undefined>;
  /** Ferme toutes les sessions du compte, sur tous les appareils. */
  deleteSessionsOf(userId: string): Promise<void>;
  /** Efface le compte et tout ce qui s'y rattache (identités, sessions, jetons, données synchronisées, amis, services reliés). */
  deleteUser(userId: string): Promise<void>;
  saveStravaTokens(userId: string, tokens: Tokens | undefined): Promise<void>;
  loadStravaTokens(userId: string): Promise<Tokens | undefined>;
  /** Personnage à proposer d'après Strava : `f`, `none` (rien à proposer, ou déjà répondu), `null` (jamais demandé). */
  figureHint(userId: string): Promise<FigureHint | null>;
  setFigureHint(userId: string, hint: FigureHint): Promise<void>;
}

export type FigureHint = 'f' | 'none';

/** Ce que le sexe du profil Strava fait proposer. */
export const hintOf = (sex: Tokens['sex']): FigureHint => (sex === 'F' ? 'f' : 'none');

export interface AccountOptions {
  store: AccountStore;
  /** Absents : la connexion Strava répond « non configurée ». */
  clientId?: string;
  clientSecret?: string;
  /**
   * Origine publique de l'application (`https://…`), pour l'adresse de retour Strava et les redirections. Absente :
   * celle de la requête. Utile derrière un mandataire (serveur de dev Vite devant `wrangler dev`).
   */
  publicOrigin?: string;
  /** Connexion sans Strava, par simple nom : pour le développement local seulement, jamais en ligne. */
  devLogin?: boolean;
  /**
   * Code du compte de démonstration (vérification App Store, secret `DEMO_LOGIN_CODE`) : il ouvre un compte sans Strava,
   * que les autres coureurs ne voient jamais. Absent ou de moins de `DEMO_CODE_MIN` caractères : pas de démonstration.
   */
  demoCode?: string | undefined;
  fetch?: Fetch;
  /** Secondes epoch. */
  now?: () => number;
}

const enc = new TextEncoder();
const hex = (b: ArrayBuffer | Uint8Array) =>
  [...(b instanceof Uint8Array ? b : new Uint8Array(b))].map((x) => x.toString(16).padStart(2, '0')).join('');

export async function sha256Hex(s: string): Promise<string> {
  return hex(await crypto.subtle.digest('SHA-256', enc.encode(s)));
}

export function randomToken(bytes = 32): string {
  return hex(crypto.getRandomValues(new Uint8Array(bytes)));
}

/** Comparaison en temps constant. */
export function safeEqual(a: string, b: string): boolean {
  const x = enc.encode(a);
  const y = enc.encode(b);
  let diff = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return diff === 0;
}

export function readCookie(req: Request, name: string): string | undefined {
  for (const part of (req.headers.get('cookie') ?? '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === name) return part.slice(i + 1).trim();
  }
  return undefined;
}

export function cookie(name: string, value: string, maxAgeS: number, path = '/'): string {
  return `${name}=${value}; Path=${path}; Max-Age=${maxAgeS}; HttpOnly; Secure; SameSite=Lax`;
}

/**
 * Nom proposé à partir de Strava : prénom et initiale du nom (« Tom L. »). Le nom complet n'est jamais proposé :
 * le coureur l'écrit lui-même s'il le veut.
 */
export function suggestedName(t: Pick<Tokens, 'firstname' | 'lastname'>): string {
  const raw = (t.firstname ?? '').trim();
  const first = raw.charAt(0).toUpperCase() + raw.slice(1);
  const initial = (t.lastname ?? '').trim().charAt(0);
  const name = [first, initial && `${initial.toUpperCase()}.`].filter(Boolean).join(' ');
  return cleanName(name) ?? 'Coureur';
}

/** Ce qui est gardé des jetons d'un compte : le nom de l'athlète n'a servi qu'à proposer le nom du compte. */
export function keptTokens({ accessToken, refreshToken, expiresAt, athleteId }: Tokens): Tokens {
  return { accessToken, refreshToken, expiresAt, ...(athleteId ? { athleteId } : {}) };
}

/** Nom affichable : espaces resserrés, sans caractère de contrôle, 1 à `NAME_MAX` caractères ; sinon `undefined`. */
export function cleanName(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const name = raw.normalize('NFC').replace(/[\p{Cc}\p{Cf}]/gu, '').replace(/\s+/g, ' ').trim();
  if (!name || [...name].length > NAME_MAX) return undefined;
  return name;
}

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } });

const page = (message: string, status: number) =>
  new Response(
    `<!doctype html><meta charset="utf-8"><title>Ma Moulinette</title><body style="font:16px system-ui;padding:2rem">` +
      `<p>${message}</p><p><a href="${homePath()}">${tr('Revenir à l’application')}</a></p>`,
    { status, headers: { 'content-type': 'text/html; charset=utf-8' } },
  );

function redirect(to: string, cookies: string[] = []): Response {
  const headers = new Headers({ location: to });
  for (const c of cookies) headers.append('set-cookie', c);
  return new Response(null, { status: 302, headers });
}

/** Une redirection qui porte un ticket ou une session : ni gardée en cache, ni transmise en « Referer ». */
function once(res: Response): Response {
  res.headers.set('cache-control', 'no-store');
  res.headers.set('referrer-policy', 'no-referrer');
  return res;
}

/** `to` s'il désigne une page de ce site, sinon l'accueil : jamais une redirection vers ailleurs. */
function localPath(to: string | null, origin: string): string {
  // `//`, `/\\` … : illisibles comme adresses, `new URL` lèverait.
  if (!to?.startsWith('/') || !URL.canParse(to, origin)) return '/';
  const url = new URL(to, origin);
  return url.origin === origin && !url.pathname.startsWith('//') ? url.pathname + url.search : '/';
}

export function createAccounts(opts: AccountOptions) {
  const f: Fetch = opts.fetch ?? ((...a) => fetch(...a));
  const now = opts.now ?? (() => Math.floor(Date.now() / 1000));
  const cfg: ClientConfig | undefined =
    opts.clientId && opts.clientSecret ? { clientId: opts.clientId, clientSecret: opts.clientSecret } : undefined;
  const { store } = opts;
  const demoCode = (opts.demoCode?.length ?? 0) >= DEMO_CODE_MIN ? opts.demoCode : undefined;

  const originOf = (req: Request) => opts.publicOrigin?.replace(/\/$/, '') ?? new URL(req.url).origin;

  function sameOrigin(req: Request): boolean {
    const origin = req.headers.get('origin');
    if (!origin) return true;
    const host = new URL(origin).host;
    return host === new URL(req.url).host || (!!opts.publicOrigin && host === new URL(opts.publicOrigin).host);
  }

  /** Requête qui modifie quelque chose : même origine et en-tête anti-CSRF. */
  const mutating = (req: Request) => req.method === 'POST' && sameOrigin(req) && hasCsrfHeader(req);

  const sessionCookie = (token: string) => cookie(SESSION_COOKIE, token, SESSION_TTL_S);

  async function openSession(userId: string): Promise<string> {
    const token = randomToken();
    await store.createSession(await sha256Hex(token), userId, now() + SESSION_TTL_S);
    return sessionCookie(token);
  }

  /**
   * Repousse la session de la requête et rend le cookie à reposer. Une session qui expire avant la durée d'un ticket
   * natif n'est pas repoussée : un ticket présenté comme cookie ne doit pas devenir une session.
   */
  async function renewedCookie(req: Request): Promise<string | undefined> {
    const token = readCookie(req, SESSION_COOKIE)!;
    const renewed = await store.renewSession(await sha256Hex(token), now() + TICKET_TTL_S, now() + SESSION_TTL_S);
    return renewed ? sessionCookie(token) : undefined;
  }

  /** L'utilisateur de la requête, d'après son cookie de session. */
  async function userOf(req: Request): Promise<User | undefined> {
    const token = readCookie(req, SESSION_COOKIE);
    if (!token || !/^[0-9a-f]{64}$/.test(token)) return undefined;
    return store.userBySession(await sha256Hex(token), now());
  }

  /**
   * Un appareil porte les données d'un autre compte que `userId`. Elles ne le rejoignent que si ce compte n'existe plus
   * et que celui-ci a été ouvert depuis leur dernière synchronisation : c'est le coureur qui revient après un
   * effacement. Sinon elles sont remplacées par celles du compte connecté, comme sur tout appareil qui en change.
   */
  async function adoptsDevice(userId: string, query: URLSearchParams): Promise<boolean> {
    const device = query.get('device');
    const since = query.get('since');
    if (!device || device === userId || device.length > 64 || !since || !/^\d{1,15}$/.test(since)) return false;
    if ((await store.userCreatedAt(device)) !== undefined) return false;
    const createdAt = await store.userCreatedAt(userId);
    return createdAt !== undefined && createdAt >= Number(since);
  }

  /** Connexion de développement : un compte par nom, nom déjà validé. */
  async function devUser(name: string): Promise<User> {
    return (await store.userByIdentity('dev', name)) ?? store.createUser('dev', name, name, true);
  }

  /**
   * Changement d'adresse : la session ne franchit pas les domaines. À l'ancienne, un cycliste connecté repart avec un
   * ticket (2 minutes, un seul usage) que `/api/auth/move` de la nouvelle échange contre une session. L'ancienne session
   * reste valable (un onglet en pleine sortie) ; `undefined` : rien à emporter.
   */
  async function moveSession(req: Request, toOrigin: string): Promise<Response | undefined> {
    if (readCookie(req, MOVED_COOKIE)) return undefined;
    const user = await userOf(req);
    if (!user) return undefined;
    const ticket = randomToken();
    await store.createSession(await sha256Hex(MOVE_TICKET + ticket), user.id, now() + TICKET_TTL_S);
    const url = new URL(req.url);
    const to = `${toOrigin}${AUTH_PREFIX}move?ticket=${ticket}&to=${encodeURIComponent(url.pathname + url.search)}`;
    return once(redirect(to, [cookie(MOVED_COOKIE, '1', SESSION_TTL_S)]));
  }

  /** L'arrivée : une session déjà ouverte ici n'est jamais remplacée. */
  async function moveIn(req: Request, url: URL): Promise<Response> {
    const to = localPath(url.searchParams.get('to'), url.origin);
    try {
      const hash = await sha256Hex(MOVE_TICKET + (url.searchParams.get('ticket') ?? ''));
      const user = await store.userBySession(hash, now());
      if (!user) return once(redirect(to));
      // La session s'ouvre avant que le ticket disparaisse : une base qui flanche ne le consomme pas pour rien.
      const cookies = (await userOf(req)) ? [] : [await openSession(user.id)];
      await store.deleteSession(hash);
      return once(redirect(to, cookies));
    } catch {
      // L'application plutôt qu'une page d'erreur ; au pire, le cycliste se reconnecte.
      return once(redirect(to));
    }
  }

  async function callback(req: Request, url: URL): Promise<Response> {
    if (!cfg) return page(tr('La connexion Strava n’est pas configurée.'), 503);
    const [expected = '', flag] = (readCookie(req, OAUTH_COOKIE) ?? '').split('.');
    const popup = flag === 'p';
    const native = flag === 'n';
    const clear = cookie(OAUTH_COOKIE, '', 0, AUTH_PREFIX);
    const state = url.searchParams.get('state') ?? '';
    if (!expected || !safeEqual(state, expected)) {
      // Cas typique sur Android : l'app Strava a rendu la main à un autre navigateur que celui de Ma Moulinette.
      return page(
        tr('Connexion non terminée : cette page ne retrouve pas ta demande (expirée, ou ouverte dans un autre navigateur que celui de Ma Moulinette). Reviens dans Ma Moulinette et touche de nouveau « Connect with Strava » : la connexion passera cette fois par la page web de Strava.'),
        400,
      );
    }
    const code = url.searchParams.get('code');
    if (url.searchParams.get('error') || !code) return redirect(native ? `${NATIVE_RETURN}?error=denied` : '/', [clear]);

    let tokens: Tokens;
    try {
      tokens = await exchangeCode(cfg, code, f);
    } catch (e) {
      // Strava refuse l'échange quand l'application a atteint son nombre d'athlètes autorisés.
      if (e instanceof StravaError && e.status === 403) {
        return page(tr('Toutes les places sont prises pour l’instant : l’application Strava a atteint son nombre de coureurs autorisés.'), 403);
      }
      return page(tr('Connexion Strava impossible : {e}', { e: String(e instanceof Error ? e.message : e) }), 502);
    }
    if (!tokens.athleteId) return page(tr('Strava n’a pas donné d’identifiant d’athlète.'), 502);

    const user =
      (await store.userByIdentity('strava', tokens.athleteId)) ??
      (await store.createUser('strava', tokens.athleteId, suggestedName(tokens), false));
    await store.saveStravaTokens(user.id, keptTokens(tokens));
    // Le personnage à proposer, une fois par compte (un compte déjà décidé ne change pas) ; le sexe n'est pas gardé.
    if ((await store.figureHint(user.id)) === null) await store.setFigureHint(user.id, hintOf(tokens.sex));
    if (native) {
      const ticket = randomToken();
      await store.createSession(await sha256Hex(ticket), user.id, now() + TICKET_TTL_S);
      return redirect(`${NATIVE_RETURN}?ticket=${ticket}`, [clear]);
    }
    const session = await openSession(user.id);
    if (!popup) return redirect(homePath(), [clear, session]);
    const res = new Response(
      `<!doctype html><meta charset="utf-8"><title>Strava</title><body style="font:16px system-ui;padding:2rem">` +
        `<p>${tr('Strava est connecté. Cette fenêtre va se fermer.')}</p>` +
        `<script>window.opener&&window.opener.postMessage('strava-connected',location.origin);setTimeout(()=>window.close(),800)</script>`,
      { headers: { 'content-type': 'text/html; charset=utf-8' } },
    );
    res.headers.append('set-cookie', clear);
    res.headers.append('set-cookie', session);
    return res;
  }

  async function handle(req: Request): Promise<Response | undefined> {
    const url = new URL(req.url);
    if (!url.pathname.startsWith(AUTH_PREFIX)) return undefined;
    const route = url.pathname.slice(AUTH_PREFIX.length);

    if (route === 'me' && req.method === 'GET') {
      const user = await userOf(req);
      const methods = { strava: !!cfg, dev: !!opts.devLogin, ...(demoCode ? { demo: true } : {}) };
      const adoptDevice = !!user && (await adoptsDevice(user.id, url.searchParams));
      const renewed = user && (await renewedCookie(req));
      // 200 même sans session : ne pas être connecté est un état normal, pas une erreur (et la console reste propre).
      return json({ user: user ?? null, methods, ...(adoptDevice ? { adoptDevice } : {}) }, 200, renewed ? { 'set-cookie': renewed } : {});
    }

    if (route === 'login' && req.method === 'GET') {
      if (!cfg) return page(tr('La connexion Strava n’est pas configurée : renseigner STRAVA_CLIENT_ID et STRAVA_CLIENT_SECRET.'), 503);
      const state = randomToken(16);
      // `?popup=1` : ouverte dans une fenêtre par l'envoi à Strava (accès Strava à renouveler) ; elle se refermera seule.
      const popup = url.searchParams.get('popup') === '1';
      // `?native=1` : ouverte par la coquille native, dans une session d'authentification système (retour par ticket).
      const native = url.searchParams.get('native') === '1' && !popup;
      // `?via=app` : passer par l'app Strava (Android). Jamais pour la fenêtre : l'app rendrait la main au navigateur, pas à elle.
      const viaApp = url.searchParams.get('via') === 'app' && !popup && !native;
      // `?zones=1` : le coureur importe ses zones cardiaques, une autorisation de plus.
      const to = authorizeUrl(cfg.clientId, `${originOf(req)}${AUTH_PREFIX}callback`, state, viaApp, url.searchParams.get('zones') === '1');
      const flagged = popup ? `${state}.p` : native ? `${state}.n` : state;
      return redirect(to, [cookie(OAUTH_COOKIE, flagged, OAUTH_TTL_S, AUTH_PREFIX)]);
    }

    if (route === 'callback' && req.method === 'GET') return callback(req, url);

    if (route === 'move' && req.method === 'GET') return moveIn(req, url);

    if (route === 'redeem') {
      // Ticket rendu à la coquille native par la connexion Strava : à usage unique, échangé contre une session.
      if (!mutating(req)) return json({ error: 'forbidden' }, 403);
      const body = (await req.json().catch(() => ({}))) as { ticket?: unknown };
      const ticket = typeof body.ticket === 'string' && /^[0-9a-f]{64}$/.test(body.ticket) ? body.ticket : undefined;
      const hash = ticket && (await sha256Hex(ticket));
      const user = hash ? await store.userBySession(hash, now()) : undefined;
      if (!hash || !user) return json({ error: 'invalid_ticket' }, 400);
      await store.deleteSession(hash);
      return json({ user }, 200, { 'set-cookie': await openSession(user.id) });
    }

    if (route === 'profile') {
      if (!mutating(req)) return json({ error: 'forbidden' }, 403);
      const user = await userOf(req);
      if (!user) return json({ error: 'not_signed_in' }, 401);
      const body = (await req.json().catch(() => ({}))) as { displayName?: unknown };
      const name = cleanName(body.displayName);
      if (!name) return json({ error: 'invalid_name', max: NAME_MAX }, 400);
      await store.setDisplayName(user.id, name);
      return json({ user: { ...user, displayName: name, nameConfirmed: true } });
    }

    if (route === 'logout') {
      if (!mutating(req)) return json({ error: 'forbidden' }, 403);
      const token = readCookie(req, SESSION_COOKIE);
      if (token) await store.deleteSession(await sha256Hex(token));
      return json({ signedIn: false }, 200, { 'set-cookie': cookie(SESSION_COOKIE, '', 0) });
    }

    if (route === 'demo-login') {
      if (!demoCode) return json({ error: 'not_found' }, 404);
      if (!mutating(req)) return json({ error: 'forbidden' }, 403);
      const body = (await req.json().catch(() => ({}))) as { code?: unknown };
      if (typeof body.code !== 'string' || !safeEqual(body.code.trim(), demoCode)) return json({ error: 'invalid_code' }, 403);
      // Un seul compte : supprimé par « Mes données », il renaît au code suivant.
      const user = (await store.userByIdentity('demo', 'review')) ?? (await store.createUser('demo', 'review', DEMO_NAME, true));
      return json({ user: { ...user, demo: true } }, 200, { 'set-cookie': await openSession(user.id) });
    }

    if (route === 'dev-login') {
      if (!opts.devLogin) return json({ error: 'not_found' }, 404);
      if (!mutating(req)) return json({ error: 'forbidden' }, 403);
      const body = (await req.json().catch(() => ({}))) as { name?: unknown; sex?: unknown };
      const name = cleanName(body.name);
      if (!name) return json({ error: 'invalid_name', max: NAME_MAX }, 400);
      const known = await store.userByIdentity('dev', name);
      const user = known ?? (await devUser(name));
      // Les scénarios de bout en bout jouent une coureuse : la proposition comme après une connexion Strava.
      if (!known && body.sex === 'F') await store.setFigureHint(user.id, 'f');
      return json({ user }, 200, { 'set-cookie': await openSession(user.id) });
    }

    return json({ error: 'not_found' }, 404);
  }

  /**
   * L'utilisateur qui ouvre la connexion temps réel. En développement, `?dev=<nom>` suffit (robots de test, plusieurs
   * coureurs dans un même navigateur).
   */
  async function resolveUser(req: Request): Promise<User | undefined> {
    if (opts.devLogin) {
      const name = cleanName(new URL(req.url).searchParams.get('dev'));
      if (name) return devUser(name);
    }
    return userOf(req);
  }

  return { handle, resolveUser, userOf, sameOrigin, store, mutating, originOf, moveSession };
}

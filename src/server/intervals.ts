/**
 * intervals.icu : séances planifiées vers l'application, séances de l'éditeur vers le calendrier, sorties FIT vers l'activité.
 * Connexion : OAuth 2.0 avec PKCE, l'échange du code se fait ici avec le secret de l'application. Le jeton, qui n'expire pas
 * et ne se renouvelle pas, est chiffré (AES-GCM) avant D1 et ne revient jamais au navigateur. Les comptes reliés avant OAuth
 * par une clé d'API personnelle continuent de marcher jusqu'à leur déconnexion.
 * Routes (sous `/api/integrations/intervals/`) : status, login, callback, disconnect, workouts, send, upload, zones.
 * Spécification : docs/integrations/intervals.md.
 */
import { homePath } from './home';
import { tr } from '../shared/i18n/tr';
import { IntervalsConversionError, toIntervalsText } from '../domain/workout/intervals.ts';
import { readWireWorkout } from '../domain/workout/wire.ts';
import {
  INTERVALS_SITE, IntervalsAuthenticationError, IntervalsClient, IntervalsHttpError, diagnoseIntervalsWorkout, mapIntervalsHrZones, mapIntervalsWorkout,
  type IntervalsCredential, type MappedIntervalsWorkout,
} from '../infra/integrations/intervals/index.ts';
import { cookie, randomToken, readCookie, safeEqual, type User } from './accounts.ts';
import { seal, unseal } from './credential-vault.ts';

export interface IntervalsStore {
  load(userId: string): Promise<string | undefined>;
  save(userId: string, encrypted: string): Promise<void>;
  remove(userId: string): Promise<void>;
}
interface Accounts { userOf(req: Request): Promise<User | undefined>; mutating(req: Request): boolean; originOf(req: Request): string }

export interface IntervalsConfig {
  clientId?: string;
  clientSecret?: string;
  /** Clé maître de chiffrement des jetons (32 caractères au moins), jamais stockée. */
  secret?: string;
  fetch?: typeof fetch;
}

const SECRET_NAME = 'INTERVALS_ENCRYPTION_KEY';
const ROOT = '/api/integrations/intervals/';
const MAX_FIT_BYTES = 10 * 1024 * 1024;
const AUTHORIZE_URL = `${INTERVALS_SITE}/oauth/authorize`;
const TOKEN_URL = `${INTERVALS_SITE}/api/oauth/token`;
/** Calendrier (lire les séances, en placer) et activités (déposer les sorties) ; WRITE comprend READ. */
const SCOPES = ['CALENDAR:WRITE', 'ACTIVITY:WRITE'];
/** Lire les zones cardiaques : demandé avec les autres, mais le cycliste peut s'en passer. */
const OPTIONAL_SCOPES = ['SETTINGS:READ'];
const OAUTH_COOKIE = 'mm_intervals';
const OAUTH_TTL_S = 600;
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

function validDate(v: unknown): v is string {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
}

const base64url = (bytes: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const challengeOf = async (verifier: string) => base64url(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));

/** Page de retour : prévient la fenêtre qui l'a ouverte et se ferme ; sans elle (connexion dans la même page), revient à l'application. */
const closePage = (message: string, status: number, connected: boolean) =>
  new Response(
    `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>intervals.icu</title><body style="font:16px system-ui;padding:2rem">` +
      `<p>${message}</p><p><a href="${homePath()}">${tr('Revenir à l’application')}</a></p>` +
      `<script>window.opener&&window.opener.postMessage(${JSON.stringify(connected ? 'intervals-connected' : 'intervals-failed')},location.origin);${connected ? 'setTimeout(()=>window.opener?window.close():location.replace("${homePath()}"),800)' : ''}</script>`,
    { status, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } },
  );

interface WorkoutDiagnostic {
  name: string;
  workoutKey?: string;
  scheduledDate?: string;
  status: 'accepted' | 'rejected' | 'error';
  reason?: string;
  sport?: string;
  stepCount: number;
}

export function createIntervals(accounts: Accounts, store: IntervalsStore, cfg: IntervalsConfig) {
  const f: typeof fetch = cfg.fetch ?? ((input, init) => fetch(input, init));
  const secret = cfg.secret;
  const configured = !!(cfg.clientId && cfg.clientSecret && secret && secret.length >= 32);
  const redirectUri = (req: Request) => `${accounts.originOf(req)}${ROOT}callback`;

  /** Réponse d'une erreur d'intervals.icu : accès refusé (à reconnecter), refus, limite ou service indisponible. */
  const failure = (error: unknown): Response => {
    if (error instanceof IntervalsAuthenticationError) return json({ error: 'intervals_authentication_failed' }, 401);
    if (error instanceof IntervalsHttpError && error.status === 429) return json({ error: 'intervals_rate_limited' }, 429);
    if (error instanceof IntervalsHttpError && error.status >= 400 && error.status < 500) return json({ error: 'intervals_rejected' }, 422);
    return json({ error: 'intervals_unavailable' }, 502);
  };

  const credentialOf = async (encrypted: string) => JSON.parse(await unseal(encrypted, secret!, SECRET_NAME)) as IntervalsCredential;

  async function clientOf(userId: string): Promise<IntervalsClient | undefined> {
    const encrypted = await store.load(userId);
    return encrypted ? new IntervalsClient({ credential: await credentialOf(encrypted), fetch: f }) : undefined;
  }

  async function login(req: Request): Promise<Response> {
    const state = randomToken(16);
    // 32 octets : 43 caractères au moins une fois encodés, comme PKCE le demande.
    const verifier = randomToken(32);
    const to = new URL(AUTHORIZE_URL);
    to.search = new URLSearchParams({
      client_id: cfg.clientId!, redirect_uri: redirectUri(req), scope: [...SCOPES, ...OPTIONAL_SCOPES].join(','), state,
      code_challenge: await challengeOf(verifier), code_challenge_method: 'S256',
    }).toString();
    return new Response(null, { status: 302, headers: { location: to.toString(), 'set-cookie': cookie(OAUTH_COOKIE, `${state}.${verifier}`, OAUTH_TTL_S, ROOT) } });
  }

  async function callback(req: Request, url: URL, user: User): Promise<Response> {
    const [expected = '', verifier = ''] = (readCookie(req, OAUTH_COOKIE) ?? '').split('.');
    const done = (message: string, status: number, connected = false) => {
      const response = closePage(message, status, connected);
      response.headers.append('set-cookie', cookie(OAUTH_COOKIE, '', 0, ROOT));
      return response;
    };
    if (!expected || !verifier || !safeEqual(url.searchParams.get('state') ?? '', expected)) return done(tr('Connexion non terminée : la demande est expirée ou a été ouverte dans un autre navigateur. Reviens dans Ma Moulinette et recommence.'), 400);
    const code = url.searchParams.get('code');
    if (url.searchParams.get('error') || !code) return done(tr('Tu n’as pas autorisé Ma Moulinette à accéder à intervals.icu.'), 400);
    const failed = (status?: number) => done(tr('Connexion à intervals.icu impossible{n}. Réessaie dans un instant.', { n: status ? ` (code ${status})` : '' }), 502);
    try {
      const res = await f(TOKEN_URL, {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' },
        body: new URLSearchParams({ client_id: cfg.clientId!, client_secret: cfg.clientSecret!, code, code_verifier: verifier }),
      });
      if (!res.ok) return failed(res.status);
      const token = await res.json() as { access_token?: unknown; scope?: unknown };
      if (typeof token.access_token !== 'string' || !token.access_token) return failed();
      // Le cycliste peut décocher une autorisation chez intervals.icu : un accès à moitié ne marcherait qu'à moitié.
      const granted = typeof token.scope === 'string' ? token.scope.split(',').map((s) => s.trim()) : [];
      if (!SCOPES.every((s) => granted.includes(s))) {
        await new IntervalsClient({ credential: { accessToken: token.access_token }, fetch: f }).disconnectApp().catch(() => undefined);
        return done(tr('Ma Moulinette a besoin du calendrier et des activités : recommence en laissant les deux autorisations cochées.'), 400);
      }
      await store.save(user.id, await seal(JSON.stringify({ accessToken: token.access_token }), secret!, SECRET_NAME));
    } catch {
      return failed();
    }
    return done(tr('intervals.icu est connecté. Cette fenêtre va se fermer.'), 200, true);
  }

  /** L'accès est oublié chez nous quoi qu'intervals.icu réponde ; lève s'il n'a pas été prévenu. Une ancienne clé d'API, elle, ne se révoque que chez eux. */
  async function release(userId: string): Promise<void> {
    const encrypted = await store.load(userId);
    if (!encrypted) return;
    try {
      if (!configured) throw new Error('intervals.icu non configuré');
      const credential = await credentialOf(encrypted);
      if ('accessToken' in credential) await new IntervalsClient({ credential, fetch: f }).disconnectApp();
    } catch (error) {
      // 401 : l'accès avait déjà été retiré, il n'y a plus rien à prévenir.
      if (!(error instanceof IntervalsAuthenticationError && error.status === 401)) throw error;
    } finally {
      await store.remove(userId);
    }
  }

  async function disconnect(user: User): Promise<Response> {
    const notified = await release(user.id).then(() => true, () => false);
    return json({ connected: false, notified });
  }

  async function workouts(req: Request, client: IntervalsClient): Promise<Response> {
    const body = await req.json().catch(() => ({})) as { startDate?: unknown; endDate?: unknown };
    if (!validDate(body.startDate) || !validDate(body.endDate) || body.startDate > body.endDate) return json({ error: 'invalid_date_range' }, 400);
    const records = await client.listWorkouts(body.startDate, body.endDate);
    const mappedWorkouts: MappedIntervalsWorkout[] = [];
    const errors: string[] = [];
    const diagnostics: WorkoutDiagnostic[] = [];
    for (const record of records) {
      const name = typeof record.name === 'string' && record.name.trim() ? record.name.trim() : tr('Séance sans nom');
      const key = record.id;
      const workoutKey = (typeof key === 'string' || typeof key === 'number') && String(key).trim() ? String(key) : undefined;
      const scheduledDate = typeof record.start_date_local === 'string' ? record.start_date_local.slice(0, 10) : undefined;
      const where = { name, ...(workoutKey ? { workoutKey } : {}), ...(scheduledDate ? { scheduledDate } : {}) };
      if (!workoutKey) {
        errors.push(tr('Une séance sans identifiant a été ignorée.'));
        diagnostics.push({ ...where, status: 'error', reason: 'missing-workout-key', stepCount: 0 });
        continue;
      }
      try {
        const diagnostic = diagnoseIntervalsWorkout(record);
        const sport = diagnostic.sport ? { sport: diagnostic.sport } : {};
        if (!diagnostic.accepted) {
          diagnostics.push({ ...where, status: 'rejected', ...(diagnostic.reason ? { reason: diagnostic.reason } : {}), ...sport, stepCount: diagnostic.stepCount });
          continue;
        }
        mappedWorkouts.push(mapIntervalsWorkout(record));
        diagnostics.push({ ...where, status: 'accepted', ...sport, stepCount: diagnostic.stepCount });
      } catch {
        errors.push(tr('Une séance n’a pas pu être lue.'));
        diagnostics.push({ ...where, status: 'error', reason: 'mapping-failed', stepCount: 0 });
      }
    }
    return json({
      workouts: mappedWorkouts,
      errors,
      diagnostics: { requestedRange: { startDate: body.startDate, endDate: body.endDate }, listedCount: records.length, workouts: diagnostics },
    });
  }

  async function send(req: Request, client: IntervalsClient): Promise<Response> {
    const body = await req.json().catch(() => ({})) as { workout?: unknown; date?: unknown };
    const workout = readWireWorkout(body.workout);
    if (!workout) return json({ error: 'invalid_workout' }, 400);
    if (!validDate(body.date)) return json({ error: 'invalid_date' }, 400);
    let converted: ReturnType<typeof toIntervalsText>;
    try { converted = toIntervalsText(workout); }
    catch (e) { return json({ error: 'cannot_convert', message: e instanceof IntervalsConversionError ? e.message : tr('Séance non convertible.') }, 422); }
    const created = await client.createWorkout({ date: body.date, name: workout.name, description: converted.text });
    return json({ sent: true, ...(created.id ? { eventId: created.id } : {}), date: body.date, notes: converted.notes });
  }

  /** Un 403 ici dit seulement que l'accès, donné avant ou sans les réglages, ne les couvre pas. */
  async function zones(client: IntervalsClient): Promise<Response> {
    try {
      return json({ zones: mapIntervalsHrZones(await client.listSportSettings()) ?? {} });
    } catch (error) {
      if (error instanceof IntervalsAuthenticationError && error.status === 403) return json({ error: 'scope_missing' }, 403);
      throw error;
    }
  }

  async function upload(req: Request, client: IntervalsClient, url: URL): Promise<Response> {
    const fit = new Uint8Array(await req.arrayBuffer());
    if (!fit.length) return json({ error: 'empty' }, 400);
    if (fit.length > MAX_FIT_BYTES) return json({ error: 'too_large' }, 413);
    const name = (url.searchParams.get('name') ?? '').slice(0, 120) || tr('Sortie Ma Moulinette');
    const externalId = (url.searchParams.get('externalId') ?? '').slice(0, 80) || `mamoulinette-${Date.now()}`;
    const result = await client.uploadActivity(fit, { name, externalId });
    return json({ created: result.created, ...(result.activityId ? { activityId: result.activityId, activityUrl: `${INTERVALS_SITE}/activities/${result.activityId}` } : {}) });
  }

  const route = async (req: Request): Promise<Response | undefined> => {
    const url = new URL(req.url);
    if (!url.pathname.startsWith(ROOT)) return undefined;
    if (!accounts.mutating(req) && req.method !== 'GET') return json({ error: 'forbidden' }, 403);
    const user = await accounts.userOf(req);
    const action = url.pathname.slice(ROOT.length);
    // Pages ouvertes par le navigateur : un visiteur sans session y lit une phrase, pas du JSON.
    if (!user && (action === 'login' || action === 'callback') && req.method === 'GET') return closePage(tr('Ta session Ma Moulinette a expiré : reconnecte-toi, puis recommence.'), 401, false);
    if (!user) return json({ error: 'not_signed_in' }, 401);

    if (action === 'status' && req.method === 'GET') {
      if (!configured) return json({ configured: false, connected: false });
      return json({ configured: true, connected: !!(await store.load(user.id)) });
    }
    if (!configured) return json({ error: 'integration_not_configured' }, 503);

    if (action === 'login' && req.method === 'GET') return login(req);
    if (action === 'callback' && req.method === 'GET') return callback(req, url, user);
    if (action === 'disconnect' && req.method === 'POST') return disconnect(user);

    const handlers: Record<string, (client: IntervalsClient) => Promise<Response>> = {
      workouts: (c) => workouts(req, c),
      send: (c) => send(req, c),
      upload: (c) => upload(req, c, url),
      zones,
    };
    const handle = handlers[action];
    if (handle && req.method === 'POST') {
      try {
        const client = await clientOf(user.id);
        if (!client) return json({ error: 'not_connected' }, 409);
        return await handle(client);
      } catch (error) {
        // Accès retiré chez intervals.icu : on l'oublie, pour que le menu propose de reconnecter.
        if (error instanceof IntervalsAuthenticationError && error.status === 401) await store.remove(user.id);
        return failure(error);
      }
    }
    return json({ error: 'not_found' }, 404);
  };
  return Object.assign(route, { release });
}

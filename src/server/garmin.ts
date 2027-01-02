/**
 * Garmin Connect, Training API : envoyer une séance de l'éditeur au calendrier Garmin du cycliste.
 * Ce que Garmin permet ici : créer une séance structurée (`workout`) et la placer à une date (`schedule`). Il ne permet pas
 * de créer une activité terminée : les sorties restent en export FIT. Spécification d'usage : docs/integrations/garmin.md.
 *
 * Connexion : OAuth 2.0 avec PKCE, l'échange du code et le renouvellement des jetons se font ici, avec le secret de
 * l'application (Garmin n'offre pas de flux sans secret). Les jetons sont chiffrés (AES-GCM) avant d'aller en base.
 * Routes (toutes sous `/api/garmin/`) : status, login, callback, send, disconnect, webhook.
 */
import { homePath } from './home';
import { tr } from '../shared/i18n/tr';
import { GarminConversionError, toGarminWorkout } from '../domain/workout/garmin.ts';
import { readWireWorkout } from '../domain/workout/wire.ts';
import { cookie, randomToken, readCookie, safeEqual, type User } from './accounts.ts';
import { seal, unseal } from './credential-vault.ts';

export const GARMIN_PREFIX = '/api/garmin/';
const SECRET_NAME = 'GARMIN_ENCRYPTION_KEY';
const AUTHORIZE_URL = 'https://connect.garmin.com/oauth2Confirm';
const TOKEN_URL = 'https://diauth.garmin.com/di-oauth2-service/oauth/token';
const GATEWAY = 'https://apis.garmin.com/partner-gateway/rest/user';
// La documentation donne deux familles d'adresses pour la séance : création sous `workoutportal`, le reste sous `training-api`.
const WORKOUT_CREATE_URL = 'https://apis.garmin.com/workoutportal/workout/v2';
const SCHEDULE_URL = 'https://apis.garmin.com/training-api/schedule/';
const OAUTH_COOKIE = 'mm_garmin';
const OAUTH_TTL_S = 600;
/** Garmin conseille de renouveler le jeton au moins 10 minutes avant son échéance. */
const REFRESH_MARGIN_S = 600;
export const WORKOUT_IMPORT = 'WORKOUT_IMPORT';

export interface GarminTokens {
  accessToken: string;
  refreshToken: string;
  /** Secondes epoch. */
  accessExpiresAt: number;
  refreshExpiresAt: number;
}

export interface GarminRecord {
  /** Jetons chiffrés par `seal`. */
  encrypted: string;
  garminUserId: string;
  permissions: string[];
}

export interface GarminStore {
  load(userId: string): Promise<GarminRecord | undefined>;
  save(userId: string, record: GarminRecord): Promise<void>;
  remove(userId: string): Promise<void>;
  /** Garmin prévient par webhook, en nommant son propre identifiant : pas celui de notre compte. */
  removeByGarminUser(garminUserId: string): Promise<void>;
  setPermissions(garminUserId: string, permissions: string[]): Promise<void>;
}

interface Accounts {
  userOf(req: Request): Promise<User | undefined>;
  mutating(req: Request): boolean;
  originOf(req: Request): string;
}

export interface GarminConfig {
  clientId?: string;
  clientSecret?: string;
  /** Clé maître de chiffrement des jetons (32 caractères au moins), jamais stockée. */
  secret?: string;
  fetch?: typeof fetch;
  /** Secondes epoch. */
  now?: () => number;
}

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...headers } });

const base64url = (bytes: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const challengeOf = async (verifier: string) => base64url(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));

function validDate(v: unknown): v is string {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
}

const closePage = (message: string, status: number, connected: boolean) =>
  new Response(
    `<!doctype html><meta charset="utf-8"><title>Garmin Connect</title><body style="font:16px system-ui;padding:2rem">` +
      `<p>${message}</p><p><a href="${homePath()}">${tr('Revenir à l’application')}</a></p>` +
      `<script>window.opener&&window.opener.postMessage(${JSON.stringify(connected ? 'garmin-connected' : 'garmin-failed')},location.origin);${connected ? 'setTimeout(()=>window.close(),800)' : ''}</script>`,
    { status, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } },
  );

class GarminHttpError extends Error {
  constructor(readonly status: number, readonly body: string) { super(`Garmin ${status}`); }
}

export function createGarmin(accounts: Accounts, store: GarminStore, cfg: GarminConfig) {
  const f: typeof fetch = cfg.fetch ?? ((input, init) => fetch(input, init));
  const now = cfg.now ?? (() => Math.floor(Date.now() / 1000));
  const configured = !!(cfg.clientId && cfg.clientSecret && cfg.secret && cfg.secret.length >= 32);
  const redirectUri = (req: Request) => `${accounts.originOf(req)}${GARMIN_PREFIX}callback`;

  async function tokenRequest(params: Record<string, string>): Promise<GarminTokens> {
    const res = await f(TOKEN_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' },
      body: new URLSearchParams({ ...params, client_id: cfg.clientId!, client_secret: cfg.clientSecret! }),
    });
    if (!res.ok) throw new GarminHttpError(res.status, await res.text().catch(() => ''));
    const t = (await res.json()) as { access_token?: string; refresh_token?: string; expires_in?: number; refresh_token_expires_in?: number };
    if (!t.access_token || !t.refresh_token) throw new GarminHttpError(502, 'jetons absents');
    const at = now();
    return { accessToken: t.access_token, refreshToken: t.refresh_token, accessExpiresAt: at + (t.expires_in ?? 86400), refreshExpiresAt: at + (t.refresh_token_expires_in ?? 7_776_000) };
  }

  async function api<T>(url: string, token: string, init: { method?: string; body?: unknown } = {}): Promise<T | undefined> {
    const res = await f(url, {
      method: init.method ?? 'GET',
      headers: { authorization: `Bearer ${token}`, accept: 'application/json', ...(init.body !== undefined ? { 'content-type': 'application/json' } : {}) },
      ...(init.body !== undefined ? { body: JSON.stringify(init.body) } : {}),
    });
    if (!res.ok) throw new GarminHttpError(res.status, await res.text().catch(() => ''));
    const text = await res.text();
    return text ? (JSON.parse(text) as T) : undefined;
  }

  /** Jetons valides pour cet utilisateur, renouvelés si besoin et gardés ; `undefined` si l'accès est perdu (supprimé alors). */
  async function freshTokens(userId: string, record: GarminRecord): Promise<GarminTokens | undefined> {
    let tokens = JSON.parse(await unseal(record.encrypted, cfg.secret!, SECRET_NAME)) as GarminTokens;
    if (tokens.accessExpiresAt - REFRESH_MARGIN_S > now()) return tokens;
    if (tokens.refreshExpiresAt <= now()) { await store.remove(userId); return undefined; }
    try {
      tokens = await tokenRequest({ grant_type: 'refresh_token', refresh_token: tokens.refreshToken });
    } catch (e) {
      if (e instanceof GarminHttpError && (e.status === 400 || e.status === 401)) { await store.remove(userId); return undefined; }
      throw e;
    }
    await store.save(userId, { ...record, encrypted: await seal(JSON.stringify(tokens), cfg.secret!, SECRET_NAME) });
    return tokens;
  }

  async function callback(req: Request, url: URL, user: User): Promise<Response> {
    const [expected = '', verifier = ''] = (readCookie(req, OAUTH_COOKIE) ?? '').split('.');
    const clear = cookie(OAUTH_COOKIE, '', 0, GARMIN_PREFIX);
    const fail = (message: string, status: number) => { const r = closePage(message, status, false); r.headers.append('set-cookie', clear); return r; };
    const state = url.searchParams.get('state') ?? '';
    if (!expected || !verifier || !safeEqual(state, expected)) return fail(tr('Connexion non terminée : la demande est expirée ou a été ouverte dans un autre navigateur. Reviens dans Ma Moulinette et recommence.'), 400);
    const code = url.searchParams.get('code');
    if (url.searchParams.get('error') || !code) return fail(tr('Tu n’as pas autorisé Ma Moulinette à accéder à Garmin Connect.'), 400);
    try {
      const tokens = await tokenRequest({ grant_type: 'authorization_code', code, code_verifier: verifier, redirect_uri: redirectUri(req) });
      const id = await api<{ userId?: string }>(`${GATEWAY}/id`, tokens.accessToken);
      if (!id?.userId) return fail(tr('Garmin n’a pas donné d’identifiant de compte.'), 502);
      const granted = await api<{ permissions?: string[] }>(`${GATEWAY}/permissions`, tokens.accessToken);
      await store.save(user.id, {
        encrypted: await seal(JSON.stringify(tokens), cfg.secret!, SECRET_NAME),
        garminUserId: id.userId,
        permissions: Array.isArray(granted?.permissions) ? granted.permissions.filter((p) => typeof p === 'string') : [],
      });
    } catch (e) {
      return fail(tr('Connexion Garmin impossible{n}. Réessaie dans un instant.', { n: e instanceof GarminHttpError ? ` (code ${e.status})` : '' }), 502);
    }
    const ok = closePage(tr('Garmin Connect est connecté. Cette fenêtre va se fermer.'), 200, true);
    ok.headers.append('set-cookie', clear);
    return ok;
  }

  async function send(req: Request, user: User): Promise<Response> {
    const body = (await req.json().catch(() => ({}))) as { workout?: unknown; date?: unknown; ftpW?: unknown };
    const workout = readWireWorkout(body.workout);
    if (!workout) return json({ error: 'invalid_workout' }, 400);
    if (body.date !== undefined && !validDate(body.date)) return json({ error: 'invalid_date' }, 400);
    const ftpW = typeof body.ftpW === 'number' && Number.isFinite(body.ftpW) && body.ftpW > 0 && body.ftpW < 2000 ? body.ftpW : 0;
    let converted: ReturnType<typeof toGarminWorkout>;
    try { converted = toGarminWorkout(workout, ftpW); }
    catch (e) { return json({ error: 'cannot_convert', message: e instanceof GarminConversionError ? e.message : tr('Séance non convertible.') }, 422); }

    const record = await store.load(user.id);
    if (!record) return json({ error: 'not_connected' }, 409);
    if (!record.permissions.includes(WORKOUT_IMPORT)) return json({ error: 'garmin_permission' }, 412);
    try {
      const tokens = await freshTokens(user.id, record);
      if (!tokens) return json({ error: 'garmin_reconnect' }, 409);
      const created = await api<{ workoutId?: number | string }>(WORKOUT_CREATE_URL, tokens.accessToken, { method: 'POST', body: converted.workout });
      const workoutId = created?.workoutId;
      if (workoutId === undefined) return json({ error: 'garmin_unexpected' }, 502);
      const date = body.date as string | undefined;
      if (date) await api(SCHEDULE_URL, tokens.accessToken, { method: 'POST', body: { workoutId, date } });
      return json({ sent: true, workoutId, ...(date ? { date } : {}), notes: converted.notes });
    } catch (e) {
      if (!(e instanceof GarminHttpError)) throw e;
      if (e.status === 401) { await store.remove(user.id); return json({ error: 'garmin_reconnect' }, 409); }
      if (e.status === 412) return json({ error: 'garmin_permission' }, 412);
      if (e.status === 429) return json({ error: 'garmin_rate_limited' }, 429);
      if (e.status === 400) return json({ error: 'garmin_rejected' }, 422);
      return json({ error: 'garmin_unavailable' }, 502);
    }
  }

  /** Garmin demande à être prévenu d'un accès abandonné. Les jetons sont oubliés quoi qu'il réponde ; lève s'il n'a pas été prévenu. */
  async function release(userId: string): Promise<void> {
    const record = await store.load(userId);
    if (!record) return;
    try {
      if (!configured) throw new Error('Garmin non configuré');
      const tokens = await freshTokens(userId, record);
      if (tokens) await api(`${GATEWAY}/registration`, tokens.accessToken, { method: 'DELETE' });
    } finally {
      await store.remove(userId);
    }
  }

  async function disconnect(user: User): Promise<Response> {
    const notified = await release(user.id).then(() => true, () => false);
    return json({ connected: false, notified });
  }

  /** Notifications de Garmin : compte déconnecté de leur côté, permissions modifiées. Réponse 200 rapide dans tous les cas. */
  async function webhook(req: Request): Promise<Response> {
    const body = (await req.json().catch(() => ({}))) as { deregistrations?: { userId?: unknown }[]; userPermissionsChange?: { userId?: unknown; permissions?: unknown }[] };
    for (const d of Array.isArray(body.deregistrations) ? body.deregistrations.slice(0, 500) : []) {
      if (typeof d?.userId === 'string' && d.userId) await store.removeByGarminUser(d.userId);
    }
    for (const c of Array.isArray(body.userPermissionsChange) ? body.userPermissionsChange.slice(0, 500) : []) {
      if (typeof c?.userId === 'string' && c.userId && Array.isArray(c.permissions)) await store.setPermissions(c.userId, c.permissions.filter((p): p is string => typeof p === 'string'));
    }
    return json({});
  }

  const handle = async (req: Request): Promise<Response | undefined> => {
    const url = new URL(req.url);
    if (!url.pathname.startsWith(GARMIN_PREFIX)) return undefined;
    const route = url.pathname.slice(GARMIN_PREFIX.length);

    if (route === 'webhook' && req.method === 'POST') return configured ? webhook(req) : json({}, 503);
    if (req.method !== 'GET' && !accounts.mutating(req)) return json({ error: 'forbidden' }, 403);
    const user = await accounts.userOf(req);
    if ((route === 'callback' || route === 'login') && req.method === 'GET' && !user) return closePage(tr('Ta session Ma Moulinette a expiré : reconnecte-toi, puis recommence.'), 401, false);
    if (!user) return json({ error: 'not_signed_in' }, 401);
    if (route === 'status' && req.method === 'GET') {
      if (!configured) return json({ configured: false, connected: false, canSend: false });
      const record = await store.load(user.id);
      return json({ configured: true, connected: !!record, canSend: !!record?.permissions.includes(WORKOUT_IMPORT) });
    }
    if (!configured) return json({ error: 'integration_not_configured' }, 503);

    if (route === 'login' && req.method === 'GET') {
      const state = randomToken(16);
      const verifier = randomToken(32);
      const to = new URL(AUTHORIZE_URL);
      to.search = new URLSearchParams({
        response_type: 'code', client_id: cfg.clientId!, code_challenge: await challengeOf(verifier), code_challenge_method: 'S256',
        redirect_uri: redirectUri(req), state,
      }).toString();
      return new Response(null, { status: 302, headers: { location: to.toString(), 'set-cookie': cookie(OAUTH_COOKIE, `${state}.${verifier}`, OAUTH_TTL_S, GARMIN_PREFIX) } });
    }
    if (route === 'callback' && req.method === 'GET') return callback(req, url, user);
    if (route === 'send' && req.method === 'POST') return send(req, user);
    if (route === 'disconnect' && req.method === 'POST') return disconnect(user);
    return json({ error: 'not_found' }, 404);
  };
  return Object.assign(handle, { release });
}

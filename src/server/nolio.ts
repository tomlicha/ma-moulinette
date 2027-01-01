/**
 * Nolio : séances planifiées vers l'application, séances de l'éditeur vers le calendrier, sorties FIT vers le carnet.
 * Connexion : OAuth 2.0 (application partenaire), l'échange du code et le rafraîchissement se font ici avec le secret. Les
 * jetons sont chiffrés (AES-GCM) avant D1 et ne reviennent jamais au navigateur.
 * Routes (sous `/api/integrations/nolio/`) : status, login, callback, disconnect, workouts, send, upload, webhook.
 * Spécification : docs/integrations/nolio.md.
 */
import { homePath } from './home';
import { tr } from '../shared/i18n/tr';
import { NolioConversionError, toNolioWorkout } from '../domain/workout/nolio.ts';
import { readWireWorkout } from '../domain/workout/wire.ts';
import {
  NOLIO_SITE, NolioAuthenticationError, NolioClient, NolioHttpError, cyclingSports, diagnoseNolioWorkout, mapNolioWorkout, sendSports,
  type MappedNolioWorkout, type NolioTokens,
} from '../infra/integrations/nolio/index.ts';
import { toBase64 } from '../shared/util/base64.ts';
import { cookie, randomToken, readCookie, safeEqual, type User } from './accounts.ts';
import { seal, unseal } from './credential-vault.ts';
import { nolioWebhook } from './nolio-webhook.ts';
import { eraseImportedWorkouts } from './provider-erase.ts';
import type { SyncStore } from './sync.ts';

export interface NolioStore {
  load(userId: string): Promise<string | undefined>;
  save(userId: string, encrypted: string): Promise<void>;
  /** Retient l'identifiant du cycliste chez Nolio : ses notifications ne connaissent que lui. */
  link(userId: string, nolioUserId: string): Promise<void>;
  /** Les comptes reliés à cet utilisateur Nolio. */
  usersOf(nolioUserId: string): Promise<string[]>;
  /** Efface les jetons **et** la liste des sorties déposées : la déconnexion ne garde rien. */
  remove(userId: string): Promise<void>;
  /** Cette sortie a-t-elle déjà été déposée ? Nolio n'écarte pas les doublons. */
  uploaded(userId: string, externalId: string): Promise<boolean>;
  markUploaded(userId: string, externalId: string): Promise<void>;
}
interface Accounts { userOf(req: Request): Promise<User | undefined>; mutating(req: Request): boolean; originOf(req: Request): string }

export interface NolioConfig {
  clientId?: string;
  clientSecret?: string;
  /** Clé maître de chiffrement des jetons (32 caractères au moins), jamais stockée. */
  secret?: string;
  /** Secret de signature des notifications (`whsec_…`). */
  webhookSecret?: string;
  /** Les données synchronisées des comptes : un accès retiré chez Nolio en efface les séances importées. */
  workouts: Pick<SyncStore, 'changes' | 'put'>;
  fetch?: typeof fetch;
  now?: () => number;
}

const SECRET_NAME = 'NOLIO_ENCRYPTION_KEY';
const ROOT = '/api/integrations/nolio/';
const MAX_FIT_BYTES = 10 * 1024 * 1024;
/** Au-delà, une fenêtre de 14 jours n'est plus plausible : on protège le quota de l'application. */
const MAX_DETAILS = 60;
const AUTHORIZE_URL = `${NOLIO_SITE}/api/authorize/`;
const TOKEN_URL = `${NOLIO_SITE}/api/token/`;
const DEAUTHORIZE_URL = `${NOLIO_SITE}/api/deauthorize/`;
/** Calendrier prévu (lire les séances, en placer) et calendrier réalisé (déposer les sorties). */
const SCOPES = ['planned:read', 'planned:write', 'real:write'];
const OAUTH_COOKIE = 'mm_nolio';
const OAUTH_TTL_S = 600;
/** Un jeton qui expire dans moins d'une minute est renouvelé avant l'appel. */
const EXPIRY_MARGIN_MS = 60_000;
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

function validDate(v: unknown): v is string {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
}

const base64url = (bytes: ArrayBuffer) => toBase64(new Uint8Array(bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const challengeOf = async (verifier: string) => base64url(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));

/**
 * Page de retour : prévient l'application et se ferme. Nolio envoie `Cross-Origin-Opener-Policy: same-origin`, qui coupe
 * `window.opener` : la page passe alors par le canal `mm-oauth` (ui/account/platform-dialog.ts), qui accuse réception. Sans
 * accusé, personne n'attend : la connexion s'est faite dans la page de l'application, on y revient.
 */
const returnScript = (message: string, connected: boolean) => `
var message = ${JSON.stringify(message)}, connected = ${connected};
if (window.opener) {
  window.opener.postMessage(message, location.origin);
  if (connected) setTimeout(function () { window.close(); }, 800);
} else {
  var heard = false, channel = new BroadcastChannel('mm-oauth');
  channel.onmessage = function (event) { if (event.data === message + ':ack') heard = true; };
  channel.postMessage(message);
  if (connected) setTimeout(function () {
    if (!heard) return location.replace('${homePath()}');
    window.close();
    setTimeout(function () { document.querySelector('p').textContent = ${JSON.stringify(tr('Nolio est connecté. Tu peux fermer cette fenêtre.'))}; }, 300);
  }, 800);
}`;

const closePage = (message: string, status: number, connected: boolean) =>
  new Response(
    `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Nolio</title><body style="font:16px system-ui;padding:2rem">` +
      `<p>${message}</p><p><a href="${homePath()}">${tr('Revenir à l’application')}</a></p>` +
      `<script>${returnScript(connected ? 'nolio-connected' : 'nolio-failed', connected)}</script>`,
    { status, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } },
  );

interface WorkoutDiagnostic {
  name: string;
  workoutKey?: string;
  scheduledDate?: string;
  status: 'accepted' | 'rejected' | 'error';
  reason?: string;
  stepCount: number;
}

interface TokenReply { access_token?: unknown; refresh_token?: unknown; expires_in?: unknown; scope?: unknown }

export function createNolio(accounts: Accounts, store: NolioStore, cfg: NolioConfig) {
  const f: typeof fetch = cfg.fetch ?? ((input, init) => fetch(input, init));
  const now = cfg.now ?? (() => Date.now());
  const secret = cfg.secret;
  const configured = !!(cfg.clientId && cfg.clientSecret && secret && secret.length >= 32);
  const redirectUri = (req: Request) => `${accounts.originOf(req)}${ROOT}callback`;

  /** Réponse d'une erreur de Nolio : accès refusé (à reconnecter), refus, limite ou service indisponible. */
  const failure = (error: unknown): Response => {
    if (error instanceof NolioAuthenticationError) return json({ error: 'nolio_authentication_failed' }, 401);
    if (error instanceof NolioHttpError && error.status === 429) return json({ error: 'nolio_rate_limited' }, 429);
    if (error instanceof NolioHttpError && error.status >= 400 && error.status < 500) return json({ error: 'nolio_rejected' }, 422);
    return json({ error: 'nolio_unavailable' }, 502);
  };

  const askToken = (params: Record<string, string>) => f(TOKEN_URL, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' },
    body: new URLSearchParams({ ...params, client_id: cfg.clientId!, client_secret: cfg.clientSecret! }),
  });

  function tokensOf(reply: TokenReply, previousRefresh?: string): NolioTokens | undefined {
    const refreshToken = typeof reply.refresh_token === 'string' && reply.refresh_token ? reply.refresh_token : previousRefresh;
    if (typeof reply.access_token !== 'string' || !reply.access_token || !refreshToken) return undefined;
    const lifetimeS = typeof reply.expires_in === 'number' && reply.expires_in > 0 ? reply.expires_in : 86_400;
    return { accessToken: reply.access_token, refreshToken, expiresAt: now() + lifetimeS * 1000 };
  }

  const load = async (userId: string): Promise<NolioTokens | undefined> => {
    const encrypted = await store.load(userId);
    return encrypted ? JSON.parse(await unseal(encrypted, secret!, SECRET_NAME)) as NolioTokens : undefined;
  };
  const save = async (userId: string, tokens: NolioTokens) => store.save(userId, await seal(JSON.stringify(tokens), secret!, SECRET_NAME));

  async function refresh(userId: string, tokens: NolioTokens): Promise<NolioTokens> {
    const res = await askToken({ grant_type: 'refresh_token', refresh_token: tokens.refreshToken });
    if (res.ok) {
      const next = tokensOf(await res.json() as TokenReply, tokens.refreshToken);
      if (!next) throw new NolioHttpError(tr('Réponse Nolio non reconnue'), 502);
      await save(userId, next);
      return next;
    }
    if (res.status !== 400 && res.status !== 401) throw new NolioHttpError(tr('Nolio a répondu HTTP {status}', { status: res.status }), res.status);
    // Une autre demande a pu renouveler le jeton entre-temps (le rafraîchissement peut ne servir qu'une fois).
    const stored = await load(userId);
    if (stored && stored.refreshToken !== tokens.refreshToken) return stored;
    throw new NolioAuthenticationError();
  }

  /** Appelle Nolio avec un jeton valide : renouvelé avant son expiration, et une fois de plus s'il est refusé. */
  async function withClient<T>(userId: string, tokens: NolioTokens, run: (client: NolioClient) => Promise<T>): Promise<T> {
    const early = tokens.expiresAt - now() < EXPIRY_MARGIN_MS;
    const current = early ? await refresh(userId, tokens) : tokens;
    try {
      return await run(new NolioClient({ accessToken: current.accessToken, fetch: f }));
    } catch (error) {
      if (!(error instanceof NolioAuthenticationError) || early) throw error;
      const next = await refresh(userId, current);
      return run(new NolioClient({ accessToken: next.accessToken, fetch: f }));
    }
  }

  const revoke = (accessToken: string) => f(DEAUTHORIZE_URL, { method: 'POST', headers: { authorization: `Bearer ${accessToken}` } });

  /** Accès retiré chez Nolio : les séances importées d'abord, pour qu'un échec laisse de quoi recommencer. */
  async function forget(nolioUserId: string): Promise<void> {
    for (const userId of await store.usersOf(nolioUserId)) {
      await eraseImportedWorkouts(cfg.workouts, userId, 'nolio', now());
      await store.remove(userId);
    }
  }

  async function login(req: Request): Promise<Response> {
    const state = randomToken(16);
    // 32 octets : 43 caractères au moins une fois encodés, comme PKCE le demande.
    const verifier = randomToken(32);
    const to = new URL(AUTHORIZE_URL);
    to.search = new URLSearchParams({
      response_type: 'code', client_id: cfg.clientId!, redirect_uri: redirectUri(req), state,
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
    if (url.searchParams.get('error') || !code) return done(tr('Tu n’as pas autorisé Ma Moulinette à accéder à Nolio.'), 400);
    const failed = (status?: number) => done(tr('Connexion à Nolio impossible{n}. Réessaie dans un instant.', { n: status ? ` (code ${status})` : '' }), 502);
    try {
      const res = await askToken({ grant_type: 'authorization_code', code, redirect_uri: redirectUri(req), code_verifier: verifier });
      if (!res.ok) return failed(res.status);
      const reply = await res.json() as TokenReply;
      const tokens = tokensOf(reply);
      if (!tokens) return failed();
      // Les droits sont ceux de l'application chez Nolio : s'il en manque, rien ne marcherait qu'à moitié.
      const granted = typeof reply.scope === 'string' ? reply.scope.split(/[ ,]+/) : undefined;
      if (granted && !SCOPES.every((s) => granted.includes(s))) {
        await revoke(tokens.accessToken).catch(() => undefined);
        return done(tr('Nolio n’a pas accordé à Ma Moulinette le calendrier et les sorties : la connexion est abandonnée.'), 400);
      }
      // Sans son identifiant chez Nolio, on ne saurait pas effacer ses données quand il retire l'accès : on abandonne.
      let nolioUserId: string;
      try { nolioUserId = await new NolioClient({ accessToken: tokens.accessToken, fetch: f }).me(); }
      catch (error) {
        await revoke(tokens.accessToken).catch(() => undefined);
        throw error;
      }
      await save(user.id, tokens);
      await store.link(user.id, nolioUserId);
    } catch {
      return failed();
    }
    return done(tr('Nolio est connecté. Cette fenêtre va se fermer.'), 200, true);
  }

  /** L'accès est oublié chez nous quoi que Nolio réponde ; lève s'il n'a pas été prévenu. */
  async function release(userId: string): Promise<void> {
    if (!await store.load(userId)) return;
    try {
      if (!configured) throw new Error('Nolio non configuré');
      const tokens = await load(userId);
      if (tokens) {
        const current = tokens.expiresAt - now() < EXPIRY_MARGIN_MS ? await refresh(userId, tokens) : tokens;
        if (!(await revoke(current.accessToken)).ok) throw new Error('Nolio n’a pas été prévenu');
      }
    } catch (error) {
      // Rafraîchissement refusé : l'accès avait déjà été retiré, il n'y a plus rien à prévenir.
      if (!(error instanceof NolioAuthenticationError)) throw error;
    } finally {
      await store.remove(userId);
    }
  }

  async function disconnect(user: User): Promise<Response> {
    const notified = await release(user.id).then(() => true, () => false);
    return json({ connected: false, notified });
  }

  async function workouts(range: { from: string; to: string }, client: NolioClient): Promise<Response> {
    const bike = new Set(cyclingSports(await client.sports()).map((s) => s.id));
    const rows = await client.plannedTrainings(range.from, range.to);
    const mappedWorkouts: MappedNolioWorkout[] = [];
    const errors: string[] = [];
    const diagnostics: WorkoutDiagnostic[] = [];
    let details = 0;
    for (const row of rows) {
      const name = typeof row.name === 'string' && row.name.trim() ? row.name.trim() : tr('Séance sans nom');
      const workoutKey = typeof row.id === 'string' && row.id ? row.id : undefined;
      const scheduledDate = typeof row.date_start === 'string' ? row.date_start.slice(0, 10) : undefined;
      const where = { name, ...(workoutKey ? { workoutKey } : {}), ...(scheduledDate ? { scheduledDate } : {}) };
      const reject = (reason: string, stepCount = 0) => diagnostics.push({ ...where, status: 'rejected', reason, stepCount });
      if (!workoutKey) {
        errors.push(tr('Une séance sans identifiant a été ignorée.'));
        diagnostics.push({ ...where, status: 'error', reason: 'missing-workout-key', stepCount: 0 });
        continue;
      }
      if (typeof row.sport !== 'string' || !bike.has(row.sport)) { reject('not-cycling'); continue; }
      if (row.has_structured_workout !== true) { reject('no-structure'); continue; }
      if (details >= MAX_DETAILS) { reject('too-many'); continue; }
      details += 1;
      try {
        const training = await client.plannedTraining(workoutKey);
        const diagnostic = diagnoseNolioWorkout(training);
        if (!diagnostic.accepted) { reject(diagnostic.reason ?? 'rejected', diagnostic.stepCount); continue; }
        mappedWorkouts.push(mapNolioWorkout(training));
        diagnostics.push({ ...where, status: 'accepted', stepCount: diagnostic.stepCount });
      } catch (error) {
        // Accès perdu ou quota atteint : inutile d'insister séance par séance.
        if (error instanceof NolioAuthenticationError || (error instanceof NolioHttpError && error.status === 429)) throw error;
        errors.push(tr('Une séance n’a pas pu être lue.'));
        diagnostics.push({ ...where, status: 'error', reason: 'mapping-failed', stepCount: 0 });
      }
    }
    return json({
      workouts: mappedWorkouts,
      errors,
      diagnostics: { requestedRange: { startDate: range.from, endDate: range.to }, listedCount: rows.length, workouts: diagnostics },
    });
  }

  async function send(input: { date: string; name: string; description?: string; workout: unknown[]; notes: string[] }, client: NolioClient): Promise<Response> {
    const candidates = sendSports(await client.sports());
    let refused: unknown = new NolioHttpError(tr('Aucun sport vélo chez Nolio'), 422);
    // Nolio refuse un sport désactivé sur le profil : on passe au suivant (quatre essais au plus).
    for (const sport of candidates.slice(0, 4)) {
      try {
        const created = await client.createPlannedTraining({ date: input.date, name: input.name, description: input.description, sport: sport.id, workout: input.workout });
        return json({ sent: true, ...(created.id ? { eventId: created.id } : {}), date: input.date, notes: input.notes });
      } catch (error) {
        if (!(error instanceof NolioHttpError && error.status === 400 && error.fields.includes('sport'))) throw error;
        refused = error;
      }
    }
    throw refused;
  }

  async function upload(userId: string, file: { fit: Uint8Array; name: string; externalId: string }, client: NolioClient): Promise<Response> {
    if (await store.uploaded(userId, file.externalId)) return json({ created: false });
    await client.importActivity(toBase64(file.fit), file.name);
    await store.markUploaded(userId, file.externalId);
    return json({ created: true });
  }

  /** La requête est lue et vérifiée **avant** de toucher aux jetons : l'appel à Nolio peut être rejoué après un rafraîchissement. */
  async function prepare(route: string, req: Request, url: URL, userId: string): Promise<Response | ((client: NolioClient) => Promise<Response>)> {
    if (route === 'upload') {
      const fit = new Uint8Array(await req.arrayBuffer());
      if (!fit.length) return json({ error: 'empty' }, 400);
      if (fit.length > MAX_FIT_BYTES) return json({ error: 'too_large' }, 413);
      const name = (url.searchParams.get('name') ?? '').slice(0, 120) || tr('Sortie Ma Moulinette');
      const externalId = (url.searchParams.get('externalId') ?? '').slice(0, 80) || `mamoulinette-${now()}`;
      return (client) => upload(userId, { fit, name, externalId }, client);
    }
    const body = await req.json().catch(() => ({})) as { startDate?: unknown; endDate?: unknown; workout?: unknown; date?: unknown };
    if (route === 'workouts') {
      const { startDate: from, endDate: to } = body;
      if (!validDate(from) || !validDate(to) || from > to) return json({ error: 'invalid_date_range' }, 400);
      return (client) => workouts({ from, to }, client);
    }
    const workout = readWireWorkout(body.workout);
    if (!workout) return json({ error: 'invalid_workout' }, 400);
    const date = body.date;
    if (!validDate(date)) return json({ error: 'invalid_date' }, 400);
    let converted: ReturnType<typeof toNolioWorkout>;
    try { converted = toNolioWorkout(workout); }
    catch (e) { return json({ error: 'cannot_convert', message: e instanceof NolioConversionError ? e.message : tr('Séance non convertible.') }, 422); }
    return (client) => send({ date, name: workout.name, description: workout.description, workout: converted.workout, notes: converted.notes }, client);
  }

  const route = async (req: Request): Promise<Response | undefined> => {
    const url = new URL(req.url);
    if (!url.pathname.startsWith(ROOT)) return undefined;
    // Appel de Nolio, sans session ni anti-CSRF : la signature fait foi.
    if (url.pathname === `${ROOT}webhook` && req.method === 'POST') return nolioWebhook(req, { secret: cfg.webhookSecret, now, forget });
    if (!accounts.mutating(req) && req.method !== 'GET') return json({ error: 'forbidden' }, 403);
    const user = await accounts.userOf(req);
    const route = url.pathname.slice(ROOT.length);
    // Pages ouvertes par le navigateur : un visiteur sans session y lit une phrase, pas du JSON.
    if (!user && (route === 'login' || route === 'callback') && req.method === 'GET') return closePage(tr('Ta session Ma Moulinette a expiré : reconnecte-toi, puis recommence.'), 401, false);
    if (!user) return json({ error: 'not_signed_in' }, 401);

    if (route === 'status' && req.method === 'GET') {
      if (!configured) return json({ configured: false, connected: false });
      return json({ configured: true, connected: !!(await store.load(user.id)) });
    }
    if (!configured) return json({ error: 'integration_not_configured' }, 503);

    if (route === 'login' && req.method === 'GET') return login(req);
    if (route === 'callback' && req.method === 'GET') return callback(req, url, user);
    if (route === 'disconnect' && req.method === 'POST') return disconnect(user);

    if (['workouts', 'send', 'upload'].includes(route) && req.method === 'POST') {
      try {
        const tokens = await load(user.id);
        if (!tokens) return json({ error: 'not_connected' }, 409);
        const run = await prepare(route, req, url, user.id);
        return run instanceof Response ? run : await withClient(user.id, tokens, run);
      } catch (error) {
        // Accès retiré chez Nolio : on l'oublie, pour que le menu propose de reconnecter.
        if (error instanceof NolioAuthenticationError) await store.remove(user.id);
        return failure(error);
      }
    }
    return json({ error: 'not_found' }, 404);
  };
  return Object.assign(route, { release });
}

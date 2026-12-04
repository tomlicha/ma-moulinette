/** Doublures de test de l'intégration Nolio : un faux site (jetons OAuth, API v2), un coffre et des comptes en mémoire.
 * Partagées par les tests du serveur ; jamais importées par le code de l'application. */
import { CSRF_HEADER } from '../../shared/protocol/csrf.ts';
import { createMemorySyncStore } from '../memory-store.ts';
import { createNolio } from '../nolio.ts';

export const TEST_SECRET = 'a-test-encryption-secret-that-is-long-enough';
export const ORIGIN = 'https://moulinette.test';
export const WEBHOOK_SECRET = 'whsec_test';

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

const SPORTS = [
  { id: 'spt_run', slug: 'course-a-pied', name: 'Course à pied' },
  { id: 'spt_virtual', slug: 'velo-virtuel', name: 'Vélo virtuel' },
  { id: 'spt_road', slug: 'velo-de-route', name: 'Vélo de route' },
];

/** Calendrier du faux Nolio : une séance vélo structurée, une course, une séance vélo sans structure. */
export const PLANNED = [
  { id: 'ptrn_1', name: 'Seuil', date_start: '2026-11-30', sport: 'spt_road', has_structured_workout: true },
  { id: 'ptrn_2', name: 'Footing', date_start: '2026-12-01', sport: 'spt_run', has_structured_workout: true },
  { id: 'ptrn_3', name: 'Sortie libre', date_start: '2026-12-02', sport: 'spt_road', has_structured_workout: false },
];

export interface SiteOptions {
  /** Droits rendus avec le jeton. */
  scope?: string;
  /** Durée de vie du jeton d'accès, en secondes. */
  expiresIn?: number;
  /** Le rafraîchissement est refusé : l'accès a été retiré. */
  revoked?: boolean;
  /** Sports désactivés sur le profil : la création y est refusée. */
  disabledSports?: string[];
  /** Nolio ne dit pas qui a autorisé. */
  noIdentity?: boolean;
  /** Nolio refuse le retrait d'accès demandé par l'application. */
  deauthorizeFails?: boolean;
  /** Statut de tous les appels à l'API v2. */
  apiStatus?: number;
}

export interface Call { method: string; path: string; body?: unknown; auth: string }

export function fakeNolioSite(options: SiteOptions = {}) {
  const calls: Call[] = [];
  let issued = 0;
  /** Les jetons d'accès que Nolio accepte encore. */
  const valid = new Set<string>();
  const grant = () => {
    issued += 1;
    valid.add(`access-${issued}`);
    return json({
      access_token: `access-${issued}`, refresh_token: `refresh-${issued}`, token_type: 'bearer',
      expires_in: options.expiresIn ?? 86_400, scope: options.scope ?? 'planned:read planned:write real:write',
    });
  };
  const f = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    const auth = new Headers(init?.headers).get('authorization') ?? '';
    const method = init?.method ?? 'GET';
    const raw = init?.body;
    const body = raw instanceof URLSearchParams ? Object.fromEntries(raw) : typeof raw === 'string' ? JSON.parse(raw) : undefined;
    calls.push({ method, path: url.pathname, auth, ...(body ? { body } : {}) });
    if (url.pathname === '/api/token/') {
      const params = body as Record<string, string>;
      if (params.grant_type === 'authorization_code') return params.code === 'good-code' ? grant() : json({ error: 'invalid_grant' }, 400);
      return options.revoked ? json({ error: 'invalid_grant' }, 400) : grant();
    }
    if (!valid.has(auth.replace('Bearer ', ''))) return json({ error: { code: 'not_authenticated' } }, 401);
    if (url.pathname === '/api/deauthorize/') return json({}, options.deauthorizeFails ? 500 : 200);
    if (url.pathname === '/api/v2/me/') return options.noIdentity ? json({}, 500) : json({ id: 'usr_nolio' });
    if (options.apiStatus) return json({ error: { code: 'throttled' } }, options.apiStatus);
    if (url.pathname === '/api/v2/sports/') return json({ data: SPORTS, has_more: false });
    if (url.pathname === '/api/v2/planned/trainings/' && method === 'GET') return json({ data: PLANNED, has_more: false });
    if (url.pathname === '/api/v2/planned/trainings/ptrn_1/') {
      return json({ ...PLANNED[0], workout: [{ kind: 'step', duration: { value: 600, unit: 's' }, targets: [{ type: 'metric', metric: 'FTP', percent: 95 }] }] });
    }
    if (url.pathname === '/api/v2/planned/trainings/' && method === 'POST') {
      const sport = (body as { sport: string }).sport;
      if (options.disabledSports?.includes(sport)) return json({ error: { code: 'validation_error', fields: { sport: ['disabled'] } } }, 400);
      return json({ id: 'ptrn_new' }, 201);
    }
    if (url.pathname === '/api/v2/real/trainings/import/') return new Response(null, { status: 202 });
    throw new Error(`requête inattendue ${method} ${url}`);
  }) as typeof fetch;
  return { fetch: f, calls, expireAccess: () => valid.clear() };
}

/** Le gestionnaire du Worker, avec un coffre en mémoire ; `signedIn: false` donne un visiteur sans compte. */
export function nolioHandler(options: SiteOptions & { signedIn?: boolean; secret?: string | null; clientId?: string | null; webhookSecret?: null } = {}) {
  let stored: string | undefined;
  let linked: string | undefined;
  const items = createMemorySyncStore();
  const uploads = new Set<string>();
  const store = {
    async load() { return stored; },
    async save(_userId: string, value: string) { stored = value; },
    async remove() { stored = undefined; linked = undefined; uploads.clear(); },
    async link(_userId: string, id: string) { linked = id; },
    async usersOf(id: string) { return stored && linked === id ? ['user-1'] : []; },
    async uploaded(_userId: string, id: string) { return uploads.has(id); },
    async markUploaded(_userId: string, id: string) { uploads.add(id); },
  };
  const accounts = {
    async userOf() { return options.signedIn === false ? undefined : { id: 'user-1', displayName: 'Rider', nameConfirmed: true }; },
    mutating(req: Request) { return req.method === 'POST' && req.headers.has(CSRF_HEADER); },
    originOf() { return ORIGIN; },
  };
  const site = fakeNolioSite(options);
  const handler = createNolio(accounts, store, {
    clientId: options.clientId === null ? undefined : (options.clientId ?? '42'),
    clientSecret: 'client-secret',
    secret: options.secret === null ? undefined : (options.secret ?? TEST_SECRET),
    webhookSecret: options.webhookSecret === null ? undefined : WEBHOOK_SECRET,
    workouts: items,
    fetch: site.fetch,
  });
  return { handler, site, uploads, items, get stored() { return stored; } };
}

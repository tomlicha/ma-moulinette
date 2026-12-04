/** Doublures de test de l'intégration intervals.icu : un faux site (jeton OAuth, calendrier, dépôt de fichier), un coffre et des comptes
 * en mémoire. Partagées par les tests du serveur ; jamais importées par le code de l'application. */
import { CSRF_HEADER } from '../../shared/protocol/csrf.ts';
import { createIntervals } from '../intervals.ts';

export const TEST_SECRET = 'a-test-encryption-secret-that-is-long-enough';
export const GOOD_KEY = 'good-api-key-123';
export const GOOD_TOKEN = 'good-access-token-456';
export const ORIGIN = 'https://moulinette.test';

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

/** Calendrier du faux intervals.icu : une séance vélo structurée, une sortie de course, une séance sans identifiant, une note. */
export const PLANNED_EVENTS = [
  { id: 11, category: 'WORKOUT', type: 'Ride', name: 'Seuil', start_date_local: '2026-11-26T00:00:00', workout_doc: { steps: [{ duration: 600, power: { value: 95, units: '%ftp' } }] } },
  { id: 12, category: 'WORKOUT', type: 'Run', name: 'Footing', start_date_local: '2026-11-27T00:00:00', workout_doc: { steps: [{ duration: 600, power: { value: 60, units: '%ftp' } }] } },
  { category: 'WORKOUT', type: 'Ride', name: 'Sans identifiant' },
  { id: 14, category: 'NOTE', name: 'Voyage' },
];

export interface FakeIntervals { fetch: typeof fetch; calls: Array<{ method: string; path: string; body?: unknown; auth?: string }> }

export interface SiteOptions {
  uploadStatus?: number;
  /** Autorisations rendues avec le jeton. */
  scope?: string;
  /** Statut de tous les appels à l'API (401 : accès retiré). */
  apiStatus?: number;
  /** Statut de la lecture des réglages par sport (403 : accès sans `SETTINGS:READ`). */
  settingsStatus?: number;
}

export function fakeIntervalsSite(options: SiteOptions = {}): FakeIntervals {
  const calls: FakeIntervals['calls'] = [];
  const f = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    const auth = new Headers(init?.headers).get('authorization') ?? '';
    const method = init?.method ?? 'GET';
    const rawBody = init?.body;
    const body = rawBody instanceof URLSearchParams ? Object.fromEntries(rawBody) : typeof rawBody === 'string' ? JSON.parse(rawBody) : undefined;
    calls.push({ method, path: url.pathname + url.search, auth, ...(body ? { body } : {}) });
    if (url.pathname === '/api/oauth/token') {
      if ((body as Record<string, string>).code !== 'good-code') return new Response('no', { status: 400 });
      return json({ token_type: 'Bearer', access_token: GOOD_TOKEN, scope: options.scope ?? 'CALENDAR:WRITE,ACTIVITY:WRITE', athlete: { id: 'i777', name: 'Tom' } });
    }
    if (auth !== `Bearer ${GOOD_TOKEN}` && auth !== `Basic ${btoa(`API_KEY:${GOOD_KEY}`)}`) return new Response('no', { status: 401 });
    if (options.apiStatus) return new Response('no', { status: options.apiStatus });
    if (url.pathname === '/api/v1/disconnect-app' && method === 'DELETE') return json({});
    if (url.pathname === '/api/v1/athlete/0/sport-settings' && method === 'GET') {
      return options.settingsStatus ? new Response('no', { status: options.settingsStatus }) : json([{ types: ['Run'], hr_zones: [140, 160, 190] }]);
    }
    if (url.pathname === '/api/v1/athlete/0/events' && method === 'GET') return json(PLANNED_EVENTS);
    if (url.pathname === '/api/v1/athlete/0/events' && method === 'POST') return json({ id: 9001 }, 200);
    if (url.pathname === '/api/v1/athlete/0/activities' && method === 'POST') return json({ id: 'i55', activities: [{ id: 'i55' }] }, options.uploadStatus ?? 201);
    throw new Error(`requête inattendue ${method} ${url}`);
  }) as typeof fetch;
  return { fetch: f, calls };
}

/** Le gestionnaire du Worker, avec un coffre en mémoire ; `signedIn: false` donne un visiteur sans compte. */
export function intervalsHandler(options: SiteOptions & { signedIn?: boolean; secret?: string | null; clientId?: string | null; stored?: string } = {}) {
  let stored = options.stored;
  const store = {
    async load() { return stored; },
    async save(_userId: string, value: string) { stored = value; },
    async remove() { stored = undefined; },
  };
  const accounts = {
    async userOf() { return options.signedIn === false ? undefined : { id: 'user-1', displayName: 'Rider', nameConfirmed: true }; },
    mutating(req: Request) { return req.method === 'POST' && req.headers.has(CSRF_HEADER); },
    originOf() { return ORIGIN; },
  };
  const site = fakeIntervalsSite(options);
  const handler = createIntervals(accounts, store, {
    clientId: options.clientId === null ? undefined : (options.clientId ?? '42'),
    clientSecret: 'client-secret',
    secret: options.secret === null ? undefined : (options.secret ?? TEST_SECRET),
    fetch: site.fetch,
  });
  return { handler, calls: site.calls, get stored() { return stored; } };
}

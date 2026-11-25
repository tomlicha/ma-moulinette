/** Doublures de test de l'intégration intervals.icu : un faux site (athlète, calendrier, dépôt de fichier), un coffre et des comptes
 * en mémoire. Partagées par les tests du serveur ; jamais importées par le code de l'application. */
import { CSRF_HEADER } from '../../shared/protocol/csrf.ts';
import { createIntervals } from '../intervals.ts';

export const TEST_SECRET = 'a-test-encryption-secret-that-is-long-enough';
export const GOOD_KEY = 'good-api-key-123';

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

/** Calendrier du faux intervals.icu : une séance vélo structurée, une sortie de course, une séance sans identifiant, une note. */
export const PLANNED_EVENTS = [
  { id: 11, category: 'WORKOUT', type: 'Ride', name: 'Seuil', start_date_local: '2026-11-26T00:00:00', workout_doc: { steps: [{ duration: 600, power: { value: 95, units: '%ftp' } }] } },
  { id: 12, category: 'WORKOUT', type: 'Run', name: 'Footing', start_date_local: '2026-11-27T00:00:00', workout_doc: { steps: [{ duration: 600, power: { value: 60, units: '%ftp' } }] } },
  { category: 'WORKOUT', type: 'Ride', name: 'Sans identifiant' },
  { id: 14, category: 'NOTE', name: 'Voyage' },
];

export interface FakeIntervals { fetch: typeof fetch; calls: Array<{ method: string; path: string; body?: unknown; auth?: string }> }

export function fakeIntervalsSite(options: { uploadStatus?: number } = {}): FakeIntervals {
  const calls: FakeIntervals['calls'] = [];
  const f = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    const auth = new Headers(init?.headers).get('authorization') ?? '';
    const method = init?.method ?? 'GET';
    const rawBody = init?.body;
    calls.push({ method, path: url.pathname + url.search, auth, ...(typeof rawBody === 'string' ? { body: JSON.parse(rawBody) } : {}) });
    if (auth !== `Basic ${btoa(`API_KEY:${GOOD_KEY}`)}`) return new Response('no', { status: 401 });
    if (url.pathname === '/api/v1/athlete/0') return json({ id: 'i777', name: 'Tom' });
    if (url.pathname === '/api/v1/athlete/0/events' && method === 'GET') return json(PLANNED_EVENTS);
    if (url.pathname === '/api/v1/athlete/0/events' && method === 'POST') return json({ id: 9001 }, 200);
    if (url.pathname === '/api/v1/athlete/0/activities' && method === 'POST') return json({ id: 'i55', activities: [{ id: 'i55' }] }, options.uploadStatus ?? 201);
    throw new Error(`requête inattendue ${method} ${url}`);
  }) as typeof fetch;
  return { fetch: f, calls };
}

/** Le gestionnaire du Worker, avec un coffre en mémoire ; `signedIn: false` donne un visiteur sans compte. */
export function intervalsHandler(options: { signedIn?: boolean; secret?: string | null; uploadStatus?: number } = {}) {
  let stored: string | undefined;
  const store = {
    async load() { return stored; },
    async save(_userId: string, value: string) { stored = value; },
    async remove() { stored = undefined; },
  };
  const accounts = {
    async userOf() { return options.signedIn === false ? undefined : { id: 'user-1', displayName: 'Rider', nameConfirmed: true }; },
    mutating(req: Request) { return req.method === 'POST' && req.headers.has(CSRF_HEADER); },
  };
  const site = fakeIntervalsSite(options);
  const secret = options.secret === null ? undefined : (options.secret ?? TEST_SECRET);
  return { handler: createIntervals(accounts, store, secret, site.fetch), calls: site.calls, get stored() { return stored; } };
}

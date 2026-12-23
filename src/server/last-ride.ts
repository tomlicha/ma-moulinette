/**
 * La dernière sortie de chaque compte (`/api/last-ride`) : la page dépose son fichier FIT à la fin de la sortie, et le
 * reprend depuis n'importe quel appareil du compte si un export a échoué.
 */
import { checkLastRideMeta, LAST_RIDE_MAX_BYTES, LAST_RIDE_MIN_S, LAST_RIDE_PATH, type LastRideMeta } from '../domain/progress/last-ride';
import type { User } from './accounts';
import { fitBytes } from './activity-upload';

export interface LastRideStore {
  /** Remplace la sortie du compte si celle-ci la supplante (`supersedes`) ; faux sinon. */
  put(userId: string, meta: LastRideMeta, fit: Uint8Array): Promise<boolean>;
  meta(userId: string): Promise<LastRideMeta | undefined>;
  fit(userId: string): Promise<Uint8Array | undefined>;
}

interface Accounts {
  userOf(req: Request): Promise<User | undefined>;
  mutating(req: Request): boolean;
}

/** Le fichier en base64 (4 caractères pour 3 octets) et les quelques champs qui l'accompagnent. */
const MAX_REQUEST_CHARS = Math.ceil(LAST_RIDE_MAX_BYTES / 3) * 4 + 10_000;
const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/;

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

export function createLastRide(accounts: Accounts, store: LastRideStore, now: () => number = Date.now) {
  async function save(req: Request): Promise<Response> {
    if (!accounts.mutating(req)) return json({ error: 'forbidden' }, 403);
    const user = await accounts.userOf(req);
    if (!user) return json({ error: 'not_signed_in' }, 401);
    const text = await req.text();
    if (text.length > MAX_REQUEST_CHARS) return json({ error: 'too_large' }, 413);
    let body: { fit?: unknown };
    try {
      body = JSON.parse(text) as typeof body;
    } catch {
      return json({ error: 'invalid_ride' }, 400);
    }
    const meta = checkLastRideMeta(body, now());
    const fit = body?.fit;
    if (!meta || typeof fit !== 'string' || !fit.length || fit.length % 4 !== 0 || !BASE64.test(fit)) return json({ error: 'invalid_ride' }, 400);
    if (meta.timerS < LAST_RIDE_MIN_S) return json({ error: 'too_short' }, 422);
    const bytes = fitBytes(fit);
    if (bytes.length > LAST_RIDE_MAX_BYTES) return json({ error: 'too_large' }, 413);
    return json({ saved: await store.put(user.id, meta, bytes) });
  }

  async function read(req: Request, file: boolean): Promise<Response> {
    const user = await accounts.userOf(req);
    if (!user) return json({ error: 'not_signed_in' }, 401);
    if (!file) return json({ ride: (await store.meta(user.id)) ?? null });
    const fit = await store.fit(user.id);
    if (!fit) return json({ error: 'not_found' }, 404);
    return new Response(fit as BodyInit, { headers: { 'content-type': 'application/octet-stream', 'cache-control': 'no-store' } });
  }

  return async function handle(req: Request): Promise<Response | undefined> {
    const { pathname } = new URL(req.url);
    const file = pathname === `${LAST_RIDE_PATH}/fit`;
    if (!file && pathname !== LAST_RIDE_PATH) return undefined;
    if (req.method === 'GET') return read(req, file);
    if (req.method === 'POST' && !file) return save(req);
    return json({ error: 'method_not_allowed' }, 405);
  };
}

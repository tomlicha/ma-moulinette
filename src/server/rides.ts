/**
 * Le carnet des sorties gardé avec le compte (`POST /api/rides`) : comme la synchronisation (src/server/sync.ts), un seul
 * aller-retour envoie et reçoit, avec une révision croissante par compte. Protocole : src/infra/sync/rides-protocol.ts.
 */
import { checkRideEntry, type RideEntry } from '../domain/progress/ride-entry';
import { RIDES_LIMITS, RIDES_PATH, type RidesResponse } from '../infra/sync/rides-protocol';
import type { User } from './accounts';

export interface RideRow {
  rev: number;
  entry: RideEntry;
}

export interface RideStore {
  /** Écrit la sortie si elle est nouvelle ou plus récente (`updatedAt`) que celle du serveur, avec la révision suivante. */
  put(userId: string, entry: RideEntry): Promise<void>;
  /** Sorties de révision supérieure à `since`, par révision croissante, `limit` au plus. */
  changes(userId: string, since: number, limit: number): Promise<RideRow[]>;
  has(userId: string, id: string): Promise<boolean>;
  /** Dernière révision du compte (0 s'il n'a rien). */
  maxRev(userId: string): Promise<number>;
  count(userId: string): Promise<number>;
}

interface Accounts {
  userOf(req: Request): Promise<User | undefined>;
  mutating(req: Request): boolean;
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

export function createRides(accounts: Accounts, store: RideStore) {
  return async function handle(req: Request): Promise<Response | undefined> {
    if (new URL(req.url).pathname !== RIDES_PATH) return undefined;
    if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);
    if (!accounts.mutating(req)) return json({ error: 'forbidden' }, 403);
    const user = await accounts.userOf(req);
    if (!user) return json({ error: 'not_signed_in' }, 401);

    const text = await req.text();
    if (text.length > RIDES_LIMITS.requestChars) return json({ error: 'too_large' }, 413);
    let parsed: { since?: unknown; rides?: unknown };
    try {
      parsed = JSON.parse(text) as typeof parsed;
    } catch {
      return json({ error: 'invalid_json' }, 400);
    }
    const rides = parsed?.rides ?? [];
    if (typeof parsed?.since !== 'number' || !Number.isSafeInteger(parsed.since) || parsed.since < 0) return json({ error: 'invalid_since' }, 400);
    if (!Array.isArray(rides) || rides.length > RIDES_LIMITS.sentPerRequest) return json({ error: 'invalid_rides' }, 400);
    // Révision inconnue du serveur (autre base) : la page reçoit tout.
    const since = parsed.since > (await store.maxRev(user.id)) ? 0 : parsed.since;

    const rejected: string[] = [];
    let count: number | undefined;
    for (const raw of rides as unknown[]) {
      const entry = checkRideEntry(raw);
      if (!entry) {
        const id = (raw as { id?: unknown } | null)?.id;
        if (typeof id === 'string') rejected.push(id);
        continue;
      }
      count ??= await store.count(user.id);
      if (!(await store.has(user.id, entry.id))) {
        if (count >= RIDES_LIMITS.perUser) {
          rejected.push(entry.id);
          continue;
        }
        count++;
      }
      await store.put(user.id, entry);
    }

    const page = await store.changes(user.id, since, RIDES_LIMITS.perPage + 1);
    const more = page.length > RIDES_LIMITS.perPage;
    if (more) page.length = RIDES_LIMITS.perPage;
    const res: RidesResponse = { rev: page.at(-1)?.rev ?? since, more, rides: page.map((r) => r.entry), rejected };
    return json(res);
  };
}

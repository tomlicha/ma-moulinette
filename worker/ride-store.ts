import type { RideEntry } from '../src/domain/progress/ride-entry.ts';
import type { RideStore } from '../src/server/rides.ts';
import type { D1Database } from './d1-store.ts';

/**
 * Le carnet des sorties dans D1 (migration 0014). Comme pour la synchronisation, la révision suivante du compte est
 * calculée dans l'instruction qui écrit : elle reste unique avec deux appareils en même temps.
 */
export function createD1RideStore(db: D1Database): RideStore {
  const all = async <T>(sql: string, ...values: unknown[]) => (await db.prepare(sql).bind(...values).all<T>()).results;
  return {
    async put(userId, entry) {
      await db
        .prepare(
          `INSERT INTO user_rides (user_id, id, start_ms, body, updated_at, rev)
           SELECT ?1, ?2, ?3, ?4, ?5, COALESCE(MAX(rev), 0) + 1 FROM user_rides WHERE user_id = ?1
           ON CONFLICT (user_id, id) DO UPDATE SET start_ms = excluded.start_ms, body = excluded.body, updated_at = excluded.updated_at, rev = excluded.rev
           WHERE excluded.updated_at > user_rides.updated_at`,
        )
        .bind(userId, entry.id, entry.startMs, JSON.stringify(entry), entry.updatedAt)
        .run();
    },
    async changes(userId, since, limit) {
      const rows = await all<{ rev: number; body: string }>('SELECT rev, body FROM user_rides WHERE user_id = ? AND rev > ? ORDER BY rev LIMIT ?', userId, since, limit);
      return rows.map((r) => ({ rev: r.rev, entry: JSON.parse(r.body) as RideEntry }));
    },
    async has(userId, id) {
      return (await all('SELECT 1 AS n FROM user_rides WHERE user_id = ? AND id = ?', userId, id)).length > 0;
    },
    async maxRev(userId) {
      const [r] = await all<{ rev: number | null }>('SELECT MAX(rev) AS rev FROM user_rides WHERE user_id = ?', userId);
      return r?.rev ?? 0;
    },
    async count(userId) {
      const [r] = await all<{ n: number }>('SELECT COUNT(*) AS n FROM user_rides WHERE user_id = ?', userId);
      return r?.n ?? 0;
    },
  };
}

import type { LastRideMeta } from '../src/domain/progress/last-ride.ts';
import type { LastRideStore } from '../src/server/last-ride.ts';
import type { D1Database } from './d1-store.ts';

interface Row {
  start_ms: number;
  end_ms: number;
  timer_s: number;
  name: string;
  description: string;
  sport: string | null;
}

/** La dernière sortie de chaque compte dans D1 (migration 0022) : une ligne par compte, le fichier FIT en BLOB. */
export function createD1LastRideStore(db: D1Database): LastRideStore {
  const all = async <T>(sql: string, ...values: unknown[]) => (await db.prepare(sql).bind(...values).all<T>()).results;
  return {
    async put(userId, m, fit) {
      // La règle de `supersedes`, dans l'instruction qui écrit : elle tient avec deux appareils en même temps.
      const written = await all(
        `INSERT INTO user_last_ride (user_id, start_ms, end_ms, timer_s, name, description, sport, fit)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)
         ON CONFLICT (user_id) DO UPDATE SET start_ms = excluded.start_ms, end_ms = excluded.end_ms, timer_s = excluded.timer_s,
           name = excluded.name, description = excluded.description, sport = excluded.sport, fit = excluded.fit
         WHERE excluded.start_ms > user_last_ride.start_ms
            OR (excluded.start_ms = user_last_ride.start_ms AND excluded.end_ms > user_last_ride.end_ms)
         RETURNING 1 AS n`,
        userId, m.startMs, m.endMs, Math.round(m.timerS), m.name, m.description, m.sport ?? null, fit,
      );
      return written.length > 0;
    },
    async meta(userId): Promise<LastRideMeta | undefined> {
      const [r] = await all<Row>('SELECT start_ms, end_ms, timer_s, name, description, sport FROM user_last_ride WHERE user_id = ?', userId);
      return (
        r && { startMs: r.start_ms, endMs: r.end_ms, timerS: r.timer_s, name: r.name, description: r.description, ...(r.sport === 'run' ? { sport: 'run' as const } : {}) }
      );
    },
    async fit(userId) {
      // D1 rend un BLOB en tableau de nombres, le SQLite de Node en Uint8Array : les deux se relisent ainsi.
      const [r] = await all<{ fit: ArrayLike<number> }>('SELECT fit FROM user_last_ride WHERE user_id = ?', userId);
      return r && new Uint8Array(r.fit);
    },
  };
}

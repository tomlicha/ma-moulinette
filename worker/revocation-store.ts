import type { RevocationStore } from '../src/server/strava-revocation.ts';
import type { D1Database } from './d1-store.ts';

/** Retraits d'accès Strava en attente, dans D1 (migrations 0012 et 0013). */
export function createD1RevocationStore(db: D1Database): RevocationStore {
  return {
    async report(userId, at) {
      await db.prepare('INSERT INTO strava_revocations (user_id, reported_at) VALUES (?, ?) ON CONFLICT (user_id) DO NOTHING').bind(userId, at).run();
    },
    async dismiss(userId) {
      await db.prepare('DELETE FROM strava_revocations WHERE user_id = ?').bind(userId).run();
    },
    async due(limit) {
      const { results } = await db
        .prepare('SELECT user_id, reported_at FROM strava_revocations ORDER BY checked_at, reported_at LIMIT ?')
        .bind(limit)
        .all<{ user_id: string; reported_at: number }>();
      return results.map((r) => ({ userId: r.user_id, reportedAt: r.reported_at }));
    },
    async checked(userId, at) {
      await db.prepare('UPDATE strava_revocations SET checked_at = ? WHERE user_id = ?').bind(at, userId).run();
    },
  };
}

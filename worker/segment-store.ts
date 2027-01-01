import type { SegmentRecord } from '../src/domain/segments/boards.ts';
import type { SegmentStore } from '../src/server/segments.ts';
import type { D1Database } from './d1-store.ts';

interface Row {
  segment_id: string;
  user_id: string;
  name: string;
  duration_ms: number;
  at_ms: number;
  splits: string;
}

/** Le record de chaque segment depuis un instant : une ligne par segment, sans relire ce qui est plus vieux. */
export const DAY_BESTS_SQL = `SELECT segment_id, user_id, duration_ms, at_ms FROM (
  SELECT e.segment_id, e.user_id, e.duration_ms, e.at_ms,
         ROW_NUMBER() OVER (PARTITION BY e.segment_id ORDER BY e.duration_ms, e.at_ms) AS n
  FROM segment_efforts e INDEXED BY segment_efforts_recent JOIN users u ON u.id = e.user_id
  WHERE e.at_ms > ? AND u.name_confirmed = 1
) WHERE n = 1`;

/** Les temps sur les segments dans D1 (migration 0026). Seuls les coureurs au nom validé sont classés. */
export function createD1SegmentStore(db: D1Database): SegmentStore {
  const all = async <T>(sql: string, ...values: unknown[]) => (await db.prepare(sql).bind(...values).all<T>()).results;
  return {
    async put(userId, e, atMs) {
      await db
        .prepare(
          `INSERT OR IGNORE INTO segment_efforts (user_id, id, segment_id, ride_id, at_ms, duration_ms, splits, avg_power_w, mass_kg)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .bind(userId, e.id, e.segmentId, e.rideId ?? null, atMs, e.durationMs, JSON.stringify(e.splitsMs), e.avgPowerW, e.massKg)
        .run();
    },
    async bests(segmentIds, sinceMs, limit) {
      const found = new Map<string, SegmentRecord[]>();
      if (!segmentIds.length) return found;
      // Le meilleur de chaque coureur (n), puis sa place sur son segment : une requête pour tous les segments demandés.
      const rows = await all<Row>(
        `SELECT segment_id, user_id, name, duration_ms, at_ms, splits FROM (
           SELECT *, ROW_NUMBER() OVER (PARTITION BY segment_id ORDER BY duration_ms, at_ms) AS place FROM (
             SELECT e.segment_id, e.user_id, u.display_name AS name, e.duration_ms, e.at_ms, e.splits,
                    ROW_NUMBER() OVER (PARTITION BY e.segment_id, e.user_id ORDER BY e.duration_ms, e.at_ms) AS n
             FROM segment_efforts e JOIN users u ON u.id = e.user_id
             WHERE e.segment_id IN (${segmentIds.map(() => '?').join(',')}) AND e.at_ms > ? AND u.name_confirmed = 1
           ) WHERE n = 1
         ) WHERE place <= ? ORDER BY segment_id, place`,
        ...segmentIds,
        sinceMs,
        limit,
      );
      for (const r of rows) {
        const record = { userId: r.user_id, name: r.name, durationMs: r.duration_ms, atMs: r.at_ms, splitsMs: JSON.parse(r.splits) as number[] };
        const of = found.get(r.segment_id);
        if (of) of.push(record);
        else found.set(r.segment_id, [record]);
      }
      return found;
    },
    async ranks(segmentId, userId, durationMs, atMs, daySinceMs) {
      // La borne sur la durée d'abord : l'index ne fait lire que les efforts au moins aussi rapides.
      const [r] = await all<{ day_n: number; all_n: number }>(
        `SELECT COUNT(DISTINCT e.user_id) AS all_n, COUNT(DISTINCT CASE WHEN e.at_ms > ? THEN e.user_id END) AS day_n
         FROM segment_efforts e JOIN users u ON u.id = e.user_id
         WHERE e.segment_id = ? AND e.duration_ms <= ? AND (e.duration_ms < ? OR e.at_ms < ?) AND e.user_id <> ? AND u.name_confirmed = 1`,
        daySinceMs,
        segmentId,
        durationMs,
        durationMs,
        atMs,
        userId,
      );
      return { day: 1 + (r?.day_n ?? 0), all: 1 + (r?.all_n ?? 0) };
    },
    async dayBests(sinceMs) {
      const rows = await all<{ segment_id: string; user_id: string; duration_ms: number; at_ms: number }>(DAY_BESTS_SQL, sinceMs);
      return rows.map((r) => ({ segmentId: r.segment_id, userId: r.user_id, durationMs: r.duration_ms, atMs: r.at_ms }));
    },
    async count(userId) {
      const [r] = await all<{ n: number }>('SELECT COUNT(*) AS n FROM segment_efforts WHERE user_id = ?', userId);
      return r?.n ?? 0;
    },
  };
}

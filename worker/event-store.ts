import type { Workout } from '../src/domain/workout/model.ts';
import type { EventStore, StoredEvent } from '../src/server/events.ts';
import type { EventVisibility } from '../src/shared/protocol/events.ts';
import type { D1Database } from './d1-store.ts';

/** Rendez-vous listés au plus. */
const LIST_MAX = 200;

interface Row {
  id: string;
  creator_id: string;
  creator_name: string;
  workout: string;
  course_id: string;
  start_at: number;
  duration_s: number;
  visibility: string;
  ftp_w: number;
  mass_kg: number;
  cancelled_at: number | null;
  friend: number;
  invited_by: string | null;
  declined: number;
}

/** Ce qui regarde `?1` : les siens, ceux de tout le monde et ceux de qui l'a ajouté en ami ; un annulé, seulement s'il y est inscrit. */
const VISIBLE = `
  (e.creator_id = ?1 OR e.visibility = 'all' OR EXISTS (SELECT 1 FROM friends f WHERE f.user_id = e.creator_id AND f.friend_id = ?1))
  AND (e.cancelled_at IS NULL OR EXISTS (SELECT 1 FROM event_riders r WHERE r.event_id = e.id AND r.user_id = ?1))`;

/** À venir ou en cours à `?2` ; un annulé, jusqu'à son heure. */
const CURRENT = `e.start_at + e.duration_s * 1000 >= ?2 AND (e.cancelled_at IS NULL OR e.start_at >= ?2)`;

const SELECT = `SELECT e.id, e.creator_id, u.display_name AS creator_name, e.workout, e.course_id, e.start_at, e.duration_s,
  e.visibility, e.ftp_w, e.mass_kg, e.cancelled_at,
  EXISTS (SELECT 1 FROM friends f WHERE f.user_id = ?1 AND f.friend_id = e.creator_id) AS friend,
  (SELECT inv.display_name FROM event_invites i JOIN users inv ON inv.id = i.inviter_id
    WHERE i.event_id = e.id AND i.user_id = ?1 AND inv.name_confirmed = 1 ORDER BY i.invited_at, i.rowid LIMIT 1) AS invited_by,
  EXISTS (SELECT 1 FROM event_declines d WHERE d.event_id = e.id AND d.user_id = ?1) AS declined
  FROM events e JOIN users u ON u.id = e.creator_id`;

/** Rendez-vous en D1 (migrations 0023 à 0025). */
export function createD1EventStore(db: D1Database): EventStore {
  const all = async <T>(sql: string, ...values: unknown[]) => (await db.prepare(sql).bind(...values).all<T>()).results;
  const run = (sql: string, ...values: unknown[]) => db.prepare(sql).bind(...values).run();

  async function withRiders(rows: Row[], userId: string): Promise<StoredEvent[]> {
    if (rows.length === 0) return [];
    // La liste d'ids passe en un seul paramètre : D1 n'en lie que 100 par requête.
    const ids = JSON.stringify(rows.map((r) => r.id));
    const riders = await all<{ event_id: string; id: string; name: string }>(
      `SELECT r.event_id, u.id, u.display_name AS name FROM event_riders r JOIN users u ON u.id = r.user_id
       WHERE u.name_confirmed = 1 AND r.event_id IN (SELECT value FROM json_each(?)) ORDER BY r.joined_at, r.rowid`,
      ids,
    );
    const asked = await all<{ event_id: string; user_id: string }>(
      'SELECT event_id, user_id FROM event_invites WHERE inviter_id = ? AND event_id IN (SELECT value FROM json_each(?)) ORDER BY invited_at, rowid',
      userId,
      ids,
    );
    const friends = new Set((await all<{ id: string }>('SELECT friend_id AS id FROM friends WHERE user_id = ?', userId)).map((f) => f.id));
    return rows.map((r) => ({
      id: r.id,
      creatorId: r.creator_id,
      creatorName: r.creator_name,
      workout: JSON.parse(r.workout) as Workout,
      courseId: r.course_id,
      startAt: r.start_at,
      durationS: r.duration_s,
      visibility: r.visibility as EventVisibility,
      ftpW: r.ftp_w,
      massKg: r.mass_kg,
      cancelled: r.cancelled_at !== null,
      friend: !!r.friend,
      ...(r.declined ? { declined: true } : r.invited_by !== null && { invitedBy: r.invited_by }),
      asked: asked.filter((x) => x.event_id === r.id).map((x) => x.user_id),
      going: riders.filter((x) => x.event_id === r.id && friends.has(x.id)).map((x) => x.id),
      riders: riders.filter((x) => x.event_id === r.id).map(({ id, name }) => ({ id, name })),
    }));
  }

  return {
    async listFor(userId, now) {
      return withRiders(await all<Row>(`${SELECT} WHERE ${VISIBLE} AND ${CURRENT} ORDER BY e.start_at, e.id LIMIT ${LIST_MAX}`, userId, now), userId);
    },
    async find(id, userId) {
      return (await withRiders(await all<Row>(`${SELECT} WHERE ${VISIBLE} AND e.id = ?2`, userId, id), userId))[0];
    },
    async countUpcoming(creatorId, now) {
      const [row] = await all<{ n: number }>('SELECT COUNT(*) AS n FROM events WHERE creator_id = ? AND cancelled_at IS NULL AND start_at > ?', creatorId, now);
      return row?.n ?? 0;
    },
    async create(e, now) {
      await db.batch([
        db
          .prepare('INSERT INTO events (id, creator_id, workout, course_id, start_at, duration_s, visibility, ftp_w, mass_kg, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
          .bind(e.id, e.creatorId, JSON.stringify(e.workout), e.courseId, e.startAt, e.durationS, e.visibility, e.ftpW, e.massKg, now),
        db.prepare('INSERT INTO event_riders (event_id, user_id, joined_at) VALUES (?, ?, ?)').bind(e.id, e.creatorId, now),
      ]);
    },
    async join(id, userId, max, now) {
      // La place se compte dans la même instruction que l'inscription : deux arrivées à la fois ne dépassent pas la limite.
      await run(
        `INSERT OR IGNORE INTO event_riders (event_id, user_id, joined_at)
         SELECT ?1, ?2, ?3 WHERE (SELECT COUNT(*) FROM event_riders WHERE event_id = ?1) < ?4`,
        id,
        userId,
        now,
        max,
      );
      const joined = (await all('SELECT 1 FROM event_riders WHERE event_id = ? AND user_id = ?', id, userId)).length > 0;
      // « J’y serai » après « Non merci » : le refus n'a plus lieu d'être.
      if (joined) await run('DELETE FROM event_declines WHERE event_id = ? AND user_id = ?', id, userId);
      return joined;
    },
    async decline(id, userId, now) {
      await run('INSERT OR IGNORE INTO event_declines (event_id, user_id, declined_at) VALUES (?, ?, ?)', id, userId, now);
    },
    async leave(id, userId) {
      await db.batch([
        db.prepare('DELETE FROM event_riders WHERE event_id = ? AND user_id = ?').bind(id, userId),
        // Celle qu'on m'avait faite, et celles que j'avais envoyées : je n'y serai plus.
        db.prepare('DELETE FROM event_invites WHERE event_id = ?1 AND (user_id = ?2 OR inviter_id = ?2)').bind(id, userId),
      ]);
    },
    async hasFriend(userId, friendId) {
      return (await all('SELECT 1 FROM friends f JOIN users u ON u.id = f.friend_id WHERE f.user_id = ? AND f.friend_id = ? AND u.name_confirmed = 1', userId, friendId)).length > 0;
    },
    async invite(id, userId, inviterId, max, now) {
      // Comme pour l'inscription : la limite se compte dans l'instruction qui range.
      await run(
        `INSERT OR IGNORE INTO event_invites (event_id, user_id, inviter_id, invited_at)
         SELECT ?1, ?2, ?3, ?4 WHERE (SELECT COUNT(*) FROM event_invites WHERE event_id = ?1 AND inviter_id = ?3) < ?5`,
        id,
        userId,
        inviterId,
        now,
        max,
      );
      return (await all('SELECT 1 FROM event_invites WHERE event_id = ? AND user_id = ? AND inviter_id = ?', id, userId, inviterId)).length > 0;
    },
    async cancel(id, now) {
      await run('UPDATE events SET cancelled_at = ? WHERE id = ? AND cancelled_at IS NULL', now, id);
    },
    async allowedFor(creatorId) {
      const friends = await all<{ id: string }>('SELECT friend_id AS id FROM friends WHERE user_id = ? ORDER BY created_at, friend_id', creatorId);
      return [creatorId, ...friends.map((f) => f.id)];
    },
  };
}

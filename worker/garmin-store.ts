import type { GarminRecord, GarminStore } from '../src/server/garmin.ts';
import type { D1Database } from './d1-store.ts';

function permissionsOf(json: string): string[] {
  try {
    const v: unknown = JSON.parse(json);
    return Array.isArray(v) ? v.filter((p): p is string => typeof p === 'string') : [];
  } catch {
    return [];
  }
}

export function createD1GarminStore(db: D1Database): GarminStore {
  return {
    async load(userId): Promise<GarminRecord | undefined> {
      const { results } = await db.prepare('SELECT garmin_user_id, encrypted_tokens, permissions FROM user_garmin WHERE user_id = ?').bind(userId)
        .all<{ garmin_user_id: string; encrypted_tokens: string; permissions: string }>();
      const row = results[0];
      return row && { garminUserId: row.garmin_user_id, encrypted: row.encrypted_tokens, permissions: permissionsOf(row.permissions) };
    },
    async save(userId, record) {
      await db.prepare(
        'INSERT INTO user_garmin (user_id, garmin_user_id, encrypted_tokens, permissions, updated_at) VALUES (?, ?, ?, ?, ?) ' +
          'ON CONFLICT(user_id) DO UPDATE SET garmin_user_id = excluded.garmin_user_id, encrypted_tokens = excluded.encrypted_tokens, ' +
          'permissions = excluded.permissions, updated_at = excluded.updated_at',
      ).bind(userId, record.garminUserId, record.encrypted, JSON.stringify(record.permissions), Date.now()).run();
    },
    async remove(userId) {
      await db.prepare('DELETE FROM user_garmin WHERE user_id = ?').bind(userId).run();
    },
    async removeByGarminUser(garminUserId) {
      await db.prepare('DELETE FROM user_garmin WHERE garmin_user_id = ?').bind(garminUserId).run();
    },
    async setPermissions(garminUserId, permissions) {
      await db.prepare('UPDATE user_garmin SET permissions = ?, updated_at = ? WHERE garmin_user_id = ?').bind(JSON.stringify(permissions), Date.now(), garminUserId).run();
    },
  };
}

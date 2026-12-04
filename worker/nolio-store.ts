import type { NolioStore } from '../src/server/nolio.ts';
import type { D1Database } from './d1-store.ts';

export function createD1NolioStore(db: D1Database): NolioStore {
  return {
    async load(userId) {
      const { results } = await db.prepare('SELECT encrypted_credentials FROM user_nolio WHERE user_id = ?').bind(userId).all<{ encrypted_credentials: string }>();
      return results[0]?.encrypted_credentials;
    },
    async save(userId, encrypted) {
      await db.prepare('INSERT INTO user_nolio (user_id, encrypted_credentials, updated_at) VALUES (?, ?, ?) ON CONFLICT(user_id) DO UPDATE SET encrypted_credentials = excluded.encrypted_credentials, updated_at = excluded.updated_at')
        .bind(userId, encrypted, Date.now()).run();
    },
    async link(userId, nolioUserId) {
      await db.prepare('UPDATE user_nolio SET nolio_user_id = ? WHERE user_id = ?').bind(nolioUserId, userId).run();
    },
    async usersOf(nolioUserId) {
      const { results } = await db.prepare('SELECT user_id FROM user_nolio WHERE nolio_user_id = ?').bind(nolioUserId).all<{ user_id: string }>();
      return results.map((r) => r.user_id);
    },
    async remove(userId) {
      await db.prepare('DELETE FROM user_nolio WHERE user_id = ?').bind(userId).run();
      await db.prepare('DELETE FROM nolio_uploads WHERE user_id = ?').bind(userId).run();
    },
    async uploaded(userId, externalId) {
      const { results } = await db.prepare('SELECT 1 AS seen FROM nolio_uploads WHERE user_id = ? AND external_id = ?').bind(userId, externalId).all<{ seen: number }>();
      return results.length > 0;
    },
    async markUploaded(userId, externalId) {
      await db.prepare('INSERT OR IGNORE INTO nolio_uploads (user_id, external_id, created_at) VALUES (?, ?, ?)').bind(userId, externalId, Date.now()).run();
    },
  };
}

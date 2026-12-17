import type { Tokens } from '../src/infra/export/strava/api.ts';
import type { AccountStore, FigureHint, Provider, User } from '../src/server/accounts.ts';
import type { D1Database } from './d1-store.ts';

interface UserRow {
  id: string;
  display_name: string;
  name_confirmed: number;
  dev: number;
  pieces: string;
}

interface GiftRow {
  id: string;
  meet_pieces: string;
}

const toUser = (r: UserRow): User => ({ id: r.id, displayName: r.display_name, nameConfirmed: !!r.name_confirmed, ...(r.dev ? { dev: true } : {}), ...(r.pieces ? { pieces: r.pieces.split(',') } : {}) });

/** Comptes dans D1 (migration 0003). */
export function createD1AccountStore(db: D1Database): AccountStore & { purgeSessions(now: number): Promise<void> } {
  const first = async <T>(sql: string, ...values: unknown[]) => (await db.prepare(sql).bind(...values).all<T>()).results[0];
  /** L'utilisateur, avec les comptes qui offrent une pièce à qui roule avec eux (`users.meet_pieces`). */
  const withGifts = async (r: UserRow | undefined): Promise<User | undefined> => {
    if (!r) return undefined;
    const gifts = (await db.prepare("SELECT id, meet_pieces FROM users WHERE meet_pieces != ''").bind().all<GiftRow>()).results;
    return { ...toUser(r), ...(gifts.length ? { meetGifts: Object.fromEntries(gifts.map((g) => [g.id, g.meet_pieces.split(',')])) } : {}) };
  };
  return {
    async userByIdentity(provider: Provider, subject: string) {
      const r = await first<UserRow>(
        'SELECT u.id, u.display_name, u.name_confirmed, u.dev, u.pieces FROM identities i JOIN users u ON u.id = i.user_id WHERE i.provider = ? AND i.subject = ?',
        provider,
        subject,
      );
      return withGifts(r);
    },
    async createUser(provider, subject, displayName, nameConfirmed) {
      const id = crypto.randomUUID();
      await db
        .prepare('INSERT INTO users (id, display_name, name_confirmed, created_at) VALUES (?, ?, ?, ?)')
        .bind(id, displayName, nameConfirmed ? 1 : 0, Date.now())
        .run();
      await db.prepare('INSERT INTO identities (provider, subject, user_id) VALUES (?, ?, ?)').bind(provider, subject, id).run();
      return { id, displayName, nameConfirmed };
    },
    async setDisplayName(userId, displayName) {
      await db.prepare('UPDATE users SET display_name = ?, name_confirmed = 1 WHERE id = ?').bind(displayName, userId).run();
    },
    async createSession(tokenHash, userId, expiresAt) {
      await db.prepare('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)').bind(tokenHash, userId, expiresAt).run();
    },
    async userBySession(tokenHash, now) {
      const r = await first<UserRow>(
        'SELECT u.id, u.display_name, u.name_confirmed, u.dev, u.pieces FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ? AND s.expires_at > ?',
        tokenHash,
        now,
      );
      return withGifts(r);
    },
    async deleteSession(tokenHash) {
      await db.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(tokenHash).run();
    },
    async userCreatedAt(userId) {
      return (await first<{ created_at: number }>('SELECT created_at FROM users WHERE id = ?', userId))?.created_at;
    },
    async deleteSessionsOf(userId) {
      await db.prepare('DELETE FROM sessions WHERE user_id = ?').bind(userId).run();
    },
    async deleteUser(userId) {
      // Une seule ligne à effacer : toutes les tables d'un compte la référencent avec ON DELETE CASCADE (D1 applique les
      // clés étrangères ; worker/account-store.test.ts refuse une table qui l'oublierait).
      await db.prepare('DELETE FROM users WHERE id = ?').bind(userId).run();
    },
    async saveStravaTokens(userId, tokens: Tokens | undefined) {
      if (!tokens) await db.prepare('DELETE FROM user_strava_tokens WHERE user_id = ?').bind(userId).run();
      else
        await db
          .prepare('INSERT INTO user_strava_tokens (user_id, body) VALUES (?, ?) ON CONFLICT (user_id) DO UPDATE SET body = excluded.body')
          .bind(userId, JSON.stringify(tokens))
          .run();
    },
    async loadStravaTokens(userId) {
      const r = await first<{ body: string }>('SELECT body FROM user_strava_tokens WHERE user_id = ?', userId);
      return r ? (JSON.parse(r.body) as Tokens) : undefined;
    },
    async figureHint(userId) {
      return (await first<{ figure_hint: FigureHint | null }>('SELECT figure_hint FROM users WHERE id = ?', userId))?.figure_hint ?? null;
    },
    async setFigureHint(userId, hint) {
      await db.prepare('UPDATE users SET figure_hint = ? WHERE id = ?').bind(hint, userId).run();
    },
    async purgeSessions(now) {
      await db.prepare('DELETE FROM sessions WHERE expires_at <= ?').bind(now).run();
    },
  };
}

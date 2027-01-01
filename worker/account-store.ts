import type { Tokens } from '../src/infra/export/strava/api.ts';
import type { AccountStore, FigureHint, Provider, User } from '../src/server/accounts.ts';
import { seal, unseal } from '../src/server/credential-vault.ts';
import type { D1Database } from './d1-store.ts';

interface UserRow {
  id: string;
  display_name: string;
  name_confirmed: number;
  dev: number;
  pieces: string;
  demo?: number;
}

interface GiftRow {
  id: string;
  meet_pieces: string;
}

const toUser = (r: UserRow): User => ({ id: r.id, displayName: r.display_name, nameConfirmed: !!r.name_confirmed, ...(r.dev ? { dev: true } : {}), ...(r.demo ? { demo: true } : {}), ...(r.pieces ? { pieces: r.pieces.split(',') } : {}) });

const USER_COLUMNS = "u.id, u.display_name, u.name_confirmed, u.dev, u.pieces, EXISTS (SELECT 1 FROM identities d WHERE d.user_id = u.id AND d.provider = 'demo') AS demo";

const SECRET_NAME = 'STRAVA_ENCRYPTION_KEY';
/** Le début d'une ligne chiffrée par le coffre (`{"iv":…,"data":…}`) ; le reste est en clair, écrit avant la clé. */
const SEALED = '{"iv":';

export interface D1AccountStore extends AccountStore {
  purgeSessions(now: number): Promise<void>;
  /** Chiffre les jetons Strava restés en clair (au plus `limit`) et rend leur nombre ; sans clé, rien. */
  sealStravaTokens(limit: number): Promise<number>;
}

/**
 * Comptes dans D1 (migration 0003). `tokenSecret` (secret STRAVA_ENCRYPTION_KEY du Worker) chiffre les jetons Strava ;
 * sans lui (Worker local, aperçus), ils restent en clair. Une ligne chiffrée qu'on ne peut plus ouvrir lève une erreur
 * au lieu de passer pour absente : le passage de nuit prendrait sinon le compte pour retiré et l'effacerait.
 */
export function createD1AccountStore(db: D1Database, opts: { tokenSecret?: string | undefined } = {}): D1AccountStore {
  const { tokenSecret } = opts;
  const first = async <T>(sql: string, ...values: unknown[]) => (await db.prepare(sql).bind(...values).all<T>()).results[0];
  const GIFTS_SQL = "SELECT id, meet_pieces FROM users WHERE meet_pieces != ''";
  const toUserWithGifts = (r: UserRow | undefined, gifts: GiftRow[]): User | undefined =>
    r && { ...toUser(r), ...(gifts.length ? { meetGifts: Object.fromEntries(gifts.map((g) => [g.id, g.meet_pieces.split(',')])) } : {}) };
  /** L'utilisateur, avec les comptes qui offrent une pièce à qui roule avec eux (`users.meet_pieces`) : un seul aller-retour. */
  const userWithGifts = async (sql: string, ...values: unknown[]): Promise<User | undefined> => {
    const [user, gifts] = await db.batch([db.prepare(sql).bind(...values), db.prepare(GIFTS_SQL).bind()]);
    return toUserWithGifts((user!.results as UserRow[])[0], gifts!.results as GiftRow[]);
  };
  return {
    async userByIdentity(provider: Provider, subject: string) {
      return userWithGifts(
        `SELECT ${USER_COLUMNS} FROM identities i JOIN users u ON u.id = i.user_id WHERE i.provider = ? AND i.subject = ?`,
        provider,
        subject,
      );
    },
    async createUser(provider, subject, displayName, nameConfirmed) {
      const id = crypto.randomUUID();
      // Le compte et son moyen de connexion en une transaction : jamais l'un sans l'autre.
      await db.batch([
        db.prepare('INSERT INTO users (id, display_name, name_confirmed, created_at) VALUES (?, ?, ?, ?)').bind(id, displayName, nameConfirmed ? 1 : 0, Date.now()),
        db.prepare('INSERT INTO identities (provider, subject, user_id) VALUES (?, ?, ?)').bind(provider, subject, id),
      ]);
      return { id, displayName, nameConfirmed };
    },
    async setDisplayName(userId, displayName) {
      await db.prepare('UPDATE users SET display_name = ?, name_confirmed = 1 WHERE id = ?').bind(displayName, userId).run();
    },
    async createSession(tokenHash, userId, expiresAt) {
      await db.prepare('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)').bind(tokenHash, userId, expiresAt).run();
    },
    async userBySession(tokenHash, now) {
      return userWithGifts(
        `SELECT ${USER_COLUMNS} FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ? AND s.expires_at > ?`,
        tokenHash,
        now,
      );
    },
    async deleteSession(tokenHash) {
      await db.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(tokenHash).run();
    },
    async renewSession(tokenHash, validAt, expiresAt) {
      const renewed = await first('UPDATE sessions SET expires_at = ? WHERE token_hash = ? AND expires_at > ? RETURNING user_id', expiresAt, tokenHash, validAt);
      return !!renewed;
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
      if (!tokens) {
        await db.prepare('DELETE FROM user_strava_tokens WHERE user_id = ?').bind(userId).run();
        return;
      }
      const plain = JSON.stringify(tokens);
      await db
        .prepare('INSERT INTO user_strava_tokens (user_id, body) VALUES (?, ?) ON CONFLICT (user_id) DO UPDATE SET body = excluded.body')
        .bind(userId, tokenSecret ? await seal(plain, tokenSecret, SECRET_NAME) : plain)
        .run();
    },
    async loadStravaTokens(userId) {
      const r = await first<{ body: string }>('SELECT body FROM user_strava_tokens WHERE user_id = ?', userId);
      if (!r) return undefined;
      if (!r.body.startsWith(SEALED)) return JSON.parse(r.body) as Tokens;
      if (!tokenSecret) throw new Error(`${SECRET_NAME} absent : les jetons Strava sont chiffrés.`);
      return JSON.parse(await unseal(r.body, tokenSecret, SECRET_NAME)) as Tokens;
    },
    async sealStravaTokens(limit) {
      if (!tokenSecret) return 0;
      const { results } = await db
        .prepare('SELECT user_id, body FROM user_strava_tokens WHERE substr(body, 1, ?) != ? LIMIT ?')
        .bind(SEALED.length, SEALED, limit)
        .all<{ user_id: string; body: string }>();
      for (const { user_id, body } of results) {
        // `AND body = ?` : des jetons rafraîchis entre-temps ne sont pas écrasés par les anciens.
        await db
          .prepare('UPDATE user_strava_tokens SET body = ? WHERE user_id = ? AND body = ?')
          .bind(await seal(body, tokenSecret, SECRET_NAME), user_id, body)
          .run();
      }
      return results.length;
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

import type { Tokens } from '../infra/export/strava/api';
import type { AccountStore, FigureHint, Provider, User } from './accounts';
import type { FriendStore } from './friends';
import type { RevocationStore } from './strava-revocation';
import type { RideRow, RideStore } from './rides';
import type { SegmentStore } from './segments';
import { rankRecords, type SegmentRecord } from '../domain/segments/boards';
import type { SyncRow, SyncStore } from './sync';

/** Comptes en mémoire : pour les tests. Même comportement que le magasin D1 du Worker. `now` : millisecondes epoch. */
export function createMemoryAccountStore(now: () => number = () => Date.now()): AccountStore & { users: Map<string, User>; hints: Map<string, FigureHint> } {
  const users = new Map<string, User>();
  const created = new Map<string, number>();
  const identities = new Map<string, string>();
  const sessions = new Map<string, { userId: string; expiresAt: number }>();
  const tokens = new Map<string, Tokens>();
  const hints = new Map<string, FigureHint>();
  let next = 1;
  return {
    users,
    hints,
    async figureHint(userId) {
      return hints.get(userId) ?? null;
    },
    async setFigureHint(userId, hint) {
      hints.set(userId, hint);
    },
    async userByIdentity(provider: Provider, subject: string) {
      const id = identities.get(`${provider}:${subject}`);
      return id ? { ...users.get(id)! } : undefined;
    },
    async createUser(provider, subject, displayName, nameConfirmed) {
      const user = { id: `u${next++}`, displayName, nameConfirmed };
      users.set(user.id, user);
      created.set(user.id, now());
      identities.set(`${provider}:${subject}`, user.id);
      // Comme en base : le compte de démonstration se reconnaît à son moyen de connexion.
      if (provider === 'demo') users.set(user.id, { ...user, demo: true });
      return { ...user };
    },
    async setDisplayName(userId, displayName) {
      const u = users.get(userId);
      if (u) users.set(userId, { ...u, displayName, nameConfirmed: true });
    },
    async createSession(tokenHash, userId, expiresAt) {
      sessions.set(tokenHash, { userId, expiresAt });
    },
    async userBySession(tokenHash, now) {
      const s = sessions.get(tokenHash);
      if (!s || s.expiresAt <= now) return undefined;
      const u = users.get(s.userId);
      return u ? { ...u } : undefined;
    },
    async deleteSession(tokenHash) {
      sessions.delete(tokenHash);
    },
    async renewSession(tokenHash, validAt, expiresAt) {
      const s = sessions.get(tokenHash);
      if (!s || s.expiresAt <= validAt) return false;
      sessions.set(tokenHash, { ...s, expiresAt });
      return true;
    },
    async userCreatedAt(userId) {
      return users.has(userId) ? created.get(userId) : undefined;
    },
    async deleteSessionsOf(userId) {
      for (const [hash, s] of sessions) if (s.userId === userId) sessions.delete(hash);
    },
    async deleteUser(userId) {
      users.delete(userId);
      tokens.delete(userId);
      hints.delete(userId);
      for (const [key, id] of identities) if (id === userId) identities.delete(key);
      for (const [hash, s] of sessions) if (s.userId === userId) sessions.delete(hash);
    },
    async saveStravaTokens(userId, t) {
      if (t) tokens.set(userId, t);
      else tokens.delete(userId);
    },
    async loadStravaTokens(userId) {
      return tokens.get(userId);
    },
  };
}

/** Retraits d'accès Strava en mémoire : pour les tests. Même comportement que le magasin D1 du Worker. */
export function createMemoryRevocationStore(): RevocationStore {
  const rows = new Map<string, { reportedAt: number; checkedAt: number }>();
  return {
    async report(userId, at) {
      if (!rows.has(userId)) rows.set(userId, { reportedAt: at, checkedAt: 0 });
    },
    async dismiss(userId) {
      rows.delete(userId);
    },
    async due(limit) {
      return [...rows]
        .sort(([, a], [, b]) => a.checkedAt - b.checkedAt || a.reportedAt - b.reportedAt)
        .slice(0, limit)
        .map(([userId, { reportedAt }]) => ({ userId, reportedAt }));
    },
    async checked(userId, at) {
      const row = rows.get(userId);
      if (row) row.checkedAt = at;
    },
  };
}

/** Données synchronisées en mémoire : pour les tests. Même comportement que le magasin D1 du Worker. */
export function createMemorySyncStore(): SyncStore {
  const rows = new Map<string, SyncRow & { userId: string }>();
  const of = (userId: string) => [...rows.values()].filter((r) => r.userId === userId);
  const maxRev = (userId: string) => of(userId).reduce((m, r) => Math.max(m, r.rev), 0);
  const copy = ({ userId: _, ...r }: SyncRow & { userId: string }): SyncRow => structuredClone(r);
  return {
    async put(userId, item) {
      const key = `${userId}\n${item.kind}/${item.id}`;
      const old = rows.get(key);
      if (old && old.updatedAt >= item.updatedAt) return;
      rows.set(key, { ...structuredClone(item), userId, rev: maxRev(userId) + 1 });
    },
    async putMany(userId, items) {
      for (const item of items) await this.put(userId, item);
    },
    async getMany(userId, keys) {
      return keys.flatMap((k) => {
        const r = rows.get(`${userId}\n${k.kind}/${k.id}`);
        return r ? [copy(r)] : [];
      });
    },
    async changes(userId, since, limit) {
      return of(userId)
        .filter((r) => r.rev > since)
        .sort((a, b) => a.rev - b.rev)
        .slice(0, limit)
        .map(copy);
    },
    async get(userId, kind, id) {
      const r = rows.get(`${userId}\n${kind}/${id}`);
      return r && copy(r);
    },
    async maxRev(userId) {
      return maxRev(userId);
    },
    async countLive(userId) {
      return of(userId).filter((r) => r.body !== null).length;
    },
  };
}

/** Amis en mémoire : pour les tests. Même comportement que le magasin D1 du Worker (les noms viennent des comptes). */
export function createMemoryFriendStore(accounts: { users: Map<string, User> }): FriendStore {
  const rows: { userId: string; friendId: string; at: number }[] = [];
  const describe = (id: string) => {
    const u = accounts.users.get(id);
    return u && u.nameConfirmed ? { id: u.id, name: u.displayName } : undefined;
  };
  return {
    async list(userId) {
      return rows
        .filter((r) => r.userId === userId)
        .sort((a, b) => a.at - b.at || (a.friendId < b.friendId ? -1 : 1))
        .flatMap((r) => describe(r.friendId) ?? []);
    },
    async describe(id) {
      return describe(id);
    },
    async add(userId, friendId, now) {
      if (!rows.some((r) => r.userId === userId && r.friendId === friendId)) rows.push({ userId, friendId, at: now });
    },
    async remove(userId, friendId) {
      const i = rows.findIndex((r) => r.userId === userId && r.friendId === friendId);
      if (i >= 0) rows.splice(i, 1);
    },
  };
}

/** Temps sur les segments en mémoire : pour les tests. Même comportement que le magasin D1 du Worker. */
export function createMemorySegmentStore(accounts: { users: Map<string, User> }): SegmentStore {
  const rows = new Map<string, SegmentRecord & { segmentId: string }>();
  const named = (segmentId: string) =>
    [...rows.values()].flatMap(({ segmentId: id, ...r }) => {
      const user = accounts.users.get(r.userId);
      return id === segmentId && user?.nameConfirmed ? [{ ...r, name: user.displayName }] : [];
    });
  return {
    async put(userId, e, atMs) {
      const key = `${userId}\n${e.id}`;
      if (!rows.has(key)) rows.set(key, { segmentId: e.segmentId, userId, name: '', durationMs: e.durationMs, atMs, splitsMs: [...e.splitsMs] });
    },
    async bests(segmentIds, sinceMs, limit) {
      return new Map(segmentIds.flatMap((id) => {
        const records = rankRecords(named(id), sinceMs, limit);
        return records.length ? [[id, records] as const] : [];
      }));
    },
    async dayBests(sinceMs) {
      return [...new Set([...rows.values()].map((r) => r.segmentId))].flatMap((segmentId) =>
        rankRecords(named(segmentId), sinceMs, 1).map((r) => ({ segmentId, userId: r.userId, durationMs: r.durationMs, atMs: r.atMs })),
      );
    },
    async ranks(segmentId, userId, durationMs, atMs, daySinceMs) {
      // Comme le SQL : les autres coureurs seulement ; à égalité, ceux arrivés avant.
      const ahead = named(segmentId).filter((r) => r.userId !== userId && (r.durationMs < durationMs || (r.durationMs === durationMs && r.atMs < atMs)));
      const rank = (sinceMs: number) => 1 + new Set(ahead.filter((r) => r.atMs > sinceMs).map((r) => r.userId)).size;
      return { day: rank(daySinceMs), all: rank(0) };
    },
    async count(userId) {
      return [...rows.values()].filter((r) => r.userId === userId).length;
    },
  };
}

/** Carnet des sorties en mémoire : pour les tests. Même comportement que le magasin D1 du Worker. */
export function createMemoryRideStore(): RideStore {
  const rows = new Map<string, RideRow & { userId: string }>();
  const of = (userId: string) => [...rows.values()].filter((r) => r.userId === userId);
  const maxRev = (userId: string) => of(userId).reduce((m, r) => Math.max(m, r.rev), 0);
  return {
    async put(userId, entry) {
      const key = `${userId}\n${entry.id}`;
      const old = rows.get(key);
      if (old && old.entry.updatedAt >= entry.updatedAt) return;
      rows.set(key, { entry: structuredClone(entry), userId, rev: maxRev(userId) + 1 });
    },
    async changes(userId, since, limit) {
      return of(userId)
        .filter((r) => r.rev > since)
        .sort((a, b) => a.rev - b.rev)
        .slice(0, limit)
        .map(({ rev, entry }) => ({ rev, entry: structuredClone(entry) }));
    },
    async has(userId, id) {
      return rows.has(`${userId}\n${id}`);
    },
    async maxRev(userId) {
      return maxRev(userId);
    },
    async count(userId) {
      return of(userId).length;
    },
  };
}

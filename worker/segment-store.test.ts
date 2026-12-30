import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';
import type { EffortUpload } from '../src/domain/segments/upload.ts';
import { createMemoryAccountStore, createMemorySegmentStore } from '../src/server/memory-store.ts';
import type { SegmentStore } from '../src/server/segments.ts';
import type { D1Database } from './d1-store.ts';
import { sqliteD1 } from './fake-d1.ts';
import { createD1SegmentStore, DAY_BESTS_SQL } from './segment-store.ts';

const effort = (id: string, durationMs: number, segmentId = 'sprint-canal'): EffortUpload => ({ id, segmentId, durationMs, splitsMs: [durationMs / 2, durationMs], avgPowerW: 300, massKg: 70, ageMs: 0 });

interface Fixture {
  store: SegmentStore;
  ids: [string, string];
  erase: (userId: string) => Promise<void>;
}

/** D1 simulé avec le SQLite intégré à Node : exécute les vraies migrations et le vrai SQL du magasin. */
async function d1(): Promise<Fixture> {
  const db = new DatabaseSync(':memory:');
  db.exec('PRAGMA foreign_keys = ON');
  for (const m of ['0003_accounts.sql', '0026_segment_efforts.sql', '0027_segment_efforts_day.sql']) db.exec(readFileSync(new URL(`./migrations/${m}`, import.meta.url), 'utf8'));
  db.exec("INSERT INTO users (id, display_name, name_confirmed, created_at) VALUES ('u1', 'Tom', 1, 0), ('u2', 'Léa', 1, 0)");
  const base: D1Database = sqliteD1(db);
  return { store: createD1SegmentStore(base), ids: ['u1', 'u2'], erase: async (id) => void db.prepare('DELETE FROM users WHERE id = ?').run(id) };
}

async function memory(): Promise<Fixture> {
  const accounts = createMemoryAccountStore();
  const tom = await accounts.createUser('dev', 'tom', 'Tom', true);
  const lea = await accounts.createUser('dev', 'lea', 'Léa', true);
  return { store: createMemorySegmentStore(accounts), ids: [tom.id, lea.id], erase: (id) => accounts.deleteUser(id) };
}

for (const [name, make] of [
  ['D1', d1],
  ['mémoire', memory],
] as const) {
  describe(`magasin des temps sur segments (${name})`, () => {
    it('rend le meilleur temps de chaque coureur, avec son nom et ses passages', async () => {
      const { store, ids: [a, b] } = await make();
      await store.put(a, effort('e1', 40_000), 1000);
      await store.put(a, effort('e2', 36_000), 2000);
      await store.put(b, effort('e1', 38_000), 1500);
      await store.put(b, effort('e3', 20_000, 'sprint-pres'), 1500);
      expect((await store.bests(['sprint-canal'], 0, 10)).get('sprint-canal')).toEqual([
        { userId: a, name: 'Tom', durationMs: 36_000, atMs: 2000, splitsMs: [18_000, 36_000] },
        { userId: b, name: 'Léa', durationMs: 38_000, atMs: 1500, splitsMs: [19_000, 38_000] },
      ]);
      expect((await store.bests(['sprint-canal'], 0, 1)).get('sprint-canal')).toHaveLength(1);
      expect(await store.count(a)).toBe(2);
    });

    it('rend plusieurs segments d’un coup : chacun son classement, et rien pour celui qui n’a pas de temps', async () => {
      const { store, ids: [a, b] } = await make();
      await store.put(a, effort('e1', 40_000), 1000);
      await store.put(b, effort('e1', 38_000), 1000);
      await store.put(a, effort('e2', 20_000, 'sprint-pres'), 1000);
      await store.put(b, effort('e2', 22_000, 'sprint-pres'), 1000);
      const found = await store.bests(['sprint-canal', 'sprint-pres', 'col'], 0, 1);
      expect([...found.keys()].sort()).toEqual(['sprint-canal', 'sprint-pres']);
      expect(found.get('sprint-canal')!.map((r) => r.userId)).toEqual([b]);
      expect(found.get('sprint-pres')!.map((r) => r.userId)).toEqual([a]);
      expect(await store.bests([], 0, 10)).toEqual(new Map());
    });

    it('compte les rangs d’un temps : un par coureur plus rapide, à égalité le premier arrivé', async () => {
      const { store, ids: [a, b] } = await make();
      await store.put(b, effort('e1', 30_000), 1000);
      await store.put(b, effort('e2', 31_000), 9000);
      await store.put(a, effort('e1', 30_000), 9000);
      await store.put(a, effort('e2', 40_000), 9500);
      expect(await store.ranks('sprint-canal', a, 30_000, 9000, 5000)).toEqual({ day: 1, all: 2 });
      expect(await store.ranks('sprint-canal', a, 40_000, 9500, 5000)).toEqual({ day: 2, all: 2 });
      expect(await store.ranks('sprint-canal', a, 29_000, 9000, 0)).toEqual({ day: 1, all: 1 });
    });

    it('rend le record du jour de chaque segment couru : le plus rapide, à égalité le premier arrivé', async () => {
      const { store, ids: [a, b] } = await make();
      await store.put(a, effort('e1', 30_000), 1000);
      await store.put(a, effort('e2', 38_000), 6000);
      await store.put(b, effort('e1', 38_000), 7000);
      await store.put(b, effort('e2', 90_000, 'col-des-erables'), 6000);
      const bests = await store.dayBests(5000);
      expect(bests.sort((x, y) => x.segmentId.localeCompare(y.segmentId))).toEqual([
        { segmentId: 'col-des-erables', userId: b, durationMs: 90_000, atMs: 6000 },
        { segmentId: 'sprint-canal', userId: a, durationMs: 38_000, atMs: 6000 },
      ]);
    });

    it('la fenêtre exclut ce qui est plus vieux : le meilleur est celui d’après', async () => {
      const { store, ids: [a] } = await make();
      await store.put(a, effort('e1', 30_000), 1000);
      await store.put(a, effort('e2', 39_000), 5000);
      expect((await store.bests(['sprint-canal'], 1000, 10)).get('sprint-canal')!.map((r) => r.durationMs)).toEqual([39_000]);
    });

    it('un envoi répété ne compte qu’une fois ; le compte supprimé emporte ses temps', async () => {
      const { store, ids: [a, b], erase } = await make();
      await store.put(a, effort('e1', 40_000), 1000);
      await store.put(a, effort('e1', 10_000), 2000);
      await store.put(b, effort('e1', 45_000), 2000);
      expect((await store.bests(['sprint-canal'], 0, 10)).get('sprint-canal')!.map((r) => r.durationMs)).toEqual([40_000, 45_000]);
      await erase(a);
      expect((await store.bests(['sprint-canal'], 0, 10)).get('sprint-canal')!.map((r) => r.name)).toEqual(['Léa']);
    });
  });
}

describe('magasin des temps sur segments (D1, maillots)', () => {
  it('les records du jour ne relisent que les efforts du jour', () => {
    const db = new DatabaseSync(':memory:');
    for (const m of ['0003_accounts.sql', '0026_segment_efforts.sql', '0027_segment_efforts_day.sql']) db.exec(readFileSync(new URL(`./migrations/${m}`, import.meta.url), 'utf8'));
    const plan = db.prepare(`EXPLAIN QUERY PLAN ${DAY_BESTS_SQL}`).all(0) as { detail: string }[];
    expect(plan.map((p) => p.detail).join(' ')).toContain('segment_efforts_recent (at_ms>?)');
  });
});

describe('magasin des temps sur segments (D1, index)', () => {
  it('le classement des 24 h ne relit pas tout l’historique du segment', () => {
    const db = new DatabaseSync(':memory:');
    for (const m of ['0003_accounts.sql', '0026_segment_efforts.sql', '0027_segment_efforts_day.sql']) db.exec(readFileSync(new URL(`./migrations/${m}`, import.meta.url), 'utf8'));
    const plan = db.prepare(`EXPLAIN QUERY PLAN SELECT duration_ms FROM segment_efforts WHERE segment_id = ? AND at_ms > ?`).all('sprint-canal', 0) as { detail: string }[];
    expect(plan.map((p) => p.detail).join(' ')).toContain('segment_efforts_day (segment_id=? AND at_ms>?)');
  });
});

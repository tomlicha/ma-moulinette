import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';
import { RideTally } from '../src/domain/progress/ride-tally.ts';
import { createMemoryRideStore } from '../src/server/memory-store.ts';
import type { RideStore } from '../src/server/rides.ts';
import type { D1Database } from './d1-store.ts';
import { createD1RideStore } from './ride-store.ts';

/** D1 simulé avec le SQLite intégré à Node : exécute les vraies migrations et le vrai SQL du magasin. */
function fakeD1(): D1Database {
  const db = new DatabaseSync(':memory:');
  db.exec('PRAGMA foreign_keys = ON');
  for (const m of ['0003_accounts.sql', '0014_user_rides.sql']) db.exec(readFileSync(new URL(`./migrations/${m}`, import.meta.url), 'utf8'));
  db.exec("INSERT INTO users (id, display_name, name_confirmed, created_at) VALUES ('u1', 'Tom', 1, 0), ('u2', 'Léa', 1, 0)");
  return {
    prepare: (sql) => ({
      bind: (...values) => ({
        run: async () => db.prepare(sql).run(...(values as never[])),
        all: async <T>() => ({ results: db.prepare(sql).all(...(values as never[])) as T[] }),
      }),
    }),
  };
}

const START = Date.UTC(2026, 11, 4, 12);
const ride = (id: string, updatedAt: number) => ({
  ...new RideTally({ id, startMs: START, day: '2026-12-04', startMinute: 720, courseId: 'col', ftpW: 200, massKg: 75 }).entry(START),
  updatedAt,
});

for (const [name, make] of [
  ['D1', () => createD1RideStore(fakeD1())],
  ['mémoire', createMemoryRideStore],
] as [string, () => RideStore][]) {
  describe(`magasin du carnet des sorties (${name})`, () => {
    it('numérote les écritures par compte et garde la plus récente', async () => {
      const s = make();
      expect(await s.maxRev('u1')).toBe(0);
      await s.put('u1', ride('a', START + 10));
      await s.put('u1', ride('b', START + 10));
      await s.put('u2', ride('a', START + 10));
      await s.put('u1', ride('a', START + 5)); // plus ancienne : ignorée
      expect(await s.maxRev('u1')).toBe(2);
      expect(await s.maxRev('u2')).toBe(1);
      await s.put('u1', ride('a', START + 20));
      expect((await s.changes('u1', 0, 10)).map((r) => [r.entry.id, r.rev])).toEqual([
        ['b', 2],
        ['a', 3],
      ]);
      expect((await s.changes('u1', 2, 10)).map((r) => r.entry)).toEqual([ride('a', START + 20)]);
      expect(await s.count('u1')).toBe(2);
      expect(await s.has('u1', 'b')).toBe(true);
      expect(await s.has('u2', 'b')).toBe(false);
    });
  });
}

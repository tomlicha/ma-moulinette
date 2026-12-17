import type { DatabaseSync } from 'node:sqlite';
import type { D1Database, D1Statement } from './d1-store.ts';

/**
 * D1 simulé avec le SQLite intégré à Node, pour les tests : le vrai SQL des magasins sur les vraies migrations.
 * `batch` se comporte comme celui de D1 : les instructions s'exécutent dans l'ordre, en une seule transaction.
 */
export function sqliteD1(db: DatabaseSync): D1Database {
  const sources = new WeakMap<D1Statement, { sql: string; values: never[] }>();
  return {
    prepare: (sql) => ({
      bind: (...values) => {
        const args = values as never[];
        const statement: D1Statement = {
          run: async () => db.prepare(sql).run(...args),
          all: async <T>() => ({ results: db.prepare(sql).all(...args) as T[] }),
        };
        sources.set(statement, { sql, values: args });
        return statement;
      },
    }),
    batch: async (statements) => {
      db.exec('BEGIN');
      try {
        const out = statements.map((s) => {
          const { sql, values } = sources.get(s)!;
          return { results: db.prepare(sql).all(...values) as unknown[] };
        });
        db.exec('COMMIT');
        return out;
      } catch (e) {
        db.exec('ROLLBACK');
        throw e;
      }
    },
  };
}

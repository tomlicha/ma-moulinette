import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';
import type { D1Database } from './d1-store.ts';
import { createD1GarminStore } from './garmin-store.ts';

/** D1 simulé avec le SQLite intégré à Node : exécute les vraies migrations et le vrai SQL du magasin. */
function fakeD1() {
  const db = new DatabaseSync(':memory:');
  db.exec('PRAGMA foreign_keys = ON');
  for (const m of ['0003_accounts.sql', '0009_garmin.sql']) db.exec(readFileSync(new URL(`./migrations/${m}`, import.meta.url), 'utf8'));
  db.exec("INSERT INTO users (id, display_name, name_confirmed, created_at) VALUES ('u1', 'Tom', 1, 0), ('u2', 'Léa', 1, 0)");
  const d1: D1Database = {
    prepare: (sql) => ({
      bind: (...values) => ({
        run: async () => db.prepare(sql).run(...(values as never[])),
        all: async <T>() => ({ results: db.prepare(sql).all(...(values as never[])) as T[] }),
      }),
    }),
  };
  return { d1, db };
}

const record = (garminUserId: string, encrypted = '{"iv":"a","data":"b"}') => ({ garminUserId, encrypted, permissions: ['WORKOUT_IMPORT'] });

describe('magasin D1 des connexions Garmin', () => {
  it('garde, relit et remplace la connexion d’un utilisateur', async () => {
    const store = createD1GarminStore(fakeD1().d1);
    expect(await store.load('u1')).toBeUndefined();
    await store.save('u1', record('g1'));
    expect(await store.load('u1')).toEqual(record('g1'));
    await store.save('u1', record('g1', 'neuf'));
    expect((await store.load('u1'))?.encrypted).toBe('neuf');
  });

  it('retrouve et supprime une connexion par l’identifiant Garmin, sans toucher aux autres', async () => {
    const store = createD1GarminStore(fakeD1().d1);
    await store.save('u1', record('g1'));
    await store.save('u2', record('g2'));
    await store.removeByGarminUser('g1');
    expect(await store.load('u1')).toBeUndefined();
    expect(await store.load('u2')).toBeDefined();
  });

  it('met à jour les permissions d’après l’identifiant Garmin', async () => {
    const store = createD1GarminStore(fakeD1().d1);
    await store.save('u1', record('g1'));
    await store.setPermissions('g1', ['ACTIVITY_EXPORT']);
    expect((await store.load('u1'))?.permissions).toEqual(['ACTIVITY_EXPORT']);
  });

  it('supprime la connexion avec le compte', async () => {
    const { d1, db } = fakeD1();
    const store = createD1GarminStore(d1);
    await store.save('u1', record('g1'));
    db.exec("DELETE FROM users WHERE id = 'u1'");
    expect(await store.load('u1')).toBeUndefined();
  });

  it('oublie la connexion à la demande', async () => {
    const store = createD1GarminStore(fakeD1().d1);
    await store.save('u1', record('g1'));
    await store.remove('u1');
    expect(await store.load('u1')).toBeUndefined();
  });
});

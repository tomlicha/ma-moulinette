import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';
import { sqliteD1 } from './fake-d1.ts';
import { createD1LastRideStore } from './last-ride-store.ts';

/** Le vrai SQL sur les vraies migrations, avec le SQLite de Node. */
function fake() {
  const db = new DatabaseSync(':memory:');
  db.exec('PRAGMA foreign_keys = ON');
  for (const m of ['0003_accounts.sql', '0022_user_last_ride.sql']) db.exec(readFileSync(new URL(`./migrations/${m}`, import.meta.url), 'utf8'));
  db.exec("INSERT INTO users (id, display_name, name_confirmed, created_at) VALUES ('u1', 'Tom', 1, 0), ('u2', 'Léa', 1, 0)");
  return { db, store: createD1LastRideStore(sqliteD1(db)) };
}

const START = Date.UTC(2026, 11, 4, 12);
const meta = (startMs: number, endMs: number) => ({ startMs, endMs, timerS: (endMs - startMs) / 1000, name: 'Ma Moulinette - Col', description: '🚴 Col' });
const bytes = (n: number) => new Uint8Array([n, 0, 255, 46]);

describe('magasin de la dernière sortie (D1)', () => {
  it('garde une seule sortie par compte, la plus récente', async () => {
    const { store: s } = fake();
    expect(await s.put('u1', meta(START, START + 600_000), bytes(1))).toBe(true);
    expect(await s.put('u1', meta(START - 1000, START + 900_000), bytes(2))).toBe(false); // arrivée en retard
    expect(await s.put('u1', meta(START, START + 300_000), bytes(3))).toBe(false); // même départ, plus courte
    expect(await s.put('u1', meta(START, START + 900_000), bytes(4))).toBe(true);
    expect(await s.fit('u1')).toEqual(bytes(4));
    expect(await s.meta('u1')).toEqual(meta(START, START + 900_000));
    expect(await s.fit('u2')).toBeUndefined();
    expect(await s.meta('u2')).toBeUndefined();
  });

  it('garde le sport d’une course', async () => {
    const { store: s } = fake();
    await s.put('u1', { ...meta(START, START + 600_000), sport: 'run' }, bytes(1));
    expect((await s.meta('u1'))?.sport).toBe('run');
  });

  it('part avec le compte', async () => {
    const { db, store: s } = fake();
    await s.put('u1', meta(START, START + 600_000), bytes(1));
    db.exec("DELETE FROM users WHERE id = 'u1'");
    expect(await s.meta('u1')).toBeUndefined();
    expect(await s.fit('u1')).toBeUndefined();
  });
});

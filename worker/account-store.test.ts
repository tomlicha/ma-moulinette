import { readdirSync, readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';
import { createMemoryAccountStore, createMemoryRevocationStore } from '../src/server/memory-store.ts';
import type { RevocationStore } from '../src/server/strava-revocation.ts';
import { createD1AccountStore } from './account-store.ts';
import { sqliteD1 } from './fake-d1.ts';
import type { D1Database } from './d1-store.ts';
import { createD1RevocationStore } from './revocation-store.ts';

const MIGRATIONS = new URL('./migrations/', import.meta.url);
const migration = (name: string) => readFileSync(new URL(name, MIGRATIONS), 'utf8');
const all = () => readdirSync(MIGRATIONS).filter((n) => n.endsWith('.sql')).sort();

function open(names = all()): { db: DatabaseSync; d1: D1Database } {
  const db = new DatabaseSync(':memory:');
  db.exec('PRAGMA foreign_keys = ON'); // comme D1
  for (const n of names) db.exec(migration(n));
  const d1: D1Database = sqliteD1(db);
  return { db, d1 };
}

const tables = (db: DatabaseSync) =>
  (db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'").all() as { name: string }[]).map((r) => r.name);
const columns = (db: DatabaseSync, table: string) => db.prepare(`PRAGMA table_info(${table})`).all() as { name: string; type: string; notnull: number }[];
const ACCOUNT_COLUMNS = ['user_id', 'friend_id', 'creator_id', 'inviter_id'];

describe('effacement d’un compte dans D1', () => {
  it('chaque table qui parle d’un compte le référence avec ON DELETE CASCADE', () => {
    const { db } = open();
    const missing: string[] = [];
    for (const table of tables(db)) {
      const keys = db.prepare(`PRAGMA foreign_key_list(${table})`).all() as { from: string; table: string; on_delete: string }[];
      for (const { name } of columns(db, table).filter((c) => ACCOUNT_COLUMNS.includes(c.name))) {
        if (!keys.some((k) => k.from === name && k.table === 'users' && k.on_delete === 'CASCADE')) missing.push(`${table}.${name}`);
      }
    }
    expect(missing).toEqual([]);
  });

  it('ne laisse aucune ligne du compte effacé, et garde celles des autres', async () => {
    const { db, d1 } = open();
    const store = createD1AccountStore(d1);
    const gone = await store.createUser('strava', '1', 'Tom L.', true);
    const kept = await store.createUser('strava', '2', 'Léa M.', true);
    // Une ligne dans chaque table du compte, quelles que soient ses autres colonnes.
    const linked = tables(db).filter((t) => t !== 'users' && columns(db, t).some((c) => ACCOUNT_COLUMNS.includes(c.name)));
    for (const table of linked) {
      if (table === 'identities') continue; // déjà écrite par createUser
      for (const user of [gone, kept]) {
        const cols = columns(db, table);
        const values = cols.map((c) => (c.name === 'user_id' || c.name === 'creator_id' || c.name === 'inviter_id' ? user.id : c.name === 'event_id' ? `events-${user.id}` : c.name === 'friend_id' ? (user === gone ? kept.id : gone.id) : /INT|REAL/i.test(c.type) ? 1 : `${table}-${user.id}`));
        db.prepare(`INSERT INTO ${table} (${cols.map((c) => c.name).join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`).run(...values);
      }
    }
    expect(linked).toContain('strava_revocations');

    await store.deleteUser(gone.id);

    for (const table of linked) {
      for (const column of columns(db, table).filter((c) => ACCOUNT_COLUMNS.includes(c.name))) {
        const left = db.prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE ${column.name} = ?`).get(gone.id) as { n: number };
        expect([table, column.name, left.n]).toEqual([table, column.name, 0]);
      }
    }
    expect(await store.userByIdentity('strava', '1')).toBeUndefined();
    expect(await store.userByIdentity('strava', '2')).toEqual(kept);
  });

  it('ne laisse pas de compte sans moyen de connexion si la création échoue', async () => {
    const { db, d1 } = open();
    const store = createD1AccountStore(d1);
    await store.createUser('strava', '1', 'Tom L.', true);
    await expect(store.createUser('strava', '1', 'Doublon', true)).rejects.toThrow(); // même identité : le second compte est annulé
    expect(db.prepare('SELECT COUNT(*) AS n FROM users').get()).toEqual({ n: 1 });
  });

  it('dit de quand date un compte, et rien d’un compte effacé', async () => {
    const { d1 } = open();
    for (const store of [createD1AccountStore(d1), createMemoryAccountStore()]) {
      const before = Date.now();
      const a = await store.createUser('strava', '20', 'A', true);
      const at = (await store.userCreatedAt(a.id))!;
      expect(at).toBeGreaterThanOrEqual(before);
      expect(at).toBeLessThanOrEqual(Date.now());
      await store.deleteUser(a.id);
      expect(await store.userCreatedAt(a.id)).toBeUndefined();
    }
  });

  it('ferme toutes les sessions d’un compte sans toucher aux autres', async () => {
    const { d1 } = open();
    for (const store of [createD1AccountStore(d1), createMemoryAccountStore()]) {
      const a = await store.createUser('strava', '10', 'A', true);
      const b = await store.createUser('strava', '11', 'B', true);
      await store.createSession('a1', a.id, 100);
      await store.createSession('a2', a.id, 100);
      await store.createSession('b1', b.id, 100);
      await store.deleteSessionsOf(a.id);
      expect([await store.userBySession('a1', 0), await store.userBySession('a2', 0)]).toEqual([undefined, undefined]);
      expect(await store.userBySession('b1', 0)).toEqual(b);
    }
  });

  it('repousse une session encore assez longue, et elle seule', async () => {
    const { d1 } = open();
    for (const store of [createD1AccountStore(d1), createMemoryAccountStore()]) {
      const a = await store.createUser('strava', '30', 'A', true);
      await store.createSession('long', a.id, 200);
      await store.createSession('court', a.id, 100);
      expect(await store.renewSession('long', 100, 900)).toBe(true);
      expect(await store.renewSession('court', 100, 900)).toBe(false);
      expect(await store.renewSession('inconnue', 100, 900)).toBe(false);
      expect(await store.userBySession('long', 500)).toEqual(a);
      expect(await store.userBySession('court', 500)).toBeUndefined();
    }
  });

  it('la migration 0012 retire le nom de l’athlète des jetons déjà gardés', async () => {
    const before = all().filter((n) => n < '0012');
    const { db, d1 } = open(before);
    const store = createD1AccountStore(d1);
    const user = await store.createUser('strava', '4242', 'Tom L.', true);
    await store.saveStravaTokens(user.id, { accessToken: 'a', refreshToken: 'r', expiresAt: 1, athleteId: '4242', athlete: 'Léa Martin', firstname: 'Léa', lastname: 'Martin' });
    db.exec(migration('0012_strava_revocations.sql'));
    expect(await store.loadStravaTokens(user.id)).toEqual({ accessToken: 'a', refreshToken: 'r', expiresAt: 1, athleteId: '4242' });
  });
});

for (const [name, make] of [
  ['D1', async () => {
    const { d1 } = open();
    const accounts = createD1AccountStore(d1);
    const ids = [(await accounts.createUser('strava', '1', 'A', true)).id, (await accounts.createUser('strava', '2', 'B', true)).id];
    return { store: createD1RevocationStore(d1), ids };
  }],
  ['mémoire', async () => ({ store: createMemoryRevocationStore(), ids: ['u1', 'u2'] })],
] as [string, () => Promise<{ store: RevocationStore; ids: string[] }>][]) {
  describe(`retraits d’accès en attente (${name})`, () => {
    it('garde la première date, rend les plus anciens d’abord, et oublie', async () => {
      const { store, ids: [a, b] } = await make();
      await store.report(b!, 200);
      await store.report(a!, 100);
      await store.report(b!, 900);
      expect(await store.due(10)).toEqual([{ userId: a, reportedAt: 100 }, { userId: b, reportedAt: 200 }]);
      expect(await store.due(1)).toHaveLength(1);
      await store.dismiss(a!);
      expect(await store.due(10)).toEqual([{ userId: b, reportedAt: 200 }]);
    });

    it('fait passer après les autres un signalement déjà examiné', async () => {
      const { store, ids: [a, b] } = await make();
      await store.report(a!, 100);
      await store.report(b!, 200);
      await store.checked(a!, 1000);
      expect(await store.due(1)).toEqual([{ userId: b, reportedAt: 200 }]);
      await store.checked(b!, 2000);
      expect(await store.due(2)).toEqual([{ userId: a, reportedAt: 100 }, { userId: b, reportedAt: 200 }]);
    });
  });
}

describe('proposition de personnage dans D1', () => {
  it('jamais demandée à l’ouverture, puis gardée avec le compte, et effacée avec lui', async () => {
    const { db, d1 } = open();
    const store = createD1AccountStore(d1);
    const user = await store.createUser('strava', '7', 'Léa M.', false);
    expect(await store.figureHint(user.id)).toBeNull();
    await store.setFigureHint(user.id, 'f');
    expect(await store.figureHint(user.id)).toBe('f');
    await store.setFigureHint(user.id, 'none');
    expect(await store.figureHint(user.id)).toBe('none');
    await store.deleteUser(user.id);
    expect(db.prepare('SELECT COUNT(*) AS n FROM users').get()).toEqual({ n: 0 });
  });
});

describe('pièces réservées à un compte (users.pieces)', () => {
  it('le compte les reçoit avec son utilisateur, les autres non', async () => {
    const { db, d1 } = open();
    const store = createD1AccountStore(d1);
    const a = await store.createUser('strava', 'a', 'Ana', true);
    const b = await store.createUser('strava', 'b', 'Bob', true);
    db.prepare("UPDATE users SET pieces = 'combinaison-france,autre' WHERE id = ?").run(a.id);
    expect((await store.userByIdentity('strava', 'a'))?.pieces).toEqual(['combinaison-france', 'autre']);
    expect((await store.userByIdentity('strava', 'b'))?.pieces).toBeUndefined();
    expect(b.id).not.toBe(a.id);
  });

  it('la migration ouvre la combinaison aux deux comptes réservés', () => {
    const { db } = open(all().filter((n) => n < '0019'));
    const ids = ['d09b3a41-f775-4530-94be-19fada514ac9', 'f5cec761-1492-4aed-bddd-43b381edc15d', 'un-autre'];
    for (const id of ids) db.prepare("INSERT INTO users (id, display_name, name_confirmed, created_at) VALUES (?, 'X', 1, 0)").run(id);
    db.exec(migration('0019_user_pieces.sql'));
    const got = db.prepare('SELECT id, pieces FROM users ORDER BY id').all() as { id: string; pieces: string }[];
    expect(got.filter((r) => r.pieces).map((r) => r.id).sort()).toEqual(ids.slice(0, 2).sort());
  });
});

describe('pièces offertes à qui roule avec un compte (users.meet_pieces)', () => {
  it('chaque utilisateur reçoit la liste des comptes qui en offrent', async () => {
    const { db, d1 } = open();
    const store = createD1AccountStore(d1);
    const marie = await store.createUser('strava', 'm', 'Marie', true);
    await store.createUser('strava', 'b', 'Bob', true);
    expect((await store.userByIdentity('strava', 'b'))?.meetGifts).toBeUndefined();
    db.prepare("UPDATE users SET meet_pieces = 'tenue-vert-blanc' WHERE id = ?").run(marie.id);
    expect((await store.userByIdentity('strava', 'b'))?.meetGifts).toEqual({ [marie.id]: ['tenue-vert-blanc'] });
  });
});

describe('compte de démonstration dans D1', () => {
  it('se reconnaît à son moyen de connexion, à la session comme à l’identité', async () => {
    const store = createD1AccountStore(open().d1);
    const demo = await store.createUser('demo', 'review', 'Coureur démo', true);
    const rider = await store.createUser('strava', '42', 'Tom L.', true);
    await store.createSession('h-demo', demo.id, 100);
    await store.createSession('h-rider', rider.id, 100);
    expect((await store.userByIdentity('demo', 'review'))?.demo).toBe(true);
    expect((await store.userBySession('h-demo', 0))?.demo).toBe(true);
    expect((await store.userBySession('h-rider', 0))?.demo).toBeUndefined();
  });
});

describe('jetons Strava chiffrés dans D1', () => {
  const SECRET = 'une-cle-maitre-de-plus-de-trente-deux-caracteres';
  const TOKENS = { accessToken: 'acces-lisible', refreshToken: 'rafraichissement-lisible', expiresAt: 123, athleteId: '7' };
  const stored = (db: DatabaseSync, userId: string) => (db.prepare('SELECT body FROM user_strava_tokens WHERE user_id = ?').get(userId) as { body: string }).body;
  const rider = async (d1: D1Database, athlete = '7') => (await createD1AccountStore(d1).createUser('strava', athlete, 'Léa M.', true)).id;

  it('avec une clé, rien de lisible en base, et les jetons se relisent', async () => {
    const { db, d1 } = open();
    const store = createD1AccountStore(d1, { tokenSecret: SECRET });
    const id = await rider(d1);
    await store.saveStravaTokens(id, TOKENS);
    expect(stored(db, id)).not.toContain('lisible');
    expect(await store.loadStravaTokens(id)).toEqual(TOKENS);
  });

  it('sans clé, comme avant : le Worker local et les aperçus n’en ont pas besoin', async () => {
    const { db, d1 } = open();
    const store = createD1AccountStore(d1);
    const id = await rider(d1);
    await store.saveStravaTokens(id, TOKENS);
    expect(JSON.parse(stored(db, id))).toEqual(TOKENS);
    expect(await store.loadStravaTokens(id)).toEqual(TOKENS);
  });

  it('les jetons écrits en clair avant la clé se relisent', async () => {
    const { d1 } = open();
    const id = await rider(d1);
    await createD1AccountStore(d1).saveStravaTokens(id, TOKENS);
    expect(await createD1AccountStore(d1, { tokenSecret: SECRET }).loadStravaTokens(id)).toEqual(TOKENS);
  });

  it('clé perdue ou changée : une erreur, jamais « pas de jetons » (le passage de nuit effacerait le compte)', async () => {
    const { d1 } = open();
    const id = await rider(d1);
    await createD1AccountStore(d1, { tokenSecret: SECRET }).saveStravaTokens(id, TOKENS);
    await expect(createD1AccountStore(d1).loadStravaTokens(id)).rejects.toThrow('STRAVA_ENCRYPTION_KEY');
    await expect(createD1AccountStore(d1, { tokenSecret: `${SECRET}-autre` }).loadStravaTokens(id)).rejects.toThrow();
  });

  it('le passage de nuit chiffre ce qui reste en clair, une seule fois', async () => {
    const { db, d1 } = open();
    const old = await rider(d1);
    const done = await rider(d1, '8');
    const store = createD1AccountStore(d1, { tokenSecret: SECRET });
    await createD1AccountStore(d1).saveStravaTokens(old, TOKENS);
    await store.saveStravaTokens(done, TOKENS);
    const untouched = stored(db, done);

    expect(await store.sealStravaTokens(100)).toBe(1);
    expect(stored(db, old)).not.toContain('lisible');
    expect(await store.loadStravaTokens(old)).toEqual(TOKENS);
    expect(stored(db, done)).toBe(untouched);
    expect(await store.sealStravaTokens(100)).toBe(0);
  });

  it('le passage de nuit ne fait rien sans clé', async () => {
    const { db, d1 } = open();
    const id = await rider(d1);
    const store = createD1AccountStore(d1);
    await store.saveStravaTokens(id, TOKENS);
    expect(await store.sealStravaTokens(100)).toBe(0);
    expect(JSON.parse(stored(db, id))).toEqual(TOKENS);
  });
});

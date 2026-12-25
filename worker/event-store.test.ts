import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';
import type { Workout } from '../src/domain/workout/model';
import { createEvents, createRoomEvents } from '../src/server/events.ts';
import { EVENTS_PATH, MAX_REGISTERED, MAX_UPCOMING, MIN_AHEAD_MS, OPEN_BEFORE_MS } from '../src/shared/protocol/events.ts';
import type { D1Database } from './d1-store.ts';
import { createD1EventStore } from './event-store.ts';
import { sqliteD1 } from './fake-d1.ts';

const NOW = Date.UTC(2026, 11, 23, 12);
const workout: Workout = { name: 'Sweet spot', steps: [{ kind: 'steady', durationS: 3600, target: { kind: 'ftp', from: 0.9, to: 0.9 } }], messages: [], warnings: [] };

function setup() {
  const db = new DatabaseSync(':memory:');
  db.exec('PRAGMA foreign_keys = ON');
  for (const m of ['0003_accounts.sql', '0007_friends.sql', '0023_group_events.sql']) db.exec(readFileSync(new URL(`./migrations/${m}`, import.meta.url), 'utf8'));
  const addUser = (id: string, name: string, confirmed = 1) => db.prepare('INSERT INTO users (id, display_name, name_confirmed, created_at) VALUES (?, ?, ?, 0)').run(id, name, confirmed);
  addUser('tom', 'Tom');
  addUser('lea', 'Léa');
  addUser('zoe', 'Zoé');
  const d1: D1Database = sqliteD1(db);
  const store = createD1EventStore(d1);
  let now = NOW;
  let ids = 0;
  const accounts = {
    userOf: async (req: Request) => {
      const id = req.headers.get('x-user');
      const row = id ? (db.prepare('SELECT id, display_name, name_confirmed FROM users WHERE id = ?').get(id) as { id: string; display_name: string; name_confirmed: number } | undefined) : undefined;
      return row && { id: row.id, displayName: row.display_name, nameConfirmed: row.name_confirmed === 1 };
    },
    mutating: (req: Request) => req.headers.has('x-csrf'),
  };
  const api = createEvents(accounts, store, () => now, () => `ev${++ids}`);
  const call = async (user: string | undefined, body?: object) => {
    const res = (await api(
      new Request(`https://x.test${EVENTS_PATH}`, {
        method: body ? 'POST' : 'GET',
        headers: { ...(user && { 'x-user': user }), 'x-csrf': '1' },
        ...(body && { body: JSON.stringify(body) }),
      }),
    ))!;
    // Les réponses sont inspectées au champ près.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return { status: res.status, body: (await res.json()) as any };
  };
  const create = (user: string, over: object = {}) =>
    call(user, { create: { workout, courseId: 'col', startAt: now + 2 * 3600_000, visibility: 'all', ftpW: 250, massKg: 80, ...over } });
  return { db, store, call, create, addUser, at: (t: number) => (now = t), room: createRoomEvents(store, () => now) };
}

describe('rendez-vous : programmer', () => {
  it('inscrit le créateur d’office et ne donne ni sa FTP ni sa masse', async () => {
    const { create, call } = setup();
    expect((await create('tom')).status).toBe(200);
    const [e] = (await call('lea')).body.events;
    expect(e).toMatchObject({ id: 'ev1', name: 'Tom', mine: false, joined: false, riders: ['Tom'], durationS: 3600, courseId: 'col', cancelled: false, visibility: 'all' });
    expect(JSON.stringify(e)).not.toMatch(/ftpW|massKg|creatorId/);
    expect((await call('tom')).body.events[0]).toMatchObject({ mine: true, joined: true });
  });

  it('refuse trop tôt, trop tard, une séance de course ou illisible, sans compte ou sans nom validé', async () => {
    const { create, call, addUser } = setup();
    expect((await create('tom', { startAt: NOW + MIN_AHEAD_MS - 120_000 })).status).toBe(400);
    expect((await create('tom', { startAt: NOW + 61 * 24 * 3600_000 })).status).toBe(400);
    expect((await create('tom', { workout: { ...workout, sport: 'run' } })).status).toBe(400);
    expect((await create('tom', { workout: { name: 'x' } })).status).toBe(400);
    expect((await create('tom', { ftpW: 9999 })).status).toBe(400);
    expect((await call(undefined)).status).toBe(401);
    addUser('new', 'Nouveau', 0);
    expect((await create('new')).status).toBe(403);
  });

  it('dit si le créateur est de mes amis', async () => {
    const { create, call, db } = setup();
    await create('lea');
    const friend = async (who: string) => (await call(who)).body.events[0].friend;
    expect(await friend('tom')).toBe(false);
    db.prepare("INSERT INTO friends (user_id, friend_id, created_at) VALUES ('lea', 'tom', 0)").run(); // elle m'a ajouté, pas moi
    expect(await friend('tom')).toBe(false);
    db.prepare("INSERT INTO friends (user_id, friend_id, created_at) VALUES ('tom', 'lea', 0)").run();
    expect(await friend('tom')).toBe(true);
    expect(await friend('lea')).toBe(false);
  });

  it(`limite à ${MAX_UPCOMING} rendez-vous à venir par coureur`, async () => {
    const { create } = setup();
    for (let i = 0; i < MAX_UPCOMING; i++) expect((await create('tom')).status).toBe(200);
    expect((await create('tom')).body).toEqual({ error: 'too_many' });
  });
});

describe('rendez-vous : s’inscrire et annuler', () => {
  it('s’inscrire puis se désinscrire ; le créateur ne peut qu’annuler', async () => {
    const { create, call } = setup();
    await create('tom');
    expect((await call('lea', { join: 'ev1' })).body.events[0]).toMatchObject({ joined: true, riders: ['Tom', 'Léa'] });
    expect((await call('lea', { leave: 'ev1' })).body.events[0]).toMatchObject({ joined: false, riders: ['Tom'] });
    expect((await call('tom', { leave: 'ev1' })).status).toBe(409);
    expect((await call('lea', { cancel: 'ev1' })).status).toBe(404);
  });

  it(`refuse le ${MAX_REGISTERED + 1}e inscrit`, async () => {
    const { create, call, addUser } = setup();
    await create('tom');
    for (let i = 1; i < MAX_REGISTERED; i++) {
      addUser(`r${i}`, `R${i}`);
      expect((await call(`r${i}`, { join: 'ev1' })).status).toBe(200);
    }
    expect((await call('lea', { join: 'ev1' })).body).toEqual({ error: 'full' });
  });

  it('un rendez-vous annulé reste affiché aux seuls inscrits, jusqu’à son heure', async () => {
    const { create, call, at } = setup();
    await create('tom');
    await call('lea', { join: 'ev1' });
    await call('tom', { cancel: 'ev1' });
    expect((await call('lea')).body.events[0]).toMatchObject({ cancelled: true });
    expect((await call('zoe')).body.events).toEqual([]);
    expect((await call('zoe', { join: 'ev1' })).status).toBe(404);
    at(NOW + 2 * 3600_000 + 1);
    expect((await call('lea')).body.events).toEqual([]);
  });

  it('« mes amis » : visible seulement de ceux que le créateur a ajoutés, même déjà inscrits', async () => {
    const { db, create, call } = setup();
    db.exec("INSERT INTO friends (user_id, friend_id, created_at) VALUES ('tom', 'lea', 0)");
    await create('tom', { visibility: 'friends' });
    expect((await call('zoe')).body.events).toEqual([]);
    expect((await call('zoe', { join: 'ev1' })).status).toBe(404);
    expect((await call('lea', { join: 'ev1' })).status).toBe(200);
    db.exec("DELETE FROM friends WHERE friend_id = 'lea'");
    expect((await call('lea')).body.events).toEqual([]);
  });

  it('effacer un compte efface ses rendez-vous et ses inscriptions', async () => {
    const { db, create, call } = setup();
    await create('tom');
    await create('lea');
    await call('lea', { join: 'ev1' });
    db.exec("DELETE FROM users WHERE id = 'lea'");
    expect((await call('tom')).body.events.map((e: { riders: string[] }) => e.riders)).toEqual([['Tom']]);
  });
});

describe('rendez-vous : ce que la salle en lit', () => {
  const start = NOW + 2 * 3600_000;

  it('n’ouvre que dans la fenêtre, avec l’allure du créateur et l’heure annoncée', async () => {
    const { create, room, at } = setup();
    await create('tom');
    at(start - OPEN_BEFORE_MS - 1);
    expect(await room('ev1', 'lea')).toEqual({ ok: false, reason: 'early' });
    at(start - OPEN_BEFORE_MS);
    expect(await room('ev1', 'lea')).toMatchObject({ ok: true, event: { id: 'ev1', name: 'Tom', creatorId: 'tom', t0: start, ftpW: 250, massKg: 80, courseId: 'col', workout: { name: 'Sweet spot' } } });
    at(start + 3_600_001);
    expect(await room('ev1', 'lea')).toEqual({ ok: false, reason: 'over' });
  });

  it('refuse un rendez-vous annulé, inconnu, ou réservé aux amis', async () => {
    const { db, create, call, room, at } = setup();
    db.exec("INSERT INTO friends (user_id, friend_id, created_at) VALUES ('tom', 'lea', 0)");
    await create('tom', { visibility: 'friends' });
    await create('tom');
    await call('lea', { join: 'ev2' });
    await call('tom', { cancel: 'ev2' });
    at(start);
    expect(await room('ev2', 'lea')).toEqual({ ok: false, reason: 'cancelled' });
    expect(await room('nope', 'lea')).toEqual({ ok: false, reason: 'unknown' });
    expect(await room('ev1', 'zoe')).toEqual({ ok: false, reason: 'unknown' });
    expect(await room('ev1', 'lea')).toMatchObject({ ok: true, event: { allowed: ['tom', 'lea'] } });
  });
});

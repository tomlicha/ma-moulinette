import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';
import { baladeWorkout } from '../src/domain/group/balade.ts';
import type { Workout } from '../src/domain/workout/model';
import { createEvents, createRoomEvents } from '../src/server/events.ts';
import { EVENTS_PATH, MAX_INVITED, MAX_REGISTERED, MAX_UPCOMING, MIN_AHEAD_MS, OPEN_BEFORE_MS } from '../src/shared/protocol/events.ts';
import type { D1Database } from './d1-store.ts';
import { createD1EventStore } from './event-store.ts';
import { sqliteD1 } from './fake-d1.ts';

const NOW = Date.UTC(2026, 11, 23, 12);
const workout: Workout = { name: 'Sweet spot', steps: [{ kind: 'steady', durationS: 3600, target: { kind: 'ftp', from: 0.9, to: 0.9 } }], messages: [], warnings: [] };

function setup() {
  const db = new DatabaseSync(':memory:');
  db.exec('PRAGMA foreign_keys = ON');
  for (const m of ['0003_accounts.sql', '0007_friends.sql', '0023_group_events.sql', '0024_event_invites.sql', '0025_event_declines.sql']) db.exec(readFileSync(new URL(`./migrations/${m}`, import.meta.url), 'utf8'));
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

/** `a` ajoute `b` à ses amis (à sens unique). */
const befriend = (db: DatabaseSync, a: string, b: string) => db.prepare('INSERT INTO friends (user_id, friend_id, created_at) VALUES (?, ?, 0)').run(a, b);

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
    // Au plus tôt dans 5 minutes, à 2 minutes près : l'horloge du téléphone et le temps de l'envoi.
    expect(MIN_AHEAD_MS).toBe(5 * 60_000);
    expect((await create('tom', { startAt: NOW + 3 * 60_000 - 1000 })).status).toBe(400);
    expect((await create('tom', { startAt: NOW + 3 * 60_000 })).status).toBe(200);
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

describe('rendez-vous : inviter un ami', () => {
  const invite = (userId: string, id = 'ev1') => ({ invite: { id, userId } });

  it('le créateur invite un ami : l’invité lit qui l’invite, le créateur lit qui il a invité', async () => {
    const { db, create, call } = setup();
    befriend(db, 'tom', 'lea');
    await create('tom');
    expect((await call('lea')).body.events[0]).toMatchObject({ asked: [], going: [] });
    expect((await call('tom', invite('lea'))).body.events[0]).toMatchObject({ asked: ['lea'] });
    expect((await call('tom', invite('lea'))).status).toBe(200); // deux envois, une seule invitation
    expect((await call('tom')).body.events[0].asked).toEqual(['lea']);
    const [seen] = (await call('lea')).body.events;
    expect(seen).toMatchObject({ invitedBy: 'Tom', joined: false, asked: [] });
    expect((await call('zoe')).body.events[0]).not.toHaveProperty('invitedBy');
    expect(db.prepare('SELECT COUNT(*) AS n FROM event_invites').get()).toEqual({ n: 1 });
  });

  it('un inscrit invite à un rendez-vous public, pas à un « mes amis » ; un non-inscrit n’invite pas', async () => {
    const { db, create, call } = setup();
    befriend(db, 'lea', 'zoe');
    befriend(db, 'tom', 'lea');
    await create('tom');
    await create('tom', { visibility: 'friends' });
    expect((await call('lea', invite('zoe'))).body).toEqual({ error: 'not_allowed' });
    await call('lea', { join: 'ev1' });
    await call('lea', { join: 'ev2' });
    expect((await call('lea', invite('zoe'))).status).toBe(200);
    const res = await call('lea', invite('zoe', 'ev2'));
    expect([res.status, res.body]).toEqual([403, { error: 'not_allowed' }]);
    expect((await call('zoe')).body.events[0]).toMatchObject({ id: 'ev1', invitedBy: 'Léa' });
  });

  it('qui se désinscrit reprend ses invitations : plus de « t’invite » de sa part', async () => {
    const { db, create, call } = setup();
    befriend(db, 'lea', 'zoe');
    befriend(db, 'tom', 'zoe');
    await create('tom');
    await call('lea', { join: 'ev1' });
    await call('lea', invite('zoe'));
    await call('tom', invite('zoe'));
    await call('lea', { leave: 'ev1' });
    expect((await call('zoe')).body.events[0]).toMatchObject({ invitedBy: 'Tom' });
    expect(db.prepare('SELECT inviter_id FROM event_invites').all()).toEqual([{ inviter_id: 'tom' }]);
  });

  it('on n’invite que ses amis, et pas soi-même', async () => {
    const { db, create, call, addUser } = setup();
    befriend(db, 'lea', 'tom'); // elle m'a ajouté, pas moi
    addUser('new', 'Nouveau', 0);
    befriend(db, 'tom', 'new'); // ami sans nom validé
    await create('tom');
    for (const who of ['lea', 'new', 'inconnu']) expect((await call('tom', invite(who))).body).toEqual({ error: 'not_friend' });
    expect((await call('tom', invite('tom'))).status).toBe(400);
    expect((await call('tom', { invite: { id: 'ev1' } })).status).toBe(400);
    expect((await call('tom', invite('lea', 'ailleurs'))).body).toEqual({ error: 'unknown_event' });
  });

  it('un ami invité à un rendez-vous « mes amis » le voit', async () => {
    const { db, create, call } = setup();
    befriend(db, 'tom', 'lea');
    await create('tom', { visibility: 'friends' });
    await call('tom', invite('lea'));
    expect((await call('lea')).body.events[0]).toMatchObject({ visibility: 'friends', invitedBy: 'Tom' });
  });

  it('annulé, terminé ou complet : refusé', async () => {
    const { db, create, call, at, addUser } = setup();
    befriend(db, 'tom', 'lea');
    await create('tom');
    await create('tom');
    await create('tom');
    await call('tom', { cancel: 'ev1' });
    expect((await call('tom', invite('lea'))).body).toEqual({ error: 'cancelled' });
    for (let i = 1; i < MAX_REGISTERED; i++) {
      addUser(`r${i}`, `R${i}`);
      await call(`r${i}`, { join: 'ev2' });
    }
    expect((await call('tom', invite('lea', 'ev2'))).body).toEqual({ error: 'full' });
    at(NOW + 3 * 3600_000 + 1);
    expect((await call('tom', invite('lea', 'ev3'))).body).toEqual({ error: 'over' });
  });

  it(`refuse la ${MAX_INVITED + 1}e invitation d’un même coureur, pas celle d’un autre`, async () => {
    const { db, create, call, addUser } = setup();
    await create('tom');
    for (let i = 0; i <= MAX_INVITED; i++) {
      addUser(`a${i}`, `A${i}`);
      befriend(db, 'tom', `a${i}`);
    }
    for (let i = 0; i < MAX_INVITED; i++) expect((await call('tom', invite(`a${i}`))).status).toBe(200);
    const res = await call('tom', invite(`a${MAX_INVITED}`));
    expect([res.status, res.body]).toEqual([409, { error: 'invites_full' }]);
    expect((await call('tom', invite('a0'))).status).toBe(200); // déjà invité : rien de neuf
    befriend(db, 'lea', 'zoe');
    await call('lea', { join: 'ev1' });
    expect((await call('lea', invite('zoe'))).status).toBe(200);
  });

  it('dit lesquels de mes amis y sont inscrits, et eux seuls ; les inviter ne range rien', async () => {
    const { db, create, call } = setup();
    befriend(db, 'tom', 'lea');
    await create('tom');
    await call('lea', { join: 'ev1' });
    await call('zoe', { join: 'ev1' });
    expect((await call('tom')).body.events[0].going).toEqual(['lea']);
    expect((await call('tom', invite('lea'))).status).toBe(200);
    expect(db.prepare('SELECT COUNT(*) AS n FROM event_invites').get()).toEqual({ n: 0 });
  });

  it('partir efface l’invitation', async () => {
    const { db, create, call } = setup();
    befriend(db, 'tom', 'lea');
    await create('tom');
    await call('tom', invite('lea'));
    await call('lea', { join: 'ev1' });
    expect((await call('lea', { leave: 'ev1' })).body.events[0]).not.toHaveProperty('invitedBy');
    expect((await call('tom')).body.events[0].asked).toEqual([]);
  });

  it('plus de 100 rendez-vous : aucune requête ne lie plus de 100 paramètres', async () => {
    const { db } = setup();
    const put = db.prepare('INSERT INTO events (id, creator_id, workout, course_id, start_at, duration_s, visibility, ftp_w, mass_kg, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
    for (let i = 0; i < 101; i++) put.run(`e${i}`, 'tom', JSON.stringify(workout), 'col', NOW + 3600_000 + i, 3600, 'all', 250, 80, 0);
    const real = sqliteD1(db);
    // Comme D1 : au-delà de 100 paramètres liés, la requête est refusée.
    const limited: D1Database = {
      ...real,
      prepare: (sql) => ({
        bind: (...values) => {
          if (values.length > 100) throw new Error(`${values.length} paramètres liés`);
          return real.prepare(sql).bind(...values);
        },
      }),
    };
    expect(await createD1EventStore(limited).listFor('lea', NOW)).toHaveLength(101);
  });
});

describe('rendez-vous : « Non merci »', () => {
  const invite = (userId: string, id = 'ev1') => ({ invite: { id, userId } });
  const table = async () => {
    const t = setup();
    befriend(t.db, 'tom', 'zoe');
    befriend(t.db, 'lea', 'zoe');
    await t.create('tom');
    await t.call('lea', { join: 'ev1' });
    await t.call('tom', invite('zoe'));
    return t;
  };

  it('l’invitation ne se lit plus, et qui invite n’en sait rien', async () => {
    const { call } = await table();
    const [mine] = (await call('zoe', { decline: 'ev1' })).body.events;
    expect(mine).toMatchObject({ declined: true, joined: false });
    expect(mine).not.toHaveProperty('invitedBy');
    expect((await call('tom')).body.events[0]).toMatchObject({ asked: ['zoe'] });
    expect((await call('tom')).body.events[0]).not.toHaveProperty('declined');
  });

  it('le refus vaut pour le rendez-vous : ni relance, ni invitation d’un autre', async () => {
    const { call } = await table();
    await call('zoe', { decline: 'ev1' });
    expect((await call('tom', invite('zoe'))).status).toBe(200);
    expect((await call('lea', invite('zoe'))).status).toBe(200);
    expect((await call('zoe')).body.events[0]).not.toHaveProperty('invitedBy');
  });

  it('« J’y serai » reste possible et efface le refus', async () => {
    const { call, db } = await table();
    await call('zoe', { decline: 'ev1' });
    const [joined] = (await call('zoe', { join: 'ev1' })).body.events;
    expect(joined).toMatchObject({ joined: true });
    expect(joined).not.toHaveProperty('declined');
    expect(db.prepare('SELECT COUNT(*) AS n FROM event_declines').get()).toEqual({ n: 0 });
  });

  it('un inscrit ne refuse pas, et un rendez-vous inconnu est refusé', async () => {
    const { call, db } = await table();
    expect((await call('lea', { decline: 'ev1' })).status).toBe(200);
    expect(db.prepare('SELECT COUNT(*) AS n FROM event_declines').get()).toEqual({ n: 0 });
    expect((await call('zoe', { decline: 'nope' })).status).toBe(404);
  });
});

describe('rendez-vous : une balade', () => {
  it('se programme sans migration et se relit marquée « balade », sa durée comprise', async () => {
    const { create, call } = setup();
    expect((await create('tom', { workout: baladeWorkout(5400) })).status).toBe(200);
    const [e] = (await call('tom')).body.events;
    expect(e).toMatchObject({ durationS: 5400, workout: { name: 'Balade libre', freeRide: true } });
  });
});

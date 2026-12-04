/** Le carnet des sorties, de l'appareil au compte et retour : le vrai client contre le vrai serveur, en mémoire. */
import { describe, expect, it } from 'vitest';
import { RideTally } from '../domain/progress/ride-tally';
import type { RideEntry } from '../domain/progress/ride-entry';
import { RideLog } from '../infra/storage/ride-log';
import { createRidesClient } from '../infra/sync/rides-client';
import { RIDES_LIMITS, RIDES_PATH } from '../infra/sync/rides-protocol';
import { createAccounts, CSRF_HEADER } from '../server/accounts';
import { createMemoryAccountStore, createMemoryRideStore } from '../server/memory-store';
import { createRides } from '../server/rides';
import type { KeyValueStore } from '../shared/util/key-value-store';

const ORIGIN = 'https://moulinette.example';

class MemStore implements KeyValueStore {
  data = new Map<string, string>();
  getItem = (k: string) => this.data.get(k) ?? null;
  setItem = (k: string, v: string) => void this.data.set(k, v);
  removeItem = (k: string) => void this.data.delete(k);
}

const START = Date.UTC(2026, 11, 4, 12);
function entry(id: string, over: Partial<RideEntry> = {}): RideEntry {
  const t = new RideTally({ id, startMs: START, day: '2026-12-04', startMinute: 720, courseId: 'col', ftpW: 200, massKg: 75 });
  return { ...t.entry(START), ...over };
}

function server() {
  const accounts = createAccounts({ store: createMemoryAccountStore(), devLogin: true });
  const rides = createRides(accounts, createMemoryRideStore());
  async function login(name: string) {
    const res = (await accounts.handle(
      new Request(`${ORIGIN}/api/auth/dev-login`, { method: 'POST', headers: { origin: ORIGIN, [CSRF_HEADER]: '1' }, body: JSON.stringify({ name }) }),
    ))!;
    const body = (await res.json()) as { user: { id: string } };
    return { id: body.user.id, cookie: res.headers.getSetCookie()[0]!.split(';')[0]! };
  }
  /** Un appareil : son carnet, et un client qui parle au serveur avec la session `cookie`. */
  function device(cookie: () => string) {
    const store = new MemStore();
    const log: string[] = [];
    const book = new RideLog(store);
    const fetchFn = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const headers = new Headers(init?.headers);
      headers.set('origin', ORIGIN);
      headers.set('cookie', cookie());
      return (await rides(new Request(`${ORIGIN}${String(input)}`, { ...init, headers })))!;
    }) as typeof fetch;
    return { book, log, client: createRidesClient({ rides: book, log: (m) => log.push(m), fetch: fetchFn }) };
  }
  return { login, device, handle: rides };
}

describe('carnet des sorties et compte', () => {
  it('les sorties faites sans compte rejoignent le compte, puis les autres appareils', async () => {
    const s = server();
    const me = await s.login('Tom');
    const phone = s.device(() => me.cookie);
    phone.book.put(entry('a'));
    await phone.client.setUser(me);
    expect(phone.book.pending()).toEqual([]);

    const laptop = s.device(() => me.cookie);
    laptop.book.put(entry('b'));
    await laptop.client.setUser(me);
    expect(laptop.book.list().map((e) => e.id).sort()).toEqual(['a', 'b']);
    await phone.client.now();
    expect(phone.book.list().map((e) => e.id).sort()).toEqual(['a', 'b']);
  });

  it('la version la plus récente d’une sortie gagne', async () => {
    const s = server();
    const me = await s.login('Tom');
    const phone = s.device(() => me.cookie);
    phone.book.put(entry('a', { distanceM: 1000, updatedAt: START + 1 }));
    await phone.client.setUser(me);
    const laptop = s.device(() => me.cookie);
    await laptop.client.setUser(me);
    phone.book.put(entry('a', { distanceM: 2000, updatedAt: START + 2 }));
    await phone.client.now();
    await laptop.client.now();
    expect(laptop.book.get('a')!.distanceM).toBe(2000);
  });

  it('envoie un long carnet en plusieurs fois', async () => {
    const s = server();
    const me = await s.login('Tom');
    const phone = s.device(() => me.cookie);
    for (let i = 0; i < 130; i++) phone.book.put(entry(`r${i}`));
    await phone.client.setUser(me);
    const laptop = s.device(() => me.cookie);
    await laptop.client.setUser(me);
    expect(laptop.book.list()).toHaveLength(130);
    expect(phone.book.pending()).toEqual([]);
  });

  it('un autre compte ne reçoit pas le carnet, sauf si celui de l’appareil a été supprimé', async () => {
    const s = server();
    const tom = await s.login('Tom');
    const lea = await s.login('Léa');
    let cookie = tom.cookie;
    const shared = s.device(() => cookie);
    shared.book.put(entry('a'));
    await shared.client.setUser(tom);
    cookie = lea.cookie;
    await shared.client.setUser(lea);
    expect(shared.book.list()).toEqual([]);

    shared.book.put(entry('b'));
    shared.book.release();
    cookie = tom.cookie;
    await shared.client.setUser(tom, { adoptDevice: true });
    expect(shared.book.list().map((e) => e.id).sort()).toEqual(['a', 'b']);
  });

  it('refuse une entrée invalide et une requête sans session', async () => {
    const s = server();
    const me = await s.login('Tom');
    const post = (cookie: string, rides: unknown[]) =>
      s.handle(
        new Request(`${ORIGIN}${RIDES_PATH}`, { method: 'POST', headers: { origin: ORIGIN, cookie, [CSRF_HEADER]: '1' }, body: JSON.stringify({ since: 0, rides }) }),
      );
    expect((await post('', []))!.status).toBe(401);
    const res = (await post(me.cookie, [{ ...entry('bad'), ftpW: -1 }]))!;
    expect(await res.json()).toMatchObject({ rejected: ['bad'], rides: [] });
    expect((await post(me.cookie, new Array(RIDES_LIMITS.sentPerRequest + 1).fill(entry('a'))))!.status).toBe(400);
  });

  it('sans compte, rien ne part', async () => {
    const s = server();
    const phone = s.device(() => '');
    phone.book.put(entry('a'));
    await phone.client.setUser(undefined);
    await phone.client.now();
    expect(phone.book.pending()).toHaveLength(1);
    expect(phone.log).toEqual([]);
  });
});

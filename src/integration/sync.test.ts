import { describe, expect, it } from 'vitest';
import { createAccounts, CSRF_HEADER } from '../server/accounts';
import { createMemoryAccountStore, createMemorySyncStore } from '../server/memory-store';
import { createSync } from '../server/sync';
import { fetchAccount } from '../infra/net/account';
import type { KeyValueStore } from '../shared/util/key-value-store';
import { BlockLibrary } from '../domain/workout/block-library';
import type { EditorBlock } from '../domain/workout/blocks';
import { WorkoutLibrary } from '../domain/workout/library';
import { migrateLegacyKeys } from '../infra/storage/legacy-storage';
import { createSyncClient, type SyncSource } from '../infra/sync/client';
import { SyncJournal } from '../infra/sync/journal';
import { WhatsNewMarks } from '../app/whats-new-marks';
import { WardrobeKeeper } from '../app/wardrobe-keeper';
import { blockSource, workoutSource } from '../infra/sync/sources';

const ORIGIN = 'https://moulinette.example';
const steady: EditorBlock[] = [{ type: 'steady', durationS: 300, power: 0.8 }];

class MemStore implements KeyValueStore {
  data = new Map<string, string>();
  getItem = (k: string) => this.data.get(k) ?? null;
  setItem = (k: string, v: string) => void this.data.set(k, v);
  removeItem = (k: string) => void this.data.delete(k);
  get length() {
    return this.data.size;
  }
  key = (i: number) => [...this.data.keys()][i] ?? null;
}

/** Un serveur : comptes (connexion de développement) et synchronisation, en mémoire, avec sa propre horloge. */
function server() {
  let t = 1_000_000;
  const clock = () => ++t;
  const store = createMemoryAccountStore(clock);
  const accounts = createAccounts({ store, devLogin: true });
  const sync = createSync(accounts, createMemorySyncStore(), clock);
  let calls = 0;
  async function login(name: string) {
    const res = (await accounts.handle(
      new Request(`${ORIGIN}/api/auth/dev-login`, {
        method: 'POST',
        headers: { origin: ORIGIN, [CSRF_HEADER]: '1' },
        body: JSON.stringify({ name }),
      }),
    ))!;
    const body = (await res.json()) as { user: { id: string } };
    return { id: body.user.id, cookie: res.headers.getSetCookie()[0]!.split(';')[0]! };
  }
  /** `fetch` d'un appareil : même origine, avec son cookie de session. */
  const fetchFor = (session: () => string | undefined): typeof fetch =>
    (async (input: RequestInfo | URL, init?: RequestInit) => {
      calls++;
      const headers = new Headers(init?.headers);
      headers.set('origin', ORIGIN);
      const cookie = session();
      if (cookie) headers.set('cookie', cookie);
      const req = new Request(`${ORIGIN}${String(input)}`, { ...init, headers });
      return (await accounts.handle(req)) ?? (await sync(req))!;
    }) as typeof fetch;
  return { login, fetchFor, calls: () => calls, erase: (id: string) => store.deleteUser(id) };
}

/** Comme la page à la connexion : elle demande qui est connecté, en disant de quel compte elle porte les données. */
async function signInPage(client: ReturnType<typeof createSyncClient>, journal: SyncJournal, f: typeof fetch) {
  const state = await fetchAccount(f, journal.device);
  if (state.kind !== 'signed-in') throw new Error(`connexion attendue, reçu ${state.kind}`);
  await client.setUser(state.user, { adoptDevice: state.adoptDevice === true });
}

/** Un appareil : son stockage, ses bibliothèques, sa FTP et son client de synchronisation. */
function device(srv: ReturnType<typeof server>, store = new MemStore()) {
  let cookie: string | undefined;
  const journal = new SyncJournal(store);
  const workouts = new WorkoutLibrary(store, undefined, journal);
  const blocks = new BlockLibrary(store, undefined, journal);
  const settings: SyncSource = {
    kind: 'setting',
    all: () => (store.getItem('ftp') === null ? [] : [{ kind: 'setting', id: 'ftp', body: Number(store.getItem('ftp')), updatedAt: journal.stamp('setting', 'ftp') ?? 0 }]),
    apply: (items) => {
      for (const i of items) if (i.id === 'ftp') store.setItem('ftp', String(i.body));
    },
    clear: () => store.removeItem('ftp'),
  };
  const changed: string[][] = [];
  const client = createSyncClient({
    journal,
    sources: [settings, workoutSource(workouts, (ids) => changed.push([...ids])), blockSource(blocks, () => {})],
    log: () => {},
    fetch: srv.fetchFor(() => cookie),
    debounceMs: 60_000,
  });
  return {
    store,
    journal,
    workouts,
    blocks,
    changed,
    client,
    setFtp(v: number, at: number) {
      store.setItem('ftp', String(v));
      journal.record('setting', 'ftp', v, at);
    },
    ftp: () => Number(store.getItem('ftp')),
    async signIn(user: { id: string; cookie: string }) {
      cookie = user.cookie;
      await signInPage(client, journal, srv.fetchFor(() => cookie));
    },
    signOut() {
      cookie = undefined;
      void client.setUser(undefined);
    },
    names: () => workouts.list().map((w) => w.name),
  };
}

describe('synchronisation entre appareils', () => {
  it('les données d’avant le compte le rejoignent, puis suivent sur un autre appareil', async () => {
    const srv = server();
    const tom = await srv.login('Tom');
    const phone = device(srv);
    phone.setFtp(245, 1000);
    phone.workouts.save({ name: 'Seuil', blocks: steady }, 1000);
    phone.blocks.save('Mon bloc', steady, 1000);

    await phone.signIn(tom);
    const tablet = device(srv);
    await tablet.signIn(tom);

    expect(tablet.ftp()).toBe(245);
    expect(tablet.names()).toEqual(['Seuil']);
    expect(tablet.blocks.list().map((b) => b.name)).toEqual(['Mon bloc']);
    expect(tablet.journal.pending()).toEqual([]);
  });

  it('les deux appareils fusionnent leurs séances, et les suppressions passent', async () => {
    const srv = server();
    const tom = await srv.login('Tom');
    const a = device(srv);
    const b = device(srv);
    a.workouts.save({ name: 'A', blocks: steady }, 1000);
    b.workouts.save({ name: 'B', blocks: steady }, 1000);
    await a.signIn(tom);
    await b.signIn(tom);
    await a.client.now();
    expect(a.names().sort()).toEqual(['A', 'B']);
    expect(b.names().sort()).toEqual(['A', 'B']);

    const idA = a.workouts.list().find((w) => w.name === 'A')!.id;
    b.workouts.remove(idA, 2000);
    await b.client.now();
    await a.client.now();
    expect(a.names()).toEqual(['B']);
    expect(a.changed.at(-1)).toEqual([idA]);
  });

  it('modifications sur deux appareils : la plus récente gagne partout', async () => {
    const srv = server();
    const tom = await srv.login('Tom');
    const a = device(srv);
    const b = device(srv);
    await a.signIn(tom);
    await b.signIn(tom);
    a.setFtp(230, 5000);
    b.setFtp(250, 4000); // faite plus tôt, envoyée plus tard
    await a.client.now();
    await b.client.now();
    await a.client.now();
    expect([a.ftp(), b.ftp()]).toEqual([230, 230]);
    expect(b.journal.pending()).toEqual([]);
  });

  it('sans compte, les modifications attendent la prochaine connexion du même compte', async () => {
    const srv = server();
    const tom = await srv.login('Tom');
    const a = device(srv);
    await a.signIn(tom);
    a.signOut();
    a.setFtp(260, 2000);
    expect(a.journal.pending()).toHaveLength(1);
    await a.signIn(tom);
    const b = device(srv);
    await b.signIn(tom);
    expect(b.ftp()).toBe(260);
  });

  it('un autre compte sur l’appareil : ses données remplacent celles du précédent', async () => {
    const srv = server();
    const tom = await srv.login('Tom');
    const lea = await srv.login('Léa');
    const leaPhone = device(srv);
    leaPhone.setFtp(190, 1000);
    leaPhone.workouts.save({ name: 'Côtes', blocks: steady }, 1000);
    await leaPhone.signIn(lea);

    const shared = device(srv);
    shared.setFtp(280, 1000);
    shared.workouts.save({ name: 'Seuil de Tom', blocks: steady }, 1000);
    await shared.signIn(tom);
    shared.signOut();
    await shared.signIn(lea);
    expect(shared.ftp()).toBe(190);
    expect(shared.names()).toEqual(['Côtes']);
    // Et Tom retrouve les siennes en revenant.
    shared.signOut();
    await shared.signIn(tom);
    expect(shared.ftp()).toBe(280);
    expect(shared.names()).toEqual(['Seuil de Tom']);
  });

  it('le compte de l’appareil a été supprimé : ses données rejoignent le compte suivant, avec celles déjà reprises', async () => {
    const srv = server();
    const old = await srv.login('Tom');
    const phone = device(srv);
    const tablet = device(srv);
    phone.setFtp(245, 1000);
    phone.workouts.save({ name: 'Seuil', blocks: steady }, 1000);
    await phone.signIn(old);
    await tablet.signIn(old);
    tablet.workouts.save({ name: 'Tablette', blocks: steady }, 2000);
    await srv.erase(old.id);

    const again = await srv.login('Tom, de retour');
    phone.signOut();
    await phone.signIn(again);
    expect(phone.journal.owner).toBe(again.id);
    expect(phone.names()).toEqual(['Seuil']);

    tablet.signOut();
    await tablet.signIn(again);
    await phone.client.now();
    expect(phone.names().sort()).toEqual(['Seuil', 'Tablette']);
    expect(tablet.names().sort()).toEqual(['Seuil', 'Tablette']);
    expect([phone.ftp(), tablet.ftp()]).toEqual([245, 245]);
  });

  it('un compte déjà ouvert avant ne reçoit pas les données d’un compte supprimé : il les remplace', async () => {
    const srv = server();
    const lea = await srv.login('Léa');
    const tom = await srv.login('Tom');
    const leaPhone = device(srv);
    leaPhone.workouts.save({ name: 'Côtes', blocks: steady }, 1000);
    await leaPhone.signIn(lea);
    const shared = device(srv);
    shared.workouts.save({ name: 'Seuil de Tom', blocks: steady }, 1000);
    await shared.signIn(tom);
    shared.signOut();
    await srv.erase(tom.id);

    await shared.signIn(lea);
    expect(shared.names()).toEqual(['Côtes']);
    await leaPhone.client.now();
    expect(leaPhone.names()).toEqual(['Côtes']);
  });

  it('au retour après un effacement, ce qui restait à envoyer suit, suppressions comprises', async () => {
    const srv = server();
    const old = await srv.login('Tom');
    const a = device(srv);
    a.workouts.save({ name: 'Gardée', blocks: steady }, 1000);
    a.workouts.save({ name: 'Retirée', blocks: steady }, 1000);
    await a.signIn(old);
    a.signOut();
    a.workouts.remove(a.workouts.list().find((w) => w.name === 'Retirée')!.id, 2000);
    await srv.erase(old.id);
    await a.signIn(await srv.login('Tom, de retour'));
    expect(a.names()).toEqual(['Gardée']);
    expect(a.journal.pending()).toEqual([]);
  });

  it('une modification faite pendant un envoi reste à envoyer', async () => {
    const srv = server();
    const tom = await srv.login('Tom');
    const a = device(srv);
    await a.signIn(tom);
    a.setFtp(230, 1000);
    const flying = a.client.now();
    a.setFtp(240, 2000);
    await flying;
    await a.client.now();
    const b = device(srv);
    await b.signIn(tom);
    expect(b.ftp()).toBe(240);
  });

  it('reprend le journal entre deux lancements', async () => {
    const srv = server();
    const tom = await srv.login('Tom');
    const a = device(srv);
    await a.signIn(tom);
    a.workouts.save({ name: 'X', blocks: steady }, 1000);
    const relaunched = device(srv, a.store);
    expect(relaunched.journal.owner).toBe(tom.id);
    await relaunched.signIn(tom);
    expect(relaunched.journal.pending()).toEqual([]);
    const b = device(srv);
    await b.signIn(tom);
    expect(b.names()).toEqual(['X']);
  });

  it('sans compte, rien ne part sur le réseau', async () => {
    const srv = server();
    const a = device(srv);
    a.setFtp(230, 1000);
    await a.client.now();
    expect(srv.calls()).toBe(0);
  });
});

/** Un appareil qui ne synchronise que son vestiaire, à l'heure qu'on lui donne. */
function closet(srv: ReturnType<typeof server>, clock: () => number) {
  let cookie: string | undefined;
  const store = new MemStore();
  const journal = new SyncJournal(store, clock);
  const keeper = new WardrobeKeeper(store, journal);
  const client = createSyncClient({ journal, sources: [keeper], log: () => {}, fetch: srv.fetchFor(() => cookie), debounceMs: 60_000 });
  return {
    keeper,
    client,
    async signIn(user: { id: string; cookie: string }) {
      cookie = user.cookie;
      await signInPage(client, journal, srv.fetchFor(() => cookie));
    },
  };
}

describe('vestiaire entre appareils : un achat ne se perd pas', () => {
  const bought = { 'velo-classique': 1500 };
  const clockFrom = (start: number) => {
    let t = start;
    return () => (t += 10);
  };

  it('un vestiaire plus récent sans l’achat (appareil pas encore à jour) ne l’efface pas du compte', async () => {
    const srv = server();
    const tom = await srv.login('Tom');
    const pc = closet(srv, clockFrom(1_000));
    pc.keeper.save({ choices: { 2: 'jersey-corail' }, outfit: { bike: 'velo-classique' }, bought });
    await pc.signIn(tom);
    // Une tablette neuve, utilisée d'abord sans compte, puis connectée : son vestiaire est plus récent et ne sait rien.
    const tablet = closet(srv, clockFrom(5_000));
    tablet.keeper.save({ choices: {}, outfit: { jersey: 'jersey-corail' } });
    await tablet.signIn(tom);

    expect(tablet.keeper.current().bought).toEqual(bought);
    expect(tablet.keeper.current().outfit).toEqual({ jersey: 'jersey-corail' }); // sa tenue, plus récente, gagne
    expect(tablet.keeper.current().choices).toEqual({ 2: 'jersey-corail' });
    const phone = closet(srv, clockFrom(9_000));
    await phone.signIn(tom); // le PC n'a pas été rouvert
    expect(phone.keeper.current().bought).toEqual(bought);
  });

  it('un achat envoyé après un vestiaire plus récent rejoint le compte', async () => {
    const srv = server();
    const tom = await srv.login('Tom');
    const tablet = closet(srv, clockFrom(5_000));
    tablet.keeper.save({ choices: {}, outfit: { jersey: 'jersey-corail' } });
    await tablet.signIn(tom);
    const pc = closet(srv, clockFrom(1_000)); // acheté hors ligne, avant
    pc.keeper.save({ choices: {}, outfit: {}, bought });
    await pc.signIn(tom);

    expect(pc.keeper.current().bought).toEqual(bought);
    const phone = closet(srv, clockFrom(9_000));
    await phone.signIn(tom);
    expect(phone.keeper.current().bought).toEqual(bought);
    expect(phone.keeper.current().outfit).toEqual({ jersey: 'jersey-corail' });
  });
});

describe('anciennes clés du navigateur', () => {
  it('reprend les données `zwift2.*` sous `mamoulinette.*` sans écraser les nouvelles', () => {
    const s = new MemStore();
    s.setItem('zwift2.ftp', '240');
    s.setItem('zwift2.workouts', '[]');
    s.setItem('zwift2.mass', '70');
    s.setItem('mamoulinette.mass', '72');
    s.setItem('autre', 'x');
    expect(migrateLegacyKeys(s)).toBe(2);
    expect(Object.fromEntries(s.data)).toEqual({ 'mamoulinette.ftp': '240', 'mamoulinette.workouts': '[]', 'mamoulinette.mass': '72', autre: 'x' });
    expect(migrateLegacyKeys(s)).toBe(0);
  });
});

describe('nouveautés lues : les repères suivent le compte', () => {
  /** Un appareil qui ne porte que les repères de lecture des nouveautés, avec une horloge qu'on avance à la main. */
  function readerDevice(srv: ReturnType<typeof server>, clock: { t: number }) {
    let cookie: string | undefined;
    const store = new MemStore();
    const journal = new SyncJournal(store, () => clock.t);
    const marks = new WhatsNewMarks(store, journal);
    const client = createSyncClient({ journal, sources: [marks], log: () => {}, fetch: srv.fetchFor(() => cookie), debounceMs: 60_000 });
    return {
      marks,
      client,
      async signIn(user: { id: string; cookie: string }) {
        cookie = user.cookie;
        await signInPage(client, journal, srv.fetchFor(() => cookie));
      },
    };
  }

  it('lire sur l\'ordinateur : l\'iPhone le sait à sa première synchronisation, sans revoir la carte', async () => {
    const srv = server();
    const clock = { t: 1000 };
    const tom = await srv.login('Tom');
    const desktop = readerDevice(srv, clock);
    await desktop.signIn(tom);
    desktop.marks.raise('announced', '2026-11-20-accueil-refait');
    desktop.marks.raise('read', '2026-11-20-accueil-refait');
    await desktop.client.now();

    clock.t = 2000;
    const phone = readerDevice(srv, clock);
    await phone.signIn(tom);
    expect(phone.marks.get('announced')).toBe('2026-11-20-accueil-refait');
    expect(phone.marks.get('read')).toBe('2026-11-20-accueil-refait');
  });

  it('un appareil resté hors ligne avec une vieille valeur ne fait pas reculer le compte', async () => {
    const srv = server();
    const clock = { t: 1000 };
    const tom = await srv.login('Tom');
    const a = readerDevice(srv, clock);
    const b = readerDevice(srv, clock);
    await a.signIn(tom);
    await b.signIn(tom);

    clock.t = 2000;
    b.marks.raise('read', '2026-11-20-accueil-refait');
    await b.client.now();

    // A, hors ligne, a lu moins loin mais plus tard (son horloge dit 3000) : son envoi l'emporte sur le serveur.
    clock.t = 3000;
    a.marks.raise('read', '2026-11-17-carte-carrefour');
    await a.client.now();

    // B reçoit cette valeur plus ancienne : il garde la sienne et la renvoie ; tout converge vers la plus récente.
    clock.t = 4000;
    await b.client.now();
    clock.t = 5000;
    await a.client.now();

    expect(b.marks.get('read')).toBe('2026-11-20-accueil-refait');
    expect(a.marks.get('read')).toBe('2026-11-20-accueil-refait');
  });
});

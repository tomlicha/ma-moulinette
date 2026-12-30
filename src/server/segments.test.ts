import { describe, expect, it } from 'vitest';
import { segmentById, segmentLengthM } from '../domain/segments/catalog';
import { splitCount } from '../domain/segments/timer';
import { createAccounts, CSRF_HEADER } from './accounts';
import { createMemoryAccountStore, createMemorySegmentStore } from './memory-store';
import { EFFORTS_PATH, SEGMENTS_PATH, type EffortsResponse, type SegmentsResponse } from '../infra/net/segments';
import { createSegments, type SegmentStore } from './segments';

const ORIGIN = 'https://moulinette.example';
const NOW = Date.UTC(2026, 11, 27, 12);
const DAY = 86_400_000;

const count = splitCount(segmentLengthM(segmentById('sprint-canal')!));
const effort = (id: string, durationMs: number, ageMs = 0) => ({
  id,
  segmentId: 'sprint-canal',
  durationMs,
  splitsMs: Array.from({ length: count }, (_, i) => Math.round(((i + 1) * durationMs) / count)),
  avgPowerW: 300,
  massKg: 70,
  ageMs,
});

function server(wrap: (s: SegmentStore) => SegmentStore = (s) => s) {
  const store = createMemoryAccountStore();
  const accounts = createAccounts({ store, devLogin: true });
  const handle = createSegments(accounts, wrap(createMemorySegmentStore(store)), () => NOW);
  async function login(name: string): Promise<string> {
    const res = (await accounts.handle(new Request(`${ORIGIN}/api/auth/dev-login`, { method: 'POST', headers: { origin: ORIGIN, [CSRF_HEADER]: '1' }, body: JSON.stringify({ name }) })))!;
    return res.headers.getSetCookie()[0]!.split(';')[0]!;
  }
  const send = async (cookie: string, efforts: unknown, headers: Record<string, string> = { [CSRF_HEADER]: '1' }) => {
    const res = (await handle(new Request(`${ORIGIN}${EFFORTS_PATH}`, { method: 'POST', headers: { origin: ORIGIN, cookie, ...headers }, body: JSON.stringify({ efforts }) })))!;
    return { status: res.status, body: (await res.json()) as EffortsResponse };
  };
  const boards = async (cookie: string, query = '') => {
    const res = (await handle(new Request(`${ORIGIN}${SEGMENTS_PATH}${query}`, { headers: { cookie } })))!;
    return { status: res.status, body: (await res.json()) as SegmentsResponse };
  };
  return { store, handle, login, send, boards };
}

describe('routes des segments', () => {
  it('exige un compte, l’en-tête anti-CSRF et un nom validé', async () => {
    const s = server();
    expect((await s.boards('')).status).toBe(401);
    expect((await s.send('', [effort('a', 30_000)])).status).toBe(401);
    const tom = await s.login('Tom');
    expect((await s.send(tom, [effort('a', 30_000)], {})).status).toBe(403);
    const [id, user] = [...s.store.users][0]!;
    s.store.users.set(id, { ...user, nameConfirmed: false });
    expect((await s.boards(tom)).status).toBe(403);
    expect((await s.send(tom, [effort('a', 30_000)])).status).toBe(403);
  });

  it('date l’effort avec l’horloge du serveur, rend ses rangs, refuse l’invraisemblable', async () => {
    const s = server();
    const tom = await s.login('Tom');
    const lea = await s.login('Léa');
    await s.send(tom, [effort('a', 30_000, 2 * DAY)]);
    await s.send(tom, [effort('b', 40_000)]);
    const out = await s.send(lea, [effort('c', 35_000), effort('d', 1000)]);
    expect(out).toEqual({ status: 200, body: { accepted: [{ id: 'c', dayRank: 1, allRank: 2 }], rejected: ['d'] } });
    // Un effort de plus de 24 h n'a pas de rang du jour.
    expect((await s.send(lea, [effort('e', 25_000, 2 * DAY)])).body.accepted).toEqual([{ id: 'e', dayRank: 0, allRank: 1 }]);

    const { body } = await s.boards(tom, '?ids=sprint-canal,inconnu');
    expect(body.boards).toHaveLength(1);
    const board = body.boards[0]!;
    expect(board.day.map((r) => [r.name, r.durationMs, r.atMs, r.splitsMs?.length])).toEqual([['Léa', 35_000, NOW, count], ['Tom', 40_000, NOW, count]]);
    expect(board.all.map((r) => [r.name, r.durationMs, r.splitsMs?.length])).toEqual([['Léa', 25_000, count]]);
    expect(body.me).toBe(board.day[1]!.userId);
  });

  it('personne d’autre sur 24 h : le général vient entier, avec les passages, pour la place en direct', async () => {
    const s = server();
    const tom = await s.login('Tom');
    for (const [name, ms] of [['Ana', 30_000], ['Bob', 32_000], ['Cléo', 34_000]] as const) await s.send(await s.login(name), [effort('a', ms, 2 * DAY)]);
    await s.send(tom, [effort('t', 36_000)]); // ses propres temps du jour n'y changent rien
    const board = (await s.boards(tom, '?ids=sprint-canal')).body.boards[0]!;
    expect(board.all.map((r) => [r.name, r.splitsMs?.length])).toEqual([['Ana', count], ['Bob', count], ['Cléo', count], ['Tom', count]]);
  });

  it('un envoi plein reste sous les 50 requêtes d’un appel au Worker', async () => {
    let calls = 0;
    const s = server((store) => Object.fromEntries(Object.entries(store).map(([name, f]) => [name, (...args: never[]) => (calls++, (f as (...a: never[]) => unknown)(...args))])) as unknown as SegmentStore);
    const tom = await s.login('Tom');
    expect((await s.send(tom, Array.from({ length: 20 }, (_, i) => effort(`e${i}`, 30_000 + i)))).body.accepted).toHaveLength(20);
    expect(calls).toBeLessThanOrEqual(41); // le compte des temps, puis pour chacun : l'écrire, et ses deux rangs en une requête
  });

  it('ouvrir les records ne lit pas la base segment par segment', async () => {
    let calls = 0;
    const s = server((store) => Object.fromEntries(Object.entries(store).map(([name, f]) => [name, (...args: never[]) => (calls++, (f as (...a: never[]) => unknown)(...args))])) as unknown as SegmentStore);
    const tom = await s.login('Tom');
    for (const query of ['', '?ids=sprint-canal,sprint-pres,col']) {
      calls = 0;
      expect((await s.boards(tom, query)).status).toBe(200);
      expect(calls).toBeLessThanOrEqual(3); // le jour, le général, les maillots : autant d'allers-retours que la base en voit
    }
  });

  it('sans ids : tous les segments courus, sans passages', async () => {
    const s = server();
    const tom = await s.login('Tom');
    await s.send(tom, [effort('a', 30_000)]);
    const { body } = await s.boards(tom);
    expect(body.boards.map((b) => b.segmentId)).toEqual(['sprint-canal']);
    expect(body.boards[0]!.day[0]).not.toHaveProperty('splitsMs');
  });

  it('dit à chacun le maillot qu’il porte : le record du jour, pas celui d’avant', async () => {
    const s = server();
    const tom = await s.login('Tom');
    const lea = await s.login('Léa');
    await s.send(tom, [effort('a', 30_000)]);
    await s.send(lea, [effort('b', 20_000, 2 * DAY)]);
    expect((await s.boards(tom, '?ids=')).body.jersey).toBe('green');
    expect((await s.boards(tom, '?ids=')).body.boards).toEqual([]);
    expect((await s.boards(lea, '?ids=')).body).not.toHaveProperty('jersey');
  });

  it('vingt efforts au plus par envoi', async () => {
    const s = server();
    const tom = await s.login('Tom');
    expect((await s.send(tom, Array.from({ length: 21 }, (_, i) => effort(`e${i}`, 30_000)))).status).toBe(400);
    expect((await s.send(tom, 'rien')).status).toBe(400);
  });
});

import { describe, expect, it } from 'vitest';
import { LAST_RIDE_PATH, supersedes, type LastRideMeta } from '../domain/progress/last-ride';
import { toBase64 } from '../shared/util/base64';
import { createAccounts, CSRF_HEADER } from './accounts';
import { createLastRide, type LastRideStore } from './last-ride';
import { createMemoryAccountStore } from './memory-store';

const ORIGIN = 'https://moulinette.example';
const NOW = Date.UTC(2026, 11, 23, 12);
const START = NOW - 3_600_000;
const FIT = new Uint8Array(64).map((_, i) => i);

const body = (over: Record<string, unknown> = {}) => ({ startMs: START, endMs: START + 600_000, timerS: 600, name: 'Ma Moulinette - Col', description: '🚴 Col', fit: toBase64(FIT), ...over });

function memoryStore(): LastRideStore {
  const rows = new Map<string, { meta: LastRideMeta; fit: Uint8Array }>();
  return {
    async put(userId, meta, fit) {
      if (!supersedes(meta, rows.get(userId)?.meta)) return false;
      rows.set(userId, { meta, fit });
      return true;
    },
    meta: async (userId) => rows.get(userId)?.meta,
    fit: async (userId) => rows.get(userId)?.fit,
  };
}

function server() {
  const accounts = createAccounts({ store: createMemoryAccountStore(), devLogin: true });
  const handle = createLastRide(accounts, memoryStore(), () => NOW);
  async function login(name: string): Promise<string> {
    const res = (await accounts.handle(
      new Request(`${ORIGIN}/api/auth/dev-login`, { method: 'POST', headers: { origin: ORIGIN, [CSRF_HEADER]: '1' }, body: JSON.stringify({ name }) }),
    ))!;
    return res.headers.getSetCookie()[0]!.split(';')[0]!;
  }
  const post = async (cookie: string, data: unknown, headers: Record<string, string> = { [CSRF_HEADER]: '1' }) => {
    const res = (await handle(new Request(`${ORIGIN}${LAST_RIDE_PATH}`, { method: 'POST', headers: { origin: ORIGIN, cookie, ...headers }, body: JSON.stringify(data) })))!;
    return { status: res.status, body: (await res.json()) as Record<string, unknown> };
  };
  const get = async (cookie: string, path = '') => (await handle(new Request(`${ORIGIN}${LAST_RIDE_PATH}${path}`, { headers: { cookie } })))!;
  return { handle, login, post, get };
}

describe('routes de la dernière sortie', () => {
  it('refuse une sortie de moins de 2 minutes', async () => {
    const s = server();
    const tom = await s.login('Tom');
    expect(await s.post(tom, body({ timerS: 119 }))).toEqual({ status: 422, body: { error: 'too_short' } });
    expect(await s.post(tom, body({ timerS: 120 }))).toEqual({ status: 200, body: { saved: true } });
  });

  it('refuse une date dans le futur, qui ne bloque pas la suite', async () => {
    const s = server();
    const tom = await s.login('Tom');
    const future = NOW + 2 * 86_400_000;
    expect(await s.post(tom, body({ startMs: future, endMs: future + 600_000 }))).toEqual({ status: 400, body: { error: 'invalid_ride' } });
    expect(await s.post(tom, body())).toEqual({ status: 200, body: { saved: true } });
  });

  it('refuse un fichier trop gros ou illisible', async () => {
    const s = server();
    const tom = await s.login('Tom');
    expect((await s.post(tom, body({ fit: toBase64(new Uint8Array(1_500_001)) }))).status).toBe(413);
    expect((await s.post(tom, body({ fit: toBase64(new Uint8Array(1_500_000)) }))).status).toBe(200);
    expect((await s.post(tom, body({ fit: 'pas du base64 !!' }))).status).toBe(400);
    expect((await s.post(tom, body({ fit: undefined }))).status).toBe(400);
  });

  it('ne sert rien sans session ni sans en-tête CSRF', async () => {
    const s = server();
    const tom = await s.login('Tom');
    expect((await s.post(tom, body(), {})).status).toBe(403);
    expect((await s.post('', body())).status).toBe(401);
    expect((await s.get('')).status).toBe(401);
    expect((await s.get('', '/fit')).status).toBe(401);
  });

  it('rend les métadonnées puis le fichier du seul compte connecté', async () => {
    const s = server();
    const tom = await s.login('Tom');
    const lea = await s.login('Léa');
    await s.post(tom, body({ sport: 'run' }));
    const meta = await s.get(tom);
    expect(meta.headers.get('cache-control')).toBe('no-store');
    expect(await meta.json()).toEqual({ ride: { startMs: START, endMs: START + 600_000, timerS: 600, name: 'Ma Moulinette - Col', description: '🚴 Col', sport: 'run' } });
    const file = await s.get(tom, '/fit');
    expect(file.headers.get('content-type')).toBe('application/octet-stream');
    expect(new Uint8Array(await file.arrayBuffer())).toEqual(FIT);
    expect(await (await s.get(lea)).json()).toEqual({ ride: null });
    expect((await s.get(lea, '/fit')).status).toBe(404);
  });

  it('laisse passer les autres adresses', async () => {
    const s = server();
    expect(await s.handle(new Request(`${ORIGIN}/api/rides`))).toBeUndefined();
  });
});

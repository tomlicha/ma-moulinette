import { describe, expect, it } from 'vitest';
import { CSRF_HEADER } from '../shared/protocol/csrf';
import { createAccounts, SESSION_COOKIE, sha256Hex } from './accounts';
import { ACCOUNT_DELETE_PATH, ACCOUNT_REMOVED_PATH, createAccountDeletion, createAccountErasure, createRemovedAccounts, stravaAccess, type LinkedAccess } from './account-erasure';
import { createMemoryAccountStore } from './memory-store';

const ORIGIN = 'https://moulinette.example';
const NOW = 1_800_000_000;
const TOKEN = 'a'.repeat(64);

async function setup(o: { revokeStatus?: number; garmin?: () => Promise<void> } = {}) {
  const calls: { url: string; auth: string | null; body: string }[] = [];
  const store = createMemoryAccountStore();
  const accounts = createAccounts({ store, now: () => NOW });
  const user = await store.createUser('strava', '4242', 'Tom L.', true);
  await store.saveStravaTokens(user.id, { accessToken: 'acc', refreshToken: 'ref', expiresAt: NOW + 100 });
  await store.createSession(await sha256Hex(TOKEN), user.id, NOW + 1000);
  const linked: LinkedAccess[] = [
    stravaAccess(store, { clientId: '123', clientSecret: 'secret' }, async (input, init) => {
      calls.push({ url: String(input), auth: new Headers(init?.headers).get('authorization'), body: String(init?.body) });
      return new Response(null, { status: o.revokeStatus ?? 200 });
    }),
    { service: 'garmin', revoke: o.garmin ?? (async () => undefined) },
  ];
  const handler = createAccountDeletion(accounts, createAccountErasure(store, linked));
  const request = (headers: Record<string, string> = {}, method = 'POST') =>
    new Request(`${ORIGIN}${ACCOUNT_DELETE_PATH}`, {
      method,
      headers: { origin: ORIGIN, cookie: `${SESSION_COOKIE}=${TOKEN}`, [CSRF_HEADER]: '1', ...headers },
    });
  return { store, accounts, handler, request, calls, user };
}

describe('suppression du compte', () => {
  it("retire l'accès chez Strava avec le secret de l'application, puis efface tout et ferme la session", async () => {
    const t = await setup();
    const res = (await t.handler(t.request()))!;
    expect(await res.json()).toEqual({ deleted: true, notNotified: [] });
    expect(res.headers.get('set-cookie')).toContain(`${SESSION_COOKIE}=; Path=/; Max-Age=0`);
    expect(t.calls).toEqual([{ url: 'https://www.strava.com/oauth/revoke', auth: `Basic ${btoa('123:secret')}`, body: 'token=ref&token_type_hint=refresh_token' }]);
    expect(await t.store.userByIdentity('strava', '4242')).toBeUndefined();
    expect(await t.store.loadStravaTokens(t.user.id)).toBeUndefined();
    expect(await t.store.userBySession(await sha256Hex(TOKEN), NOW)).toBeUndefined();
  });

  it('efface même quand un service ne répond pas, et le nomme', async () => {
    const t = await setup({ revokeStatus: 503, garmin: async () => { throw new Error('injoignable'); } });
    expect(await (await t.handler(t.request()))!.json()).toEqual({ deleted: true, notNotified: ['strava', 'garmin'] });
    expect(await t.store.userByIdentity('strava', '4242')).toBeUndefined();
  });

  it('refuse sans en-tête anti-CSRF, depuis une autre origine, en GET ou sans session', async () => {
    const t = await setup();
    expect((await t.handler(t.request({ [CSRF_HEADER]: '' })))!.status).toBe(403);
    expect((await t.handler(t.request({ origin: 'https://ailleurs.example' })))!.status).toBe(403);
    expect((await t.handler(t.request({}, 'GET')))!.status).toBe(403);
    expect((await t.handler(t.request({ cookie: '' })))!.status).toBe(401);
    expect(await t.store.userByIdentity('strava', '4242')).toBeDefined();
    expect(t.calls).toEqual([]);
  });

  it('laisse passer les autres adresses', async () => {
    const t = await setup();
    expect(await t.handler(new Request(`${ORIGIN}/api/account/autre`, { method: 'POST' }))).toBeUndefined();
  });
});

describe('« ce compte a-t-il été supprimé ? »', () => {
  const ask = (query: string, cookie = `${SESSION_COOKIE}=${TOKEN}`, method = 'GET') =>
    new Request(`${ORIGIN}${ACCOUNT_REMOVED_PATH}${query}`, { method, headers: { cookie } });

  it('répond à un coureur connecté, pour un compte présent ou disparu', async () => {
    const t = await setup();
    const handler = createRemovedAccounts(t.accounts, t.store);
    expect(await (await handler(ask(`?id=${t.user.id}`)))!.json()).toEqual({ removed: false });
    expect(await (await handler(ask('?id=disparu')))!.json()).toEqual({ removed: true });
  });

  it('refuse sans session, sans identifiant ou en POST, et laisse passer les autres adresses', async () => {
    const t = await setup();
    const handler = createRemovedAccounts(t.accounts, t.store);
    expect((await handler(ask('?id=x', '')))!.status).toBe(401);
    expect((await handler(ask('')))!.status).toBe(400);
    expect((await handler(ask(`?id=${'x'.repeat(65)}`)))!.status).toBe(400);
    expect((await handler(ask('?id=x', undefined, 'POST')))!.status).toBe(405);
    expect(await handler(new Request(`${ORIGIN}${ACCOUNT_DELETE_PATH}`))).toBeUndefined();
  });
});

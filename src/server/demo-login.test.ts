import { describe, expect, it } from 'vitest';
import { createAccounts, CSRF_HEADER, SESSION_COOKIE, type AccountOptions } from './accounts';
import { createEvents } from './events';
import { createFriends } from './friends';
import { createMemoryAccountStore, createMemoryFriendStore } from './memory-store';
import { createSegments } from './segments';

const ORIGIN = 'https://moulinette.example';
const CODE = 'code-de-verification-0123456789';

function setup(over: Partial<AccountOptions> = {}) {
  const store = createMemoryAccountStore();
  return { store, accounts: createAccounts({ store, demoCode: CODE, ...over }) };
}

const post = (body: unknown, headers: Record<string, string> = { [CSRF_HEADER]: '1' }) =>
  new Request(`${ORIGIN}/api/auth/demo-login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: ORIGIN, ...headers },
    body: JSON.stringify(body),
  });

const me = async (accounts: ReturnType<typeof setup>['accounts'], cookie = '') =>
  (await (await accounts.handle(new Request(`${ORIGIN}/api/auth/me`, { headers: { cookie } })))!.json()) as {
    user: { displayName: string; demo?: boolean } | null;
    methods: { demo?: boolean };
  };

describe('connexion de démonstration', () => {
  it('ouvre, avec le bon code, un compte de démonstration au nom déjà validé', async () => {
    const { accounts } = setup();
    const res = (await accounts.handle(post({ code: ` ${CODE} ` })))!;
    expect(res.status).toBe(200);
    const session = res.headers.getSetCookie().find((c) => c.startsWith(`${SESSION_COOKIE}=`))!.split(';')[0]!;
    expect((await me(accounts, session)).user).toMatchObject({ displayName: 'Coureur démo', nameConfirmed: true, demo: true });
  });

  it('rouvre le même compte, et un neuf une fois celui-ci supprimé', async () => {
    const { accounts, store } = setup();
    const login = async () => ((await (await accounts.handle(post({ code: CODE })))!.json()) as { user: { id: string } }).user.id;
    const first = await login();
    expect(await login()).toBe(first);
    await store.deleteUser(first);
    expect(await login()).not.toBe(first);
  });

  it('refuse un mauvais code et une requête sans en-tête anti-CSRF', async () => {
    const { accounts } = setup();
    expect((await accounts.handle(post({ code: 'non' })))!.status).toBe(403);
    expect((await accounts.handle(post({})))!.status).toBe(403);
    expect((await accounts.handle(post({ code: CODE }, {})))!.status).toBe(403);
  });

  it('est annoncée par /me seulement avec un code d’au moins 16 caractères', async () => {
    expect((await me(setup().accounts)).methods.demo).toBe(true);
    for (const demoCode of [undefined, '', 'trop-court']) {
      const { accounts } = setup({ demoCode });
      expect((await me(accounts)).methods.demo).toBeUndefined();
      expect((await accounts.handle(post({ code: demoCode })))!.status).toBe(404);
    }
  });
});

describe('le compte de démonstration reste invisible', () => {
  it('ni amis, ni rendez-vous, ni classements', async () => {
    const { accounts, store } = setup();
    const res = (await accounts.handle(post({ code: CODE })))!;
    const cookie = res.headers.getSetCookie()[0]!.split(';')[0]!;
    const unused = {} as never;
    const handlers = [
      [createFriends(accounts, createMemoryFriendStore(store)), '/api/friends'],
      [createEvents(accounts, unused), '/api/events'],
      [createSegments(accounts, unused), '/api/segments'],
    ] as const;
    for (const [handle, path] of handlers) {
      const answer = (await handle(new Request(`${ORIGIN}${path}`, { headers: { cookie, origin: ORIGIN } })))!;
      expect([path, answer.status, await answer.json()]).toEqual([path, 403, { error: 'demo_account' }]);
    }
  });
});

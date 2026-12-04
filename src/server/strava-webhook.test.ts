import { describe, expect, it } from 'vitest';
import { createAccounts, sha256Hex } from './accounts';
import { createMemoryAccountStore, createMemoryRevocationStore } from './memory-store';
import { createStravaRevocations, REVOCATION_GRACE_S } from './strava-revocation';
import { createStravaWebhook, STRAVA_WEBHOOK_PREFIX } from './strava-webhook';

const ORIGIN = 'https://moulinette.example';
const SECRET = 'secret-de-webhook-assez-long';
const NOW = 1_800_000_000;

/** `strava` : ce que Strava répond au rafraîchissement (200 : l'accès tient toujours). */
async function setup(o: { strava?: number | 'panne'; secret?: string } = {}) {
  let strava = o.strava ?? 400;
  let now = NOW;
  const calls: string[] = [];
  const erased: string[] = [];
  const store = createMemoryAccountStore();
  const rows = createMemoryRevocationStore();
  const revocations = createStravaRevocations({
    accounts: store,
    revocations: rows,
    clientId: '123',
    clientSecret: 'secret',
    now: () => now,
    erase: async (userId) => {
      erased.push(userId);
      await store.deleteUser(userId);
    },
    fetch: async (input, init) => {
      calls.push(`${input} ${String(init?.body)}`);
      if (strava === 'panne') throw new TypeError('réseau coupé');
      if (strava !== 200) return new Response('{}', { status: strava });
      return Response.json({ access_token: 'acc2', refresh_token: 'ref2', expires_at: NOW + 21600 });
    },
  });
  const deferred: Promise<unknown>[] = [];
  const webhook = createStravaWebhook({ secret: o.secret ?? SECRET, revocations, defer: (p) => deferred.push(p) });

  const user = await store.createUser('strava', '4242', 'Tom L.', true);
  await store.saveStravaTokens(user.id, { accessToken: 'acc', refreshToken: 'ref', expiresAt: NOW + 100, athleteId: '4242' });
  await store.createSession(await sha256Hex('s1'), user.id, NOW + 1000);
  const accounts = createAccounts({ store, now: () => now });

  const url = (secret = SECRET) => `${ORIGIN}${STRAVA_WEBHOOK_PREFIX}${secret}`;
  const event = async (body: unknown, secret?: string) => {
    const res = (await webhook(new Request(url(secret), { method: 'POST', body: JSON.stringify(body) })))!;
    await Promise.all(deferred.splice(0));
    return res;
  };
  const revoke = (athlete = 4242) => event({ object_type: 'athlete', object_id: athlete, owner_id: athlete, aspect_type: 'update', updates: { authorized: 'false' } });

  return {
    store, rows, accounts, webhook, user, calls, erased, url, event, revoke, revocations,
    sessionAlive: async () => !!(await store.userBySession(await sha256Hex('s1'), now)),
    answers: (s: number | 'panne') => { strava = s; },
    tick: (s: number) => { now += s; },
  };
}

describe('webhook Strava', () => {
  it("répond à la vérification d'abonnement avec le défi, si le jeton est le bon", async () => {
    const t = await setup();
    const ok = (await t.webhook(new Request(`${t.url()}?hub.mode=subscribe&hub.challenge=abc123&hub.verify_token=${SECRET}`)))!;
    expect(ok.status).toBe(200);
    expect(await ok.json()).toEqual({ 'hub.challenge': 'abc123' });
    const bad = (await t.webhook(new Request(`${t.url()}?hub.mode=subscribe&hub.challenge=abc123&hub.verify_token=autre`)))!;
    expect(bad.status).toBe(403);
  });

  it("reste fermée sans secret, avec un secret trop court ou à la mauvaise adresse", async () => {
    const t = await setup();
    expect((await t.event({}, 'mauvais-secret-de-webhook')).status).toBe(404);
    const short = await setup({ secret: 'court' });
    expect((await short.event({}, 'court')).status).toBe(404);
    expect(await t.webhook(new Request(`${ORIGIN}/api/strava/status`))).toBeUndefined();
  });

  it('retire jetons et sessions aussitôt, quand Strava confirme le retrait', async () => {
    const t = await setup({ strava: 400 });
    expect((await t.revoke()).status).toBe(200);
    expect(t.calls[0]).toContain('grant_type=refresh_token');
    expect(await t.store.loadStravaTokens(t.user.id)).toBeUndefined();
    expect(await t.sessionAlive()).toBe(false);
    expect(await t.rows.due(10)).toEqual([{ userId: t.user.id, reportedAt: NOW }]);
    expect(t.erased).toEqual([]); // le compte attend la fin du délai de grâce
  });

  it("ne fait rien d'irréversible sur un signalement que Strava dément", async () => {
    const t = await setup({ strava: 200 });
    await t.revoke();
    expect(await t.sessionAlive()).toBe(true);
    expect(await t.store.loadStravaTokens(t.user.id)).toEqual({ accessToken: 'acc2', refreshToken: 'ref2', expiresAt: NOW + 21600, athleteId: '4242' });
    await t.revocations.sweep();
    expect(await t.rows.due(10)).toEqual([]);
    expect(t.erased).toEqual([]);
  });

  it('ignore les autres notifications et les athlètes inconnus', async () => {
    const t = await setup();
    for (const body of [
      { object_type: 'activity', owner_id: 4242, aspect_type: 'delete' },
      { object_type: 'athlete', owner_id: 4242, updates: { title: 'x' } },
      'pas un objet',
    ]) {
      expect((await t.event(body)).status).toBe(200);
    }
    await t.revoke(999);
    expect(t.calls).toEqual([]);
    expect(await t.rows.due(10)).toEqual([]);
  });
});

describe('passage de chaque nuit', () => {
  it('efface le compte une fois le délai de grâce écoulé, pas avant', async () => {
    const t = await setup({ strava: 401 });
    await t.revoke();
    t.tick(REVOCATION_GRACE_S - 1);
    await t.revocations.sweep();
    expect(t.erased).toEqual([]);
    t.tick(1);
    await t.revocations.sweep();
    expect(t.erased).toEqual([t.user.id]);
    expect(await t.rows.due(10)).toEqual([]);
  });

  it('garde le compte du coureur qui s’est reconnecté entre-temps', async () => {
    const t = await setup({ strava: 400 });
    await t.revoke();
    await t.store.saveStravaTokens(t.user.id, { accessToken: 'neuf', refreshToken: 'neuf', expiresAt: NOW + 100 });
    t.answers(200);
    t.tick(REVOCATION_GRACE_S * 2);
    await t.revocations.sweep();
    expect(t.erased).toEqual([]);
    expect(await t.rows.due(10)).toEqual([]);
  });

  it('attend quand Strava ne répond pas, puis tranche', async () => {
    const t = await setup({ strava: 'panne' });
    await t.revoke();
    expect(await t.sessionAlive()).toBe(true);
    t.tick(REVOCATION_GRACE_S);
    await t.revocations.sweep();
    expect(t.erased).toEqual([]);
    t.answers(400);
    await t.revocations.sweep();
    expect(t.erased).toEqual([t.user.id]);
  });

  it('dix signalements restés sans réponse n’empêchent pas d’examiner les suivants', async () => {
    const t = await setup({ strava: 'panne' });
    for (let i = 0; i < 10; i++) {
      const stuck = await t.store.createUser('strava', `9${i}`, 'En attente', true);
      await t.store.saveStravaTokens(stuck.id, { accessToken: 'a', refreshToken: 'r', expiresAt: NOW });
      await t.rows.report(stuck.id, NOW - 100);
    }
    await t.store.saveStravaTokens(t.user.id, undefined); // celui-ci est tranché sans rien demander à Strava
    await t.rows.report(t.user.id, NOW);
    t.tick(REVOCATION_GRACE_S);
    await t.revocations.sweep();
    expect(t.erased).toEqual([]);
    t.tick(86_400);
    await t.revocations.sweep();
    expect(t.erased).toEqual([t.user.id]);
  });

  it('garde la date du premier signalement', async () => {
    const t = await setup({ strava: 400 });
    await t.revoke();
    t.tick(3600);
    await t.revoke();
    expect(await t.rows.due(10)).toEqual([{ userId: t.user.id, reportedAt: NOW }]);
  });
});

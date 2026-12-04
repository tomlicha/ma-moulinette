import { describe, expect, it } from 'vitest';
import { signNolioBody } from './nolio-webhook.ts';
import { nolioHandler, ORIGIN, WEBHOOK_SECRET } from './testing/nolio-fakes.ts';

const BASE = `${ORIGIN}/api/integrations/nolio/`;
const nowS = () => Math.floor(Date.now() / 1000);
const ended = (user = 'usr_nolio', type = 'access.ended') => JSON.stringify({ id: 'evt_1', type, data: { object: { user, reason: 'revoked' } } });
const notify = async (body: string, signature?: string) => new Request(`${BASE}webhook`, {
  method: 'POST', body, headers: { 'webhook-signature': signature ?? await signNolioBody(WEBHOOK_SECRET, nowS(), body) },
});

async function connected(options: Parameters<typeof nolioHandler>[0] = {}) {
  const app = nolioHandler(options);
  const login = (await app.handler(new Request(`${BASE}login`)))!;
  const state = new URL(login.headers.get('location')!).searchParams.get('state')!;
  const cookie = login.headers.get('set-cookie')!.split(';')[0]!;
  const back = (await app.handler(new Request(`${BASE}callback?code=good-code&state=${state}`, { headers: { cookie } })))!;
  const put = (id: string, provider: string, updatedAt = 1000) =>
    app.items.put('user-1', { kind: 'workout', id, updatedAt, body: { name: id, blocks: [], source: { provider, externalId: id } } });
  return { app, back, put };
}

describe('notification access.ended de Nolio', () => {
  it('efface les jetons et les séances importées de Nolio, et elles seules', async () => {
    const { app, put } = await connected();
    await put('nolio-1', 'nolio');
    await put('icu-1', 'intervals');
    await put('nolio-futur', 'nolio', Date.now() + 3_600_000);
    expect((await app.handler(await notify(ended())))?.status).toBe(200);
    expect(app.stored).toBeUndefined();
    expect((await app.items.get('user-1', 'workout', 'nolio-1'))?.body).toBeNull();
    expect((await app.items.get('user-1', 'workout', 'nolio-futur'))?.body).toBeNull();
    expect((await app.items.get('user-1', 'workout', 'icu-1'))?.body).not.toBeNull();
    // Reçue une seconde fois : sans effet.
    expect((await app.handler(await notify(ended())))?.status).toBe(200);
  });

  it('refuse une signature absente, fausse, périmée, ou posée sur un autre corps', async () => {
    const { app } = await connected();
    const old = await signNolioBody(WEBHOOK_SECRET, nowS() - 3600, ended());
    const other = await signNolioBody('whsec_autre', nowS(), ended());
    const moved = await signNolioBody(WEBHOOK_SECRET, nowS(), ended('usr_autre'));
    for (const signature of ['', 't=1,v1=00', old, other, moved]) {
      expect((await app.handler(await notify(ended(), signature)))?.status).toBe(401);
    }
    expect(app.stored).toBeTruthy();
  });

  it('ignore les autres cyclistes et les autres événements', async () => {
    const { app } = await connected();
    for (const body of [ended('usr_autre'), ended('usr_nolio', 'real.training.created')]) {
      expect((await app.handler(await notify(body)))?.status).toBe(200);
    }
    expect(app.stored).toBeTruthy();
  });

  it('répond « non configurée » sans secret de signature', async () => {
    const { app } = await connected({ webhookSecret: null });
    expect((await app.handler(await notify(ended())))?.status).toBe(503);
    expect(app.stored).toBeTruthy();
  });

  it('abandonne la connexion si Nolio ne dit pas qui a autorisé', async () => {
    const { app, back } = await connected({ noIdentity: true });
    expect(back.status).toBe(502);
    expect(app.stored).toBeUndefined();
    expect(app.site.calls.at(-1)?.path).toBe('/api/deauthorize/');
  });
});

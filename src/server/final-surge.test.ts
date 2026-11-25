import { describe, expect, it } from 'vitest';
import { createFinalSurge } from './final-surge.ts';
import { CSRF_HEADER } from '../shared/protocol/csrf.ts';

const secret = 'a-test-encryption-secret-that-is-long-enough';
function setup(fetchImpl: typeof fetch = (async () => Response.json({ success: true, data: { token: 'session-token', user_key: 'athlete-key' } })) as typeof fetch) {
  let stored: string | undefined;
  const store = {
    async load() { return stored; },
    async save(_userId: string, value: string) { stored = value; },
    async remove() { stored = undefined; },
  };
  const accounts = {
    async userOf() { return { id: 'user-1', displayName: 'Rider', nameConfirmed: true }; },
    mutating(req: Request) { return req.method === 'POST' && req.headers.has(CSRF_HEADER); },
  };
  return { handler: createFinalSurge(accounts, store, secret, fetchImpl), get stored() { return stored; } };
}
const post = (path: string, body: unknown) => new Request(`https://moulinette.test/api/integrations/final-surge/${path}`, {
  method: 'POST', headers: { [CSRF_HEADER]: '1', 'content-type': 'application/json' }, body: JSON.stringify(body),
});

describe('Final Surge integration routes', () => {
  it('validates credentials remotely and stores only authenticated ciphertext', async () => {
    const app = setup();
    const response = await app.handler(post('connect', { email: 'athlete@example.com', password: 'very-secret-password' }));
    expect(response?.status).toBe(200);
    expect(app.stored).toBeTruthy();
    expect(app.stored).not.toContain('very-secret-password');
    expect(app.stored).not.toContain('athlete@example.com');
    const status = await app.handler(new Request('https://moulinette.test/api/integrations/final-surge/status'));
    expect(await status?.json()).toEqual({ connected: true });
  });

  it('rejects mutations without the anti-CSRF header', async () => {
    const app = setup();
    const request = new Request('https://moulinette.test/api/integrations/final-surge/connect', {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: 'a@b.co', password: 'x' }),
    });
    expect((await app.handler(request))?.status).toBe(403);
  });

  it('removes encrypted credentials on disconnect', async () => {
    const app = setup();
    await app.handler(post('connect', { email: 'athlete@example.com', password: 'secret' }));
    const response = await app.handler(post('disconnect', {}));
    expect(response?.status).toBe(200);
    expect(app.stored).toBeUndefined();
  });

  it('reports when WorkoutList returned no planned workouts', async () => {
    const fetchImpl = (async (input: RequestInfo | URL) => {
      if (String(input).endsWith('/login')) return Response.json({ success: true, data: { token: 'session-token', user_key: 'athlete-key' } });
      if (String(input).includes('/WorkoutList?')) return Response.json({ data: [] });
      throw new Error('Unexpected Final Surge request');
    }) as typeof fetch;
    const app = setup(fetchImpl);
    await app.handler(post('connect', { email: 'athlete@example.com', password: 'secret' }));
    const response = await app.handler(post('workouts', { startDate: '2026-11-23', endDate: '2026-12-06' }));
    expect(await response?.json()).toMatchObject({
      workouts: [], errors: [],
      diagnostics: {
        requestedRange: { startDate: '2026-11-23', endDate: '2026-12-06' },
        listedCount: 0,
        workouts: [],
      },
    });
  });

  it('excludes non-cycling workouts from the cycling import diagnostics', async () => {
    const fetchImpl = (async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith('/login')) return Response.json({ success: true, data: { token: 'session-token', user_key: 'athlete-key' } });
      if (url.includes('/WorkoutList?')) return Response.json({ data: [
        { WorkoutKey: 'wk-other-sport', Title: 'Other sport', WorkoutDay: '2026-11-24' },
      ] });
      if (url.includes('/WorkoutBuilderGet?')) return Response.json({ data: { target_options: [{
        sport: 'running', steps: [
          { type: 'step', durationType: 'TIME', duration: '5:00', target: [{ targetType: 'pace', targetLow: 4, targetHigh: 5 }] },
        ],
      }] } });
      throw new Error('Unexpected Final Surge request');
    }) as typeof fetch;
    const app = setup(fetchImpl);
    await app.handler(post('connect', { email: 'athlete@example.com', password: 'secret' }));
    const response = await app.handler(post('workouts', { startDate: '2026-11-23', endDate: '2026-12-06' }));
    expect(await response?.json()).toMatchObject({
      workouts: [], errors: [],
      diagnostics: {
        listedCount: 1,
        workouts: [{
          name: 'Other sport', workoutKey: 'wk-other-sport', scheduledDate: '2026-11-24',
          status: 'rejected', reason: 'no-cycling-option', stepCount: 0,
        }],
      },
    });
  });

  describe('renvoi d’une sortie', () => {
    const FIT_TEXT = 'fichier FIT de la sortie';
    const ride = { fit: btoa(FIT_TEXT), fileName: 'ma-moulinette-20261126-1800.fit', workoutDay: '2026-11-26', workoutKey: 'k1' };
    /** Faux Final Surge : connexion, puis dépôt multipart sur `api-v2`, rangé dans `uploads`. */
    function site(reply: () => Response = () => Response.json({ success: true, error_number: 0, error_description: '', call_id: 'c' })) {
      const uploads: { url: string; authorization: string | null; file: File }[] = [];
      const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url.endsWith('/login')) return Response.json({ success: true, data: { token: 'session-token', user_key: 'athlete-key' } });
        if (url.includes('/upload/')) {
          uploads.push({ url, authorization: new Headers(init?.headers).get('authorization'), file: (init?.body as FormData).get('file') as File });
          return reply();
        }
        throw new Error(`Unexpected Final Surge request ${url}`);
      }) as typeof fetch;
      return { fetchImpl, uploads };
    }

    it('dépose le fichier FIT comme leur formulaire d’import', async () => {
      const { fetchImpl, uploads } = site();
      const app = setup(fetchImpl);
      await app.handler(post('connect', { email: 'athlete@example.com', password: 'secret' }));
      const response = await app.handler(post('activity', ride));
      expect(response?.status).toBe(200);
      expect(await response!.json()).toEqual({ sent: true, attached: false });
      expect(uploads).toHaveLength(1);
      expect(uploads[0]!.url).toBe('https://beta.finalsurge.com/api-v2/upload/athlete-fit');
      expect(uploads[0]!.authorization).toBe('Bearer session-token');
      expect(uploads[0]!.file.name).toBe(ride.fileName);
      expect(await uploads[0]!.file.text()).toBe(FIT_TEXT);
    });

    it('rend lisible la limite d’envois de Final Surge', async () => {
      const { fetchImpl } = site(() => Response.json({ success: false, error_number: 429, error_description: '' }, { status: 429 }));
      const app = setup(fetchImpl);
      await app.handler(post('connect', { email: 'athlete@example.com', password: 'secret' }));
      const response = await app.handler(post('activity', ride));
      expect(response?.status).toBe(502);
      expect(await response!.json()).toEqual({ error: 'Final Surge limite les envois : réessaie plus tard.' });
    });

    it('rend le refus expliqué par Final Surge', async () => {
      const { fetchImpl } = site(() => Response.json({ success: false, error_number: 12, error_description: 'Invalid file' }));
      const app = setup(fetchImpl);
      await app.handler(post('connect', { email: 'athlete@example.com', password: 'secret' }));
      expect(await (await app.handler(post('activity', ride)))!.json()).toEqual({ error: 'Invalid file' });
    });

    it('exige d’être connecté et un fichier valide', async () => {
      const { fetchImpl, uploads } = site();
      const app = setup(fetchImpl);
      expect((await app.handler(post('activity', ride)))?.status).toBe(409);
      await app.handler(post('connect', { email: 'athlete@example.com', password: 'secret' }));
      expect((await app.handler(post('activity', { ...ride, fit: '%%%' })))?.status).toBe(400);
      expect(uploads).toHaveLength(0);
    });
  });

  it('rejects invalid dates before contacting Final Surge', async () => {
    let calls = 0;
    const app = setup((async () => { calls++; return Response.json({}); }) as typeof fetch);
    const response = await app.handler(post('workouts', { startDate: '2026-02-30', endDate: '2026-03-01' }));
    expect(response?.status).toBe(400);
    expect(calls).toBe(0);
  });
});

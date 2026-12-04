import { describe, expect, it, vi } from 'vitest';
import { fetchAccount, nativeStravaLogin } from './account';

describe('fetchAccount', () => {
  const answer = (extra: object = {}) => vi.fn(async () => new Response(JSON.stringify({ user: { id: 'u2' }, methods: { strava: true, dev: false }, ...extra })));

  it('dit de quel compte l’appareil porte les données, et rapporte la réponse du serveur', async () => {
    const f = answer({ adoptDevice: true });
    expect(await fetchAccount(f as unknown as typeof fetch, { owner: 'u1', since: 42 })).toMatchObject({ kind: 'signed-in', adoptDevice: true });
    expect((f.mock.calls[0] as unknown as [string])[0]).toBe('/api/auth/me?device=u1&since=42');
  });

  it('ne demande rien de plus pour un appareil sans compte', async () => {
    const f = answer();
    expect(await fetchAccount(f as unknown as typeof fetch)).not.toHaveProperty('adoptDevice');
    expect((f.mock.calls[0] as unknown as [string])[0]).toBe('/api/auth/me');
  });
});

describe('nativeStravaLogin', () => {
  const T = 'a'.repeat(64);
  it('ouvre la connexion dans la session système, puis échange le ticket contre une session', async () => {
    const auth = vi.fn(async () => ({ url: `moulinette://auth?ticket=${T}` }));
    const f = vi.fn(async () => new Response(JSON.stringify({ user: { id: 'u' } }), { status: 200 }));
    expect(await nativeStravaLogin(auth, 'https://app.example', f as unknown as typeof fetch)).toBe(true);
    expect(auth).toHaveBeenCalledWith({ url: 'https://app.example/api/auth/login?native=1', callbackScheme: 'moulinette' });
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('/api/auth/redeem');
    expect(JSON.parse(init.body as string)).toEqual({ ticket: T });
    expect((init.headers as Record<string, string>)['x-mamoulinette']).toBe('1');
  });

  it('annulée ou refusée : rien n’est échangé', async () => {
    const f = vi.fn();
    expect(await nativeStravaLogin(async () => Promise.reject(new Error('cancelled')), 'https://a', f as never)).toBe(false);
    expect(await nativeStravaLogin(async () => ({ url: 'moulinette://auth?error=denied' }), 'https://a', f as never)).toBe(false);
    expect(f).not.toHaveBeenCalled();
  });
});

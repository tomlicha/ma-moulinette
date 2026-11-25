import { describe, expect, it, vi } from 'vitest';
import { TrainingPeaksAuthenticationError, TrainingPeaksClient } from '../client.ts';
import { loginTrainingPeaks } from '../login.ts';

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

function routed(listBody: unknown = [{ workoutId: 1 }]) {
  return vi.fn<typeof fetch>(async (input) => {
    const url = new URL(String(input));
    if (url.pathname === '/users/v3/token') return json({ token: { access_token: 'bearer-1', expires_in: 3600 } });
    if (url.pathname === '/users/v3/user') return json({ user: { personId: 4242, athletes: [{ athleteId: 4242 }] } });
    if (url.pathname.startsWith('/fitness/v6/athletes/')) return json(listBody);
    throw new Error(`requête inattendue ${url.pathname}`);
  });
}

describe('TrainingPeaksClient', () => {
  it('échange le cookie contre un jeton, puis lit les séances de l’athlète sur la plage', async () => {
    const f = routed();
    const client = new TrainingPeaksClient({ authCookie: 'cookie-value', fetch: f });
    expect(await client.listWorkouts({ startDate: '2026-11-24', endDate: '2026-12-07' })).toEqual([{ workoutId: 1 }]);
    const [tokenUrl, tokenInit] = f.mock.calls[0]!;
    expect(String(tokenUrl)).toBe('https://tpapi.trainingpeaks.com/users/v3/token');
    expect((tokenInit?.headers as Record<string, string>).Cookie).toBe('Production_tpAuth=cookie-value');
    const [listUrl, listInit] = f.mock.calls[2]!;
    expect(String(listUrl)).toBe('https://tpapi.trainingpeaks.com/fitness/v6/athletes/4242/workouts/2026-11-24/2026-12-07');
    expect((listInit?.headers as Record<string, string>).Authorization).toBe('Bearer bearer-1');
  });

  it('prend l’athlète de la liste des athlètes, avant l’identifiant de la personne', async () => {
    const f = vi.fn<typeof fetch>(async (input) => {
      const path = new URL(String(input)).pathname;
      if (path === '/users/v3/token') return json({ success: true, token: { access_token: 'b' } });
      if (path === '/users/v3/user') return json({ user: { personId: 1, athletes: [{ athleteId: 99 }] } });
      return json([]);
    });
    expect((await new TrainingPeaksClient({ authCookie: 'c', fetch: f }).getSession()).athleteId).toBe('99');
  });

  it('garde la session pour les appels suivants', async () => {
    const f = routed();
    const client = new TrainingPeaksClient({ authCookie: 'c', fetch: f });
    await client.listWorkouts({ startDate: '2026-11-24', endDate: '2026-11-25' });
    await client.listWorkouts({ startDate: '2026-11-26', endDate: '2026-11-27' });
    expect(f).toHaveBeenCalledTimes(4);
  });

  it('signale une session expirée', async () => {
    const f = vi.fn<typeof fetch>(async () => json({}, 401));
    await expect(new TrainingPeaksClient({ authCookie: 'c', fetch: f }).getSession()).rejects.toBeInstanceOf(TrainingPeaksAuthenticationError);
  });

  it('refuse des dates invalides', async () => {
    const client = new TrainingPeaksClient({ authCookie: 'c', fetch: routed() });
    await expect(client.listWorkouts({ startDate: '2026-02-30', endDate: '2026-03-01' })).rejects.toThrow(TypeError);
    await expect(client.listWorkouts({ startDate: '2026-03-02', endDate: '2026-03-01' })).rejects.toThrow(RangeError);
  });
});

describe('loginTrainingPeaks', () => {
  const page = () => new Response('<form><input name="__RequestVerificationToken" type="hidden" value="anti-1"></form>', { status: 200, headers: { 'set-cookie': 'ASP.NET_SessionId=s1; path=/' } });

  it('rend le cookie de session et transmet le jeton anti-falsification', async () => {
    const f = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(page())
      .mockResolvedValueOnce(new Response(null, { status: 302, headers: { 'set-cookie': 'Production_tpAuth=auth-123; path=/; secure' } }));
    expect(await loginTrainingPeaks('athlete42', 'pw', f)).toBe('auth-123');
    const init = f.mock.calls[1]![1]!;
    expect(String(init.body)).toContain('__RequestVerificationToken=anti-1');
    expect((init.headers as Record<string, string>).Cookie).toBe('ASP.NET_SessionId=s1');
  });

  it('distingue un mot de passe incorrect', async () => {
    const f = vi.fn<typeof fetch>().mockResolvedValueOnce(page()).mockResolvedValueOnce(new Response('<p>The username or password you entered is incorrect.</p>', { status: 200 }));
    await expect(loginTrainingPeaks('athlete42', 'bad', f)).rejects.toThrow(/incorrect/);
  });

  it('refuse sans cookie de session', async () => {
    const f = vi.fn<typeof fetch>().mockResolvedValueOnce(page()).mockResolvedValueOnce(new Response('<form>erreur</form>', { status: 200 }));
    await expect(loginTrainingPeaks('athlete42', 'bad', f)).rejects.toBeInstanceOf(TrainingPeaksAuthenticationError);
  });
});

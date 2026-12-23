import { describe, expect, it, vi } from 'vitest';
import type { SavedRide } from '../domain/progress/last-ride';
import type { PlatformReadiness, StravaReadiness } from './ride-export';
import { savedTargets, sendSavedEverywhere, type SavedSender } from './last-ride-sync';

const ride: SavedRide = { startMs: 1, endMs: 2, timerS: 3600, name: 'n', description: 'd', fit: new Uint8Array([7]) };

function sender(strava: StravaReadiness, logs: Partial<Record<'intervals' | 'nolio', PlatformReadiness>> = {}) {
  return {
    strava: () => strava,
    platform: (id) => logs[id] ?? 'none',
    sendSavedToStrava: vi.fn(async () => ({ ok: true as const, name: 'n' })),
    sendSavedToPlatform: vi.fn(async () => ({ ok: true as const, name: 'n' })),
  } satisfies SavedSender;
}

describe('synchroniser la sauvegarde de la dernière sortie', () => {
  it.each([
    ['ready', { intervals: 'ready', nolio: 'ready' }, ['strava', 'intervals', 'nolio']],
    ['ready', { intervals: 'login' }, ['strava']],
    // Qui n'a relié qu'un carnet n'est pas renvoyé à la connexion Strava.
    ['login', { intervals: 'ready' }, ['intervals']],
    ['none', { nolio: 'ready' }, ['nolio']],
    // Rien de relié : Strava, à connecter au passage.
    ['login', {}, ['strava']],
    ['locked', {}, ['strava']],
    ['none', {}, []],
  ] as const)('Strava %s, carnets %o : %o', (strava, logs, targets) => {
    expect(savedTargets(sender(strava, logs))).toEqual(targets);
  });

  it('sert chaque service visé, et un échec n’arrête pas les autres', async () => {
    const s = sender('ready', { intervals: 'ready' });
    const refused = { ok: false as const, message: 'déjà envoyée (duplicate)', kept: false, login: false };
    s.sendSavedToStrava.mockResolvedValueOnce(refused as never);
    const sent = await sendSavedEverywhere(s, ride);
    expect(sent).toEqual([
      { to: 'strava', outcome: refused },
      { to: 'intervals', outcome: { ok: true, name: 'n' } },
    ]);
    expect(s.sendSavedToPlatform).toHaveBeenCalledWith('intervals', ride);
  });

  it('appelle Strava dans le geste, avant tout `await` : sa fenêtre de connexion doit pouvoir s’ouvrir', async () => {
    const s = sender('login');
    const sending = sendSavedEverywhere(s, ride);
    expect(s.sendSavedToStrava).toHaveBeenCalledWith(ride);
    await sending;
  });
});

import { afterEach, describe, expect, it, vi } from 'vitest';
import { toBase64 } from '../../shared/util/base64';
import { sendActivity } from './activity-upload';

afterEach(() => vi.unstubAllGlobals());

describe('renvoi d’une sortie depuis la page', () => {
  it('encode en base64 un fichier plus gros qu’une tranche', () => {
    const bytes = new Uint8Array(100_000).map((_, i) => (i * 7) % 256);
    const back = Uint8Array.from(atob(toBase64(bytes)), (c) => c.charCodeAt(0));
    expect(back).toEqual(bytes);
  });

  it('envoie le fichier, son nom, le jour et la séance, avec l’en-tête anti-CSRF', async () => {
    const fetch = vi.fn(async () => Response.json({ sent: true, attached: true }));
    vi.stubGlobal('fetch', fetch);
    const out = await sendActivity('trainingpeaks', { bytes: new Uint8Array([1, 2, 3]), fileName: 'a.fit', workoutDay: '2026-11-25', workoutKey: '11' });
    expect(out).toEqual({ attached: true });
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('/api/integrations/trainingpeaks/activity');
    expect(new Headers(init.headers).get('x-mamoulinette')).toBe('1');
    expect(JSON.parse(String(init.body))).toEqual({ fit: 'AQID', fileName: 'a.fit', workoutDay: '2026-11-25', workoutKey: '11' });
  });

  it('dit en clair pourquoi la plateforme n’a pas reçu la sortie', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ error: 'not_connected' }, { status: 409 })));
    await expect(sendActivity('final-surge', { bytes: new Uint8Array([1]), fileName: 'a.fit', workoutDay: '2026-11-25' })).rejects.toThrow(
      'Final Surge n’est pas connecté.',
    );
  });
});

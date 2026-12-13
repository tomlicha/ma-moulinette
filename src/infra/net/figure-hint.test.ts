import { describe, expect, it } from 'vitest';
import { dismissFigureHint, fetchFigureHint } from './figure-hint';
import { CSRF_HEADER } from '../../shared/protocol/csrf';

const reply = (status: number, body: unknown) => async () => new Response(JSON.stringify(body), { status });

describe('proposition de personnage, côté page', () => {
  it('lit la proposition ; une erreur ou une réponse étrange ne propose rien', async () => {
    expect(await fetchFigureHint(reply(200, { figure: 'f' }) as typeof fetch)).toBe('f');
    expect(await fetchFigureHint(reply(200, { figure: null }) as typeof fetch)).toBeNull();
    expect(await fetchFigureHint(reply(200, { figure: 'x' }) as typeof fetch)).toBeNull();
    expect(await fetchFigureHint(reply(401, { error: 'not_signed_in' }) as typeof fetch)).toBeNull();
    expect(await fetchFigureHint((() => Promise.reject(new Error('réseau'))) as typeof fetch)).toBeNull();
  });

  it('« déjà répondu » part en POST avec l’en-tête anti-CSRF', async () => {
    const seen: RequestInit[] = [];
    await dismissFigureHint((async (url: string, init: RequestInit) => {
      expect(url).toBe('/api/strava/figure-hint');
      seen.push(init);
      return new Response('{"ok":true}');
    }) as never);
    expect(seen[0]!.method).toBe('POST');
    expect((seen[0]!.headers as Record<string, string>)[CSRF_HEADER]).toBe('1');
  });
});

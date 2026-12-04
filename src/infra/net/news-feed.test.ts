import { describe, expect, it } from 'vitest';
import { fetchPublishedNews } from './news-feed';

describe('fetchPublishedNews', () => {
  it('demande une adresse neuve et rend le catalogue', async () => {
    const asked: string[] = [];
    const fetcher = (async (url: string) => (asked.push(url), new Response('[{"id":"a"}]'))) as unknown as typeof fetch;
    expect(await fetchPublishedNews(fetcher, 42)).toEqual([{ id: 'a' }]);
    expect(asked).toEqual(['/nouveautes.json?t=42']);
  });

  it('rend undefined hors ligne, sur une erreur ou sur une page au lieu du catalogue', async () => {
    const offline = (async () => Promise.reject(new TypeError('hors ligne'))) as unknown as typeof fetch;
    const missing = (async () => new Response('', { status: 404 })) as unknown as typeof fetch;
    const page = (async () => new Response('<!doctype html>')) as unknown as typeof fetch;
    for (const fetcher of [offline, missing, page]) expect(await fetchPublishedNews(fetcher, 1)).toBeUndefined();
  });
});

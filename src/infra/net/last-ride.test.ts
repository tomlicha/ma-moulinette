import { describe, expect, it } from 'vitest';
import { createLastRideApi } from './last-ride';

const ride = { startMs: 1000, endMs: 2000, timerS: 600, name: 'n', description: 'd', fit: new Uint8Array([1, 2, 3]) };
const answering = (status: number, body: BodyInit = '{}') => {
  const calls: { url: string; init?: RequestInit }[] = [];
  const f = (async (url: RequestInfo | URL, init?: RequestInit) => {
    calls.push({ url: String(url), ...(init ? { init } : {}) });
    return new Response(body, { status });
  }) as typeof fetch;
  return { api: createLastRideApi(f), calls };
};

describe('la dernière sortie vue de la page', () => {
  it('envoie le fichier en base64 avec l’en-tête CSRF', async () => {
    const { api, calls } = answering(200, '{"saved":true}');
    expect(await api.save(ride)).toBe('done');
    expect(calls[0]!.url).toBe('/api/last-ride');
    expect(new Headers(calls[0]!.init!.headers).get('x-mamoulinette')).toBe('1');
    expect(JSON.parse(calls[0]!.init!.body as string)).toEqual({ startMs: 1000, endMs: 2000, timerS: 600, name: 'n', description: 'd', fit: 'AQID' });
  });

  it('distingue le refus définitif de l’échec à réessayer', async () => {
    for (const status of [400, 413, 422]) expect(await answering(status).api.save(ride)).toBe('refused');
    for (const status of [401, 403, 500, 503]) await expect(answering(status).api.save(ride)).rejects.toThrow(`HTTP ${status}`);
  });

  it('lit les métadonnées et le fichier', async () => {
    const meta = { startMs: 1000, endMs: 2000, timerS: 600, name: 'n', description: 'd' };
    expect(await answering(200, JSON.stringify({ ride: meta })).api.meta()).toEqual(meta);
    expect(await answering(200, '{"ride":null}').api.meta()).toBeUndefined();
    expect(await answering(200, '{}').api.meta()).toBeUndefined();
    expect(await answering(200, new Uint8Array([9, 8])).api.fit()).toEqual(new Uint8Array([9, 8]));
    expect(await answering(404).api.fit()).toBeUndefined();
    await expect(answering(500).api.meta()).rejects.toThrow('HTTP 500');
  });
});

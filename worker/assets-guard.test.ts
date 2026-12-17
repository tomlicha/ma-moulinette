import { describe, expect, it } from 'vitest';
import { ASSETS_PREFIX, serveAsset, type AssetFetcher } from './assets-guard.ts';

const SCRIPT = 'export const a = 1;';
const PAGE = '<!doctype html><title>Ma Moulinette</title>';

/** Faux site statique en « page unique » : les fichiers connus tels quels, tout le reste = index.html en 200. */
function site(files: Record<string, { type: string; body: string }>): AssetFetcher & { requests: Request[] } {
  const requests: Request[] = [];
  return {
    requests,
    async fetch(req) {
      requests.push(req);
      const file = files[new URL(req.url).pathname];
      if (file) return new Response(file.body, { headers: { 'Content-Type': file.type, 'Cache-Control': 'public, max-age=31536000, immutable', ETag: '"abc"' } });
      return new Response(PAGE, { status: 200, headers: { 'Content-Type': 'text/html', 'Cache-Control': 'public, max-age=31536000, immutable' } });
    },
  };
}

const get = (path: string, init?: RequestInit) => new Request(`https://app.test${path}`, init);

describe('serveAsset', () => {
  const assets = site({ '/assets/index-abc.js': { type: 'text/javascript', body: SCRIPT }, '/assets/bike-1.glb': { type: 'model/gltf-binary', body: 'glb' } });

  it('rend un fichier existant tel quel : contenu, type, cache d’un an, ETag', async () => {
    const res = await serveAsset(assets, get('/assets/index-abc.js'));
    expect(res.status).toBe(200);
    expect(await res.text()).toBe(SCRIPT);
    expect(res.headers.get('content-type')).toBe('text/javascript');
    expect(res.headers.get('cache-control')).toContain('immutable');
    expect(res.headers.get('etag')).toBe('"abc"');
  });

  it('un fichier absent reçoit un vrai 404, jamais gardé, et non la page index.html', async () => {
    const res = await serveAsset(assets, get('/assets/index-nouveau.js'));
    expect(res.status).toBe(404);
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(res.headers.get('content-type')).not.toContain('html');
    expect(await res.text()).not.toContain('Ma Moulinette');
  });

  it('transmet la requête telle quelle (méthode, en-têtes conditionnels)', async () => {
    const seen = site({ '/assets/index-abc.js': { type: 'text/javascript', body: SCRIPT } });
    await serveAsset(seen, get('/assets/index-abc.js', { method: 'HEAD', headers: { 'If-None-Match': '"abc"' } }));
    expect(seen.requests[0]!.method).toBe('HEAD');
    expect(seen.requests[0]!.headers.get('if-none-match')).toBe('"abc"');
  });

  it('laisse passer une réponse 304 (pas de type, pas de corps)', async () => {
    const res = await serveAsset({ fetch: async () => new Response(null, { status: 304 }) }, get('/assets/index-abc.js'));
    expect(res.status).toBe(304);
  });

  it('reconnaît « text/html; charset=utf-8 » comme du HTML', async () => {
    const res = await serveAsset({ fetch: async () => new Response(PAGE, { headers: { 'Content-Type': 'text/html; charset=utf-8' } }) }, get('/assets/x.js'));
    expect(res.status).toBe(404);
  });

  it('le préfixe est celui des fichiers du build', () => {
    expect(ASSETS_PREFIX).toBe('/assets/');
  });
});

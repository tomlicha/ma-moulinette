/**
 * Porte d'entrée du Worker : toute requête passe ici (`run_worker_first` de wrangler.app.toml) avant l'API.
 * `www` et le http des nouveaux domaines renvoient vers `https://mamoulinette.com` ; /api/* continue vers l'application (`undefined`) ; le reste est le site statique,
 * /assets/* gardé par worker/assets-guard.ts.
 */
import { ASSETS_PREFIX, serveAsset, type AssetFetcher } from './assets-guard.ts';

export const NEW_ORIGIN = 'https://mamoulinette.com';
const NEW_HOST = new URL(NEW_ORIGIN).hostname;
export const WWW_HOST = 'www.mamoulinette.com';

export function frontDoor(req: Request, assets: AssetFetcher): Response | Promise<Response> | undefined {
  const url = new URL(req.url);
  // Un .com, contrairement à l'ancien .dev, se sert aussi en http : sans https, ni Bluetooth ni service worker.
  const insecure = url.protocol === 'http:' && url.hostname === NEW_HOST;
  if (insecure || url.hostname === WWW_HOST) return Response.redirect(NEW_ORIGIN + url.pathname + url.search, 301);
  if (url.pathname.startsWith('/api/')) return undefined;
  if (url.pathname.startsWith(ASSETS_PREFIX)) return serveAsset(assets, req);
  return assets.fetch(req);
}

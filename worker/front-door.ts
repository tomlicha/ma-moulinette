/**
 * Porte d'entrée du Worker : toute requête passe ici (`run_worker_first` de wrangler.app.toml) avant l'API.
 * `www` renvoie vers le domaine nu ; /api/* continue vers l'application (`undefined`) ; le reste est le site statique,
 * /assets/* gardé par worker/assets-guard.ts.
 */
import { ASSETS_PREFIX, serveAsset, type AssetFetcher } from './assets-guard.ts';

export const NEW_ORIGIN = 'https://mamoulinette.com';
export const WWW_HOST = 'www.mamoulinette.com';

export function frontDoor(req: Request, assets: AssetFetcher): Response | Promise<Response> | undefined {
  const url = new URL(req.url);
  if (url.hostname === WWW_HOST) return Response.redirect(NEW_ORIGIN + url.pathname + url.search, 301);
  if (url.pathname.startsWith('/api/')) return undefined;
  if (url.pathname.startsWith(ASSETS_PREFIX)) return serveAsset(assets, req);
  return assets.fetch(req);
}

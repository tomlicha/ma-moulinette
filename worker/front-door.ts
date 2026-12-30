/**
 * Porte d'entrée du Worker : toute requête passe ici (`run_worker_first` de wrangler.app.toml) avant l'API.
 * `www` et le http des nouveaux domaines renvoient vers `https://mamoulinette.com` ; /api/* continue vers l'application
 * (`undefined`) ; /assets/* est gardé par worker/assets-guard.ts ; l'ancienne adresse renvoie le reste vers le nouveau
 * domaine ; ailleurs, c'est le site statique.
 */
import { DEPARTURE_WORKER } from '../tools/offline/departure.mjs';
import { ASSETS_PREFIX, serveAsset, type AssetFetcher } from './assets-guard.ts';

export const NEW_ORIGIN = 'https://mamoulinette.com';
const NEW_HOST = new URL(NEW_ORIGIN).hostname;
export const WWW_HOST = 'www.mamoulinette.com';
/** L'ancienne adresse, comparée exactement : les aperçus de branche, sur le même sous-domaine, ne bougent pas. */
export const OLD_HOST = 'ma-moulinette-ride.moulinette-ride.workers.dev';
/** 302 tant qu'on peut revenir en arrière, puis 301 (les navigateurs le gardent en mémoire). */
export const MOVE_STATUS: 301 | 302 = 302;
/** Servi sur place à l'ancienne adresse : l'application encore en cache y lit les nouveautés avant de se mettre à jour. */
const KEPT_ON_OLD = '/nouveautes.json';

export function frontDoor(req: Request, assets: AssetFetcher): Response | Promise<Response> | undefined {
  const url = new URL(req.url);
  // Un .com, contrairement à l'ancien .dev, se sert aussi en http : sans https, ni Bluetooth ni service worker.
  const insecure = url.protocol === 'http:' && url.hostname === NEW_HOST;
  if (insecure || url.hostname === WWW_HOST) return Response.redirect(NEW_ORIGIN + url.pathname + url.search, 301);
  if (url.pathname.startsWith('/api/')) return undefined;
  if (url.pathname.startsWith(ASSETS_PREFIX)) return serveAsset(assets, req);
  if (url.hostname === OLD_HOST && url.pathname !== KEPT_ON_OLD) return leave(url);
  return assets.fetch(req);
}

/** Ancienne adresse : le script de départ à la place du service worker, tout le reste au même endroit du nouveau domaine. */
function leave(url: URL): Response {
  if (url.pathname === '/sw.js') {
    return new Response(DEPARTURE_WORKER, { headers: { 'Content-Type': 'text/javascript; charset=utf-8', 'Cache-Control': 'no-cache' } });
  }
  return Response.redirect(NEW_ORIGIN + url.pathname + url.search, MOVE_STATUS);
}

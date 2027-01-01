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
/** Permanente depuis le 1er janvier 2027 : les navigateurs la gardent en mémoire. Le transfert de session reste en 302. */
export const MOVE_STATUS = 301;
/** Servi sur place à l'ancienne adresse : l'application encore en cache y lit les nouveautés avant de se mettre à jour. */
const KEPT_ON_OLD = '/nouveautes.json';
/** Preuve que l'ancienne adresse est à nous, pour Google Search Console (« Changement d'adresse ») : à garder. */
const GOOGLE_PROOF = 'google8446eaf7b91802e9.html';

/** Le transfert de session d'un cycliste connecté (src/server/accounts.ts, `moveSession`) ; `undefined` : rien à emporter. */
export type CarrySession = (req: Request) => Promise<Response | undefined>;

export function frontDoor(req: Request, assets: AssetFetcher, carry?: CarrySession): Response | Promise<Response> | undefined {
  const url = new URL(req.url);
  // Un .com, contrairement à l'ancien .dev, se sert aussi en http : sans https, ni Bluetooth ni service worker.
  const insecure = url.protocol === 'http:' && url.hostname === NEW_HOST;
  if (insecure || url.hostname === WWW_HOST) return Response.redirect(NEW_ORIGIN + url.pathname + url.search, 301);
  if (url.pathname.startsWith('/api/')) return undefined;
  if (url.pathname.startsWith(ASSETS_PREFIX)) return serveAsset(assets, req);
  if (url.hostname === OLD_HOST && url.pathname !== KEPT_ON_OLD) return leave(req, url, carry);
  return assets.fetch(req);
}

/** Une page que le cycliste ouvre : ni un fichier, ni un cadre, ni un envoi. */
function isPageVisit(req: Request): boolean {
  if (req.method !== 'GET') return false;
  const dest = req.headers.get('sec-fetch-dest');
  return dest ? dest === 'document' : !!req.headers.get('accept')?.includes('text/html');
}

/**
 * Ancienne adresse : le script de départ à la place du service worker, tout le reste au même endroit du nouveau domaine,
 * session comprise pour une page ouverte par un cycliste connecté.
 */
function leave(req: Request, url: URL, carry: CarrySession | undefined): Response | Promise<Response> {
  if (url.pathname === `/${GOOGLE_PROOF}`) {
    return new Response(`google-site-verification: ${GOOGLE_PROOF}`, { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
  }
  if (url.pathname === '/sw.js') {
    return new Response(DEPARTURE_WORKER, { headers: { 'Content-Type': 'text/javascript; charset=utf-8', 'Cache-Control': 'no-cache' } });
  }
  const plain = () => Response.redirect(NEW_ORIGIN + url.pathname + url.search, MOVE_STATUS);
  if (!carry || !isPageVisit(req)) return plain();
  // Un préchargement jeté emporterait la session pour rien : refusé, le vrai lancement redemandera.
  if (req.headers.get('sec-purpose')?.includes('prefetch')) return new Response(null, { status: 503, headers: { 'Cache-Control': 'no-store' } });
  // Une panne : toujours 302 et jamais gardée, même quand le déménagement sera permanent (301).
  const later = () => new Response(null, { status: 302, headers: { Location: NEW_ORIGIN + url.pathname + url.search, 'Cache-Control': 'no-store' } });
  return carry(req).then((res) => res ?? plain(), later);
}

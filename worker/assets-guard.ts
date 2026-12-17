/**
 * Fichiers de /assets/ (scripts, styles, polices, modèles 3D : tous à empreinte dans leur nom).
 *
 * Le site est configuré en « page unique » (`not_found_handling` de wrangler.app.toml) : une adresse inconnue reçoit
 * index.html avec un statut 200. Sous /assets/, cette réponse porte l'en-tête « immutable » d'un an (public/_headers) :
 * un fichier absent le temps qu'un déploiement se propage, et le navigateur garde la page HTML sous le nom du script, qui
 * ne démarre plus (« Expected a JavaScript-or-Wasm module script… text/html »), même quand le vrai fichier arrive.
 *
 * Ici, /assets/ passe donc d'abord par le Worker (`run_worker_first`) : un fichier existant est rendu tel quel (en-têtes,
 * ETag et réponses 304 compris), un fichier absent reçoit un vrai 404 que personne ne garde.
 */
export const ASSETS_PREFIX = '/assets/';

/** La liaison `ASSETS` de Cloudflare : le site statique, avec sa règle « page unique ». */
export interface AssetFetcher {
  fetch(req: Request): Promise<Response>;
}

export async function serveAsset(assets: AssetFetcher, req: Request): Promise<Response> {
  const res = await assets.fetch(req);
  // Rien de ce qui est sous /assets/ n'est une page : du HTML ici, c'est index.html rendu à la place d'un fichier absent.
  if ((res.headers.get('content-type') ?? '').includes('text/html')) {
    return new Response('fichier introuvable', { status: 404, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' } });
  }
  return res;
}

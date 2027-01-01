/* Service worker de Ma Moulinette : lancement instantané et hors ligne (garage, réseau faible).
 *
 * Gabarit : le build (tools/offline/service-worker.ts) le publie en dist/sw.js, précédé de deux constantes :
 *   VERSION   empreinte de la version (noms des fichiers, contenu de index.html et des fichiers de public/)
 *   PRECACHE  adresses de tous les fichiers de la version : page, JS, CSS, polices, modèles 3D, icônes
 *
 * - Installation : tout est téléchargé d'un coup dans un cache propre à la version. Un seul échec (réponse en erreur, ou
 *   page index.html reçue à la place d'un script : voir sound()) et l'installation échoue : l'ancienne version reste
 *   en place, entière.
 * - Activation : seulement quand plus aucun onglet n'utilise l'ancienne version (pas de skipWaiting). Une page
 *   ouverte garde donc tous ses fichiers, même ceux qu'elle charge plus tard (vue 3D, export). Les caches des
 *   versions précédentes sont alors supprimés ; le portrait du coureur (autre cache) n'est pas touché.
 * - Requêtes : la page vient du cache (index.html de la version), les fichiers aussi ; /api/* (comptes, Strava, salle
 *   temps réel, journaux), les pages légales, les autres sites et tout ce qui n'est pas GET passent directement au réseau.
 * - Réparation : si la page de la version en service référence des fichiers absents de son cache (ou rangés sous le
 *   nom d'un script alors que c'est du HTML), la nouvelle version prend le relais tout de suite (skipWaiting) et recharge les onglets ouverts.
 * - Mise à jour : le navigateur revérifie sw.js à chaque lancement (servi sans cache) ; une nouvelle version
 *   s'installe en arrière-plan. Elle prend le relais quand le dernier onglet se ferme, ou tout de suite quand la page le
 *   demande (message 'skip-waiting', bouton « Mettre à jour » de l'accueil : src/app/app-updater.ts). Un simple F5 n'y
 *   suffit pas : la page rechargée reste servie par l'ancienne version, qui garde la main.
 */
/* global VERSION, PRECACHE */
const PREFIX = 'ma-moulinette-app-';
const CACHE = PREFIX + VERSION;
const SHELL = '/';
/** Pages à part, hors de l'application (public/) : elles viennent du réseau, jamais remplacées par index.html. */
const OWN_PAGES = /^\/(confidentialite|conditions|application-home-trainer-gratuite|home-trainer-ipad-iphone|home-trainers-compatibles|seances-zwo-erg-mrc)(\.html)?\/?$/;

/**
 * Une réponse est bonne si elle est en 200 et si c'est bien le fichier demandé. Le serveur répond index.html en 200 à
 * toute adresse inconnue (page unique) : un script ou une feuille de style absents du serveur, le temps qu'un déploiement
 * se propage, reviendraient donc en « text/html ». Seules la page « / » et les pages .html de public/ sont du HTML.
 */
function sound(url, response) {
  if (!response || !response.ok) return false;
  const html = (response.headers.get('content-type') || '').includes('text/html');
  return !html || url === SHELL || url.endsWith('.html');
}

/** La page d'un cache ne référence que des fichiers de ce même cache, et ce sont de vrais fichiers (sinon elle ne démarrerait jamais). */
async function shellIntact(cache) {
  const shell = await cache.match(SHELL);
  if (!shell) return false;
  const refs = (await shell.text()).match(/\/assets\/[^"'()\s<>]+/g) || [];
  const hits = await Promise.all(refs.map((ref) => cache.match(ref)));
  return hits.every((hit, i) => sound(refs[i], hit));
}

// Une version installée au moment d'un déploiement peut avoir reçu une ancienne page du cache HTTP ou du bord de
// Cloudflare : sa page demande alors des fichiers qui n'existent plus, et l'application ne démarre à aucun rechargement.
let repairing = false;

/**
 * La version en service est-elle cassée ? Elle ne doit alors pas attendre qu'on ferme tous les onglets. Le worker ne sait pas
 * quel cache elle utilise : un seul cache sain suffit à ne rien forcer. Une installation coupée (application fermée pendant
 * le téléchargement) laisse un cache à moitié rempli, qui rechargeait sinon une page saine en pleine utilisation.
 */
async function installedBroken() {
  if (!self.registration.active) return false;
  const others = (await caches.keys()).filter((key) => key.startsWith(PREFIX) && key !== CACHE);
  for (const key of others) {
    if (await shellIntact(await caches.open(key))) return false;
  }
  return others.length > 0;
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      // « reload » : jamais la copie du cache HTTP, toujours le serveur. Comme addAll : un seul échec, et rien n'est installé.
      try {
        await Promise.all(
          PRECACHE.map(async (url) => {
            const response = await fetch(new Request(url, { cache: 'reload' }));
            if (!sound(url, response)) throw new Error('fichier absent ou invalide : ' + url);
            await cache.put(url, response);
          }),
        );
      } catch (error) {
        await caches.delete(CACHE);
        throw error;
      }
      if (!(await shellIntact(cache))) {
        await caches.delete(CACHE);
        throw new Error('page et fichiers de versions différentes');
      }
      repairing = await installedBroken();
      if (repairing) self.skipWaiting();
    })(),
  );
});

self.addEventListener('message', (event) => {
  if (event.data === 'skip-waiting') self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith(PREFIX) && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
      // Réparation : les pages ouvertes sont cassées, on les recharge sur la bonne version.
      .then(() => (repairing ? self.clients.matchAll({ type: 'window' }).then((all) => all.forEach((c) => c.navigate(c.url).catch(() => {}))) : undefined)),
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || url.pathname.startsWith('/api/') || OWN_PAGES.test(url.pathname)) return;
  if (request.mode === 'navigate') {
    // Une seule page : quelle que soit l'adresse (ancre, ?renderer=…), c'est index.html de cette version.
    event.respondWith(caches.open(CACHE).then((c) => c.match(SHELL)).then((hit) => hit || fetch(request)));
    return;
  }
  event.respondWith(caches.open(CACHE).then((c) => c.match(request)).then((hit) => hit || fetch(request)));
});

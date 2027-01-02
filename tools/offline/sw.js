/* Service worker de Ma Moulinette : lancement instantané et hors ligne (garage, réseau faible).
 *
 * Gabarit : le build (tools/offline/service-worker.ts) le publie en dist/sw.js, précédé de trois constantes :
 *   VERSION    empreinte de la version (noms des fichiers, contenu de index.html et des fichiers de public/)
 *   PRECACHE   adresses de tous les fichiers de la version : page, JS, CSS, polices, modèles 3D, icônes
 *   LANGUAGES  par langue publiée, les adresses qui lui sont propres : sa page, son dictionnaire, son manifeste
 *
 * - Installation : tout est téléchargé d'un coup dans un cache propre à la version. Un seul échec (réponse en erreur, ou
 *   page index.html reçue à la place d'un script : voir sound()) et l'installation échoue : l'ancienne version reste
 *   en place, entière.
 * - Activation : seulement quand plus aucun onglet n'utilise l'ancienne version (pas de skipWaiting). Une page
 *   ouverte garde donc tous ses fichiers, même ceux qu'elle charge plus tard (vue 3D, export). Les caches des
 *   versions précédentes sont alors supprimés ; le portrait du coureur (autre cache) n'est pas touché.
 * - Langues : `/` est en français, `/en/`, `/de/`, `/es/` dans leur langue. Seules les langues dont on se sert sont
 *   gardées (onglet ouvert, version précédente, ou première visite), pour que le français ne télécharge rien de plus.
 * - Requêtes : la page vient du cache (index.html de la version), les fichiers aussi ; /api/* (comptes, Strava, salle
 *   temps réel, journaux), les pages légales, les autres sites et tout ce qui n'est pas GET passent directement au réseau.
 * - Réparation : si la page de la version en service référence des fichiers absents de son cache (ou rangés sous le
 *   nom d'un script alors que c'est du HTML), la nouvelle version prend le relais tout de suite (skipWaiting) et recharge les onglets ouverts.
 * - Mise à jour : le navigateur revérifie sw.js à chaque lancement (servi sans cache) ; une nouvelle version
 *   s'installe en arrière-plan. Elle prend le relais quand le dernier onglet se ferme, ou tout de suite quand la page le
 *   demande (message 'skip-waiting', bouton « Mettre à jour » de l'accueil : src/app/app-updater.ts). Un simple F5 n'y
 *   suffit pas : la page rechargée reste servie par l'ancienne version, qui garde la main.
 */
/* global VERSION, PRECACHE, LANGUAGES */
const PREFIX = 'ma-moulinette-app-';
const CACHE = PREFIX + VERSION;
const SHELL = '/';
const LANG_PAGE = /^\/(en|de|es)\/?$/;
/** Pages à part, hors de l'application (public/) : elles viennent du réseau, jamais remplacées par index.html. */
const OWN_PAGES = /^\/((confidentialite|conditions|application-home-trainer-gratuite|home-trainer-ipad-iphone|home-trainers-compatibles|seances-zwo-erg-mrc)(\.html)?\/?|(en|de|es)\/.+)$/;

/**
 * Une réponse est bonne si elle est en 200 et si c'est bien le fichier demandé. Le serveur répond index.html en 200 à
 * toute adresse inconnue (page unique) : un script ou une feuille de style absents du serveur, le temps qu'un déploiement
 * se propage, reviendraient donc en « text/html ». Seules la page « / » et les pages .html de public/ sont du HTML.
 */
function sound(url, response) {
  if (!response || !response.ok) return false;
  const html = (response.headers.get('content-type') || '').includes('text/html');
  return !html || url === SHELL || LANG_PAGE.test(url) || url.endsWith('.html');
}

/** La page d'un cache ne référence que des fichiers de ce même cache, et ce sont de vrais fichiers (sinon elle ne démarrerait jamais). */
async function shellIntact(cache, page = SHELL) {
  const shell = await cache.match(page);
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

/** Télécharge ces fichiers dans le cache. « reload » : jamais la copie du cache HTTP, toujours le serveur. */
function keep(cache, urls) {
  return Promise.all(
    urls.map(async (url) => {
      const response = await fetch(new Request(url, { cache: 'reload' }));
      if (!sound(url, response)) throw new Error('fichier absent ou invalide : ' + url);
      await cache.put(url, response);
    }),
  );
}

/** Les langues à garder hors ligne : celles des onglets ouverts et des versions précédentes. */
async function usedLanguages() {
  const tabs = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
  const used = new Set(tabs.map((tab) => (LANG_PAGE.exec(new URL(tab.url).pathname) || [])[1]));
  for (const key of (await caches.keys()).filter((k) => k.startsWith(PREFIX))) {
    const cache = await caches.open(key);
    for (const lang of Object.keys(LANGUAGES)) if (await cache.match(`/${lang}/`)) used.add(lang);
  }
  return Object.keys(LANGUAGES).filter((lang) => used.has(lang));
}

/** Première visite d'une langue : elle reste ensuite disponible hors ligne. Une page d'une autre version n'est pas gardée. */
async function keepLanguage(cache, lang) {
  try {
    await keep(cache, LANGUAGES[lang] || []);
    if (await shellIntact(cache, `/${lang}/`)) return;
  } catch {
    // Réseau coupé en route : on réessaiera à la prochaine visite.
  }
  await Promise.all((LANGUAGES[lang] || []).map((url) => cache.delete(url)));
}

async function languagePage(event, request, lang) {
  const cache = await caches.open(CACHE);
  const hit = await cache.match(`/${lang}/`);
  if (hit) return hit;
  try {
    const response = await fetch(request);
    if (response.ok) event.waitUntil(keepLanguage(cache, lang));
    return response;
  } catch (error) {
    // Hors ligne dans une langue jamais gardée : l'application en français plutôt que rien.
    const shell = await cache.match(SHELL);
    if (shell) return shell;
    throw error;
  }
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const languages = await usedLanguages();
      const cache = await caches.open(CACHE);
      // Comme addAll : un seul échec, et rien n'est installé.
      try {
        await keep(cache, PRECACHE.concat(...languages.map((lang) => LANGUAGES[lang])));
      } catch (error) {
        await caches.delete(CACHE);
        throw error;
      }
      const pages = [SHELL, ...languages.map((lang) => `/${lang}/`)];
      if (!(await Promise.all(pages.map((page) => shellIntact(cache, page)))).every(Boolean)) {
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
    const lang = (LANG_PAGE.exec(url.pathname) || [])[1];
    if (lang) return event.respondWith(languagePage(event, request, lang));
    // Une seule page : quelle que soit l'adresse (ancre, ?renderer=…), c'est index.html de cette version.
    event.respondWith(caches.open(CACHE).then((c) => c.match(SHELL)).then((hit) => hit || fetch(request)));
    return;
  }
  event.respondWith(caches.open(CACHE).then((c) => c.match(request)).then((hit) => hit || fetch(request)));
});

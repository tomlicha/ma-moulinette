/**
 * Script de départ : ce que `/sw.js` rend sur l'ancienne adresse (worker/front-door.ts). Il remplace le service worker de
 * l'application (tools/offline/sw.js) chez qui l'avait : une fois aux commandes, il vide les caches de l'application et se
 * désinscrit, et la visite suivante va au réseau, donc à la redirection.
 * Il n'intercepte aucune requête et ne prend pas la main de lui-même : il attend la fermeture des onglets, ou le message
 * 'skip-waiting' du bouton « Mettre à jour ». Aucune sortie en cours n'est rechargée.
 */
export const DEPARTURE_WORKER = `
self.addEventListener('message', (event) => {
  if (event.data === 'skip-waiting') self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('ma-moulinette-app-')).map((k) => caches.delete(k))))
      .then(() => self.registration.unregister()),
  );
});
`;

/** Le service worker, vu de l'application : ce qu'il faut savoir et pouvoir lui demander pour changer de version. */
export interface UpdatePort {
  /** Appelle `fn` quand une version installée attend son tour : déjà là au lancement, ou arrivée ensuite. */
  onWaiting(fn: () => void): void;
  /** Appelle `fn` quand un autre service worker prend la main sur la page. */
  onTakeover(fn: () => void): void;
  /** Cherche une nouvelle version sur le serveur (échoue sans réseau). */
  check(): Promise<void>;
  /**
   * Relit l'inscription et appelle la fonction de `onWaiting` si une version attend. WebKit installe parfois une version sans
   * que l'objet de l'inscription, obtenu pendant le lancement, reçoive `updatefound` : aucun évènement ne la signalera.
   */
  look(): Promise<void>;
  /** Demande à la version qui attend de s'activer tout de suite. */
  activate(): void;
  /** Désinscrit le service worker et vide les caches de l'application : le prochain chargement vient du réseau. */
  purge(): Promise<void>;
}

/** Préfixe des caches de l'application dans sw.js (tools/offline/sw.js) ; le cache du portrait du coureur n'en fait pas partie. */
const APP_CACHE_PREFIX = 'ma-moulinette-app-';

/** Le service worker du navigateur, au service de `AppUpdater`. */
export function browserUpdatePort(container: ServiceWorkerContainer, registration: ServiceWorkerRegistration, cacheStorage: CacheStorage): UpdatePort {
  let announce: () => void = () => {};
  /** La version vue en relisant, pour le cas où l'objet en main ne la porte pas. */
  let seen: ServiceWorker | null = null;
  return {
    onWaiting(fn) {
      announce = fn;
      if (registration.waiting && container.controller) fn();
      const followed = new WeakSet<ServiceWorker>();
      const follow = () => {
        const next = registration.installing;
        if (!next || followed.has(next)) return;
        followed.add(next);
        // Sans contrôleur à ce moment, c'est la première installation : rien à remplacer. On le lit ici et non à `installed` :
        // WebKit donne déjà un contrôleur à la page quand il annonce `installed` de la toute première version.
        const replacing = !!container.controller;
        next.addEventListener('statechange', () => {
          if (next.state === 'installed' && replacing) fn();
        });
      };
      registration.addEventListener('updatefound', follow);
      // Le navigateur a pu commencer le téléchargement avant qu'on écoute : `updatefound` ne reviendra pas pour lui.
      follow();
    },
    onTakeover(fn) {
      container.addEventListener('controllerchange', fn);
    },
    async check() {
      await registration.update();
    },
    async look() {
      const current = (await container.getRegistration()) ?? registration;
      // Une version active en plus de celle qui attend : la toute première installation n'est pas une mise à jour.
      if (!current.waiting || !current.active || !container.controller) return;
      seen = current.waiting;
      announce();
    },
    activate() {
      (registration.waiting ?? seen)?.postMessage('skip-waiting');
    },
    async purge() {
      await registration.unregister();
      const names = await cacheStorage.keys();
      await Promise.all(names.filter((n) => n.startsWith(APP_CACHE_PREFIX)).map((n) => cacheStorage.delete(n)));
    },
  };
}

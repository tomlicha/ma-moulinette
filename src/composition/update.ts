import { AppUpdater } from '../app/app-updater';
import { browserUpdatePort } from '../infra/offline/service-worker-port';
import { byId as $ } from '../ui/shared/dom';
import { setupUpdateChip } from '../ui/shared/update-chip';
import type { Wiring } from './wiring';

/** Entre deux recherches de nouvelle version d'une application laissée ouverte (l'onglet qui revient les déclenche aussi). */
const CHECK_EVERY_MS = 60 * 60_000;

/**
 * Le changement de version : la pastille « Mettre à jour » de l'accueil et la recherche de nouvelles versions (au lancement,
 * au retour sur l'onglet, une fois par heure). Sans service worker (développement, navigateur sans), rien n'est branché.
 */
export function composeUpdate(w: Wiring): void {
  void w.swRegistration.then((registration) => {
    if (!registration) return;
    const updater = new AppUpdater({
      port: browserUpdatePort(navigator.serviceWorker, registration, caches),
      reload: () => location.reload(),
      now: Date.now,
      later: (fn, ms) => void setTimeout(fn, ms),
    });
    const chip = setupUpdateChip($<HTMLButtonElement>('home-update-chip'), () => updater.apply());
    updater.on('change', chip.set);
    updater.start();
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') void updater.check();
    });
    setInterval(() => void updater.check(), CHECK_EVERY_MS);
  });
}

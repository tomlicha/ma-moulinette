import { AppUpdater } from '../app/app-updater';
import { UpdateInvite } from '../app/update-invite';
import { browserUpdatePort } from '../infra/offline/service-worker-port';
import { byId as $ } from '../ui/shared/dom';
import { setupUpdateChip } from '../ui/shared/update-chip';
import type { Wiring } from './wiring';

/** Entre deux recherches de nouvelle version d'une application laissée ouverte (l'onglet qui revient les déclenche aussi). */
const CHECK_EVERY_MS = 60 * 60_000;

/**
 * Le changement de version : la recherche de nouvelles versions (au lancement, au retour sur l'onglet, une fois par heure),
 * l'invitation en grand quand l'une attend et la pastille « Mettre à jour » de l'accueil. Sans service worker (développement,
 * navigateur sans), rien n'est branché.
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
    updater.on('change', (state) => {
      if (state === 'ready') void invite(w, updater);
    });
    updater.start();
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') void updater.check();
    });
    setInterval(() => void updater.check(), CHECK_EVERY_MS);
  });
}

/** L'invitation, chargée à la demande (budget du lancement) : seulement quand une version attend, donc une seule fois. */
async function invite(w: Wiring, updater: AppUpdater): Promise<void> {
  const { setupUpdateInviteView } = await import('../ui/shared/update-invite-view');
  const dialog = $<HTMLDialogElement>('update-invite');
  const view = setupUpdateInviteView(dialog, { onApply: () => updater.apply(), onLater: () => prompt.postpone() });
  const prompt = new UpdateInvite({
    state: () => updater.state,
    canInterrupt: () =>
      w.router.current() === 'accueil' &&
      !w.rideSession.active &&
      !w.runActive() &&
      !document.querySelector('dialog[open], #rotate-hint:not([hidden]), #install-hint:not([hidden])'),
    view,
  });
  updater.on('change', () => prompt.refresh());
  addEventListener('hashchange', () => (w.router.current() === 'accueil' ? prompt.refresh() : prompt.leave()));
  w.rideSession.on('stopped', () => prompt.refresh());
  // `close` ne remonte pas : écouté à la capture. La fenêtre qui vient de se fermer a pu en ouvrir une autre, d'où l'attente.
  document.addEventListener('close', (e) => void (e.target !== dialog && setTimeout(() => prompt.refresh())), true);
  prompt.refresh();
}

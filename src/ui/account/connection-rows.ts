/**
 * Les lignes des services reliés dans le menu du compte : « Connecter X » ou « X connecté ». Chargé après le lancement,
 * à la première pastille d'un cycliste connecté (composition/account.ts, budget du lancement).
 */
import { tr } from '../../shared/i18n/tr';
import { IntegrationStatuses, type IntegrationId, type IntegrationStatusMap } from '../../app/integration-statuses';
import { finalSurgeStatus } from '../../infra/net/final-surge';
import { garminStatus } from '../../infra/net/garmin';
import { intervalsStatus } from '../../infra/net/intervals-status';
import { nolioStatus } from '../../infra/net/nolio-status';
import { trainingPeaksStatus } from '../../infra/net/trainingpeaks';
import type { KeyValueStore } from '../../shared/util/key-value-store';
import { onConnectionChange } from './integration-events';

const NAMES: Record<IntegrationId, string> = {
  'final-surge': 'Final Surge',
  trainingpeaks: 'TrainingPeaks',
  garmin: 'Garmin Connect',
  intervals: 'intervals.icu',
  nolio: 'Nolio',
};
const IDS = Object.keys(NAMES) as IntegrationId[];

/** `configured: false` : le serveur n'a pas les clés du service, sa ligne n'a pas lieu d'être dans le menu. */
function showConnection(root: ParentNode, id: IntegrationId, connected: boolean, configured = true): void {
  const action = root.querySelector<HTMLButtonElement>(`[data-act="${id}"]`);
  const label = action?.querySelector<HTMLElement>(`[data-${id}-label]`);
  if (!action || !label || !action.isConnected) return;
  const name = NAMES[id];
  action.hidden = !configured && !connected;
  action.toggleAttribute('data-unconfigured', action.hidden); // l'ordinateur du garage montre une ligne en attente, pas celle-ci
  label.textContent = connected ? tr('{name} connecté', { name }) : tr('Connecter {name}', { name });
  action.classList.toggle('is-connected', connected);
  action.setAttribute('aria-label', connected ? tr('Gérer {name}, compte connecté', { name }) : tr('Connecter {name}', { name }));
}

/**
 * Toutes les lignes d'un coup. Tant qu'un état inconnu est attendu, la ligne garde le nom seul ; resté sans réponse, elle
 * dit « Connecter X » (la fenêtre du service dira ce qui ne va pas).
 */
function showConnections(root: ParentNode, statuses: IntegrationStatusMap, waiting: boolean): void {
  for (const id of IDS) {
    const status = statuses[id];
    if (status) showConnection(root, id, status.connected, status.configured);
    else if (!waiting) {
      const label = root.querySelector<HTMLElement>(`[data-${id}-label]`);
      if (label) label.textContent = tr('Connecter {n}', { n: NAMES[id] });
    }
  }
}

function setupConnectionRows(store: KeyValueStore, roots: ParentNode[]) {
  /** Le compte dont les menus sont affichés, d'après le dernier remplissage. */
  let shown: string | undefined;
  const statuses = new IntegrationStatuses(
    { 'final-surge': finalSurgeStatus, trainingpeaks: trainingPeaksStatus, garmin: garminStatus, intervals: intervalsStatus, nolio: nolioStatus },
    store,
  );
  // Une fenêtre d'intégration vient de connecter ou de déconnecter un compte : la ligne du menu suit, dans chaque menu.
  for (const id of IDS) {
    onConnectionChange(id, (connected) => {
      if (shown) statuses.set(shown, id, connected);
      for (const root of roots) showConnection(root, id, connected);
    });
  }
  /** Le dernier état connu tout de suite, puis toutes les réponses ensemble. */
  return (menu: ParentNode, userId: string): Promise<void> => {
    shown = userId;
    showConnections(menu, statuses.known(userId), true);
    return statuses.refresh(userId).then((fresh) => showConnections(menu, fresh, false));
  };
}

let fill: ReturnType<typeof setupConnectionRows> | undefined;

/** Remplit le menu qu'on vient de construire ; le premier appel met aussi les menus (`roots`) sous surveillance. */
export function fillConnections(store: KeyValueStore, roots: ParentNode[], menu: ParentNode, userId: string): Promise<void> {
  return (fill ??= setupConnectionRows(store, roots))(menu, userId);
}

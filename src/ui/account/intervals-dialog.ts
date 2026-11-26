import { disconnectIntervals, intervalsLoginUrl, intervalsStatus } from '../../infra/net/intervals';
import { announceConnection } from './integration-events';
import type { ProviderSyncResult } from '../../app/provider-sync';

function summary(result: ProviderSyncResult): string {
  return `intervals.icu : ${result.created} créée(s), ${result.updated} mise(s) à jour, ${result.unchanged} inchangée(s), ${result.skipped} ignorée(s).`;
}

/**
 * Fenêtre intervals.icu du menu du compte : relier le compte (autorisation chez intervals.icu, dans une fenêtre qui prévient
 * celle-ci en se fermant : `intervals-connected`), puis séances importées, envoi des séances de l'éditeur et des sorties.
 * Mêmes styles que Final Surge (`final-surge-card`, `fs-*`).
 * Chargée à la première ouverture seulement : elle ne pèse pas sur le lancement.
 */
export function setupIntervalsDialog(options: {
  syncWorkouts: () => Promise<ProviderSyncResult>;
  onImported: () => void;
  log: (message: string) => void;
  ergMode: () => boolean;
  setErgMode: (enabled: boolean) => void;
}): void {
  const dialog = document.createElement('dialog');
  dialog.className = 'rider-dialog name-dialog';
  dialog.setAttribute('aria-labelledby', 'intervals-title');
  dialog.innerHTML = `
    <form class="rider-card name-card final-surge-card intervals-card" method="dialog">
      <div class="fs-dialog-brand"><span class="icu-logo icu-dialog-logo" aria-hidden="true"></span><span><span class="home-kicker">Séances et sorties</span><h2 id="intervals-title">intervals.icu</h2></span></div>
      <p class="note">Tes séances vélo des 14 prochains jours arrivent dans Ma Moulinette, sans doublons. Tu peux aussi envoyer une séance de l’éditeur à ton calendrier, et déposer une sortie terminée sur ton compte.</p>
      <div class="fs-credentials">
        <button type="button" class="fs-connect-button" data-act="connect"><span>Connecter intervals.icu</span></button>
        <p class="note">Tu autorises Ma Moulinette sur le site d’intervals.icu : ton mot de passe ne passe jamais par ici. Laisse le calendrier et les activités cochés.</p>
      </div>
      <div class="fs-connected" hidden>
        <p class="note">Compte intervals.icu connecté.</p>
        <label class="name-field fs-erg-choice"><span><input type="checkbox" name="ergMode" checked> Mode ERG : utiliser le milieu de chaque plage de puissance</span></label>
        <p class="note">Désactive cette option pour conserver les plages complètes (minimum–maximum) comme cibles.</p>
        <button type="button" data-act="sync">Synchroniser maintenant</button>
        <button type="button" class="secondary" data-act="disconnect">Déconnecter intervals.icu</button>
      </div>
      <p class="note fs-status" role="status" aria-live="polite"></p>
      <ul class="fs-errors" hidden></ul>
      <div class="row"><button type="button" class="secondary" data-act="close">Fermer</button></div>
    </form>`;
  document.body.append(dialog);
  const form = dialog.querySelector('form')!;
  const credentials = dialog.querySelector<HTMLElement>('.fs-credentials')!;
  const connected = dialog.querySelector<HTMLElement>('.fs-connected')!;
  const status = dialog.querySelector<HTMLElement>('.fs-status')!;
  const errors = dialog.querySelector<HTMLUListElement>('.fs-errors')!;
  const ergMode = form.elements.namedItem('ergMode') as HTMLInputElement;
  ergMode.checked = options.ergMode();
  ergMode.addEventListener('change', () => options.setErgMode(ergMode.checked));

  const showStatus = (message: string) => { status.textContent = message; };
  const setConnected = (value: boolean) => { credentials.hidden = value; connected.hidden = !value; };
  async function refresh() {
    try {
      const state = await intervalsStatus();
      if (!state.configured) { setConnected(false); showStatus('intervals.icu n’est pas encore activé sur ce serveur.'); return; }
      setConnected(state.connected);
      announceConnection('intervals', state.connected);
    } catch { setConnected(false); showStatus('Service intervals.icu indisponible.'); }
  }
  /** Ouvre l'autorisation chez intervals.icu dans une fenêtre, à ouvrir dans le geste du toucher (sinon le navigateur la bloque). */
  function login() {
    const popup = window.open(intervalsLoginUrl(), 'intervals-login', 'popup,width=520,height=720');
    if (!popup) { window.location.assign(intervalsLoginUrl()); return; }
    showStatus('Termine la connexion dans la fenêtre intervals.icu.');
    const timer = window.setInterval(() => {
      if (!popup.closed) return;
      window.clearInterval(timer);
      // Fermée sans rien dire (abandon, ou message perdu) : l'état du serveur fait foi.
      void refresh().then(() => { if (status.textContent?.startsWith('Termine')) showStatus(''); });
    }, 600);
  }
  window.addEventListener('message', (event) => {
    if (event.origin !== window.location.origin) return;
    if (event.data === 'intervals-failed') showStatus('La connexion à intervals.icu n’a pas abouti.');
    if (event.data !== 'intervals-connected') return;
    setConnected(true);
    announceConnection('intervals', true);
    options.log('intervals.icu : compte connecté');
    void synchronize().catch((error) => showStatus(error instanceof Error ? error.message : 'Synchronisation intervals.icu impossible.'));
  });
  async function synchronize() {
    showStatus('Synchronisation des séances intervals.icu…');
    const result = await options.syncWorkouts();
    options.onImported();
    errors.replaceChildren(...result.errors.map((message) => {
      const li = document.createElement('li');
      li.textContent = message;
      return li;
    }));
    errors.hidden = !result.errors.length;
    showStatus(summary(result));
    options.log(summary(result));
  }

  dialog.addEventListener('click', async (event) => {
    const button = (event.target as HTMLElement).closest<HTMLButtonElement>('button');
    const action = button?.dataset.act;
    if (!button || !action) return;
    if (action === 'close') { dialog.close(); return; }
    errors.hidden = true;
    errors.replaceChildren();
    if (action === 'connect') { login(); return; }
    button.disabled = true;
    try {
      if (action === 'disconnect') {
        const result = await disconnectIntervals();
        announceConnection('intervals', false);
        await refresh();
        showStatus(result.notified ? 'Compte intervals.icu déconnecté.' : 'Compte intervals.icu déconnecté ici ; retire aussi l’accès dans les réglages d’intervals.icu.');
      } else if (action === 'sync') {
        await synchronize();
      }
    } catch (error) {
      showStatus(error instanceof Error ? error.message : 'Opération intervals.icu impossible.');
    } finally {
      button.disabled = false;
    }
  });
  window.addEventListener('mm:intervals-open', () => {
    showStatus('');
    errors.hidden = true;
    void refresh();
    if (!dialog.open) dialog.showModal();
  });
}

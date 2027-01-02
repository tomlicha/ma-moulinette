import { tr } from '../../shared/i18n/tr';
import { connectTrainingPeaks, disconnectTrainingPeaks, trainingPeaksStatus } from '../../infra/net/trainingpeaks';
import { announceConnection } from './integration-events';
import type { ProviderSyncResult } from '../../app/provider-sync';

function summary(result: ProviderSyncResult): string {
  return tr('TrainingPeaks : {created} créée(s), {updated} mise(s) à jour, {unchanged} inchangée(s), {skipped} ignorée(s).', { created: result.created, updated: result.updated, unchanged: result.unchanged, skipped: result.skipped });
}

/** Même fenêtre que celle de Final Surge (final-surge-dialog.ts) : les styles `final-surge-card` et `fs-*` sont partagés. */
export function setupTrainingPeaksDialog(options: {
  syncWorkouts: () => Promise<ProviderSyncResult>;
  onImported: () => void;
  log: (message: string) => void;
  ergMode: () => boolean;
  setErgMode: (enabled: boolean) => void;
}): void {
  const dialog = document.createElement('dialog');
  dialog.className = 'rider-dialog name-dialog';
  dialog.setAttribute('aria-labelledby', 'trainingpeaks-title');
  dialog.innerHTML = `
    <form class="rider-card name-card final-surge-card trainingpeaks-card">
      <div class="fs-dialog-brand"><span class="tp-logo tp-dialog-logo" aria-hidden="true"></span><span><span class="home-kicker">${tr('Synchronisation automatique')}</span><h2 id="trainingpeaks-title">TrainingPeaks</h2></span></div>
      <p class="note">${tr('Après connexion, les séances vélo structurées des 14 prochains jours sont importées automatiquement. Elles sont resynchronisées à chaque réouverture de l’application, sans créer de doublons.')}</p>
      <div class="fs-credentials">
        <label class="name-field"><span>${tr('Nom d’utilisateur TrainingPeaks')}</span><input name="username" type="text" autocomplete="username" autocapitalize="none" autocorrect="off" spellcheck="false" required maxlength="50"></label>
        <label class="name-field"><span>${tr('Mot de passe TrainingPeaks')}</span><input name="password" type="password" autocomplete="current-password" required maxlength="1024"></label>
        <button type="button" class="fs-connect-button" data-act="connect"><span class="tp-mark tp-button-mark" aria-hidden="true"></span><span>${tr('Connecter TrainingPeaks')}</span></button>
        <p class="note">${tr('Connexion non officielle, en attendant l’accès partenaire de TrainingPeaks : les comptes ouverts avec Google ou Apple ne sont pas pris en charge.')}</p>
      </div>
      <div class="fs-connected" hidden>
        <p class="note">${tr('Compte TrainingPeaks connecté.')}</p>
        <label class="name-field fs-erg-choice"><span><input type="checkbox" name="ergMode" checked> ${tr('Mode ERG : utiliser le milieu de chaque plage de puissance')}</span></label>
        <p class="note">${tr('Désactive cette option pour conserver les plages complètes (minimum–maximum) comme cibles.')}</p>
        <button type="button" data-act="sync">${tr('Synchroniser maintenant')}</button>
        <button type="button" class="secondary" data-act="disconnect">${tr('Déconnecter TrainingPeaks')}</button>
      </div>
      <p class="note fs-status" role="status" aria-live="polite"></p>
      <ul class="fs-errors" hidden></ul>
      <div class="row"><button type="button" class="secondary" data-act="close">${tr('Fermer')}</button></div>
    </form>`;
  document.body.append(dialog);
  const form = dialog.querySelector('form')!;
  const credentials = dialog.querySelector<HTMLElement>('.fs-credentials')!;
  const connected = dialog.querySelector<HTMLElement>('.fs-connected')!;
  const status = dialog.querySelector<HTMLElement>('.fs-status')!;
  const errors = dialog.querySelector<HTMLUListElement>('.fs-errors')!;
  const username = form.elements.namedItem('username') as HTMLInputElement;
  const password = form.elements.namedItem('password') as HTMLInputElement;
  const ergMode = form.elements.namedItem('ergMode') as HTMLInputElement;
  ergMode.checked = options.ergMode();
  ergMode.addEventListener('change', () => options.setErgMode(ergMode.checked));

  const showStatus = (message: string) => { status.textContent = message; };
  const setConnected = (value: boolean) => { credentials.hidden = value; connected.hidden = !value; };
  async function refresh() {
    try { const state = await trainingPeaksStatus(); setConnected(state.connected); announceConnection('trainingpeaks', state.connected); }
    catch { setConnected(false); showStatus(tr('Service TrainingPeaks indisponible.')); }
  }
  async function synchronize() {
    showStatus(tr('Synchronisation des séances TrainingPeaks…'));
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
    button.disabled = true;
    try {
      if (action === 'connect') {
        await connectTrainingPeaks(username.value, password.value);
        password.value = '';
        setConnected(true);
        announceConnection('trainingpeaks', true);
        await synchronize();
      } else if (action === 'disconnect') {
        await disconnectTrainingPeaks();
        announceConnection('trainingpeaks', false);
        showStatus(tr('Compte TrainingPeaks déconnecté.'));
        await refresh();
      } else if (action === 'sync') {
        await synchronize();
      }
    } catch (error) {
      showStatus(error instanceof Error ? error.message : tr('Opération TrainingPeaks impossible.'));
    } finally {
      button.disabled = false;
    }
  });
  window.addEventListener('mm:trainingpeaks-open', () => {
    showStatus('');
    errors.hidden = true;
    void refresh();
    if (!dialog.open) dialog.showModal();
  });
}

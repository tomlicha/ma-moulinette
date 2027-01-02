import { tr } from '../../shared/i18n/tr';
import type { AccountRemoval } from '../../app/account-removal';
import type { LinkedService } from '../../shared/protocol/account-removal';
import './data-dialog.css';
import { LEGAL } from './legal-links';

const SERVICE_NAMES: Record<LinkedService, string> = { strava: 'Strava', garmin: 'Garmin Connect', intervals: 'intervals.icu', nolio: 'Nolio' };
type Step = 'info' | 'confirm' | 'done';

const external = (href: string, label: string) => `<a href="${href}" target="_blank" rel="noopener">${label}</a>`;

/**
 * Fenêtre « Mes données », ouverte par le menu du compte (événement `mm:data-open`) : où lire ce que Ma Moulinette garde,
 * où retirer l'accès dans Strava, et la suppression du compte, en deux gestes. Elle affiche et signale ; l'effacement est
 * dans app/account-removal.ts.
 */
export function setupDataDialog(o: { removal: Pick<AccountRemoval, 'remove' | 'finish'> }): void {
  const dialog = document.createElement('dialog');
  dialog.className = 'rider-dialog name-dialog data-dialog';
  dialog.setAttribute('aria-labelledby', 'data-title');
  dialog.innerHTML = `
    <form method="dialog" class="rider-card name-card data-card">
      <div><span class="home-kicker">${tr('Compte')}</span><h2 id="data-title">${tr('Mes données')}</h2></div>
      <div class="data-step" data-step="info">
        <p class="note">${tr('Ton compte garde ton nom, tes réglages, tes séances, tes sorties, tes amis et les services que tu relies. Rien n’est vendu.')}</p>
        <ul class="data-links">
          <li>${external(LEGAL.privacy, tr('Politique de confidentialité'))}</li>
          <li>${external(LEGAL.terms, tr('Conditions d’utilisation'))}</li>
          <li>${external(LEGAL.stravaApps, tr('Gérer l’accès dans Strava'))}</li>
        </ul>
        <div class="row">
          <button type="button" class="secondary data-danger" id="data-delete">${tr('Supprimer mon compte')}</button>
          <button type="button" id="data-close">${tr('Fermer')}</button>
        </div>
      </div>
      <div class="data-step" data-step="confirm" hidden>
        <p class="note">${tr('C’est immédiat et définitif : nom, réglages, séances et sorties, amis, services reliés. Ma Moulinette retire son accès à ton Strava ; les activités déjà sur Strava y restent.')}</p>
        <label class="data-choice"><input type="checkbox" id="data-erase"> <span>${tr('Effacer aussi tout ce que Ma Moulinette garde sur cet appareil')}</span></label>
        <p class="name-error" id="data-error" role="alert" hidden></p>
        <div class="row">
          <button type="button" class="secondary" id="data-cancel">${tr('Annuler')}</button>
          <button type="button" class="data-destroy" id="data-confirm">${tr('Supprimer définitivement')}</button>
        </div>
      </div>
      <div class="data-step" data-step="done" hidden>
        <p class="note" role="status">${tr('Ton compte et ses données sont effacés de nos serveurs. Les copies de secours de l’hébergeur disparaissent sous 30 jours.')}</p>
        <p class="note" id="data-left" hidden></p>
        <div class="row"><button type="button" id="data-done">${tr('Terminer')}</button></div>
      </div>
    </form>`;
  document.body.append(dialog);

  const $ = <T extends HTMLElement>(selector: string) => dialog.querySelector<T>(selector)!;
  const title = $('#data-title');
  const erase = $<HTMLInputElement>('#data-erase');
  const error = $('#data-error');
  const left = $('#data-left');
  const buttons = [$<HTMLButtonElement>('#data-cancel'), $<HTMLButtonElement>('#data-confirm')];
  let step: Step = 'info';
  let busy = false;

  function show(next: Step): void {
    step = next;
    title.textContent = next === 'info' ? tr('Mes données') : next === 'confirm' ? tr('Supprimer mon compte ?') : tr('Compte supprimé');
    for (const el of dialog.querySelectorAll<HTMLElement>('.data-step')) el.hidden = el.dataset.step !== next;
    // Le geste destructeur n'a jamais le focus par défaut.
    $(next === 'info' ? '#data-close' : next === 'confirm' ? '#data-cancel' : '#data-done').focus();
  }

  $('#data-close').addEventListener('click', () => dialog.close());
  $('#data-delete').addEventListener('click', () => {
    erase.checked = false;
    error.hidden = true;
    show('confirm');
  });
  $('#data-cancel').addEventListener('click', () => show('info'));
  $('#data-done').addEventListener('click', () => dialog.close());
  $('#data-confirm').addEventListener('click', async () => {
    busy = true;
    error.hidden = true;
    for (const b of buttons) b.disabled = true;
    try {
      const { notNotified } = await o.removal.remove({ eraseDevice: erase.checked });
      left.hidden = !notNotified.length;
      left.textContent = notNotified.length
        ? tr('{services} n’a pas pu être prévenu : retire l’accès de Ma Moulinette dans ses réglages.', { services: notNotified.map((s) => SERVICE_NAMES[s]).join(tr(' et ')) })
        : '';
      show('done');
    } catch (e) {
      error.textContent =
        e instanceof Error && e.message === 'not_signed_in'
          ? tr('Ta session a expiré : reconnecte-toi, puis recommence.')
          : tr('La suppression n’est pas confirmée. Vérifie ta connexion et réessaie dans un instant.');
      error.hidden = false;
    } finally {
      busy = false;
      for (const b of buttons) b.disabled = false;
    }
  });
  // Échap ne referme pas la fenêtre au milieu de l'effacement. La touche est retenue avant le navigateur : refuser le
  // seul `cancel` ne tient qu'une fois, Chrome ferme sans demander à la seconde pression. Une autre fermeture forcée
  // (geste « retour » d'Android) fait revenir la fenêtre.
  window.addEventListener('keydown', (e) => busy && e.key === 'Escape' && e.preventDefault(), true);
  dialog.addEventListener('cancel', (e) => busy && e.preventDefault());
  dialog.addEventListener('close', () => {
    if (busy) dialog.showModal();
    else if (step === 'done') o.removal.finish();
  });
  window.addEventListener('mm:data-open', () => {
    if (dialog.open) return;
    dialog.showModal();
    show('info');
  });
}

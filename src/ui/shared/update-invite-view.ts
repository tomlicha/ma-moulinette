import './update-invite.css';

/**
 * L'invitation en grand à passer à la nouvelle version : une fenêtre sur l'accueil (plein écran sur iPhone), un gros bouton
 * « Mettre à jour » et « Plus tard ». Elle affiche et signale des intentions ; quand l'ouvrir, c'est `UpdateInvite`.
 */

const ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M20 12a8 8 0 1 1-2.6-5.9"/><path d="M20 4v5h-5"/></svg>';

// Gabarit statique : aucune donnée n'y est écrite.
const TEMPLATE = `
<div class="upd-card" tabindex="-1" autofocus>
  <div class="upd-hero" aria-hidden="true"><span class="upd-orb">${ICON}</span></div>
  <div class="upd-body">
    <p class="upd-eyebrow">Mise à jour prête</p>
    <h2 id="upd-title" class="upd-title">Une nouvelle version t’attend</h2>
    <p id="upd-text" class="upd-text">Quelques secondes, et tu roules avec les dernières nouveautés. Tes réglages et tes séances restent là.</p>
    <button class="upd-go" type="button" data-u="go">${ICON}<span data-u="goLabel">Mettre à jour</span></button>
    <button class="upd-later" type="button" data-u="later">Plus tard</button>
  </div>
</div>`;

export function setupUpdateInviteView(dialog: HTMLDialogElement, actions: { onApply(): void; onLater(): void }) {
  dialog.className = 'upd';
  dialog.setAttribute('aria-labelledby', 'upd-title');
  dialog.setAttribute('aria-describedby', 'upd-text');
  dialog.innerHTML = TEMPLATE;
  const u = <T extends HTMLElement = HTMLElement>(key: string) => dialog.querySelector<T>(`[data-u="${key}"]`)!;
  const go = u<HTMLButtonElement>('go');
  const later = u<HTMLButtonElement>('later');
  go.addEventListener('click', actions.onApply);
  later.addEventListener('click', actions.onLater);
  // Échap vaut « Plus tard », sauf pendant le changement de version : la page va se recharger.
  dialog.addEventListener('cancel', (e) => {
    e.preventDefault();
    if (!go.disabled) actions.onLater();
  });

  return {
    get isOpen() {
      return dialog.open;
    },
    show(): void {
      if (!dialog.open) dialog.showModal();
    },
    hide(): void {
      if (dialog.open) dialog.close();
    },
    setBusy(busy: boolean): void {
      go.disabled = busy;
      later.hidden = busy;
      dialog.dataset.busy = String(busy);
      u('goLabel').textContent = busy ? 'Mise à jour…' : 'Mettre à jour';
    },
  };
}

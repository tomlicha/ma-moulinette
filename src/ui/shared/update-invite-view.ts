import type { Incoming } from '../../domain/whatsnew/incoming';
import { fillNewsCardBody, newsCardBody } from '../whatsnew/news-card-body';
import { ICON_CLOSE } from '../whatsnew/whats-new-art';
import { countLabel } from '../whatsnew/whats-new-model';
import './update-invite.css';

/**
 * L'invitation à passer à la nouvelle version : une fenêtre sur l'accueil (plein écran sur iPhone), « Mettre à jour » et
 * « Plus tard ». Quand on connaît les nouveautés qui arrivent, elle a l'habillage de la carte des nouveautés ; sinon, c'est
 * un grand bandeau orange. Elle affiche et signale des intentions ; quand l'ouvrir, c'est `UpdateInvite`.
 */

const ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M20 12a8 8 0 1 1-2.6-5.9"/><path d="M20 4v5h-5"/></svg>';

// Gabarits statiques : aucune donnée n'y est écrite.
const PLAIN = `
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

const NEWS = `
<div class="wn-card" tabindex="-1" autofocus>
  <header class="wn-head">
    <p class="wn-eyebrow">Mise à jour prête</p>
    <h2 id="upd-title" class="wn-title">Ce qui t’attend</h2>
    <p id="upd-text" class="wn-sub" data-u="sub"></p>
    <button class="wn-close" type="button" data-u="later" aria-label="Fermer">${ICON_CLOSE}</button>
  </header>
  ${newsCardBody('upd')}
  <footer class="wn-foot">
    <button class="wn-all" type="button" data-u="later">Plus tard</button>
    <button class="wn-go" type="button" data-u="go"><span data-u="goLabel">Mettre à jour</span></button>
  </footer>
</div>`;

export function setupUpdateInviteView(dialog: HTMLDialogElement, actions: { onApply(): void; onLater(): void }) {
  let busy = false;
  const all = (key: string) => dialog.querySelectorAll<HTMLButtonElement>(`[data-u="${key}"]`);
  const u = (key: string) => dialog.querySelector<HTMLElement>(`[data-u="${key}"]`)!;

  const render = (news: Incoming | undefined): void => {
    dialog.className = news ? 'wn wn-update' : 'upd';
    dialog.innerHTML = news ? NEWS : PLAIN;
    const [hero, ...rest] = news?.shown ?? [];
    if (!news || !hero) return;
    fillNewsCardBody(dialog, hero, rest);
    u('sub').textContent = countLabel(news.total);
  };

  dialog.setAttribute('aria-labelledby', 'upd-title');
  dialog.setAttribute('aria-describedby', 'upd-text');
  render(undefined);
  // Les boutons changent avec le gabarit : le toucher est écouté sur le dialogue.
  dialog.addEventListener('click', (e) => {
    const key = (e.target as Element).closest<HTMLElement>('button[data-u]')?.dataset.u;
    if (key === 'go') actions.onApply();
    else if (key === 'later') actions.onLater();
  });
  // Échap vaut « Plus tard », sauf pendant le changement de version : la page va se recharger.
  dialog.addEventListener('cancel', (e) => {
    e.preventDefault();
    if (!busy) actions.onLater();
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
    /** Les nouveautés de la version qui attend ; sans elles, l'invitation garde son texte général. */
    setNews(news: Incoming | undefined): void {
      render(news);
    },
    setBusy(value: boolean): void {
      busy = value;
      all('go').forEach((b) => (b.disabled = value));
      all('later').forEach((b) => (b.hidden = value));
      dialog.dataset.busy = String(value);
      u('goLabel').textContent = value ? 'Mise à jour…' : 'Mettre à jour';
    },
  };
}

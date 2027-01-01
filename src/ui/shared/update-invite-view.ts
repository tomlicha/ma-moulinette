import { tr } from '../../shared/i18n/tr';
import type { WhatsNewEntry } from '../../domain/whatsnew/entries';
import type { Incoming } from '../../domain/whatsnew/incoming';
import { fillNewsCardBody, newsCardBody } from '../whatsnew/news-card-body';
import { ICON_CLOSE } from '../whatsnew/whats-new-art';
import { countLabel } from '../whatsnew/whats-new-model';
import './update-invite.css';

/**
 * L'invitation à passer à la nouvelle version : une fenêtre sur l'accueil (plein écran sur iPhone), « Mettre à jour » et
 * « Plus tard », toujours à l'habillage de la carte des nouveautés. Sans nouveauté à annoncer (ou catalogue illisible),
 * la grande icône de mise à jour tient la place du héros. Elle affiche et signale des intentions ; quand l'ouvrir, c'est
 * `UpdateInvite`.
 */

/** Ce que la carte dit quand il n'y a rien à détailler. */
const NOTHING_NEW: WhatsNewEntry = {
  id: '',
  kind: 'improved',
  title: tr('Prête en quelques secondes'),
  text: tr('Tes réglages et tes séances restent là.'),
  icon: 'sync',
};

// Gabarit statique : aucune donnée n'y est écrite.
const CARD = `
<div class="wn-card" tabindex="-1" autofocus>
  <header class="wn-head">
    <p class="wn-eyebrow">${tr('Mise à jour prête')}</p>
    <h2 id="upd-title" class="wn-title" data-u="title"></h2>
    <p id="upd-text" class="wn-sub" data-u="sub"></p>
    <button class="wn-close" type="button" data-u="later" aria-label="${tr('Fermer')}">${ICON_CLOSE}</button>
  </header>
  ${newsCardBody('upd')}
  <footer class="wn-foot">
    <button class="wn-all" type="button" data-u="later">${tr('Plus tard')}</button>
    <button class="wn-go" type="button" data-u="go"><span data-u="goLabel">${tr('Mettre à jour')}</span></button>
  </footer>
</div>`;

export function setupUpdateInviteView(dialog: HTMLDialogElement, actions: { onApply(): void; onLater(): void }) {
  let busy = false;
  const all = (key: string) => dialog.querySelectorAll<HTMLButtonElement>(`[data-u="${key}"]`);
  const u = (key: string) => dialog.querySelector<HTMLElement>(`[data-u="${key}"]`)!;

  const render = (news: Incoming | undefined): void => {
    dialog.innerHTML = CARD;
    const [hero = NOTHING_NEW, ...rest] = news?.shown ?? [];
    fillNewsCardBody(dialog, hero, rest);
    u('title').textContent = news ? tr('Ce qui t’attend') : tr('Une nouvelle version t’attend');
    u('sub').textContent = news ? countLabel(news.total) : '';
    // La puce « Nouveau / Amélioration » ne décrit qu'une vraie entrée.
    dialog.querySelector<HTMLElement>('[data-w="badge"]')!.hidden = !news;
  };

  dialog.className = 'wn wn-update';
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
      u('goLabel').textContent = value ? tr('Mise à jour…') : tr('Mettre à jour');
    },
  };
}

import type { Incoming } from '../../domain/whatsnew/incoming';
import { ICON as NEWS_ICON } from '../whatsnew/whats-new-art';
import './update-invite.css';

/**
 * L'invitation en grand à passer à la nouvelle version : une fenêtre sur l'accueil (plein écran sur iPhone), un gros bouton
 * « Mettre à jour », « Plus tard » et, quand on les connaît, les nouveautés qui arrivent. Elle affiche et signale des intentions ; quand l'ouvrir, c'est `UpdateInvite`.
 */

const ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M20 12a8 8 0 1 1-2.6-5.9"/><path d="M20 4v5h-5"/></svg>';

// Gabarit statique : aucune donnée n'y est écrite.
const TEMPLATE = `
<div class="upd-card" tabindex="-1" autofocus>
  <div class="upd-hero" aria-hidden="true"><span class="upd-orb">${ICON}</span></div>
  <div class="upd-body">
    <p class="upd-eyebrow">Mise à jour prête</p>
    <h2 id="upd-title" class="upd-title" data-u="title">Une nouvelle version t’attend</h2>
    <p id="upd-text" class="upd-text" data-u="text">Quelques secondes, et tu roules avec les dernières nouveautés. Tes réglages et tes séances restent là.</p>
    <div id="upd-news" class="upd-news" data-u="news" hidden>
      <ul data-u="list"></ul>
      <p class="upd-more" data-u="more" hidden></p>
    </div>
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
    /** Les nouveautés de la version qui attend ; sans elles, l'invitation garde son texte général. */
    setNews(news: Incoming | undefined): void {
      dialog.dataset.news = String(!!news);
      u('news').hidden = !news;
      u('text').hidden = !!news;
      dialog.setAttribute('aria-describedby', news ? 'upd-news' : 'upd-text');
      u('title').textContent = news ? 'Ce qui t’attend' : 'Une nouvelle version t’attend';
      u('list').replaceChildren(
        ...(news?.shown ?? []).map((entry) => {
          const li = document.createElement('li');
          const ico = document.createElement('span');
          ico.className = 'upd-ico';
          ico.innerHTML = NEWS_ICON[entry.icon] ?? NEWS_ICON.sync;
          const txt = document.createElement('span');
          txt.className = 'upd-item';
          const title = document.createElement('b');
          title.textContent = entry.title;
          const text = document.createElement('span');
          text.textContent = entry.text;
          txt.append(title, text);
          li.append(ico, txt);
          return li;
        }),
      );
      const others = news ? news.total - news.shown.length : 0;
      u('more').hidden = others === 0;
      u('more').textContent = others === 1 ? 'et 1 autre nouveauté' : `et ${others} autres nouveautés`;
    },
    setBusy(busy: boolean): void {
      go.disabled = busy;
      later.hidden = busy;
      dialog.dataset.busy = String(busy);
      u('goLabel').textContent = busy ? 'Mise à jour…' : 'Mettre à jour';
    },
  };
}

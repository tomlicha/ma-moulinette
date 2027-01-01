import { tr } from '../../shared/i18n/tr';
import '@fontsource/barlow/500.css';
import '@fontsource/barlow/600.css';
import '@fontsource/barlow/700.css';
import '@fontsource/barlow-condensed/600.css';
import '@fontsource/barlow-condensed/700.css';
import './whatsnew.css';
import type { WhatsNewEntry } from '../../domain/whatsnew/entries';
import { ART, ICON } from './whats-new-art';
import { KIND_LABEL } from './whats-new-model';

/**
 * Le corps d'une carte de nouveautés : le héros (dessin, puce, titre, texte) et les lignes « Et aussi ». Commun à la carte
 * d'après la mise à jour (`whats-new-card.ts`) et à l'invitation à mettre à jour, qui ont le même habillage.
 */

/** Combien de lignes « Et aussi » : la carte reste courte, le reste est dans le journal. */
const ALSO_MAX = 3;

/** Gabarit statique. `id` préfixe les titres (les deux cartes sont dans la même page) ; `action` se place sous le héros. */
export const newsCardBody = (id: string, action = ''): string => `
  <div class="wn-art" data-w="art"><span class="wn-badge" data-w="badge"></span></div>
  <section class="wn-hero" aria-labelledby="${id}-hero-title">
    <h3 id="${id}-hero-title" class="wn-hero-title" data-w="heroTitle"></h3>
    <p class="wn-hero-text" data-w="heroText"></p>${action}
  </section>
  <section class="wn-also" data-w="also" aria-labelledby="${id}-also-title">
    <h3 id="${id}-also-title" class="wn-kicker">${tr('Et aussi')}</h3>
    <ul data-w="alsoList"></ul>
  </section>`;

/** Écrit les entrées dans le gabarit, par textContent. Un dessin ou une icône inconnus (catalogue plus récent) ont un repli. */
export function fillNewsCardBody(root: HTMLElement, hero: WhatsNewEntry, rest: readonly WhatsNewEntry[]): void {
  const w = (key: string) => root.querySelector<HTMLElement>(`[data-w="${key}"]`)!;
  const icon = (e: WhatsNewEntry) => ICON[e.icon] ?? ICON.sync;
  const drawing = hero.art && ART[hero.art];

  // Sans illustration, la grande icône de l'entrée tient la place.
  w('art').querySelectorAll(':scope > svg, :scope > .wn-art-ico').forEach((s) => s.remove());
  w('art').insertAdjacentHTML('afterbegin', drawing || `<span class="wn-art-ico">${icon(hero)}</span>`);
  w('art').dataset.empty = String(!drawing);
  w('badge').textContent = KIND_LABEL[hero.kind];
  w('heroTitle').textContent = hero.title;
  w('heroText').textContent = hero.text;

  const also = rest.slice(0, ALSO_MAX);
  w('also').hidden = also.length === 0;
  w('alsoList').replaceChildren(
    ...also.map((e) => {
      const li = document.createElement('li');
      const ico = document.createElement('span');
      ico.className = 'wn-ico';
      ico.innerHTML = icon(e);
      const txt = document.createElement('span');
      txt.className = 'wn-also-txt';
      const b = document.createElement('b');
      b.textContent = e.title;
      const sm = document.createElement('span');
      sm.className = 'wn-also-sub';
      sm.textContent = e.text;
      txt.append(b, sm);
      li.append(ico, txt);
      return li;
    }),
  );
}

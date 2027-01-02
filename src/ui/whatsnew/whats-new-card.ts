import { tr } from '../../shared/i18n/tr';
import type { WhatsNewEntry } from '../../domain/whatsnew/entries';
import type { Selection } from '../../domain/whatsnew/unseen';
import { fillNewsCardBody, newsCardBody } from './news-card-body';
import { ICON_ARROW, ICON_CLOSE } from './whats-new-art';
import { countLabel, sinceLabel } from './whats-new-model';

/**
 * La carte des nouveautés (N1, docs/design/nouveautes.md) : une boîte de dialogue qui s'ouvre une fois après une mise à
 * jour, posée sur l'accueil flouté. Le héros, trois lignes « Et aussi », « Tout voir » et « C'est parti ». Elle affiche et
 * signale des intentions ; quoi marquer comme vu, c'est `WhatsNew`.
 */

export interface CardActions {
  /** Fermée par « C'est parti », la croix, Échap ou un toucher à côté : tout est acquitté. */
  onDismiss(): void;
  /** « Tout voir » : la carte se ferme, le journal s'ouvre. */
  onSeeAll(): void;
  /** « Essayer » : la carte se ferme (tout est acquitté) puis on va là où l'entrée mène. */
  onTry(entry: WhatsNewEntry): void;
}

export interface CardContext {
  selection: Selection;
  /** Date (ms) de la dernière visite sur cet appareil, si elle est connue. */
  visitedAt?: number;
  now: number;
}

// Gabarit statique : aucune donnée n'y est écrite, le contenu passe par textContent.
const TEMPLATE = `
<div class="wn-card">
  <header class="wn-head">
    <p class="wn-eyebrow">${tr('Nouveautés')}<span class="wn-since" data-w="since"></span></p>
    <h2 id="wn-card-title" class="wn-title">${tr('Depuis ta dernière visite')}</h2>
    <p class="wn-sub" data-w="sub"></p>
    <button class="wn-close" type="button" data-w="close" aria-label="${tr('Fermer')}">${ICON_CLOSE}</button>
  </header>
  ${newsCardBody('wn', `
    <button class="wn-try" type="button" data-w="try"><span data-w="tryLabel"></span>${ICON_ARROW}</button>`)}
  <footer class="wn-foot">
    <button class="wn-all" type="button" data-w="all"><span data-w="allLabel"></span>${ICON_ARROW}</button>
    <button class="wn-go" type="button" data-w="go">${tr('C\'est parti')}</button>
  </footer>
</div>`;

export function setupWhatsNewCard(dialog: HTMLDialogElement, actions: CardActions) {
  dialog.className = 'wn';
  dialog.setAttribute('aria-labelledby', 'wn-card-title');
  dialog.innerHTML = TEMPLATE;
  const w = <T extends HTMLElement = HTMLElement>(key: string) => dialog.querySelector<T>(`[data-w="${key}"]`)!;

  /** Ce que la carte fait à sa fermeture : une seule issue, la première gestuelle (sinon : acquitter). */
  let outcome: (() => void) | undefined;
  let hero: WhatsNewEntry | undefined;

  const close = (then: () => void) => {
    outcome = then;
    dialog.close();
  };

  w('close').addEventListener('click', () => close(actions.onDismiss));
  w('go').addEventListener('click', () => close(actions.onDismiss));
  w('all').addEventListener('click', () => close(actions.onSeeAll));
  w('try').addEventListener('click', () => {
    const entry = hero;
    if (entry) close(() => actions.onTry(entry));
  });
  // Un toucher sur le fond (le dialogue couvre toute la page, la carte est dedans).
  dialog.addEventListener('click', (e) => {
    if (e.target === dialog) close(actions.onDismiss);
  });
  dialog.addEventListener('close', () => {
    const then = outcome ?? actions.onDismiss; // Échap
    outcome = undefined;
    then();
  });

  return {
    get isOpen() {
      return dialog.open;
    },

    show({ selection, visitedAt, now }: CardContext): void {
      if (dialog.open) return;
      hero = selection.featured;
      const since = visitedAt === undefined ? '' : sinceLabel(visitedAt, now);
      w('sub').textContent = [since && tr('Dernière visite : {since}', { since }), countLabel(selection.total)].filter(Boolean).join(' · ');
      w('since').textContent = since ? ` · ${since}` : '';

      fillNewsCardBody(dialog, hero, selection.rest);
      w('try').hidden = !hero.target;
      w('tryLabel').textContent = hero.target?.label ?? '';

      // « Tout voir (8) » : le total, héros compris ; sans autre entrée, le journal garde son intérêt (l'historique).
      w('allLabel').textContent = tr('Tout voir ({total})', { total: selection.total });
      outcome = undefined;
      dialog.showModal();
      w('go').focus();
    },

    close(): void {
      if (dialog.open) close(actions.onDismiss);
    },
  };
}

export type WhatsNewCard = ReturnType<typeof setupWhatsNewCard>;

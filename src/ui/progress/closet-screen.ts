import './closet.css';
import { tr } from '../../shared/i18n/tr';
import { challengeCard, doneCount, type ChallengeCard } from './closet-model';
import type { ClosetContent } from '../../domain/progress/wardrobe/closet-content';

/**
 * Le mur des défis sans le garage (docs/design/defis.md), ouvert depuis la progression. « Ta tenue » a son propre écran,
 * le panneau du garage (wardrobe-screen.ts). Une Vue : elle affiche ce qu'on lui donne et signale l'intention ; les
 * règles sont dans domain/progress/.
 */
export type { ClosetContent };

export interface ClosetDeps {
  content: () => ClosetContent;
  /** « Ta tenue » : l'écran des défis se ferme, le vestiaire s'ouvre. */
  openOutfit: () => void;
}

// Gabarit statique : les noms et les nombres sont posés ensuite par textContent.
const TEMPLATE = `
<div class="cl" tabindex="-1" autofocus>
  <header class="cl-head">
    <button type="button" class="cl-pill" data-c="back">${tr('‹ Progression')}</button>
    <h2 id="cl-title">${tr('Défis')}</h2>
    <button type="button" class="cl-pill cl-dress" data-c="tabOutfit">${tr('Ta tenue')}</button>
  </header>
  <div class="cl-challenges" data-c="challenges">
    <div class="cl-wall" data-c="wall"></div>
    <aside class="cl-card cl-detail" aria-live="polite" data-c="detail"></aside>
  </div>
</div>`;

export function setupClosetScreen(deps: ClosetDeps) {
  const dialog = document.createElement('dialog');
  dialog.className = 'closet-screen';
  dialog.setAttribute('aria-labelledby', 'cl-title');
  dialog.innerHTML = TEMPLATE;
  document.body.append(dialog);
  const el = <T extends HTMLElement = HTMLElement>(k: string) => dialog.querySelector<T>(`[data-c="${k}"]`)!;
  const node = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = '') => {
    const n = document.createElement(tag);
    n.className = cls;
    n.textContent = text;
    return n;
  };
  const dot = (swatch: string) => {
    const d = node('i', 'cl-dot');
    d.style.background = swatch;
    return d;
  };
  let selected: string | undefined;

  const cardNode = (card: ChallengeCard) => {
    const b = node('button', `cl-defi cl-${card.kind}`);
    b.type = 'button';
    b.addEventListener('click', () => {
      selected = card.id;
      render();
    });
    b.dataset.defi = card.id;
    b.setAttribute('aria-pressed', String(card.id === selected));
    b.setAttribute('aria-label', card.kind === 'done' ? `${card.title}, ${card.line}` : tr('Défi caché : {line}', { line: card.line }));
    if (card.swatch) b.append(dot(card.swatch));
    b.append(node('b', '', card.title), node('span', 'cl-line', card.line));
    if (card.progress) {
      const bar = node('i', 'cl-bar');
      const fill = node('i');
      fill.style.width = `${Math.round(card.progress.share * 100)}%`;
      bar.append(fill);
      b.append(bar, node('small', '', card.progress.label));
    }
    return b;
  };

  function render() {
    const c = deps.content();
    const cards = c.challenges.map(challengeCard);
    selected ??= (cards.find((x) => x.kind === 'hinted') ?? cards[0])?.id;
    const summary = node('div', 'cl-summary');
    summary.append(node('b', '', tr('{count} réussis', { count: doneCount(c.challenges) })), node('span', '', tr('Chacun donne des points et une pièce qu’on n’obtient pas autrement.')));
    el('wall').replaceChildren(...cards.map(cardNode), summary);
    const card = cards.find((x) => x.id === selected);
    el('detail').replaceChildren(
      ...(card ? [node('b', '', card.title), node('p', '', card.line), ...(card.progress ? [node('strong', '', card.progress.label)] : []), ...card.detail.map((t) => node('span', '', t))] : []),
    );
  }

  el('back').addEventListener('click', () => dialog.close());
  el('tabOutfit').addEventListener('click', () => {
    dialog.close();
    deps.openOutfit();
  });
  // La sortie peut démarrer d'elle-même (au pédalage) : l'écran ne reste pas par-dessus.
  addEventListener('hashchange', () => dialog.open && dialog.close());

  return {
    get open() {
      return dialog.open;
    },
    show() {
      if (!dialog.open) dialog.showModal();
      render();
    },
    /** Le carnet ou la tenue ont changé (autre appareil) : l'écran ouvert suit. */
    refresh() {
      if (dialog.open) render();
    },
  };
}

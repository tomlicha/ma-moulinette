import { tr } from '../../shared/i18n/tr';
import type { Piece } from '../../domain/progress/wardrobe/pieces';
import { rewardWords } from './climb-text';
import { swatchOf } from './closet-model';
import { pieceArt } from './piece-art';

/**
 * Les trois pièces d'un niveau, en plein écran sur la montée (docs/design/progression.md) : on en prend une quand un
 * niveau attend son choix, on les regarde seulement pour le niveau qui vient. La Vue affiche et signale ; les règles du
 * vestiaire sont dans domain/progress.
 */

export interface RewardContent {
  level: number;
  offer: readonly Piece[];
  /** Le niveau est atteint et attend son choix ; sinon, un aperçu. */
  choosing: boolean;
  /** Points qui manquent jusqu'au niveau suivant. */
  left: number;
}

export function setupRewardView(root: HTMLElement, deps: { take: (level: number, pieceId: string) => void; done: () => void }) {
  const el = (k: string) => root.querySelector<HTMLElement>(`[data-w="${k}"]`)!;
  let shown: RewardContent | undefined;
  let picked: string | undefined;

  function render() {
    if (!shown) return;
    const { level, offer, choosing, left } = shown;
    if (!offer.some((p) => p.id === picked)) picked = offer[0]?.id;
    const words = rewardWords(choosing, level, left);
    root.classList.toggle('choosing', choosing);
    el('title').textContent = words.title;
    el('lead').textContent = words.lead;
    el('cta').textContent = words.cta(offer.find((p) => p.id === picked)?.name ?? '');
    el('offers').replaceChildren(
      ...offer.map((piece) => {
        const card = document.createElement('button');
        card.type = 'button';
        card.className = 'cb-offer';
        card.dataset.piece = piece.id;
        card.disabled = !choosing;
        if (choosing) card.setAttribute('aria-pressed', String(piece.id === picked));
        const art = document.createElement('i');
        art.innerHTML = pieceArt(piece); // dessin issu de notre catalogue
        art.style.setProperty('--piece', swatchOf(piece));
        const name = document.createElement('b');
        name.textContent = piece.name;
        const tag = document.createElement('span');
        tag.textContent = choosing ? (piece.id === picked ? tr('Choisie') : tr('Choisir')) : tr('À venir');
        card.append(art, name, tag);
        card.addEventListener('click', () => {
          picked = piece.id;
          render();
          el('offers').querySelector<HTMLElement>(`[data-piece="${piece.id}"]`)?.focus({ preventScroll: true });
        });
        return card;
      }),
    );
  }

  el('cta').addEventListener('click', () => {
    if (shown?.choosing && picked) deps.take(shown.level, picked);
    else deps.done();
  });

  return {
    show(content: RewardContent) {
      shown = content;
      render();
    },
  };
}

import { tr } from '../../shared/i18n/tr';
import './progress.css';
import './closet.css';
import type { ChallengeState } from '../../domain/progress/challenges/challenges';
import { CHALLENGE_POINTS } from '../../domain/progress/challenges/model';
import { pieceById, type Piece } from '../../domain/progress/wardrobe/pieces';
import { swatchOf } from './closet-model';

/**
 * La découverte d'un défi caché (docs/design/defis.md) : un écran à elle à la fin de la sortie, par-dessus le
 * récapitulatif, un défi après l'autre. Jamais pendant l'effort.
 */

// Gabarit statique : les noms et les nombres sont posés ensuite par textContent.
const TEMPLATE = `
<div class="dc" tabindex="-1" autofocus>
  <p class="dc-over">${tr('Défi découvert')}</p>
  <h2 id="dc-title" data-d="title"></h2>
  <p class="dc-condition" data-d="condition"></p>
  <div class="dc-reward">
    <i class="cl-dot" data-d="dot"></i>
    <div><b data-d="piece"></b><strong data-d="points"></strong></div>
  </div>
  <div class="dc-actions">
    <button type="button" data-d="wear">${tr('Le porter')}</button>
    <button type="button" data-d="next"></button>
  </div>
</div>`;

export function setupDiscoveryScreen(deps: { wear: (piece: Piece) => void }) {
  const dialog = document.createElement('dialog');
  dialog.className = 'discovery-screen';
  dialog.setAttribute('aria-labelledby', 'dc-title');
  dialog.innerHTML = TEMPLATE;
  document.body.append(dialog);
  const el = (k: string) => dialog.querySelector<HTMLElement>(`[data-d="${k}"]`)!;

  let queue: ChallengeState[] = [];

  function next() {
    const state = queue.shift();
    if (!state) return dialog.close();
    const { challenge } = state;
    const piece = pieceById(challenge.reward)!;
    el('title').textContent = challenge.title;
    el('condition').textContent = challenge.condition;
    el('dot').style.background = swatchOf(piece);
    el('piece').textContent = piece.name;
    el('points').textContent = `+${CHALLENGE_POINTS[challenge.rarity]}`;
    el('wear').onclick = () => {
      deps.wear(piece);
      next();
    };
    el('next').textContent = queue.length ? tr('Défi suivant') : tr('Voir ma sortie');
  }

  el('next').addEventListener('click', next);
  dialog.addEventListener('close', () => (queue = []));
  addEventListener('hashchange', () => dialog.open && dialog.close());

  return {
    show(unlocked: readonly ChallengeState[]) {
      if (!unlocked.length) return;
      queue = [...unlocked];
      next();
      if (!dialog.open) dialog.showModal();
    },
  };
}

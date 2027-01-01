import { tr } from '../../shared/i18n/tr';
import './challenge-banner.css';
import type { ChallengeState } from '../../domain/progress/challenges/challenges';
import { CHALLENGE_POINTS } from '../../domain/progress/challenges/model';

/**
 * Le bandeau d'un défi réussi pendant la sortie (docs/design/defis.md) : une pastille dorée sous le bloc central du HUD,
 * quelques secondes, sans rien à toucher. L'écran de découverte revient en fin de sortie.
 */
export const BANNER_MS = 6000;

// Gabarit statique : le nom et les points sont posés ensuite par textContent.
const TEMPLATE = `
<i class="hc-medal" aria-hidden="true"></i>
<span class="hc-text"><small>${tr('Défi découvert')}</small><b data-hc="title"></b></span>
<strong data-hc="points"></strong>`;

export function setupChallengeBanner(hud: HTMLElement) {
  const banner = document.createElement('section');
  banner.className = 'hud-p hud-challenge';
  banner.setAttribute('role', 'status');
  banner.hidden = true;
  banner.innerHTML = TEMPLATE;
  // Entre le message de séance et le carrefour : hud.css et challenge-banner.css les étagent d'après cet ordre.
  hud.querySelector('[data-h="junction"]')?.before(banner);
  const el = (k: string) => banner.querySelector<HTMLElement>(`[data-hc="${k}"]`)!;

  const queue: ChallengeState[] = [];
  let timer: ReturnType<typeof setTimeout> | undefined;

  function next() {
    const state = queue.shift();
    timer = state && setTimeout(next, BANNER_MS);
    banner.hidden = !state;
    if (!state) return;
    el('title').textContent = state.challenge.title;
    el('points').textContent = `+${CHALLENGE_POINTS[state.challenge.rarity]}`;
  }

  return {
    /** Les défis passent un à un. */
    show(unlocked: readonly ChallengeState[]) {
      queue.push(...unlocked);
      if (timer === undefined) next();
    },
    clear() {
      clearTimeout(timer);
      queue.length = 0;
      next();
    },
  };
}

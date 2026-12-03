import { byId } from '../shared/dom';

/**
 * Pendant la sortie, le seul rappel de la manette Zwift Click, qui se règle au garage : quand on compte sur elle et
 * qu'elle ne répond pas, « Reconnecter » à côté du sélecteur de vitesse.
 */
export class ClickLostView {
  private readonly box = byId('click-lost');

  constructor(retry: () => void) {
    byId('click-lost-retry').addEventListener('click', () => retry());
  }

  render(lost: boolean): void {
    this.box.hidden = !lost;
  }
}

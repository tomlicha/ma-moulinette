import { tr } from '../../shared/i18n/tr';
import { byId } from '../shared/dom';

/** La phrase de l'écran Sortie pendant que le cycliste attend au départ, pied à terre. */
export class StartPromptView {
  constructor(private readonly el: Pick<HTMLElement, 'hidden' | 'textContent'> = byId('ride-start-prompt')) {}

  show(sport: 'bike' | 'run' | undefined, workout = false): void {
    this.el.hidden = sport === undefined;
    if (sport) this.el.textContent = sport === 'run' ? (workout ? tr('Cours pour lancer ta séance') : tr('Cours pour partir')) : workout ? tr('Pédale pour lancer ta séance') : tr('Pédale pour partir');
  }
}

import { byId } from '../shared/dom';

/** La phrase de l'écran Sortie pendant que le cycliste attend au départ, pied à terre. */
export class StartPromptView {
  constructor(private readonly el: Pick<HTMLElement, 'hidden' | 'textContent'> = byId('ride-start-prompt')) {}

  show(sport: 'bike' | 'run' | undefined): void {
    this.el.hidden = sport === undefined;
    if (sport) this.el.textContent = sport === 'run' ? 'Cours pour partir' : 'Pédale pour partir';
  }
}

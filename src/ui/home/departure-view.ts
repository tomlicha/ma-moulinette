import type { WaitLine } from '../../app/garage-departure';
import { byId } from '../shared/dom';

/** Le blanc chaud du dehors au plus fort : presque blanc. */
export const WHITE_PEAK = 0.96;

/** Ce que dit la ligne au-dessus de « Rouler » ; rien quand il n'y a rien à dire. */
export function waitLineText(_line: WaitLine): string | undefined {
  throw new Error('à faire');
}

/** La barre « Rouler » pendant le départ : « Départ… » à la place du libellé, la ligne, et « Annuler » ou non. */
export interface BarState {
  departing: boolean;
  text: string | undefined;
  cancel: boolean;
}

export function barState(_line: WaitLine): BarState {
  throw new Error('à faire');
}

/** Le calque blanc, au-dessus des deux scènes. */
export class DepartureWhiteView {
  constructor(private readonly el: HTMLElement = byId('departure-white')) {}

  /** Monte jusqu'à `WHITE_PEAK` en `ms` ; se tient à la fin. */
  fadeIn(_ms: number): Promise<void> {
    throw new Error('à faire');
  }

  /** Redescend jusqu'à 0 en `ms` ; se tient à la fin. */
  fadeOut(_ms: number): Promise<void> {
    throw new Error('à faire');
  }
}

/** La barre « Rouler » de l'accueil pendant le départ ; « Annuler » appelle `cancel`. */
export class DepartureBarView {
  constructor(private readonly cancel: () => void) {}

  show(_line: WaitLine): void {
    throw new Error('à faire');
  }
}

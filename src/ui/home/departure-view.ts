import type { WaitLine } from '../../app/garage-departure';
import { byId } from '../shared/dom';

/** Le blanc chaud du dehors au plus fort : presque blanc. */
export const WHITE_PEAK = 0.96;

/** Une notice s'efface d'elle-même après ce délai. */
const NOTICE_MS = 5000;

/** Ce que dit la ligne au-dessus de « Rouler » ; rien quand il n'y a rien à dire. */
export function waitLineText(line: WaitLine): string | undefined {
  switch (line.kind) {
    case 'pedal':
      return line.sport === 'run' ? 'Cours pour partir' : 'Pédale pour partir';
    case 'world':
      return 'Le monde se prépare…';
    case 'friend':
      return `En attente de ${line.name}…`;
    case 'notice':
      return line.text;
    case 'starting':
    case 'going':
    case 'none':
      return undefined;
  }
}

/** La barre « Rouler » pendant le départ : « Départ… » à la place du libellé, la ligne, et « Annuler » ou non. */
export interface BarState {
  departing: boolean;
  text: string | undefined;
  cancel: boolean;
}

export function barState(line: WaitLine): BarState {
  const departing = line.kind !== 'none' && line.kind !== 'notice';
  const cancel = line.kind === 'starting' || line.kind === 'pedal' || line.kind === 'world' || line.kind === 'friend';
  return { departing, text: waitLineText(line), cancel };
}

/** Le calque blanc, au-dessus des deux scènes. */
export class DepartureWhiteView {
  constructor(private readonly el: HTMLElement = byId('departure-white')) {}

  /** Monte jusqu'à `WHITE_PEAK` en `ms` ; se tient à la fin. */
  fadeIn(ms: number): Promise<void> {
    return this.fade(WHITE_PEAK, ms, 'ease-in');
  }

  /** Redescend jusqu'à 0 en `ms` ; se tient à la fin. */
  fadeOut(ms: number): Promise<void> {
    return this.fade(0, ms, 'ease-out');
  }

  private fade(to: number, ms: number, easing: string): Promise<void> {
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const duration = reduced ? ms / 2 : ms;
    return new Promise<void>((resolve) => {
      let done = false;
      let backup = 0;
      const finish = (): void => {
        if (done) return;
        done = true;
        window.clearTimeout(backup);
        this.el.removeEventListener('transitionend', onEnd);
        resolve();
      };
      const onEnd = (e: Event): void => {
        if (e.target === this.el && (e as TransitionEvent).propertyName === 'opacity') finish();
      };
      this.el.addEventListener('transitionend', onEnd);
      backup = window.setTimeout(finish, duration + 50);
      this.el.style.transition = `opacity ${duration}ms ${easing}`;
      this.el.style.opacity = String(to);
    });
  }
}

/** La barre « Rouler » de l'accueil pendant le départ ; « Annuler » appelle `cancel`. */
export class DepartureBarView {
  private noticeTimer = 0;
  private readonly ride = byId('home-ride');
  private readonly label = byId('home-ride-label');
  private readonly departing = byId('home-ride-departing');
  private readonly line = byId('departure-line');
  private readonly cancelButton = byId('departure-cancel');

  constructor(private readonly cancel: () => void) {
    this.cancelButton.addEventListener('click', () => this.cancel());
  }

  show(line: WaitLine): void {
    window.clearTimeout(this.noticeTimer);
    const state = barState(line);
    this.ride.toggleAttribute('data-departing', state.departing);
    this.ride.setAttribute('aria-busy', String(state.departing));
    this.label.hidden = state.departing;
    this.departing.hidden = !state.departing;
    this.line.textContent = state.text ?? '';
    this.line.hidden = state.text === undefined;
    this.cancelButton.hidden = !state.cancel;
    if (line.kind === 'notice') {
      this.noticeTimer = window.setTimeout(() => this.show({ kind: 'none' }), NOTICE_MS);
    }
  }
}

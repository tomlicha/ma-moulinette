/**
 * Le rideau de la porte du garage et ce qu'on voit derrière (docs/design/accueil-garage.md). Des règles seules, testées
 * sans moteur de rendu.
 */

/**
 * La porte pendant un départ (docs/superpowers/specs/2026-12-08-porte-sur-le-monde-design.md). `off` : le dehors
 * générique et son éblouissement. `closed` : le rideau descend et reste baissé. `open` : il se lève sur ce qui est dessous
 * (la route, dans le canevas d'en dessous) : fond et ouverture transparents.
 */
export type PortalState = 'off' | 'closed' | 'open';

/** Où va le rideau : levé (1), sauf quand le départ le retient baissé (0) le temps que le monde soit prêt. */
export const doorTarget = (portal: PortalState, departing: boolean): 0 | 1 => (portal === 'closed' && departing ? 0 : 1);

/** Le dehors générique se dessine : tant que le rideau n'a pas fini de descendre, et jamais sur la route. */
export const outsideShown = (portal: PortalState, lift: number): boolean => portal === 'off' || (portal === 'closed' && lift > 0);

/** Vitesse du rideau, en ouvertures par seconde. */
export const DOOR_RATE = 1.4;

/**
 * Le rideau dans le temps. Une descente commencée se finit : la route peut être prête avant qu'il soit baissé, et lever
 * le rideau à ce moment-là faisait disparaître le dehors d'un coup, la porte encore ouverte.
 */
export class Doorway {
  /** Part levée : 0 fermé, 1 ouvert. */
  lift = 1;
  private portal: PortalState = 'off';
  private departing = false;
  /** Il descend et n'est pas encore en bas. */
  private dropping = false;

  setPortal(s: PortalState): void {
    this.portal = s;
    if (s === 'off') this.dropping = false;
  }

  /** Avance de `dtS`. */
  step(departing: boolean, dtS: number): void {
    this.departing = departing;
    if (!departing) this.dropping = false;
    else if (this.portal === 'closed') this.dropping = true;
    const target = this.target;
    this.lift += Math.sign(target - this.lift) * Math.min(Math.abs(target - this.lift), dtS * DOOR_RATE);
    if (this.lift === 0) this.dropping = false;
  }

  /** Le dehors générique se dessine. */
  get outside(): boolean {
    return outsideShown(this.state, this.lift);
  }

  get moving(): boolean {
    return Math.abs(this.lift - this.target) > 1e-3;
  }

  private get state(): PortalState {
    return this.dropping && this.portal === 'open' ? 'closed' : this.portal;
  }

  private get target(): 0 | 1 {
    return doorTarget(this.state, this.departing);
  }
}

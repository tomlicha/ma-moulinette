/**
 * Le rideau de la porte du garage et ce qu'on voit derrière (docs/superpowers/specs/2026-12-09-porte-monde-vivant-design.md).
 * Des règles seules, testées sans moteur de rendu.
 */

/**
 * `off` : levé sur le décor peint (monde indisponible). `closed` : il descend et reste baissé (le monde se prépare).
 * `open` : levé sur ce qui est dessous (la route, dans le canevas d'en dessous) : fond et ouverture transparents.
 */
export type PortalState = 'off' | 'closed' | 'open';

/** Vitesse du rideau, en ouvertures par seconde. */
export const DOOR_RATE = 1.4;

export class Doorway {
  /** Part levée : 0 fermé, 1 ouvert. */
  lift = 1;
  private portal: PortalState = 'off';
  /** La route est derrière : elle le reste pendant la descente. */
  private world = false;
  /** Il descend et n'est pas encore en bas. */
  private dropping = false;

  setPortal(s: PortalState): void {
    this.portal = s;
    if (s === 'closed') this.dropping = this.lift > 0;
    if (s === 'off') {
      this.dropping = false;
      this.world = false;
    }
    if (s === 'open' && !this.dropping) this.world = true;
  }

  /** Baissé d'un coup (la scène vient de naître : le monde n'est pas encore montré). */
  shut(): void {
    this.portal = 'closed';
    this.lift = 0;
    this.world = false;
    this.dropping = false;
  }

  /** Avance de `dtS`. Une descente commencée se finit avant de se relever sur autre chose. */
  step(dtS: number): void {
    const target = this.target;
    this.lift += Math.sign(target - this.lift) * Math.min(Math.abs(target - this.lift), dtS * DOOR_RATE);
    if (this.lift === 0 && this.dropping) {
      this.dropping = false;
      if (this.portal === 'open') this.world = true;
    }
  }

  get down(): boolean {
    return this.lift === 0;
  }

  /** La route dessous se voit par l'ouverture. */
  get see(): boolean {
    return this.world && this.lift > 0;
  }

  /** Le décor peint se dessine. */
  get decor(): boolean {
    return !this.world && this.lift > 0;
  }

  get moving(): boolean {
    return Math.abs(this.lift - this.target) > 1e-3;
  }

  private get target(): 0 | 1 {
    return this.dropping || this.portal === 'closed' ? 0 : 1;
  }
}

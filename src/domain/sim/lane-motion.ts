/**
 * Le mouvement d'un coureur vers sa place en travers de la route : une courbe en S, sans à-coup au départ ni à
 * l'arrivée. Il s'écarte tout de suite, mais ne se rabat que si la demande tient, pour ne pas faire de va-et-vient.
 * Calcul pur. Voir docs/design/depassements.md.
 */
import { LEFT_LIMIT_M, RIGHT_EDGE_M } from './lane-fit';

/** Raideur de la courbe, en 1/s : un déport d'un pas est fait aux trois quarts en 1 s, fini vers 1,6 s. */
const RATE = 4;
const MOVE_MAX_MS = 1.5;
/** Temps pendant lequel un retour vers sa place doit être demandé avant d'être suivi, en s. */
const REST_DELAY_S = 0.8;
/** Une cible plus proche de sa place que la précédente d'au moins cela est un retour, en m. */
const RETURN_M = 0.05;

export class LaneMotion {
  private offset: number;
  private speed = 0;
  /** La cible suivie, et la même lissée : sans ce lissage, le déport partirait avec une secousse. */
  private held: number;
  private eased: number;
  private returningS = 0;

  constructor(startM: number) {
    this.offset = this.held = this.eased = startM;
  }

  get offsetM(): number {
    return this.offset;
  }

  /** Vitesse en travers, en m/s, positive vers la gauche. */
  get velocityMs(): number {
    return this.speed;
  }

  /** Suit `targetM` telle quelle (elle glisse déjà), sans dépasser la vitesse en travers d'un coureur. */
  follow(dtS: number, targetM: number): void {
    const most = MOVE_MAX_MS * dtS;
    const step = Math.max(-most, Math.min(most, targetM - this.offset));
    this.offset += step;
    this.speed = dtS > 0 ? step / dtS : 0;
    this.held = this.eased = this.offset;
    this.returningS = 0;
  }

  /** Avance de `dtS` secondes vers `targetM` ; `restM` : sa place quand il ne double personne. */
  step(dtS: number, targetM: number, restM: number): void {
    // Un retour se rapproche de sa place sans la franchir : aller de l'autre côté, c'est faire de la place, tout de suite.
    const returning = Math.abs(targetM - restM) < Math.abs(this.held - restM) - RETURN_M && (targetM - restM) * (this.held - restM) >= 0;
    this.returningS = returning ? this.returningS + dtS : 0;
    if (!returning || this.returningS >= REST_DELAY_S) this.held = targetM;

    this.eased += (this.held - this.eased) * (1 - Math.exp(-dtS * RATE));
    this.speed += (RATE * RATE * (this.eased - this.offset) - 2 * RATE * this.speed) * dtS;
    this.speed = Math.max(-MOVE_MAX_MS, Math.min(MOVE_MAX_MS, this.speed));
    this.offset += this.speed * dtS;
    const inside = Math.max(RIGHT_EDGE_M, Math.min(LEFT_LIMIT_M, this.offset));
    if (inside !== this.offset) {
      this.offset = inside;
      this.speed = 0;
    }
  }
}

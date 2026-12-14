/** Écart au-delà duquel on saute à la position reçue au lieu de la rejoindre (reprise, recalage de groupe), en m. */
const JUMP_M = 30;
/** Sans nouvelles, la position reçue n'est plus prolongée au-delà, en s. */
const MAX_AGE_S = 0.5;
/** Vitesse du recalage sur la position reçue, en 1/s. */
const PULL_RATE = 3;

/**
 * La distance affichée. La simulation ne publie la sienne que 10 fois par seconde : la viser telle quelle ferait onduler
 * la vitesse de la route à chaque publication. On vise donc la position reçue **prolongée** du temps écoulé depuis.
 */
export class SmoothDistance {
  distanceM = 0;
  private aimM = 0;
  private aimAtMs = 0;

  /** La simulation est à `distanceM` à l'instant `atMs` (même horloge que `step`). */
  sync(distanceM: number, atMs: number): void {
    this.aimM = distanceM;
    this.aimAtMs = atMs;
    if (Math.abs(distanceM - this.distanceM) > JUMP_M) this.distanceM = distanceM;
  }

  /** Revient au départ, sans glisser. */
  reset(): void {
    this.distanceM = 0;
    this.aimM = 0;
  }

  /** Une image : avance de `dtS` à `rateMs` (m/s) et se recale en douceur. */
  step(nowMs: number, dtS: number, rateMs: number): void {
    // Un peu négatif permis : l'horodatage d'une image peut précéder la position reçue juste avant elle.
    const ageS = Math.min(MAX_AGE_S, Math.max(-0.1, (nowMs - this.aimAtMs) / 1000));
    this.distanceM += rateMs * dtS;
    this.distanceM += (this.aimM + rateMs * ageS - this.distanceM) * Math.min(1, dtS * PULL_RATE);
  }
}

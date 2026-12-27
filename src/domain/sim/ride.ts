import { DEFAULT_RIDER, step, type RiderParams } from './physics';
import type { Course } from '../course/course';

/**
 * Pas de simulation fixe : le résultat ne dépend pas de la cadence d'appel de `advance`.
 * Le temps est compté en millisecondes entières pour qu'aucune erreur d'arrondi flottant ne change le nombre de pas.
 */
export const STEP_MS = 50;
const STEP_S = STEP_MS / 1000;
/** Plafond de rattrapage après un onglet en veille : au-delà, le temps écoulé est abandonné. */
const MAX_CATCHUP_MS = 1000;

/**
 * Sur un home trainer le vélo est à l'arrêt : quand le cycliste cesse de pédaler, la roue libre de la route
 * (plus de 30 s pour s'arrêter à 36 km/h) paraît fausse. Passé `IDLE_DELAY_S` sans puissance, il freine.
 * Pas de freinage en descente, où la gravité le fait réellement avancer.
 */
const IDLE_POWER_W = 5;
const IDLE_DELAY_S = 1.5;
const IDLE_BRAKE_MS2 = 2.5;
const DESCENT_GRADE_PCT = -2;

export interface RideSnapshot {
  speedKmh: number;
  distanceM: number;
  gradePct: number;
  altitudeM: number;
  elapsedS: number;
  /** Dans un ascenseur : avancement de la montée, de 0 à 1. */
  liftProgress?: number;
}

/** Sortie virtuelle : intègre la puissance mesurée le long d'un parcours (boucle, ou trajet sur un réseau routier). */
export class Ride {
  private v = 0;
  private dist = 0;
  private steps = 0;
  private idleSteps = 0;
  private accMs = 0;
  private draft = 0;
  private flat = false;

  /** `startM` : où l'on part sur le trajet, en m (on rejoint une balade en route). */
  constructor(
    readonly route: Course,
    readonly rider: RiderParams = DEFAULT_RIDER,
    startM = 0,
  ) {
    this.dist = startM;
  }

  /**
   * Part de la traînée de l'air épargnée par l'aspiration derrière un autre coureur (0 à 1), à rafraîchir quand les autres
   * bougent. Elle reste appliquée aux pas suivants : mettre 0 pour la rouler seul.
   */
  setDraft(reduction: number): void {
    this.draft = Math.min(1, Math.max(0, reduction));
  }

  /**
   * Roule à plat : la pente du parcours est ignorée (vitesse, pente publiée), comme si la route était horizontale.
   * Reste appliqué aux pas suivants : mettre `false` pour retrouver la pente. Sert au palier en roue libre d'une séance.
   */
  setFlat(flat: boolean): void {
    this.flat = flat;
  }

  /** Fait avancer la simulation de `dtS` secondes réelles avec la puissance maintenue `powerW`. */
  advance(dtS: number, powerW: number): RideSnapshot {
    this.accMs += Math.min(Math.max(0, Math.round(dtS * 1000)), MAX_CATCHUP_MS);
    while (this.accMs >= STEP_MS) {
      this.route.update?.(this.dist); // un trajet valide ici ses carrefours, avant que la pente en dépende
      // Dans un ascenseur, la cabine monte en un temps fixe : le cycliste pédale à plat, sa vitesse ne la presse pas.
      const lift = this.route.liftAt?.(this.dist);
      const grade = lift || this.flat ? 0 : this.route.gradeAt(this.dist);
      this.idleSteps = powerW <= IDLE_POWER_W ? this.idleSteps + 1 : 0;
      const idle = this.idleSteps * STEP_S >= IDLE_DELAY_S && grade > DESCENT_GRADE_PCT;
      const r = step(this.v, powerW, grade, STEP_S, this.rider, 0, idle ? IDLE_BRAKE_MS2 : 0, this.draft);
      this.v = r.v;
      this.dist += lift ? (lift.lengthM / lift.durationS) * STEP_S : r.dist;
      this.steps++;
      this.accMs -= STEP_MS;
    }
    return this.snapshot();
  }

  /**
   * L'état de la sortie. `aheadS` : temps écoulé depuis le dernier pas joué ; la position est prolongée d'autant, à la
   * vitesse du moment, sans rien changer à la simulation.
   */
  snapshot(aheadS = 0): RideSnapshot {
    const lift = this.route.liftAt?.(this.dist);
    const distanceM = this.dist + (lift ? lift.lengthM / lift.durationS : this.v) * aheadS;
    return {
      speedKmh: this.v * 3.6,
      distanceM,
      gradePct: lift || this.flat ? 0 : this.route.gradeAt(this.dist),
      altitudeM: this.route.altitudeAt(this.dist),
      elapsedS: this.steps * STEP_S,
      ...(lift ? { liftProgress: lift.progress } : {}),
    };
  }
}

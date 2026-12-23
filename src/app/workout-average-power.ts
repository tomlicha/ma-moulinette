import type { WorkoutSession } from './workout-session';

/** Ce que vaut au plus un pas : après une pause, l'écart depuis le pas précédent ne compte pas. */
const MAX_STEP_MS = 1000;
/** Ce que vaut le premier pas, qui n'a pas de précédent. */
const FIRST_STEP_MS = 250;

/**
 * La puissance moyenne depuis le début de la séance. Elle ne compte que quand la séance avance (`stepped` se tait en
 * pause) et pèse chaque mesure par sa durée ; la roue libre (0 W) compte, comme au récapitulatif.
 */
export class WorkoutAveragePower {
  private joules = 0;
  private durationMs = 0;
  private lastMs?: number;

  constructor(
    session: Pick<WorkoutSession, 'on'>,
    powerW: () => number,
    clock: () => number = () => performance.now(),
  ) {
    session.on('started', () => {
      this.joules = 0;
      this.durationMs = 0;
      this.lastMs = undefined;
    });
    session.on('stepped', () => {
      const now = clock();
      const ms = this.lastMs === undefined ? FIRST_STEP_MS : Math.min(now - this.lastMs, MAX_STEP_MS);
      this.lastMs = now;
      this.joules += (powerW() * ms) / 1000;
      this.durationMs += ms;
    });
  }

  /** En watts, arrondie ; `undefined` tant que la séance n'a pas avancé. */
  get averageW(): number | undefined {
    return this.durationMs ? Math.round((this.joules * 1000) / this.durationMs) : undefined;
  }
}

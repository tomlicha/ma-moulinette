import type { Course } from '../course/course';
import { STEP_MS, type RideSnapshot } from '../sim/ride';
import { gradeAdjustedSpeed, kcal, metabolicPowerW, runningPowerW, type Gait } from './energetics';
import { paceFromSpeed } from './pace';
import { DEFAULT_RUNNER, type RunnerParams } from './runner-params';
import { estimatedCadence, nextGait, stepLength } from './stride';

const STEP_S = STEP_MS / 1000;
/** Plafond de rattrapage après un onglet en veille, comme pour la sortie à vélo. */
const MAX_CATCHUP_MS = 1000;
/** Au-delà de 12 m/s (43 km/h), la mesure est fausse : personne ne court aussi vite. */
export const MAX_RUN_SPEED_MS = 12;
/**
 * La vitesse du monde suit la mesure sans à-coups : une bande de tapis met plusieurs secondes à changer d'allure et un
 * capteur de foulée saute d'une lecture à l'autre. Accélération et freinage bornés, en m/s².
 */
const ACCEL_MS2 = 2;
const DECEL_MS2 = 3;

/** Ce que les capteurs disent du coureur à un instant. */
export interface RunInput {
  /** Vitesse de la bande du tapis ou du capteur de foulée (déjà étalonnée), en m/s ; 0 sans mesure fraîche. */
  speedMs: number;
  /** Cadence mesurée, en pas par minute ; absente ou nulle, elle est estimée d'après la vitesse et la taille. */
  cadenceSpm?: number;
  /**
   * Inclinaison réelle de la bande, en %, si le tapis la donne. L'effort (énergie, puissance, allure ajustée) se calcule
   * sur elle : c'est la pente sous les pieds du coureur, pas celle du monde. Absente, la bande est supposée à plat.
   */
  inclinePct?: number;
}

export interface RunSnapshot extends RideSnapshot {
  /** Allure, en s/km ; absente à l'arrêt. */
  paceSPerKm?: number;
  /** Allure ajustée à la pente de la bande : celle qu'on tiendrait à plat pour le même effort. */
  gradeAdjustedPaceSPerKm?: number;
  gait: Gait;
  /** Cadence en pas par minute, mesurée ou estimée ; 0 à l'arrêt. */
  cadenceSpm: number;
  cadenceEstimated: boolean;
  /** Longueur de pas, en m. */
  stepLengthM?: number;
  /**
   * Avancement dans le cycle de foulée (deux pas), de 0 à 1 : 0 au contact du pied gauche, 0,5 à celui du droit.
   * L'avatar s'anime dessus comme le cycliste sur l'angle des manivelles.
   */
  gaitPhase: number;
  /** Puissance de course estimée, en W. */
  powerW: number;
  /** Énergie dépensée depuis le départ, en kcal (nette, au-delà du repos). */
  energyKcal: number;
}

/**
 * Course virtuelle : la bande du tapis (ou le capteur de foulée) impose la vitesse, et la simulation la reporte sur le
 * parcours. Contrairement au vélo, aucune résistance à calculer : une côte du monde ne ralentit pas le coureur, dont
 * la bande tourne à la même vitesse. Elle se sent seulement si le tapis suit le relief (`inclinePct`).
 */
export class Run {
  private v = 0;
  private dist = 0;
  private steps = 0;
  private accMs = 0;
  private gait: Gait = 'stand';
  private cadence = 0;
  private cadenceEstimated = true;
  private phase = 0;
  private energyJ = 0;
  private effortGrade = 0;

  constructor(
    readonly route: Course,
    readonly runner: RunnerParams = DEFAULT_RUNNER,
  ) {}

  /** Fait avancer la simulation de `dtS` secondes réelles avec la mesure `input` maintenue. */
  advance(dtS: number, input: RunInput): RunSnapshot {
    const target = Number.isFinite(input.speedMs) ? Math.min(MAX_RUN_SPEED_MS, Math.max(0, input.speedMs)) : 0;
    const measuredCadence = input.cadenceSpm !== undefined && input.cadenceSpm > 0 ? input.cadenceSpm : undefined;
    this.effortGrade = input.inclinePct !== undefined && Number.isFinite(input.inclinePct) ? input.inclinePct : 0;
    this.accMs += Math.min(Math.max(0, Math.round(dtS * 1000)), MAX_CATCHUP_MS);
    while (this.accMs >= STEP_MS) {
      this.route.update?.(this.dist);
      const lift = this.route.liftAt?.(this.dist);
      const prev = this.v;
      this.v += Math.min(ACCEL_MS2 * STEP_S, Math.max(-DECEL_MS2 * STEP_S, target - this.v));
      this.gait = nextGait(this.gait, this.v, this.runner.heightM);
      this.cadenceEstimated = this.gait === 'stand' || measuredCadence === undefined;
      this.cadence = this.gait === 'stand' ? 0 : (measuredCadence ?? estimatedCadence(this.v, this.gait, this.runner.heightM));
      // Un cycle de foulée compte deux pas.
      this.phase = (this.phase + (this.cadence / 120) * STEP_S) % 1;
      this.energyJ += metabolicPowerW(this.v, this.effortGrade, this.runner.massKg, this.gait) * STEP_S;
      // Dans un ascenseur, la cabine monte en un temps fixe : le coureur trottine sur place.
      this.dist += lift ? (lift.lengthM / lift.durationS) * STEP_S : 0.5 * (prev + this.v) * STEP_S;
      this.steps++;
      this.accMs -= STEP_MS;
    }
    return this.snapshot();
  }

  snapshot(): RunSnapshot {
    const lift = this.route.liftAt?.(this.dist);
    const pace = paceFromSpeed(this.v);
    const gap = paceFromSpeed(gradeAdjustedSpeed(this.v, this.effortGrade));
    const stepM = stepLength(this.v, this.cadence);
    return {
      speedKmh: this.v * 3.6,
      distanceM: this.dist,
      gradePct: lift ? 0 : this.route.gradeAt(this.dist),
      altitudeM: this.route.altitudeAt(this.dist),
      elapsedS: this.steps * STEP_S,
      ...(lift ? { liftProgress: lift.progress } : {}),
      ...(pace !== undefined ? { paceSPerKm: pace } : {}),
      ...(pace !== undefined && gap !== undefined ? { gradeAdjustedPaceSPerKm: gap } : {}),
      gait: this.gait,
      cadenceSpm: this.cadence,
      cadenceEstimated: this.cadenceEstimated,
      ...(stepM !== undefined ? { stepLengthM: stepM } : {}),
      gaitPhase: this.phase,
      powerW: runningPowerW(this.v, this.effortGrade, this.runner.massKg, this.gait),
      energyKcal: kcal(this.energyJ),
    };
  }
}

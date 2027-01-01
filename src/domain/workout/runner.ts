import { tr } from '../../shared/i18n/tr';
import { speedFromPace } from '../run/pace';
import { DEFAULT_RUNNER } from '../run/runner-params';
import { targetWatts, totalDurationS, WorkoutParseError, type Workout, type WorkoutStep } from './model';
import { parseErgMrc } from './parse-erg';
import { parseZwo } from './parse-zwo';
import { zoneOf, type Zone } from './profile';
import { targetFraction } from './scale';

/** Marge des comparaisons : des pas de 0,1 s additionnés ne tombent pas juste sur la durée du palier. */
const EPS = 1e-6;

/** Choisit le lecteur d'après l'extension, à défaut d'après le contenu. */
export function parseWorkout(fileName: string, text: string): Workout {
  const ext = fileName.toLowerCase().match(/\.(zwo|erg|mrc)$/)?.[1];
  if (ext === 'zwo' || (!ext && /<workout_file|<workout\b/i.test(text))) return parseZwo(text);
  if (ext === 'erg' || ext === 'mrc' || /\[COURSE HEADER\]/i.test(text)) return parseErgMrc(text, fileName);
  throw new WorkoutParseError(tr('Format non reconnu : .zwo, .erg ou .mrc attendu'));
}

export interface WorkoutState {
  done: boolean;
  stepIndex: number;
  step: WorkoutStep;
  /** Avancée dans le palier, en s. Sur un palier à la distance, la part courue rapportée à sa durée estimée. */
  stepElapsedS: number;
  /** Reste du palier, en s ; sur un palier à la distance, une estimation à l'allure visée. */
  stepRemainingS: number;
  /** Consigne fixe ou rampe, `undefined` sur un palier libre ou une plage sans ERG. */
  targetW?: number;
  /** Plage de puissance à suivre manuellement, sans engager l'ERG. */
  targetRangeW?: { fromW: number; toW: number };
  /** Cadence interval to follow manually. */
  targetCadenceRangeRpm?: { fromRpm: number; toRpm: number };
  next?: WorkoutStep;
  nextTargetW?: number;
  /** Course à pied : vitesse visée, en m/s, intensité comprise ; absente sur un palier libre. */
  targetSpeedMs?: number;
  /** Course à pied : vitesse visée au début du palier suivant, en m/s. */
  nextTargetSpeedMs?: number;
  /** Course à pied, palier à la distance : sa distance et ce qu'il en reste, en m. */
  stepDistanceM?: number;
  stepRemainingM?: number;
  /** Position dans la séance prévue, en s : un palier à la distance compte pour sa part courue. */
  elapsedS: number;
  totalS: number;
  message?: string;
}

/**
 * Déroule une séance, palier après palier. Aucun accès au trainer : l'appelant lit `targetW` et décide de l'envoyer.
 * Un palier se termine au bout de sa durée ou, en course à pied, de sa distance (`distanceM`) : `advance` reçoit le temps
 * écoulé et la distance parcourue depuis l'appel précédent. Mettre en pause, c'est ne plus appeler `advance`.
 *
 * En course à pied, les consignes sont des vitesses (`targetSpeedMs`), part de la vitesse au seuil ; `targetW` reste vide.
 */
export class WorkoutRunner {
  private index = 0;
  /** Temps et distance faits dans le palier en cours. */
  private stepS = 0;
  private stepM = 0;
  private readonly starts: number[] = [];
  readonly totalS: number;
  private readonly run: boolean;

  constructor(
    readonly workout: Workout,
    public ftpW: number,
    /** Multiplicateur des consignes (1 = séance telle quelle), réglable en cours de route. */
    public intensity = 1,
    /** Course à pied : allure au seuil, en s/km, base des vitesses visées. */
    public thresholdPaceSPerKm = DEFAULT_RUNNER.thresholdPaceSPerKm,
  ) {
    let t = 0;
    for (const s of workout.steps) {
      this.starts.push(t);
      t += s.durationS;
    }
    this.totalS = totalDurationS(workout);
    this.run = workout.sport === 'run';
  }

  /** Avance de `dtS` secondes et de `dM` mètres (la distance ne compte que sur un palier à la distance). */
  advance(dtS: number, dM = 0): WorkoutState {
    const steps = this.workout.steps;
    let t = Math.max(0, dtS);
    let m = Math.max(0, dM);
    while (this.index < steps.length) {
      const step = steps[this.index]!;
      if (step.distanceM !== undefined) {
        this.stepS += t;
        this.stepM += m;
        if (this.stepM < step.distanceM - EPS) break;
        const over = this.stepM - step.distanceM; // ce qui dépasse compte pour le palier suivant, s'il est à la distance
        this.nextStep();
        t = 0;
        m = over;
      } else {
        if (this.stepS + t < step.durationS - EPS) {
          this.stepS += t;
          break;
        }
        t = Math.max(0, t - (step.durationS - this.stepS));
        this.nextStep();
        m = 0;
      }
    }
    return this.state();
  }

  private nextStep(): void {
    this.index++;
    this.stepS = 0;
    this.stepM = 0;
  }

  /** Se place à `elapsedS` depuis le début (séance rythmée par une horloge extérieure : séance de groupe), entre 0 et la durée. */
  seek(elapsedS: number): WorkoutState {
    const t = Math.min(this.totalS, Math.max(0, elapsedS));
    if (t >= this.totalS) {
      this.index = this.workout.steps.length;
      this.stepS = this.stepM = 0;
      return this.state();
    }
    this.index = this.indexAt(t);
    const step = this.workout.steps[this.index]!;
    this.stepS = t - this.starts[this.index]!;
    this.stepM = step.distanceM !== undefined ? (this.stepS / (step.durationS || 1)) * step.distanceM : 0;
    return this.state();
  }

  /**
   * Passe au bloc suivant : un palier seul, ou, dans une répétition (30 s / 40 s × 3), tout le reste de la répétition
   * (on ne s'arrête pas à l'intervalle d'après). Sur le dernier bloc, termine la séance.
   */
  skip(): WorkoutState {
    this.index = this.blockEnd(Math.min(this.index, this.workout.steps.length - 1));
    this.stepS = this.stepM = 0;
    return this.state();
  }

  /** Indice du premier palier après le bloc qui contient le palier `i` (une répétition = paires effort/récupération identiques). */
  private blockEnd(i: number): number {
    const steps = this.workout.steps;
    const same = (a: WorkoutStep, b: WorkoutStep) =>
      a.kind === b.kind && a.durationS === b.durationS && a.distanceM === b.distanceM && JSON.stringify(a.target) === JSON.stringify(b.target);
    const isPair = (k: number) => steps[k]?.kind === 'on' && steps[k + 1]?.kind === 'off';
    let j = i;
    while (j > 0 && (steps[j - 1]!.kind === 'on' || steps[j - 1]!.kind === 'off')) j--; // début de la suite effort/récupération
    while (j < steps.length) {
      if (!isPair(j)) {
        if (j >= i) return j + 1;
        j++;
        continue;
      }
      let k = j + 2;
      while (isPair(k) && same(steps[k]!, steps[j]!) && same(steps[k + 1]!, steps[j + 1]!)) k += 2;
      if (i < k) return k;
      j = k;
    }
    return steps.length;
  }

  /** Vitesse visée sur `step` à `t` secondes de son début, en m/s ; `undefined` sur un palier libre. */
  private speedAt(step: WorkoutStep, t: number): number | undefined {
    const f = targetFraction(step, t);
    return f === undefined ? undefined : f * speedFromPace(this.thresholdPaceSPerKm) * this.intensity;
  }

  /** Zone d'effort au début du palier `i`, intensité comprise ; `free` sur un palier libre et en course. */
  zoneAt(i: number): Zone {
    const w = this.run ? undefined : targetWatts(this.workout.steps[i]!, 0, this.ftpW, this.intensity);
    return w === undefined || this.ftpW <= 0 ? 'free' : zoneOf(w / this.ftpW);
  }

  state(): WorkoutState {
    const steps = this.workout.steps;
    const done = this.index >= steps.length;
    const i = done ? steps.length - 1 : this.index;
    const step = steps[i]!;
    const byDistance = step.distanceM !== undefined;
    const stepElapsedS = done
      ? step.durationS
      : byDistance
        ? Math.min(1, this.stepM / step.distanceM!) * step.durationS
        : Math.min(step.durationS, this.stepS);
    const elapsed = done ? this.totalS : this.starts[i]! + stepElapsedS;
    const next = steps[i + 1];
    const message = this.workout.messages.find((m) => elapsed >= m.atS && elapsed < m.atS + m.durationS)?.text;
    const run = this.run;
    const target = step.target;
    return {
      done,
      stepIndex: i,
      step,
      stepElapsedS,
      stepRemainingS: step.durationS - stepElapsedS,
      targetW: done || run || step.targetRange ? undefined : targetWatts(step, stepElapsedS, this.ftpW, this.intensity),
      targetRangeW: !done && !run && step.targetRange && target.kind !== 'free' ? {
        fromW: Math.round((target.kind === 'ftp' ? target.from * this.ftpW : target.from) * this.intensity),
        toW: Math.round((target.kind === 'ftp' ? target.to * this.ftpW : target.to) * this.intensity),
      } : undefined,
      targetCadenceRangeRpm: !done && step.cadenceRpmTo !== undefined ? {
        fromRpm: step.cadenceRpm ?? step.cadenceRpmTo,
        toRpm: step.cadenceRpmTo,
      } : undefined,
      next,
      nextTargetW: next && !run ? targetWatts(next, 0, this.ftpW, this.intensity) : undefined,
      ...(run && !done ? { targetSpeedMs: this.speedAt(step, stepElapsedS) } : {}),
      ...(run && next ? { nextTargetSpeedMs: this.speedAt(next, 0) } : {}),
      ...(byDistance ? { stepDistanceM: step.distanceM, stepRemainingM: done ? 0 : Math.max(0, step.distanceM! - this.stepM) } : {}),
      elapsedS: elapsed,
      totalS: this.totalS,
      message,
    };
  }

  private indexAt(t: number): number {
    let i = 0;
    while (i + 1 < this.starts.length && this.starts[i + 1]! <= t) i++;
    return i;
  }
}

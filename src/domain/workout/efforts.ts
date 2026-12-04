import { targetWatts, type Workout, type WorkoutStep } from './model';

/** Ce qu'il faut d'une seconde de sortie pour juger les blocs d'effort. */
export interface EffortSample {
  powerW?: number;
  /** Consigne de la séance à cet instant, en W. */
  targetW?: number;
  /** Rang du palier en cours dans la séance. */
  stepIndex?: number;
}

/** Seuil de « bloc tenu » : puissance moyenne / consigne moyenne. */
const HELD_RATIO = 0.95;
/** Un palier est mené au bout s'il a été roulé au moins sur cette part de sa durée (un palier passé ne compte pas). */
const DONE_RATIO = 0.9;
/** Secondes de début de palier écartées du calcul : le temps que le trainer atteigne la consigne. */
const RAMP_IN_S = 5;
/** En dessous de cette part de la FTP, un palier n'est pas un effort (tempo et au-dessus, comme `effortSeconds`). */
const EFFORT_FRACTION = 0.76;
const NOT_EFFORTS: WorkoutStep['kind'][] = ['warmup', 'cooldown', 'off', 'free'];

const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : undefined);

/** Un palier est un effort s'il a une consigne d'au moins le tempo et n'est ni échauffement, ni récupération, ni retour au calme. */
export function isEffort(step: WorkoutStep, ftpW: number): boolean {
  if (NOT_EFFORTS.includes(step.kind)) return false;
  const a = targetWatts(step, 0, ftpW);
  const b = targetWatts(step, step.durationS, ftpW);
  return a !== undefined && b !== undefined && (a + b) / 2 / ftpW >= EFFORT_FRACTION;
}

/** Blocs d'effort de la séance et combien ont été tenus, d'après le palier noté dans chaque échantillon. */
export function effortsOf(w: Workout, ftpW: number, samples: EffortSample[]): { held: number; total: number } | undefined {
  let total = 0;
  let held = 0;
  w.steps.forEach((step, i) => {
    if (!isEffort(step, ftpW)) return;
    total++;
    const mine = samples.filter((s) => s.stepIndex === i);
    if (mine.length < DONE_RATIO * step.durationS) return;
    const skip = Math.min(RAMP_IN_S, Math.floor(mine.length * 0.15));
    const kept = mine.slice(skip);
    const p = avg(kept.map((s) => s.powerW ?? 0));
    const t = avg(kept.map((s) => s.targetW).filter((x): x is number => x !== undefined));
    if (p !== undefined && t !== undefined && t > 0 && p >= HELD_RATIO * t) held++;
  });
  return total ? { held, total } : undefined;
}

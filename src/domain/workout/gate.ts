import type { Zone } from './profile';
import type { WorkoutRunner, WorkoutState } from './runner';

/** Portée de vue : une porte apparaît dès que sa distance estimée y entre, en m. */
export const GATE_VIEW_M = 600;
/** Une porte déjà visible le reste jusqu'ici : sans cette marge, elle clignoterait quand la vitesse change. */
export const GATE_KEEP_M = 750;
/** Vitesse plancher de l'estimation, en m/s : à l'arrêt, la porte reste devant au lieu de coller au cycliste. */
const MIN_SPEED_MS = 2;

export interface IntervalGate {
  /** Numéro du palier que la porte ouvre (le nombre de paliers pour l'arrivée) : une nouvelle valeur, une nouvelle porte. */
  key: number;
  /** Zone d'effort du palier qui commence, qui donne la couleur de la porte. */
  zone: Zone;
  /** Distance restant à parcourir jusqu'à la porte, estimée à la vitesse du moment, en m. */
  aheadM: number;
  /** Porte d'arrivée : la fin du dernier palier. */
  finish?: boolean;
}

/**
 * Portes à poser sur la route : une à chaque changement de palier à venir assez proche pour être vu, et une d'arrivée à
 * la fin de la séance. La séance avance au temps : chaque porte est placée là où le cycliste sera, à sa vitesse actuelle,
 * quand le palier commencera (un palier à la distance donne sa distance exacte). Rien en pause.
 */
export function upcomingGates(
  s: WorkoutState,
  runner: Pick<WorkoutRunner, 'workout' | 'zoneAt'>,
  speedKmh: number,
  paused = false,
): IntervalGate[] {
  if (paused || s.done) return [];
  const speedMs = Math.max(MIN_SPEED_MS, speedKmh / 3.6);
  const { steps } = runner.workout;
  const gates: IntervalGate[] = [];
  let aheadM = s.stepRemainingM ?? Math.max(0, s.stepRemainingS) * speedMs;
  for (let key = s.stepIndex + 1; key <= steps.length && aheadM <= GATE_KEEP_M; key++) {
    const step = steps[key];
    if (!step) {
      gates.push({ key, zone: 'free', aheadM, finish: true });
      break;
    }
    gates.push({ key, zone: runner.zoneAt(key), aheadM });
    aheadM += step.distanceM ?? step.durationS * speedMs;
  }
  return gates;
}

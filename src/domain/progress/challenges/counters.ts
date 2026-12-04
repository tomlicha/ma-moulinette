import type { CourseLoop } from '../course-loops';
import type { ScoredRide } from '../score';
import type { ChallengeCounter } from './model';

/** Les façons de compter communes à plusieurs défis. */

/** La somme, sortie après sortie. */
export function total(of: (ride: ScoredRide) => number): ChallengeCounter {
  let sum = 0;
  return (s) => (sum += of(s));
}

/** La meilleure sortie. */
export function best(of: (ride: ScoredRide) => number): ChallengeCounter {
  let top = 0;
  return (s) => (top = Math.max(top, of(s)));
}

/** Une sortie qui remplit la condition suffit. */
export function once(test: (ride: ScoredRide) => boolean): ChallengeCounter {
  return best((s) => (test(s) ? 1 : 0));
}

export const climbTotal = () => total((s) => s.ride.climbM);

export const timesRidden = (roads: readonly string[], road: string) => roads.filter((r) => r === road).length;

/** Tours complets d'une boucle dans une sortie, sans qu'une route compte deux fois ; chaque tour peut être pris en route. */
export function lapsOf(ridden: readonly string[], loop: CourseLoop): number {
  const n = loop.roads.length;
  const lapAt = (from: number) => loop.roads.some((_, turn) => loop.roads.every((__, i) => ridden[from + i] === loop.roads[(turn + i) % n]));
  let laps = 0;
  for (let from = 0; n > 0 && from + n <= ridden.length; ) {
    if (lapAt(from)) {
      laps++;
      from += n;
    } else from++;
  }
  return laps;
}

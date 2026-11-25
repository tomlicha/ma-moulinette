import type { WorkoutSource } from './library';

/** Jour civil, AAAA-MM-JJ, d'un instant, à l'heure du cycliste (celle de l'appareil). */
export function localDay(ms: number): string {
  const d = new Date(ms);
  const p2 = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
}

/**
 * Où renvoyer une sortie faite sur une séance planifiée (docs/design/recap.md, « Renvoi à la plateforme ») : roulée le jour
 * prévu, elle se pose sur la séance elle-même, qui devient réalisée ; roulée un autre jour, elle arrive comme une séance
 * nouvelle de ce jour-là, et la séance prévue reste à faire, comme lorsqu'on dépose un fichier chez la plateforme.
 */
export function planReturnTarget(source: WorkoutSource, rideStartMs: number): { workoutDay: string; workoutKey?: string } {
  const workoutDay = localDay(rideStartMs);
  return source.scheduledAt?.slice(0, 10) === workoutDay ? { workoutDay, workoutKey: source.externalId } : { workoutDay };
}

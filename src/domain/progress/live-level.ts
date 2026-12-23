import type { Challenge } from './challenges/model';
import type { CourseLoop } from './course-loops';
import { levelAt, type Level } from './level';
import { progressionOf } from './progression';
import type { RideEntry } from './ride-entry';

/** Le niveau pendant une sortie (docs/design/progression.md, « Pendant la sortie »), la sortie en cours comprise. */
export interface LiveLevel {
  level: Level;
  /** Les niveaux que les points de la sortie en cours ont fait passer, croissants. */
  passed: number[];
}

/**
 * `past` : le carnet ; `current` : la sortie en cours, telle qu'elle est en mémoire, qui remplace sa version écrite.
 * Un défi jugé à l'arrivée (`atEnd`) réussi par elle n'ajoute rien : il peut encore se défaire, et ne se dévoile pas.
 */
export function liveLevel(past: readonly RideEntry[], current: RideEntry | undefined, loops: readonly CourseLoop[], challenges?: readonly Challenge[]): LiveLevel {
  const rides = current ? [...past.filter((r) => r.id !== current.id), current] : past;
  const progression = progressionOf(rides, loops, challenges);
  const total = progression.scored.at(-1)?.total ?? 0;
  const mine = current && progression.scored.find((s) => s.ride.id === current.id);
  if (!mine) return { level: levelAt(total), passed: [] };
  const atEnd = new Set(progression.challenges.filter((c) => c.challenge.atEnd).map((c) => c.challenge.id));
  const held = mine.gains.reduce((sum, g) => sum + (g.kind === 'challenge' && atEnd.has(g.challengeId) ? g.points : 0), 0);
  const from = levelAt(mine.totalBefore).level;
  const to = levelAt(mine.totalBefore + mine.points - held).level;
  return { level: levelAt(total - held), passed: Array.from({ length: to - from }, (_, i) => from + 1 + i) };
}

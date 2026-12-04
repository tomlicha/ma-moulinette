/** Les niveaux (docs/design/progression.md) : passer du niveau n au suivant coûte 100 + 30 × (n − 1) points. */

export interface Level {
  level: number;
  /** Points déjà faits dans ce niveau, et ce qu'il en faut pour le passer. */
  into: number;
  span: number;
}

/** Points cumulés à partir desquels le niveau `level` est atteint (le niveau 1 dès zéro). */
export function levelStart(level: number): number {
  const n = level - 1;
  return 100 * n + 15 * n * (n - 1);
}

export function levelAt(points: number): Level {
  let level = 1;
  while (levelStart(level + 1) <= points) level++;
  const from = levelStart(level);
  return { level, into: Math.max(0, points - from), span: levelStart(level + 1) - from };
}

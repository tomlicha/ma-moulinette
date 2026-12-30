import { segmentGradePct, segmentLengthM, type Segment } from './catalog';

export type ClimbCategory = 'HC' | '1' | '2' | '3' | '4';

/** Seuils sur longueur (m) × pente (%) : l'usage des applications de vélo, le Tour lui-même n'ayant pas de formule publiée. */
const THRESHOLDS: readonly [number, ClimbCategory][] = [[80_000, 'HC'], [64_000, '1'], [32_000, '2'], [16_000, '3']];

/** La catégorie d'une montée, de la 4e à « hors catégorie » ; aucune pour un sprint. */
export function climbCategory(s: Segment): ClimbCategory | undefined {
  if (s.kind !== 'climb') return undefined;
  const score = segmentLengthM(s) * segmentGradePct(s);
  return THRESHOLDS.find(([min]) => score >= min)?.[1] ?? '4';
}

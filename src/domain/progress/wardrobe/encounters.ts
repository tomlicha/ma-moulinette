import type { RideEntry } from '../ride-entry';

/** Le maillot qu'on gagne en croisant Marie. */
export const MARIE_PIECE = 'tenue-vert-blanc';
/** La route du Col des Érables, où Marie, la cycliste qui répare son vélo, est au bord de la chaussée (course `col-des-erables`). */
const MARIE_ROAD = 'col';

/**
 * Ce que les rencontres d'une sortie ouvrent : le maillot vert et blanc, pour qui a roulé le Col devant Marie (le
 * décor) ou en groupe avec un compte dont la rencontre offre une pièce (`gifts`, lu en base : `users.meet_pieces`,
 * ainsi pour la vraie Marie). Une sortie au trainer simulé ne compte pas.
 */
export function metPieces(rides: readonly RideEntry[], gifts: Readonly<Record<string, readonly string[]>> = {}): string[] {
  const out = new Set<string>();
  for (const r of rides) {
    if (r.simulated) continue;
    if (r.roads.some((road) => road.slice(1) === MARIE_ROAD)) out.add(MARIE_PIECE);
    for (const c of r.companions ?? []) for (const id of gifts[c] ?? []) out.add(id);
  }
  return [...out];
}

import type { RideEntry } from '../ride-entry';

/**
 * Les pièces qu'une sortie de groupe ouvre à certains comptes seulement, le temps d'essayer : pour l'instant la
 * combinaison de triathlon, ouverte à deux coureurs, une fois qu'ils ont roulé ensemble en groupe. Rien n'en est
 * montré aux autres (ni défi, ni nouveauté).
 */
export const SUIT_RIDERS = {
  tom: 'd09b3a41-f775-4530-94be-19fada514ac9',
  olive: 'f5cec761-1492-4aed-bddd-43b381edc15d',
} as const;

const PAIR: readonly string[] = Object.values(SUIT_RIDERS);

/** Les pièces ouvertes à ce compte par ses sorties : la combinaison, s'il est l'un des deux et a roulé en groupe avec l'autre. */
export function invitedPieces(rides: readonly RideEntry[], userId: string | undefined): string[] {
  if (!userId || !PAIR.includes(userId)) return [];
  const other = PAIR.find((id) => id !== userId)!;
  return rides.some((r) => !r.simulated && r.companions?.includes(other)) ? ['combinaison-france'] : [];
}

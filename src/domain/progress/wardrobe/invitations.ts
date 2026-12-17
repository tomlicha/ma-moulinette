/**
 * Les pièces réservées à certains comptes, le temps d'essayer : pour l'instant la combinaison de triathlon, ouverte
 * d'emblée à deux coureurs. Rien n'en est montré aux autres (ni défi, ni nouveauté).
 */
export const SUIT_RIDERS = {
  tom: 'd09b3a41-f775-4530-94be-19fada514ac9',
  olive: 'f5cec761-1492-4aed-bddd-43b381edc15d',
} as const;

const PAIR: readonly string[] = Object.values(SUIT_RIDERS);

/** Les pièces ouvertes à ce compte : la combinaison, s'il est l'un des deux. */
export function invitedPieces(userId: string | undefined): string[] {
  return userId && PAIR.includes(userId) ? ['combinaison-france'] : [];
}

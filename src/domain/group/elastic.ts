/**
 * L'élastique de la balade (docs/design/groupe.md) : ceux qui sont derrière le gros du groupe voient leurs watts multipliés
 * dans la simulation ; devant, rien. Calcul pur : l'appelant donne les distances parcourues depuis le départ.
 */

/** Jusqu'à ce retard sur le gros du groupe, pas d'aide, en m. */
export const HELP_FROM_M = 30;
/** À partir de ce retard, l'aide est entière, en m. */
export const HELP_FULL_M = 100;
/** Part de puissance ajoutée au plus. */
export const HELP_MAX = 0.5;
/** À deux, au-delà de cet écart, celui de devant est parti : plus d'aide, en m. */
export const PAIR_LOST_M = 150;

export interface Mate {
  /** Distance parcourue depuis le départ, en m. */
  distanceM: number;
  pedalling: boolean;
}

/**
 * Où est le gros du groupe, parmi ceux qui pédalent, soi compris : le milieu (à nombre pair, le plus en arrière des deux),
 * et à deux celui de devant. `undefined` à moins de deux : il n'y a personne à rejoindre.
 */
export function anchorM(self: Mate, others: readonly Mate[]): number | undefined {
  const d = [self, ...others].filter((m) => m.pedalling).map((m) => m.distanceM).sort((a, b) => a - b);
  if (d.length < 2) return undefined;
  return d[d.length === 2 ? 1 : Math.floor((d.length - 1) / 2)];
}

/** L'aide pour qui est à `selfM`, de 0 à `HELP_MAX`. `pair` : le groupe ne compte que deux coureurs. */
export function helpFor(selfM: number, anchor: number | undefined, pair: boolean): number {
  const behind = anchor === undefined ? 0 : anchor - selfM;
  if (behind <= HELP_FROM_M || (pair && behind > PAIR_LOST_M)) return 0;
  return HELP_MAX * Math.min(1, (behind - HELP_FROM_M) / (HELP_FULL_M - HELP_FROM_M));
}

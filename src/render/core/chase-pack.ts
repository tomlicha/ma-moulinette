/**
 * Le recul de la caméra de poursuite en peloton : quand du monde roule juste derrière, elle recule et monte un peu pour
 * le montrer, puis revient. Calcul pur.
 */

/** Recul et hauteur en plus, au plus fort, en m. */
export const PACK_BACK_M = 1.6;
export const PACK_UP_M = 0.45;
/** Raideur du mouvement, en 1/s : sans à-coup quand les relais passent. */
const RATE = 1;

/** La part suivante du recul (0 à 1), après `dtS` secondes. */
export function chasePull(pull: number, behind: boolean, dtS: number): number {
  return pull + ((behind ? 1 : 0) - pull) * (1 - Math.exp(-dtS * RATE));
}

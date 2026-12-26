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

/** Plus loin derrière que le premier rang (3,2 m au plus), un coureur serait à la hauteur de la caméra. */
export const IN_FRAME_M = 3.3;
/** Le passage d'un côté à l'autre de la caméra se fait sur cette longueur, et ajoute ce recul. */
const PASS_M = 1;
const SKIP_M = 4;

/**
 * Où montrer un coureur placé à `alongM` de soi : le premier rang de derrière à sa place, les suivants renvoyés derrière
 * la caméra, sans quoi elle cadrerait leur casque en gros plan.
 */
export function clearOfCamera(alongM: number): number {
  return alongM - SKIP_M * Math.max(0, Math.min(1, (-alongM - IN_FRAME_M) / PASS_M));
}

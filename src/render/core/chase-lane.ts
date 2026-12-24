/**
 * La place de la caméra de poursuite en travers de la route. Elle accompagne le déport du coureur avec retard, et à
 * moitié seulement : collée à lui, c'est tout le décor qui glisserait à chaque dépassement.
 */

/** Part du déport que la caméra suit. */
const FOLLOW_SHARE = 0.5;
/** Raideur du suivi, en 1/s. */
const FOLLOW_RATE = 1.5;

/** La place suivante de la caméra (`currentM`), le coureur étant en `riderM` et sa voie habituelle en `restM`, en m depuis l'axe. */
export function chaseLane(currentM: number, riderM: number, restM: number, dtS: number): number {
  const target = restM + (riderM - restM) * FOLLOW_SHARE;
  return currentM + (target - currentM) * (1 - Math.exp(-dtS * FOLLOW_RATE));
}

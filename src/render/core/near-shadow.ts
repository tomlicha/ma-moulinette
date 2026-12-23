import type { SunLightShadow } from 'three/addons/lights/SunLightShadow.js';

/**
 * Fin de la première cascade d'ombre, en m devant la caméra : le cycliste (à 4,4 m) et son ombre, même longue du soir.
 * Au-delà, la seconde cascade prend la suite, plus grossière.
 */
export const NEAR_SHADOW_M = 12;

/**
 * Resserre la première cascade sur le cycliste. Le découpage de `SunLight` l'arrêtait vers 22 m : sur un téléphone en
 * paysage (carte de 1024 px), un texel valait 6 cm au sol, plus que le cadre du vélo, et son ombre n'était qu'une tache.
 * À 12 m, 3,4 cm, sans un pixel de carte en plus.
 *
 * Three ne permet pas de choisir ce découpage : on fige la borne qu'il calcule à chaque image (`_cascadeSplits[1]`,
 * champ privé ; `near-shadow.test.ts` casse si une mise à jour le change).
 */
export function keepNearShadowSharp(shadow: SunLightShadow) {
  const { _cascadeSplits: splits } = shadow as unknown as { _cascadeSplits: number[] };
  Object.defineProperty(splits, 1, { get: () => NEAR_SHADOW_M, set: () => {} });
}

/** Crâne d'origine, repère de la tête (head.ts) : le casque, la casquette et les cheveux sont ajustés dessus. */
import { smooth } from './mesh.ts';

/**
 * Crâne : 14,8 cm de large aux oreilles. Vu de dessus, l'avant est plus carré qu'une ellipse (front large, tempes
 * droites) ; il ne se resserre (jusqu'à 13,8 cm) qu'au niveau des yeux, pas sur le front. Vu de face, le sommet est
 * large et plat plutôt qu'en œuf.
 */
export function cranium(x: number, y: number, z: number) {
  const sx = 1 + 0.072 * smooth(0, 0.05, z) * (1 - smooth(0.018, 0.045, y));
  const ly = (y - 0.032) / 0.094;
  // Vu de face, le haut du crâne reste large au lieu de monter en dôme : la largeur seule est gonflée vers le
  // sommet (jusqu'à 18 %), le profil (en x = 0) ne change pas.
  const lx = (Math.abs(x * sx) / 0.074) * (1 - 0.18 * smooth(0.25, 0.85, ly));
  const lz = (z + 0.008) / 0.101;
  const n = 2 + 0.7 * smooth(0, 0.5, lz); // super-ellipse vers l'avant ; ellipse aux oreilles et derrière
  const h = Math.pow(Math.pow(lx, n) + Math.pow(Math.abs(lz), n), 1 / n);
  return (Math.hypot(h, ly) - 1) * 0.074;
}


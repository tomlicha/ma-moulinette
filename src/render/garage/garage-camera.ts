/**
 * Cadrage du garage selon la forme de l'écran (docs/design/accueil-garage.md) : toute la largeur du garage tient à
 * l'écran (le placard à gauche, la porte à droite), et assez de hauteur pour voir le sol sous les pieds au-dessus du
 * bouton « Rouler » et le haut de l'affiche sous la marque. Sans three.js : se teste seul.
 */

export interface CameraFrame {
  fov: number;
  position: { x: number; y: number; z: number };
  target: { x: number; y: number; z: number };
}

/** Demi-largeur et demi-hauteur à voir autour de la cible, en m. */
export const HALF_WIDTH = 3.15;
export const HALF_HEIGHT = 1.45;
const FOV = 36;
const TARGET = { x: 0.15, y: 0.85, z: -0.9 };

export function garageCamera(aspect: number): CameraFrame {
  const t = Math.tan((FOV * Math.PI) / 360);
  const d = Math.max(HALF_WIDTH / (Math.max(0.3, aspect) * t), HALF_HEIGHT / t);
  // Un peu en plongée : la caméra est au-dessus de la cible, à hauteur d'yeux pour les petits écrans.
  return { fov: FOV, position: { x: TARGET.x, y: TARGET.y + d * 0.13, z: TARGET.z + d }, target: { ...TARGET } };
}

import type * as THREE from 'three/webgpu';

interface SceneRenderer {
  render(scene: THREE.Scene, camera: THREE.Camera): void;
}

/**
 * Dessine `scene` en ne recalculant la position de ses objets qu'une fois par image.
 *
 * three.js (r186) la recalcule à chaque passe : la vue, puis chacune des deux cascades d'ombre du soleil, qui rappellent
 * `render()` sur la même scène alors que rien n'y a bougé. Sur ses quelque 2 600 objets, c'était environ un tiers du temps
 * processeur d'une image (profil du Pixel 9 du 3 décembre 2026). La mise à jour est faite ici, avant le rendu, et coupée
 * le temps de celui-ci, passes d'ombre comprises ; le réglage est rendu ensuite, pour les autres usages de la scène
 * (`compileAsync`).
 *
 * Un objet déplacé pendant le rendu (`onBeforeRender`) devrait donc mettre lui-même sa matrice à jour.
 */
export function renderWithSingleMatrixPass(renderer: SceneRenderer, scene: THREE.Scene, camera: THREE.Camera): void {
  const auto = scene.matrixWorldAutoUpdate;
  if (auto) scene.updateMatrixWorld();
  scene.matrixWorldAutoUpdate = false;
  try {
    renderer.render(scene, camera);
  } finally {
    scene.matrixWorldAutoUpdate = auto;
  }
}

import * as THREE from 'three/webgpu';

interface SceneRenderer {
  render(scene: THREE.Scene, camera: THREE.Camera): void;
}

const plain = THREE.Object3D.prototype.updateMatrixWorld;

/**
 * `updateMatrixWorld` de three.js, sans descendre dans ce qui est caché : la sortie porte quelque 7 500 objets, dont 6 800
 * hors de portée (décor de Noël surtout), recalculés pour rien à chaque image (2,8 ms sur un i7, relevé du 18 décembre
 * 2026). Un objet caché est marqué à refaire : il retrouve sa place à l'image où il reparaît. Une classe qui a sa propre
 * mise à jour (caméra, maillage à squelette) la garde.
 */
function updateShownMatrices(object: THREE.Object3D, force: boolean): void {
  if (object.updateMatrixWorld !== plain) return object.updateMatrixWorld(force);
  if (object.matrixAutoUpdate) object.updateMatrix();
  if (object.matrixWorldNeedsUpdate || force) {
    if (object.matrixWorldAutoUpdate) {
      if (object.parent) object.matrixWorld.multiplyMatrices(object.parent.matrixWorld, object.matrix);
      else object.matrixWorld.copy(object.matrix);
    }
    object.matrixWorldNeedsUpdate = false;
    force = true;
  }
  for (const child of object.children) {
    if (child.visible) updateShownMatrices(child, force);
    else child.matrixWorldNeedsUpdate = true;
  }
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
 * Les objets cachés sont laissés de côté (voir `updateShownMatrices`) : qui lit leur position la calcule lui-même.
 *
 * Un objet déplacé pendant le rendu (`onBeforeRender`) devrait donc mettre lui-même sa matrice à jour.
 */
export function renderWithSingleMatrixPass(renderer: SceneRenderer, scene: THREE.Scene, camera: THREE.Camera): void {
  const auto = scene.matrixWorldAutoUpdate;
  if (auto) updateShownMatrices(scene, false);
  scene.matrixWorldAutoUpdate = false;
  try {
    renderer.render(scene, camera);
  } finally {
    scene.matrixWorldAutoUpdate = auto;
  }
}

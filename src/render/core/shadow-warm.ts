import type * as THREE from 'three/webgpu';

/** Maillages qui projettent une ombre à chaque passe d'ombre : 25 en font une tranche de quelque 15 ms (×4) de plus. */
const CHUNK = 25;

/**
 * Le premier rendu complet, en tranches. `compileAsync` ne prépare pas les ombres : la première passe d'ombre construit
 * d'un bloc les programmes de tous les maillages qui projettent (quelque 140 sur la sortie), et fige la page avec le
 * reste du premier rendu (412 ms sur ordinateur ralenti ×4, 150 ms sans ralentissement).
 *
 * Ici, on dessine d'abord sans aucune ombre portée (la passe de sortie, les objets, la carte d'ombre vide), puis on
 * rend leur ombre aux maillages `chunk` par `chunk`, avec une pause (`pause`) entre deux passes : chacune ne construit que
 * ses programmes. Le total ne baisse pas (chaque passe redessine la scène, 6 ms sur ordinateur), mais la plus longue
 * tâche passe de 412 à 150 ms (×4). Les lumières ne sont jamais touchées : la lumière qui projette ou non change les
 * programmes de tout le monde, et tout serait à refaire. Tout est remis comme avant, même en cas d'échec.
 *
 * Seuls les maillages visibles sont vus : ceux qu'on montrera plus tard compilent à leur apparition, comme avant.
 */
export async function renderShadowsInChunks(
  scene: THREE.Object3D,
  render: () => void,
  pause: () => Promise<void>,
  alive: () => boolean = () => true,
  chunk = CHUNK,
): Promise<void> {
  const casters: THREE.Object3D[] = [];
  scene.traverseVisible((o) => {
    if (o.castShadow && (o as THREE.Mesh).isMesh) casters.push(o);
  });
  for (const o of casters) o.castShadow = false;
  try {
    render();
    for (let i = 0; i < casters.length; i += chunk) {
      await pause();
      if (!alive()) return;
      for (let j = i; j < Math.min(casters.length, i + chunk); j++) casters[j]!.castShadow = true;
      render();
    }
  } finally {
    for (const o of casters) o.castShadow = true;
  }
}

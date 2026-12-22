import type * as THREE from 'three/webgpu';

/** Objets dessinés par passe : le coût d'une passe reste sous 100 ms (×4) même pour les lots les plus lourds. */
const CHUNK = 24;

/** Ce qui se dessine : maillages, lignes, points, sprites. Pas les lumières ni les groupes. */
const drawn = (o: THREE.Object3D) => {
  const d = o as THREE.Object3D & { isMesh?: boolean; isLine?: boolean; isPoints?: boolean; isSprite?: boolean };
  return d.isMesh === true || d.isLine === true || d.isPoints === true || d.isSprite === true;
};

/**
 * Le premier rendu complet, en tranches. `compileAsync` ne prépare pas tout : le premier rendu de chaque objet crée son
 * rendu, ses liaisons et, pour ceux qui projettent, ses programmes d'ombre ; la passe de sortie et la carte d'ombre se
 * créent avec lui. D'un bloc, cela figeait la page 412 ms (×4, 150 ms sans ralentissement) avec quelque 390 objets.
 *
 * Ici, on dessine d'abord une scène vide (passe de sortie, carte d'ombre), puis `chunk` objets à la fois, eux seuls (les
 * précédents sont masqués : une passe ne repaie pas les anciens), avec une pause (`pause`) entre deux passes. Les
 * lumières et les groupes ne sont jamais touchés : la lumière qui projette ou non change les programmes de tout le
 * monde, et tout serait à refaire (essai à 4,7 s). Tout est remis comme avant, même en cas d'échec.
 *
 * Seuls les objets visibles sont vus : ceux qu'on montrera plus tard se préparent à leur apparition, comme avant. L'appelant
 * ne doit rien dessiner d'autre pendant ce temps (la vue n'affiche rien tant que cette préparation dure).
 */
export async function renderInChunks(
  scene: THREE.Object3D,
  render: () => void,
  pause: () => Promise<void>,
  alive: () => boolean = () => true,
  chunk = CHUNK,
): Promise<void> {
  const shown: THREE.Object3D[] = [];
  scene.traverseVisible((o) => {
    if (drawn(o)) shown.push(o);
  });
  for (const o of shown) o.visible = false;
  try {
    render();
    for (let i = 0; i < shown.length; i += chunk) {
      await pause();
      if (!alive()) return;
      for (let j = Math.max(0, i - chunk); j < i; j++) shown[j]!.visible = false;
      for (let j = i; j < Math.min(shown.length, i + chunk); j++) shown[j]!.visible = true;
      render();
    }
  } finally {
    for (const o of shown) o.visible = true;
  }
}

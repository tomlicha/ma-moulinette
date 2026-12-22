import type * as THREE from 'three/webgpu';
import { Background, drain, type Steps } from '../../shared/util/background';

/**
 * Les programmes graphiques de ce que la caméra ne voit pas encore.
 *
 * Avant la première image, `compileAsync` ne prépare que ce qui est affiché et dans le champ. Un panneau, un village ou
 * une remontée mécanique rencontré plus loin compilait le sien à sa première apparition, d'un bloc, en pleine sortie :
 * 0,1 à 0,3 s figées sur un GPU intégré. Le reste se prépare donc en tâche de fond après la première image, un objet à la
 * fois.
 */

type Drawable = THREE.Mesh & { isLine?: boolean; isPoints?: boolean; isInstancedMesh?: boolean; instanceColor?: unknown };

/**
 * Ce qui, dans un matériau, peut changer le programme : son genre, les images qu'il porte et ses réglages simples (faces,
 * transparence, décalage de profondeur…), pas son identité. Les centaines de panneaux du réseau se ressemblent en tout
 * cela et partagent leur programme : en préparer un suffit. En préparer un par panneau envoyait toutes leurs images à la
 * puce d'un coup (156 Mio de plus). Un matériau à nœuds a son programme à lui.
 */
function materialKey(m: THREE.Material): string {
  const entries = Object.entries(m);
  if (entries.some(([name, v]) => name.endsWith('Node') && v)) return m.uuid;
  const maps = entries.filter(([, v]) => (v as THREE.Texture | null)?.isTexture).map(([name]) => name);
  const settings = entries.filter(([name, v]) => !IDENTITY.has(name) && ['boolean', 'number', 'string'].includes(typeof v));
  return JSON.stringify([m.type, maps, settings]);
}

/** Les propriétés d'un matériau qui le nomment sans rien changer à son dessin. */
const IDENTITY = new Set(['uuid', 'name', 'version']);

/** Ce qui distingue deux programmes : le matériau, la sorte d'objet et la forme de ses attributs. */
function programKey(o: Drawable): string {
  const materials = Array.isArray(o.material) ? o.material : [o.material];
  const attributes = Object.entries(o.geometry.attributes)
    .map(([name, a]) => `${name}:${a.itemSize}:${(a as THREE.BufferAttribute).array.constructor.name}`)
    .sort();
  return [materials.map(materialKey), o.type, !!o.isInstancedMesh, !!o.instanceColor, !!o.geometry.index, o.receiveShadow, attributes].join('|');
}

/** Distance à plat de `from` au bord de l'objet (le milieu de sa sphère englobante, moins son rayon). */
function distanceTo(o: Drawable, from: THREE.Vector3): number {
  const instanced = o as unknown as THREE.InstancedMesh;
  if (o.isInstancedMesh) {
    if (!instanced.boundingSphere) instanced.computeBoundingSphere();
  } else if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere();
  const s = (o.isInstancedMesh ? instanced.boundingSphere : o.geometry.boundingSphere)!;
  const center = s.center.clone().applyMatrix4(o.matrixWorld);
  return Math.max(0, Math.hypot(center.x - from.x, center.z - from.z) - s.radius);
}

/**
 * Un objet de la scène par programme possible, affiché ou non : le plus proche de `from`, et ceux-là du plus proche au
 * plus lointain, pour que ce qu'on va croiser soit prêt d'abord.
 */
export function programSamples(root: THREE.Object3D, from: THREE.Vector3): THREE.Object3D[] {
  return drain(programSampleSteps(root, from));
}

/** `programSamples` par étapes, un objet à la fois : sur un téléphone, le parcours de toute la scène figeait la page 0,2 s. */
export function* programSampleSteps(root: THREE.Object3D, from: THREE.Vector3): Steps<THREE.Object3D[]> {
  const samples = new Map<string, { object: THREE.Object3D; distance: number }>();
  root.updateMatrixWorld(); // la vue ne tient pas à jour ce qui est caché, et les distances se lisent là
  const drawables: Drawable[] = [];
  root.traverse((o) => {
    const d = o as Drawable;
    if ((d.isMesh || d.isLine || d.isPoints) && d.geometry && d.material) drawables.push(d);
  });
  for (const d of drawables) {
    const key = programKey(d);
    const distance = distanceTo(d, from);
    const best = samples.get(key);
    if (!best || distance < best.distance) samples.set(key, { object: d, distance });
    yield;
  }
  return [...samples.values()].sort((a, b) => a.distance - b.distance).map((s) => s.object);
}

/**
 * Les sphères englobantes de ce que le premier rendu va lire (test du champ, tri). `compileAsync` les calcule
 * sinon toutes d'un bloc, sur chaque sommet du décor : 0,2 s sur un ordinateur, 0,9 s et plus sur un téléphone. À
 * dérouler juste avant `compileAsync`, sans rien changer à la scène entre les deux (une sphère calculée sur un lot
 * d'instances reflète leur nombre du moment).
 */
export function* boundsSteps(scene: THREE.Object3D): Steps {
  const tested: THREE.Mesh[] = [];
  scene.traverseVisible((o) => {
    const m = o as THREE.Mesh & { boundingSphere?: unknown };
    // Un objet jamais écarté du champ n'en a pas besoin pour le test, mais `compileAsync` calcule quand même la sphère de
    // sa géométrie (les plus lourdes du monde : 40 000 à 240 000 sommets, 50 ms en tout sur ordinateur). Pas celle d'un lot
    // d'instances qui échappe au test : elle dépend de leur nombre du moment.
    if (m.isMesh && m.geometry && (m.frustumCulled || m.boundingSphere === undefined)) tested.push(m);
  });
  for (const m of tested) {
    const own = m as THREE.Mesh & { boundingSphere?: THREE.Sphere | null; computeBoundingSphere?(): void };
    if (own.boundingSphere !== undefined) {
      if (own.boundingSphere === null) own.computeBoundingSphere?.();
    } else if (m.geometry.boundingSphere === null) m.geometry.computeBoundingSphere();
    yield;
  }
}

export interface Compiler {
  compileAsync(object: THREE.Object3D, camera: THREE.Camera, scene: THREE.Scene): Promise<unknown>;
}

/**
 * Compile le programme d'un objet même masqué ou hors du champ. `compileAsync` ne relève que ce qui se voit : l'objet et
 * ses parents le sont le temps de l'appel. Il dresse sa liste avant de rendre la main (three.js r186), tout est donc
 * remis en place avant la prochaine image.
 */
export function compileUnseen(renderer: Compiler, object: THREE.Object3D, camera: THREE.Camera, scene: THREE.Scene): Promise<unknown> {
  const hidden: THREE.Object3D[] = [];
  for (let o: THREE.Object3D | null = object; o && o !== scene; o = o.parent) {
    if (!o.visible) hidden.push(o);
    o.visible = true;
  }
  const culled = object.frustumCulled;
  object.frustumCulled = false;
  try {
    return renderer.compileAsync(object, camera, scene);
  } finally {
    object.frustumCulled = culled;
    for (const o of hidden) o.visible = false;
  }
}

/** Entre deux objets, le temps de dessiner quelques images, en ms. */
const GAP_MS = 30;

/**
 * Compile un à un les programmes de toute la scène tant que `alive` le permet. Ceux déjà prêts ne coûtent presque rien ;
 * un échec ne prive que son objet, qui compilera à sa première apparition comme avant.
 */
export async function compileRest(
  renderer: Compiler,
  scene: THREE.Scene,
  camera: THREE.Camera,
  alive: () => boolean,
  wait: () => Promise<void> = () => new Promise((resolve) => setTimeout(resolve, GAP_MS)),
  background = new Background(),
): Promise<void> {
  for (const sample of await background.run(programSampleSteps(scene, camera.position))) {
    await wait();
    if (!alive()) return;
    await compileUnseen(renderer, sample, camera, scene).catch((e: unknown) => console.warn('rendu 3D : précompilation différée impossible', e));
  }
}

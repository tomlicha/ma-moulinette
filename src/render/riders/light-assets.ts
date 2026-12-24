/**
 * Les modèles allégés des coureurs qu'on voit de loin, à vélo ou à pied. Un cycliste complet pèse 100 000 triangles, dessinés trois fois
 * (la vue et les deux ombres) : un peloton de 16 faisait tomber la vue à 22 images par seconde (Intel UHD 630). La
 * version légère n'en relie qu'une petite partie (mêmes positions, zones de couleur et os), et dessine le vélo en moins de
 * pièces : cadre et roues d'un bloc (une roue qui tourne ne se voit pas de loin), sans les corps de pédales ni son ombre.
 * Le vélo de triathlon garde à part ce qui change avec la tenue (rayons ou bâtons, roue pleine, bidons).
 */
import * as THREE from 'three/webgpu';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { MeshoptSimplifier } from 'meshoptimizer/simplifier';
import { BIKE_NODE, REGION } from '../core/asset-contract';
import type { RiderAssets } from '../core/assets';

/** Part des triangles visée. */
const KEEP = 0.15;
/** Écart toléré avec la surface complète, en part de la taille du maillage. */
const MAX_ERROR = 0.02;
/** Poids de la zone de couleur : fort, pour que maillot, peau et cuissard gardent leurs frontières. */
const REGION_WEIGHT = 1;
const NORMAL_WEIGHT = 0.5;
/** Ce qui est gardé d'un coureur à pied : sa casquette, entière, prend 5 000 triangles, le reste a besoin des autres. */
const RUNNER_KEEP = 0.2;
/** Les zones de la casquette : allégée, les cheveux passaient au travers. */
const CAP = new Set<number>([REGION.helmet, REGION.helmetAlt]);

/** `keep` : part des triangles visée ; les sommets des zones `whole` restent tels quels. */
function lighten(full: THREE.BufferGeometry, keep = KEEP, whole?: ReadonlySet<number>): THREE.BufferGeometry {
  const { index } = full;
  if (!index) return full;
  const position = full.getAttribute('position');
  const normal = full.getAttribute('normal');
  const region = full.getAttribute('_region');
  const positions = new Float32Array(position.count * 3);
  const attributes = new Float32Array(position.count * 4);
  const locked = whole && new Uint8Array(position.count);
  for (let i = 0; i < position.count; i++) {
    if (locked && whole.has(Math.round(region?.getX(i) ?? 0))) locked[i] = 1;
    positions.set([position.getX(i), position.getY(i), position.getZ(i)], i * 3);
    attributes.set([normal?.getX(i) ?? 0, normal?.getY(i) ?? 0, normal?.getZ(i) ?? 0, region?.getX(i) ?? 0], i * 4);
  }
  const indices = Uint32Array.from({ length: index.count }, (_, i) => index.getX(i));
  const target = Math.floor((index.count * keep) / 3) * 3;
  const weights = [NORMAL_WEIGHT, NORMAL_WEIGHT, NORMAL_WEIGHT, REGION_WEIGHT];
  // `Prune` : les petits morceaux détachés (rayons, câbles) disparaissent au lieu de bloquer l'allègement.
  const [kept] = MeshoptSimplifier.simplifyWithAttributes(indices, positions, 3, attributes, 4, weights, locked ?? null, target, MAX_ERROR, ['Prune']);

  const light = new THREE.BufferGeometry();
  for (const [name, attribute] of Object.entries(full.attributes)) light.setAttribute(name, attribute);
  light.setIndex(new THREE.BufferAttribute(kept, 1));
  return light;
}

function lightenModel(model: THREE.Group, keep?: number, whole?: ReadonlySet<number>): THREE.Group {
  model.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (mesh.isMesh) mesh.geometry = lighten(mesh.geometry, keep, whole);
  });
  return model;
}

/** Ce que la matière des coureurs lit : les autres attributs ne servent pas. */
const USED = ['position', 'normal', '_region', '_ao', '_paint'];

/** La géométrie d'une pièce, dans le repère de `root`, en nombres pleins (les modèles sont quantifiés). */
function baked(mesh: THREE.Mesh, root: THREE.Object3D): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  for (const name of USED) {
    const from = mesh.geometry.getAttribute(name);
    if (!from) continue;
    const to = new Float32Array(from.count * from.itemSize);
    for (let i = 0; i < from.count; i++) for (let k = 0; k < from.itemSize; k++) to[i * from.itemSize + k] = from.getComponent(i, k);
    g.setAttribute(name, new THREE.BufferAttribute(to, from.itemSize));
  }
  g.setIndex(mesh.geometry.index!.clone());
  const matrix = new THREE.Matrix4();
  for (let o: THREE.Object3D = mesh; o !== root; o = o.parent!) {
    o.updateMatrix();
    matrix.premultiply(o.matrix);
  }
  return g.applyMatrix4(matrix);
}

/** Ce qui change avec la tenue, sous les roues du vélo de triathlon : jamais fondu avec le reste. */
const CHANGING = new Set<string>([BIKE_NODE.frontSpokes, BIKE_NODE.frontBatons, BIKE_NODE.rearSpokes, BIKE_NODE.rearDisc]);

/**
 * Cadre et roues en une seule pièce ; les roues restent comme repères (leur hauteur est leur rayon). Sur le vélo de
 * triathlon, une roue est un groupe : son pneu est fondu, ce qui change avec la tenue reste sous elle.
 */
function mergeStill(bike: THREE.Group): void {
  const frame = bike.getObjectByName('frame') as THREE.Mesh | undefined;
  const wheels = [BIKE_NODE.frontWheel, BIKE_NODE.rearWheel].map((name) => bike.getObjectByName(name) as THREE.Mesh | undefined);
  if (!frame?.isMesh || wheels.some((w) => !w)) return;
  const still = (wheels as THREE.Mesh[]).flatMap((w) => (w.isMesh ? [w] : (w.children.filter((c) => (c as THREE.Mesh).isMesh && !CHANGING.has(c.name)) as THREE.Mesh[])));
  const root = frame.parent!;
  const merged = mergeGeometries([frame, ...still].map((mesh) => baked(mesh, root)));
  if (!merged) return;
  frame.geometry = merged;
  frame.position.set(0, 0, 0);
  frame.quaternion.identity();
  frame.scale.set(1, 1, 1);
  for (const wheel of wheels as THREE.Mesh[]) {
    if (!wheel.isMesh) continue;
    const mark = new THREE.Object3D();
    mark.name = wheel.name;
    mark.position.copy(wheel.position);
    wheel.parent!.add(mark);
  }
  for (const mesh of still) mesh.removeFromParent();
}

/** Les corps de pédales, invisibles de loin ; leurs repères restent. */
function dropPedalBodies(bike: THREE.Group): void {
  for (const name of [BIKE_NODE.pedalL, BIKE_NODE.pedalR]) {
    const bodies: THREE.Object3D[] = [];
    bike.getObjectByName(name)?.traverse((o) => {
      if ((o as THREE.Mesh).isMesh && o.name !== name) bodies.push(o);
    });
    for (const body of bodies) body.removeFromParent();
  }
}

/** Le même vélo, léger. Le complet n'est pas touché. */
export async function lightBikeModel(full: THREE.Group): Promise<THREE.Group> {
  await MeshoptSimplifier.ready;
  const bike = lightenModel(full.clone(true));
  dropPedalBodies(bike);
  mergeStill(bike);
  // Le corps seul porte une ombre : celle du vélo coûte autant de dessins et ne se voit pas de loin.
  bike.traverse((o) => (o.userData.noShadow = true));
  return bike;
}

/** Le même coureur à pied, léger. Le complet n'est pas touché. */
export async function lightRunnerModel(full: THREE.Group): Promise<THREE.Group> {
  await MeshoptSimplifier.ready;
  return lightenModel(cloneSkinned(full) as THREE.Group, RUNNER_KEEP, CAP);
}

/** Les mêmes modèles, légers. Les complets ne sont pas touchés. */
export async function lightRiderAssets(full: RiderAssets): Promise<RiderAssets> {
  const bike = await lightBikeModel(full.bike);
  return { bike, avatar: lightenModel(cloneSkinned(full.avatar) as THREE.Group) };
}

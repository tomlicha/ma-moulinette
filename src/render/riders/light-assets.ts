/**
 * Les modèles allégés des coureurs qu'on voit de loin. Un cycliste complet pèse 100 000 triangles, dessinés trois fois
 * (la vue et les deux ombres) : un peloton de 16 faisait tomber la vue à 22 images par seconde (Intel UHD 630). La
 * version légère n'en relie qu'une petite partie (mêmes positions, zones de couleur et os), et dessine le vélo en moins de
 * pièces : cadre et roues d'un bloc (une roue qui tourne ne se voit pas de loin), sans les corps de pédales ni son ombre.
 */
import * as THREE from 'three/webgpu';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { MeshoptSimplifier } from 'meshoptimizer/simplifier';
import { BIKE_NODE } from '../core/asset-contract';
import type { RiderAssets } from '../core/assets';

/** Part des triangles visée. */
const KEEP = 0.15;
/** Écart toléré avec la surface complète, en part de la taille du maillage. */
const MAX_ERROR = 0.02;
/** Poids de la zone de couleur : fort, pour que maillot, peau et cuissard gardent leurs frontières. */
const REGION_WEIGHT = 1;
const NORMAL_WEIGHT = 0.5;

function lighten(full: THREE.BufferGeometry): THREE.BufferGeometry {
  const { index } = full;
  if (!index) return full;
  const position = full.getAttribute('position');
  const normal = full.getAttribute('normal');
  const region = full.getAttribute('_region');
  const positions = new Float32Array(position.count * 3);
  const attributes = new Float32Array(position.count * 4);
  for (let i = 0; i < position.count; i++) {
    positions.set([position.getX(i), position.getY(i), position.getZ(i)], i * 3);
    attributes.set([normal?.getX(i) ?? 0, normal?.getY(i) ?? 0, normal?.getZ(i) ?? 0, region?.getX(i) ?? 0], i * 4);
  }
  const indices = Uint32Array.from({ length: index.count }, (_, i) => index.getX(i));
  const target = Math.floor((index.count * KEEP) / 3) * 3;
  const weights = [NORMAL_WEIGHT, NORMAL_WEIGHT, NORMAL_WEIGHT, REGION_WEIGHT];
  // `Prune` : les petits morceaux détachés (rayons, câbles) disparaissent au lieu de bloquer l'allègement.
  const [kept] = MeshoptSimplifier.simplifyWithAttributes(indices, positions, 3, attributes, 4, weights, null, target, MAX_ERROR, ['Prune']);

  const light = new THREE.BufferGeometry();
  for (const [name, attribute] of Object.entries(full.attributes)) light.setAttribute(name, attribute);
  light.setIndex(new THREE.BufferAttribute(kept, 1));
  return light;
}

function lightenModel(model: THREE.Group): THREE.Group {
  model.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (mesh.isMesh) mesh.geometry = lighten(mesh.geometry);
  });
  return model;
}

/** Ce que la matière des coureurs lit : les autres attributs ne servent pas. */
const USED = ['position', 'normal', '_region', '_ao', '_paint'];

/** La géométrie d'une pièce, dans le repère du vélo, en nombres pleins (les modèles sont quantifiés). */
function baked(mesh: THREE.Mesh): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  for (const name of USED) {
    const from = mesh.geometry.getAttribute(name);
    if (!from) continue;
    const to = new Float32Array(from.count * from.itemSize);
    for (let i = 0; i < from.count; i++) for (let k = 0; k < from.itemSize; k++) to[i * from.itemSize + k] = from.getComponent(i, k);
    g.setAttribute(name, new THREE.BufferAttribute(to, from.itemSize));
  }
  g.setIndex(mesh.geometry.index!.clone());
  mesh.updateMatrix();
  return g.applyMatrix4(mesh.matrix);
}

/** Cadre et roues en une seule pièce ; les roues restent comme repères (leur hauteur est leur rayon). */
function mergeStill(bike: THREE.Group): void {
  const find = (name: string) => bike.getObjectByName(name) as THREE.Mesh | undefined;
  const frame = find('frame');
  const wheels = [find(BIKE_NODE.frontWheel), find(BIKE_NODE.rearWheel)];
  if (!frame?.isMesh || wheels.some((w) => !w?.isMesh)) return;
  const merged = mergeGeometries([frame, ...(wheels as THREE.Mesh[])].map(baked));
  if (!merged) return;
  frame.geometry = merged;
  frame.position.set(0, 0, 0);
  frame.quaternion.identity();
  frame.scale.set(1, 1, 1);
  for (const wheel of wheels as THREE.Mesh[]) {
    const mark = new THREE.Object3D();
    mark.name = wheel.name;
    mark.position.copy(wheel.position);
    wheel.parent!.add(mark);
    wheel.removeFromParent();
  }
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

/** Les mêmes modèles, légers. Les complets ne sont pas touchés. */
export async function lightRiderAssets(full: RiderAssets): Promise<RiderAssets> {
  await MeshoptSimplifier.ready;
  const bike = lightenModel(full.bike.clone(true));
  dropPedalBodies(bike);
  mergeStill(bike);
  // Le corps seul porte une ombre : celle du vélo coûte autant de dessins et ne se voit pas de loin.
  bike.traverse((o) => (o.userData.noShadow = true));
  return { bike, avatar: lightenModel(cloneSkinned(full.avatar) as THREE.Group) };
}

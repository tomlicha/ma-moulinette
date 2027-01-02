/**
 * Les modèles allégés des coureurs qu'on voit de loin, à vélo ou à pied. Un cycliste complet pèse 100 000 triangles, dessinés trois fois
 * (la vue et les deux ombres) : un peloton de 16 faisait tomber la vue à 22 images par seconde (Intel UHD 630). La
 * version légère n'en relie qu'une petite partie (mêmes positions, zones de couleur et os), et dessine le vélo en moins de
 * pièces : cadre et roues d'un bloc (une roue qui tourne ne se voit pas de loin), sans les corps de pédales ni son ombre.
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
/** Ce qui est gardé d'un coureur à pied, hors tête coiffée : à peu près 7 000 triangles. */
const RUNNER_KEEP = 0.145;
/** La casquette, l'écusson compris, et la coupe : allégées à part, de près de leur forme. */
const CAP = new Set<number>([REGION.helmet, REGION.helmetAlt, REGION.helmetLiner, REGION.badge]);
/**
 * Écart toléré avec la casquette et la coupe, en part de la taille du coureur (environ 2 mm) : davantage, et les cheveux
 * traversaient la casquette.
 */
const HEAD_ERROR = 0.0012;
/** Les mèches (des rubans de quelques triangles) ne se voient pas de loin : la calotte en dessous porte la coupe. */
const STRAND_TRIANGLES = 40;

/** Les sommets d'un maillage comme le simplificateur les lit. */
function read(full: THREE.BufferGeometry) {
  const position = full.getAttribute('position');
  const normal = full.getAttribute('normal');
  const region = full.getAttribute('_region');
  const positions = new Float32Array(position.count * 3);
  const attributes = new Float32Array(position.count * 4);
  for (let i = 0; i < position.count; i++) {
    positions.set([position.getX(i), position.getY(i), position.getZ(i)], i * 3);
    attributes.set([normal?.getX(i) ?? 0, normal?.getY(i) ?? 0, normal?.getZ(i) ?? 0, region?.getX(i) ?? 0], i * 4);
  }
  const index = full.index!;
  const indices = Uint32Array.from({ length: index.count }, (_, i) => index.getX(i));
  return { positions, attributes, indices, zone: (vertex: number) => Math.round(region?.getX(vertex) ?? 0) };
}

/** Les triangles `indices` réduits à la part `keep`, sans s'écarter de plus de `error`. */
function simplify({ positions, attributes }: ReturnType<typeof read>, indices: Uint32Array, keep: number, error: number): Uint32Array {
  if (!indices.length) return indices;
  const target = Math.floor((indices.length * keep) / 3) * 3;
  const weights = [NORMAL_WEIGHT, NORMAL_WEIGHT, NORMAL_WEIGHT, REGION_WEIGHT];
  // `Prune` : les petits morceaux détachés (rayons, câbles) disparaissent au lieu de bloquer l'allègement.
  return MeshoptSimplifier.simplifyWithAttributes(indices, positions, 3, attributes, 4, weights, null, target, error, ['Prune'])[0];
}

/** Les mêmes sommets, sous d'autres triangles. */
function withIndex(full: THREE.BufferGeometry, indices: Uint32Array): THREE.BufferGeometry {
  const light = new THREE.BufferGeometry();
  for (const [name, attribute] of Object.entries(full.attributes)) light.setAttribute(name, attribute);
  light.setIndex(new THREE.BufferAttribute(indices, 1));
  return light;
}

function lighten(full: THREE.BufferGeometry): THREE.BufferGeometry {
  if (!full.index) return full;
  const data = read(full);
  return withIndex(full, simplify(data, data.indices, KEEP, MAX_ERROR));
}

/** `indices` sans les morceaux détachés de moins de `least` triangles. */
function withoutSmallPieces(indices: Uint32Array, least: number): Uint32Array {
  const parent = new Map<number, number>();
  const root = (v: number): number => {
    let r = v;
    while (parent.has(r)) r = parent.get(r)!;
    if (r !== v) parent.set(v, r);
    return r;
  };
  const join = (a: number, b: number) => {
    const [x, y] = [root(a), root(b)];
    if (x !== y) parent.set(y, x);
  };
  for (let t = 0; t < indices.length; t += 3) {
    join(indices[t]!, indices[t + 1]!);
    join(indices[t]!, indices[t + 2]!);
  }
  const sizes = new Map<number, number>();
  for (let t = 0; t < indices.length; t += 3) sizes.set(root(indices[t]!), (sizes.get(root(indices[t]!)) ?? 0) + 1);
  return indices.filter((_, i) => sizes.get(root(indices[i - (i % 3)]!))! >= least);
}

/**
 * Un maillage d'un coureur à pied : le corps à grands traits, la casquette et la coupe à part (simplifiées avec le
 * reste, la casquette laissait passer les cheveux), les mèches retirées.
 */
function lightenRunnerMesh(full: THREE.BufferGeometry): THREE.BufferGeometry {
  if (!full.index) return full;
  const data = read(full);
  const parts = { body: [] as number[], cap: [] as number[], hair: [] as number[] };
  for (let t = 0; t < data.indices.length; t += 3) {
    const zone = data.zone(data.indices[t]!);
    const part = zone === REGION.hair ? parts.hair : CAP.has(zone) ? parts.cap : parts.body;
    part.push(data.indices[t]!, data.indices[t + 1]!, data.indices[t + 2]!);
  }
  const light = [
    simplify(data, Uint32Array.from(parts.body), RUNNER_KEEP, MAX_ERROR),
    simplify(data, Uint32Array.from(parts.cap), KEEP, HEAD_ERROR),
    simplify(data, withoutSmallPieces(Uint32Array.from(parts.hair), STRAND_TRIANGLES), KEEP, HEAD_ERROR),
  ];
  const indices = new Uint32Array(light.reduce((n, part) => n + part.length, 0));
  light.reduce((at, part) => (indices.set(part, at), at + part.length), 0);
  return withIndex(full, indices);
}

/** La géométrie allégée d'une pièce à part (la coque d'un autre casque). */
export async function lightGeometry(full: THREE.BufferGeometry): Promise<THREE.BufferGeometry> {
  await MeshoptSimplifier.ready;
  return lighten(full);
}

function lightenModel(model: THREE.Group, light: (full: THREE.BufferGeometry) => THREE.BufferGeometry = lighten): THREE.Group {
  model.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (mesh.isMesh) mesh.geometry = light(mesh.geometry);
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

/** Le même coureur à pied, léger. Le complet n'est pas touché. */
export async function lightRunnerModel(full: THREE.Group): Promise<THREE.Group> {
  await MeshoptSimplifier.ready;
  return lightenModel(cloneSkinned(full) as THREE.Group, lightenRunnerMesh);
}

/** Les mêmes modèles, légers. Les complets ne sont pas touchés. */
export async function lightRiderAssets(full: RiderAssets): Promise<RiderAssets> {
  await MeshoptSimplifier.ready;
  const bike = lightenModel(full.bike.clone(true));
  dropPedalBodies(bike);
  mergeStill(bike);
  // Le corps seul porte une ombre : celle du vélo coûte autant de dessins et ne se voit pas de loin.
  bike.traverse((o) => (o.userData.noShadow = true));
  const avatar = lightenModel(cloneSkinned(full.avatar) as THREE.Group);
  avatar.userData.light = true; // ses pièces à part (un autre casque) viennent allégées elles aussi
  return { bike, avatar };
}

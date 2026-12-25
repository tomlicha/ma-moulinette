import * as THREE from 'three/webgpu';
import { BUILDING_FIELDS, TREMBLANT_BUILDINGS } from '../../domain/course/courses/tremblant-buildings-data';
import { TREMBLANT_REGION } from '../../domain/course/courses/tremblant';
import { regionToWorld } from '../../domain/course/network';
import type { Steps } from '../../shared/util/background';
import { hash } from './building-parts';
import { CoarseGround } from './coarse-ground';
import { coverWithSnow, ROOF_SNOW } from './snow-cover';
import { FACADE_MESHES, facadeGeometry, meshOf, pignonGeometry, roofGeometry, type FacadeMesh } from './tremblant-facade-parts';
import { facadesOf, roofHeight, type Facade } from './tremblant-facades';
import { nearestOn, townFrontage } from './tremblant-frontage';
import type { WinterMask } from './winter';
import type { WorldLayout } from './world-layout';

/**
 * Les maisons et les commerces au bord des routes de Mont-Tremblant, à leur vraie place et à leur vraie taille (relevés
 * dans OpenStreetMap, tools/routes/tremblant-buildings.mjs) : des murs de bardage clair, un toit de tôle à deux pans,
 * rouge, vert, gris ou bleu comme dans les Laurentides, ou plat pour les grands commerces. Leurs façades sont inventées
 * (`tremblant-facades.ts`) et ne se dessinent que de près.
 */

/** Débord du toit sur les murs, de chaque côté, en m. */
const EAVES_M = 0.5;
/** Les murs descendent sous le sol le plus bas de l'emprise (un terrain en pente), en m. */
const FOOTING_M = 0.5;
/** Bâtiments posés entre deux pauses : la tranche reste courte. */
const PER_SLICE = 8;
/** Et les pièces de façade rangées entre deux pauses. */
const PIECES_PER_SLICE = 1500;

/** Bardages : blanc, crème, gris perle, jaune paille, bleu pâle, bois. */
const WALLS = [0xf1efe8, 0xe9dfc8, 0xd9dcdc, 0xe8d9a8, 0xc9d6df, 0xb08a62];
/** Toits de tôle : rouge, vert, gris foncé, bleu, tôle claire, brun (l'ordre des codes du fichier de données). */
const ROOFS = [0xa8382b, 0x3f7a4c, 0x59606a, 0x3d5f86, 0xa4aab0, 0x6e4b33];
/** Toit non relevé : tiré au hasard du lieu, plus souvent gris ou rouge. */
const ROOF_DRAW = [0, 0, 1, 2, 2, 2, 3, 4];

export interface PlacedBuilding {
  x: number;
  z: number;
  /** Largeur le long de `angle`, profondeur en travers, en m. */
  w: number;
  d: number;
  /** Direction de la largeur dans le monde, en radians (`atan2(dz, dx)`). */
  angle: number;
  wallM: number;
  roof: number;
  flat: boolean;
}

/** Les bâtiments relevés, posés dans le monde (tournés comme la région). */
export function placedBuildings(): PlacedBuilding[] {
  const out: PlacedBuilding[] = [];
  const b = TREMBLANT_BUILDINGS;
  for (let i = 0; i + BUILDING_FIELDS <= b.length; i += BUILDING_FIELDS) {
    const [x, z] = regionToWorld(TREMBLANT_REGION, b[i]!, b[i + 1]!);
    const a = (b[i + 4]! * Math.PI) / 180;
    const [ux, uz] = regionToWorld(TREMBLANT_REGION, b[i]! + Math.cos(a), b[i + 1]! + Math.sin(a));
    out.push({ x, z, w: b[i + 2]!, d: b[i + 3]!, angle: Math.atan2(uz - z, ux - x), wallM: b[i + 5]!, roof: b[i + 6]!, flat: b[i + 7] === 1 });
  }
  return out;
}

/** Les bâtiments, par étapes. `clearings` : les emprises déjà prises (on n'y bâtit pas) ; reçoit celle de chaque bâtiment. */
export function* buildRealBuildings(layout: WorldLayout, clearings: { x: number; z: number; r: number }[], winter?: WinterMask): Steps<THREE.Group> {
  const group = new THREE.Group();
  if (!layout.network.edges.has('tremblant-station')) return group;
  const taken = [...clearings];
  const list = placedBuildings().filter((b) => {
    const r = Math.hypot(b.w, b.d) / 2;
    return !taken.some((c) => Math.hypot(c.x - b.x, c.z - b.z) < c.r + r * 0.6);
  });
  const snowed = (m: THREE.MeshStandardNodeMaterial) => {
    if (winter) coverWithSnow(m, winter, ROOF_SNOW); // les toits et les pans des chalets sous la neige, en hiver
    return m;
  };
  const lot = (name: string, geo: THREE.BufferGeometry, count: number, material: THREE.MeshStandardNodeMaterialParameters = {}) => {
    const m = new THREE.InstancedMesh(geo, snowed(new THREE.MeshStandardNodeMaterial({ roughness: 0.85, ...material })), Math.max(1, count));
    m.name = `tremblant-${name}`;
    m.castShadow = true;
    m.receiveShadow = true;
    m.frustumCulled = false;
    m.count = 0;
    return m;
  };
  const walls = lot('walls', new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), list.length);
  // Les pans se voient aussi d'en dessous, au débord.
  const roofs = lot('roofs', roofGeometry(), list.length, { side: THREE.DoubleSide });
  // Les pignons, cachés de loin sous le débord, ne se dessinent que près : un seul lot, sans ombres.
  const gables = lot('gables', pignonGeometry(), list.length);
  gables.userData.nearby = true;
  gables.castShadow = false;
  const slabs = lot('slabs', new THREE.BoxGeometry(1, 0.5, 1).translate(0, 0.25, 0), list.length);
  const details = new Map<FacadeMesh, Facade[]>(FACADE_MESHES.map((m) => [m, []]));
  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  const coarse = new CoarseGround(layout);
  for (const [k, b] of list.entries()) {
    if (k % PER_SLICE === 0) yield;
    const c = Math.cos(b.angle);
    const s = Math.sin(b.angle);
    // Sous le plus bas des deux sols : le relief exact, et le maillage grossier qui le remplace au loin.
    const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]].flatMap(([u, v]) => {
      const x = b.x + (u! * b.w * c) / 2 - (v! * b.d * s) / 2;
      const z = b.z + (u! * b.w * s) / 2 + (v! * b.d * c) / 2;
      return [layout.groundY(x, z), coarse.heightAt(x, z)];
    });
    const base = Math.min(...corners) - FOOTING_M;
    const top = layout.groundY(b.x, b.z) + b.wallM;
    const r = hash(b.x, b.z);
    dummy.position.set(b.x, base, b.z);
    dummy.rotation.set(0, -b.angle, 0);
    dummy.scale.set(b.w, top - base, b.d);
    dummy.updateMatrix();
    walls.setMatrixAt(walls.count, dummy.matrix);
    const wallHex = b.flat ? WALLS[2 + Math.floor(r * 2)]! : WALLS[Math.floor(r * WALLS.length)]!;
    walls.setColorAt(walls.count++, color.setHex(wallHex));
    const roofHex = ROOFS[b.roof >= 0 ? b.roof : ROOF_DRAW[Math.floor(hash(b.z, b.x) * ROOF_DRAW.length)]!]!;
    if (b.flat) {
      dummy.position.set(b.x, top, b.z);
      dummy.scale.set(b.w + 0.4, 1, b.d + 0.4);
      dummy.updateMatrix();
      slabs.setMatrixAt(slabs.count, dummy.matrix);
      slabs.setColorAt(slabs.count++, color.setHex(0x6d7177));
    } else {
      // Le faîte le long du grand côté.
      const along = b.w >= b.d;
      const span = along ? b.d : b.w;
      const length = along ? b.w : b.d;
      const height = roofHeight(span);
      // Le pan descend sous le haut du mur, jusqu'à l'égout du débord : aucun jour entre eux.
      const drop = (height * EAVES_M) / (span / 2);
      dummy.rotation.set(0, -b.angle + (along ? 0 : Math.PI / 2), 0);
      dummy.position.set(b.x, top - drop, b.z);
      dummy.scale.set(length + 2 * EAVES_M, height + drop, span + 2 * EAVES_M);
      dummy.updateMatrix();
      roofs.setMatrixAt(roofs.count, dummy.matrix);
      roofs.setColorAt(roofs.count++, color.setHex(roofHex));
      dummy.position.set(b.x, top, b.z);
      dummy.scale.set(length, height, span);
      dummy.updateMatrix();
      gables.setMatrixAt(gables.count, dummy.matrix);
      gables.setColorAt(gables.count++, color.setHex(wallHex));
    }
    // Une rue de village devant : la façade lui fait face, et porte des commerces.
    const facing = townFrontage(layout, b);
    const roadDist = facing
      ? (x: number, z: number) => nearestOn(facing.e, x, z, Math.max(facing.from, facing.s - 60), Math.min(facing.to, facing.s + 60)).d
      : (x: number, z: number) => layout.nearestRoad(x, z).dist;
    for (const f of facadesOf(b, { groundAt: (x, z) => layout.groundY(x, z), base, roadDist, shop: !!facing, snowy: (winter?.at(b.x, b.z) ?? 0) > 0.5, roofHex, wallHex })) details.get(meshOf(f.part))!.push(f);
    clearings.push({ x: b.x, z: b.z, r: Math.hypot(b.w, b.d) / 2 + 1.5 });
  }
  for (const m of [walls, roofs, gables, slabs]) if (m.count) group.add(m);
  for (const [name, placed] of details) {
    yield;
    if (!placed.length) continue;
    const mesh = lot(`bldg-${name}`, facadeGeometry(name), placed.length, { vertexColors: true });
    mesh.userData.nearby = true; // dessiné seulement autour du cycliste (`NearbyInstances`)
    mesh.castShadow = false;
    for (const [i, f] of placed.entries()) {
      if (i % PIECES_PER_SLICE === PIECES_PER_SLICE - 1) yield;
      dummy.position.set(f.x, f.y, f.z);
      dummy.rotation.set(0, f.yaw, 0);
      dummy.scale.set(f.sx, f.sy, f.sz);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      mesh.setColorAt(i, color.setHex(f.color));
    }
    mesh.count = placed.length;
    group.add(mesh);
  }
  return group;
}

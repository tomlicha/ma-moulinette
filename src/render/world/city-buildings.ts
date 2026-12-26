import * as THREE from 'three/webgpu';
import { attribute } from 'three/tsl';
import { montrealBuildings, shops, type CityBuilding } from '../../domain/course/courses/montreal-city';
import type { Steps } from '../../shared/util/background';
import { partsOf, type PartName, type Placement } from './city-layout';
import { dressCity } from './city-dressing';
import { DETAIL_PARTS, partGeometry } from './city-parts';
import { CoarseGround } from './coarse-ground';
import { coverWithSnow, ROOF_SNOW } from './snow-cover';
import type { Mouth } from './cross-streets';
import type { WinterMask } from './winter';
import { ROAD_HALF, sideOf, type WorldLayout } from './world-layout';

/**
 * Les immeubles du circuit de Montréal : ceux d'OpenStreetMap (tools/routes/montreal-buildings.mjs) à leur vraie place et
 * à leur vraie hauteur, et les rangées de la liaison inventée (`montreal-city.ts`). Ce qu'est chacun (plex, grand
 * immeuble, maison) et ses pièces sont décidés par `city-layout.ts`, leurs formes par `city-parts.ts`. Ici, on les pose :
 * un maillage instancié par sorte de pièce, quel que soit le nombre d'immeubles.
 */

/** Les murs descendent sous le sol le plus bas de l'emprise (un terrain en pente), en m. */
const FOOTING_M = 0.5;
/**
 * Aucun coin, ni le centre, plus près de la chaussée dessinée que cela, en m : la route du réseau est lissée et s'écarte
 * parfois de la vraie de plusieurs mètres (les lacets de la Polytechnique), là où les emprises ont été relevées.
 */
const ROAD_CLEAR_M = ROAD_HALF + 3;
/** Un bâtiment à moins de ce rayon d'un lieu déjà posé n'est pas bâti (comme `buildRealBuildings`). */
const OVERLAP = 0.6;
/** Immeubles examinés, puis détaillés, entre deux pauses : la tranche reste sous 5 ms. */
const CANDIDATES_PER_SLICE = 40;
const BUILDINGS_PER_SLICE = 20;
/** Le coin d'une rue transversale, depuis l'axe du circuit, en m. */
const CORNER_LAT_M = 9;
/** Les pièces qui portent une ombre. Pas les corniches : redessinées dans les ombres, elles coûtaient 80 000 triangles. */
const CASTS: ReadonlySet<PartName> = new Set<PartName>(['wall', 'gable', 'stair']);
/** Part de leur propre couleur que rendent les peintures et les vitrines : à l'ombre, elles restaient éteintes. */
const GLOW: Partial<Record<PartName, number>> = { mural0: 0.4, mural1: 0.4, mural2: 0.4, mural3: 0.4, shopDepanneur: 0.2, shopCafe: 0.2, shopResto: 0.2, lights: 0.9 };

/** Le maillage instancié d'une sorte de pièce, vide : celui de la construction comme celui des maillages précalculés. */
export function cityMesh(part: PartName, count: number, winter?: WinterMask): THREE.InstancedMesh {
  const material = new THREE.MeshStandardNodeMaterial({ vertexColors: true, roughness: 0.85 });
  if (winter && part !== 'lights') coverWithSnow(material, winter, ROOF_SNOW); // les toits plats sous la neige, pas les ampoules
  const glow = GLOW[part];
  if (glow) material.emissiveNode = attribute<'vec3'>('color', 'vec3').mul(glow);
  const mesh = new THREE.InstancedMesh(partGeometry(part), material, count);
  mesh.name = `city-${part}`;
  mesh.userData.nearby = DETAIL_PARTS.has(part);
  mesh.castShadow = CASTS.has(part);
  mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  return mesh;
}

/**
 * Les immeubles par étapes. `clearings` : les emprises déjà prises (on n'y bâtit pas) ; reçoit celle de chaque immeuble.
 * `mouths` : les rues transversales, dont les coins prennent les dépanneurs et les murales.
 */
export function* buildCityBuildings(layout: WorldLayout, clearings: { x: number; z: number; r: number }[], winter?: WinterMask, mouths: readonly Mouth[] = []): Steps<THREE.Group> {
  const group = new THREE.Group();
  if (!layout.network.edges.has('montreal-parc')) return group;
  const liaison = layout.network.edges.get('montreal-liaison')?.sample(10) ?? [];
  const taken = [...clearings];
  /** Un point de l'emprise : `u` et `v` de -1 à 1, le long de la largeur et de la profondeur. */
  const corner = (b: CityBuilding, u: number, v: number) => {
    const c = Math.cos(b.angle);
    const s = Math.sin(b.angle);
    return { x: b.x + (u * b.w * c) / 2 - (v * b.d * s) / 2, z: b.z + (u * b.w * s) / 2 + (v * b.d * c) / 2 };
  };
  const CORNERS = [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const;
  const distToRoad = (x: number, z: number) => layout.nearestRoad(x, z).dist;
  const offRoad = (b: CityBuilding) => [[0, 0] as const, ...CORNERS].every(([u, v]) => distToRoad(corner(b, u, v).x, corner(b, u, v).z) >= ROAD_CLEAR_M);
  // Cinq recherches de route par immeuble, des milliers d'immeubles : on rend la main toutes les quelques dizaines.
  const list: CityBuilding[] = [];
  let tried = 0;
  for (const b of montrealBuildings(liaison)) {
    if (++tried % CANDIDATES_PER_SLICE === 0) yield;
    const r = Math.hypot(b.w, b.d) / 2;
    if (!taken.some((c) => Math.hypot(c.x - b.x, c.z - b.z) < c.r + r * OVERLAP) && offRoad(b)) list.push(b);
  }
  yield;
  const corners = mouths.map((m) => {
    const e = layout.network.edges.get(m.edge)!;
    const p = e.pointAt(m.s);
    const across = sideOf(e.headingAt(m.s));
    return { x: p.x + across.x * m.side * CORNER_LAT_M, z: p.z + across.z * m.side * CORNER_LAT_M };
  });
  const { storefronts, dressing } = yield* dressCity(list, distToRoad, shops(), corners);
  yield;
  const coarse = new CoarseGround(layout);
  const parts = new Map<PartName, Placement[]>();
  for (const [k, b] of list.entries()) {
    if (k % BUILDINGS_PER_SLICE === 0) yield;
    // Sous le plus bas des deux sols : le relief exact, et le maillage grossier qui le remplace au loin.
    const low = CORNERS.flatMap(([u, v]) => {
      const p = corner(b, u, v);
      return [layout.groundY(p.x, p.z), coarse.heightAt(p.x, p.z)];
    });
    const site = { groundAt: (x: number, z: number) => layout.groundY(x, z), baseY: Math.min(...low) - FOOTING_M, distToRoad, dressing: dressing.get(b), snowy: (winter?.at(b.x, b.z) ?? 0) > 0.5 };
    for (const p of partsOf(b, site)) {
      let same = parts.get(p.part);
      if (!same) parts.set(p.part, (same = []));
      same.push(p);
    }
    clearings.push({ x: b.x, z: b.z, r: Math.hypot(b.w, b.d) / 2 + 1.5 });
  }
  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  for (const [part, placed] of parts) {
    yield;
    const mesh = cityMesh(part, placed.length, winter);
    for (const [i, p] of placed.entries()) {
      dummy.position.set(p.x, p.y, p.z);
      dummy.rotation.set(0, p.yaw, 0);
      dummy.scale.set(p.sx, p.sy, p.sz);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      mesh.setColorAt(i, color.setHex(p.color));
    }
    group.add(mesh);
  }
  group.userData.buildings = list.length;
  group.userData.footprints = list; // les rues s'en servent : rien ne se pose dans un immeuble
  group.userData.storefronts = storefronts; // et les terrasses se posent devant
  return group;
}

import * as THREE from 'three/webgpu';
import { montrealBuildings, type CityBuilding } from '../../domain/course/courses/montreal-city';
import type { Steps } from '../../shared/util/background';
import { gableGeometry, hash } from './building-parts';
import { CoarseGround } from './coarse-ground';
import { coverWithSnow, ROOF_SNOW } from './snow-cover';
import type { WinterMask } from './winter';
import { ROAD_HALF, type WorldLayout } from './world-layout';

/**
 * Les immeubles du circuit de Montréal : ceux d'OpenStreetMap (tools/routes/montreal-buildings.mjs) à leur vraie place et
 * à leur vraie hauteur, et les rangées de la liaison inventée (`montreal-city.ts`). Des murs de brique, de pierre ou de
 * béton, une bande de fenêtres sombre à chaque étage, un toit plat bordé d'une corniche, ou à deux pans pour une maison
 * basse. Tout en instances groupées : un maillage par forme, quel que soit le nombre d'immeubles.
 */

/** Étage et bande de fenêtres, du sol au premier étage, en m. */
const FLOOR_M = 3.2;
const BAND_M = 1.6;
const BAND_FROM_M = 1.3;
/** Les murs descendent sous le sol le plus bas de l'emprise (un terrain en pente), en m. */
const FOOTING_M = 0.5;
/** Débord de la corniche d'un toit plat, de chaque côté, en m. */
const PARAPET_M = 0.4;
/** Débord d'un toit à deux pans, de chaque côté, et sa hauteur selon sa portée, bornée, en m. */
const EAVES_M = 0.4;
const ROOF_PITCH = 0.4;
const ROOF_MIN_M = 1.4;
const ROOF_MAX_M = 4;
/** Une maison (toit à deux pans) a au plus cette hauteur de murs, en m. */
const HOUSE_MAX_M = 9.5;
/**
 * Aucun coin, ni le centre, plus près de la chaussée dessinée que cela, en m : la route du réseau est lissée et s'écarte
 * parfois de la vraie de plusieurs mètres (les lacets de la Polytechnique), là où les emprises ont été relevées.
 */
const ROAD_CLEAR_M = ROAD_HALF + 3;
/** Un bâtiment à moins de ce rayon d'un lieu déjà posé n'est pas bâti (comme `buildRealBuildings`). */
const OVERLAP = 0.6;

/** Murs : brique rouge, pierre grise, béton, brique jaune (l'ordre des codes du fichier de données). */
const WALLS = [0xb8664d, 0xb9b6ae, 0xc8c8c4, 0xd9b873];
/** Toits à deux pans : ardoise, tôle brune, tôle grise. */
const ROOFS = [0x4d5560, 0x7a4a3a, 0x8b9096];
const GLASS = 0x5d7f9c;
const SLAB = 0x6d7177;

/** Fenêtres par face et par étage, et la part de chaque travée qu'une fenêtre occupe. */
export const WINDOWS_PER_FACE = 6;
const WINDOW_SHARE = 0.55;

/**
 * Une rangée de fenêtres unité : `WINDOWS_PER_FACE` rectangles sur chacune des quatre faces du cube de côté 1 (pied en
 * y = 0), tournés vers l'extérieur. Mise à l'échelle d'un immeuble, elle s'étire avec sa façade ; un seul maillage pour
 * tous les étages de la ville.
 */
export function windowRowGeometry(): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const half = WINDOW_SHARE / WINDOWS_PER_FACE / 2;
  // Chaque face : un point du milieu (`cx`, `cz`), sa normale et la direction le long de la façade.
  for (const [nx, nz] of [[0, 1], [1, 0], [0, -1], [-1, 0]] as const) {
    const [ax, az] = [nz, -nx];
    for (let k = 0; k < WINDOWS_PER_FACE; k++) {
      const u = (k + 0.5) / WINDOWS_PER_FACE - 0.5;
      const at = (du: number, y: number) => [nx * 0.5 + ax * (u + du), y, nz * 0.5 + az * (u + du)];
      for (const p of [at(-half, 0), at(half, 0), at(half, 1), at(-half, 0), at(half, 1), at(-half, 1)]) {
        positions.push(...p);
        normals.push(nx, 0, nz);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  return g;
}

/** Nombre de bandes de fenêtres d'un immeuble : une par étage, une au moins. */
export function bandsOf(wallM: number): number {
  return Math.max(1, Math.floor((wallM - BAND_FROM_M - 0.3) / FLOOR_M) + 1);
}

/** Immeubles examinés entre deux pauses : la tranche reste sous 5 ms. */
const CANDIDATES_PER_SLICE = 40;

/** Les immeubles par étapes. `clearings` : les emprises déjà prises (on n'y bâtit pas) ; reçoit celle de chaque immeuble. */
export function* buildCityBuildings(layout: WorldLayout, clearings: { x: number; z: number; r: number }[], winter?: WinterMask): Steps<THREE.Group> {
  const group = new THREE.Group();
  if (!layout.network.edges.has('montreal-parc')) return group;
  const liaison = layout.network.edges.get('montreal-liaison')?.sample(10) ?? [];
  const taken = [...clearings];
  const offRoad = (b: CityBuilding) => {
    const c = Math.cos(b.angle);
    const s = Math.sin(b.angle);
    return [[0, 0], [-1, -1], [1, -1], [1, 1], [-1, 1]].every(([u, v]) => layout.nearestRoad(b.x + (u! * b.w * c) / 2 - (v! * b.d * s) / 2, b.z + (u! * b.w * s) / 2 + (v! * b.d * c) / 2).dist >= ROAD_CLEAR_M);
  };
  // Cinq recherches de route par immeuble, des milliers d'immeubles : on rend la main toutes les quelques dizaines.
  const list: CityBuilding[] = [];
  let tried = 0;
  for (const b of montrealBuildings(liaison)) {
    if (++tried % CANDIDATES_PER_SLICE === 0) yield;
    const r = Math.hypot(b.w, b.d) / 2;
    if (!taken.some((c) => Math.hypot(c.x - b.x, c.z - b.z) < c.r + r * OVERLAP) && offRoad(b)) list.push(b);
  }
  const lot = (geo: THREE.BufferGeometry, count: number, color: number | undefined, shadows: boolean) => {
    const mat = new THREE.MeshStandardNodeMaterial({ roughness: 0.85, ...(color === undefined ? {} : { color }) });
    if (winter) coverWithSnow(mat, winter, ROOF_SNOW); // les toits plats sous la neige, en hiver
    const m = new THREE.InstancedMesh(geo, mat, Math.max(1, count));
    m.castShadow = shadows;
    m.receiveShadow = true;
    m.frustumCulled = false;
    m.count = 0;
    return m;
  };
  const bandCount = list.reduce((n, b) => n + bandsOf(b.wallM), 0);
  const unit = () => new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
  const walls = lot(unit(), list.length, undefined, true);
  const bands = lot(windowRowGeometry(), bandCount, GLASS, false);
  const slabs = lot(new THREE.BoxGeometry(1, 0.5, 1).translate(0, 0.25, 0), list.length, undefined, true);
  const gables = lot(gableGeometry(), list.length, undefined, true);
  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  const coarse = new CoarseGround(layout);
  for (const [k, b] of list.entries()) {
    if (k % 60 === 0) yield;
    const c = Math.cos(b.angle);
    const s = Math.sin(b.angle);
    // Sous le plus bas des deux sols : le relief exact, et le maillage grossier qui le remplace au loin.
    const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]].flatMap(([u, v]) => {
      const x = b.x + (u! * b.w * c) / 2 - (v! * b.d * s) / 2;
      const z = b.z + (u! * b.w * s) / 2 + (v! * b.d * c) / 2;
      return [layout.groundY(x, z), coarse.heightAt(x, z)];
    });
    const base = Math.min(...corners) - FOOTING_M;
    const ground = layout.groundY(b.x, b.z);
    const top = ground + b.wallM;
    const r = hash(b.x, b.z);
    dummy.rotation.set(0, -b.angle, 0);
    dummy.position.set(b.x, base, b.z);
    dummy.scale.set(b.w, top - base, b.d);
    dummy.updateMatrix();
    walls.setMatrixAt(walls.count, dummy.matrix);
    const code = b.wall >= 0 ? b.wall : Math.floor(r * WALLS.length);
    walls.setColorAt(walls.count++, color.setHex(WALLS[code]!).offsetHSL(0, 0, (hash(b.z, b.x) - 0.5) * 0.08));
    // Une rangée de fenêtres à chaque étage, un peu en saillie des quatre faces.
    for (let f = 0; f < bandsOf(b.wallM); f++) {
      dummy.position.set(b.x, ground + BAND_FROM_M + f * FLOOR_M, b.z);
      dummy.scale.set(b.w + 0.12, BAND_M, b.d + 0.12);
      dummy.updateMatrix();
      bands.setMatrixAt(bands.count++, dummy.matrix);
    }
    if (b.flat || b.wallM > HOUSE_MAX_M) {
      dummy.position.set(b.x, top, b.z);
      dummy.scale.set(b.w + 2 * PARAPET_M, 1, b.d + 2 * PARAPET_M);
      dummy.updateMatrix();
      slabs.setMatrixAt(slabs.count, dummy.matrix);
      slabs.setColorAt(slabs.count++, color.setHex(SLAB));
    } else {
      // Le faîte le long du grand côté.
      const along = b.w >= b.d;
      const span = along ? b.d : b.w;
      dummy.position.set(b.x, top, b.z);
      dummy.rotation.set(0, -b.angle + (along ? 0 : Math.PI / 2), 0);
      dummy.scale.set((along ? b.w : b.d) + 2 * EAVES_M, Math.min(ROOF_MAX_M, Math.max(ROOF_MIN_M, span * ROOF_PITCH)), span + 2 * EAVES_M);
      dummy.updateMatrix();
      gables.setMatrixAt(gables.count, dummy.matrix);
      gables.setColorAt(gables.count++, color.setHex(ROOFS[Math.floor(hash(b.z, b.x * 1.7) * ROOFS.length)]!));
    }
    clearings.push({ x: b.x, z: b.z, r: Math.hypot(b.w, b.d) / 2 + 1.5 });
  }
  group.add(walls, bands, slabs, gables);
  return group;
}

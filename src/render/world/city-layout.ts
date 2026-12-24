import * as THREE from 'three/webgpu';
import type { CityBuilding } from '../../domain/course/courses/montreal-city';
import { hash } from './building-parts';
import { ROAD_HALF } from './world-layout';

/**
 * De quoi est fait chaque immeuble de Montréal : des règles seules, sans rien dessiner. Une emprise relevée donne une
 * liste de pièces (murs, toits, corniches, fenêtres…), que `city-buildings.ts` pose en instances. Toujours la même liste
 * pour le même immeuble.
 *
 * Trois sortes : la maison basse à toit à deux pans ; le plex de deux ou trois étages, coupé en logements qui ont chacun
 * leur brique, leur corniche et leur sol ; le grand immeuble d'un seul bloc.
 */

export type BuildingKind = 'house' | 'plex' | 'block';
export type PartName = 'wall' | 'trim' | 'windows' | 'gable' | 'door' | 'stair' | 'balcony';

/**
 * Une pièce posée dans le monde. Repère d'une pièce de façade : origine au pied, sur le plan du mur, `+z` vers
 * l'extérieur, `x` le long de la façade. `yaw` : rotation autour de y.
 */
export interface Placement {
  part: PartName;
  x: number;
  y: number;
  z: number;
  yaw: number;
  sx: number;
  sy: number;
  sz: number;
  color: number;
}

/** Ce que l'immeuble sait de son terrain. */
export interface Site {
  groundAt(x: number, z: number): number;
  /** Pied commun des murs, sous le sol le plus bas de l'emprise. */
  baseY: number;
  /** Distance d'un point à l'axe de la route la plus proche, en m. */
  distToRoad(x: number, z: number): number;
}

/** Une face : 0 `+z`, 1 `+x`, 2 `-z`, 3 `-x`, dans le repère de l'immeuble. */
export type Face = 0 | 1 | 2 | 3;

const HOUSE_MAX_M = 7;
const PLEX_MAX_M = 10.5;
const PLEX_MAX_AREA_M2 = 600;
/** Largeur visée d'un logement, hauteur visée d'un étage, en m. */
const BAY_M = 7.5;
const STOREY_M = 3.1;
/** Appui des fenêtres au-dessus du plancher, en m. */
const SILL_M = 0.9;
/** Aucun escalier sur une façade à moins de cette distance de l'axe de la route : il déborde d'un bon mètre, en m. */
export const STAIR_CLEAR_M = ROAD_HALF + 4.5;
/** Largeur d'une porte unité, et l'agrandissement de l'entrée d'un grand immeuble. */
const ENTRANCE_SCALE = 1.5;
/** Étage à partir duquel le dernier a un balcon. */
const BALCONY_FLOORS = 3;

/** Couleurs relevées, dans l'ordre des codes du fichier de données : brique rouge, pierre grise, béton, brique jaune. */
const SURVEYED = [0xb8664d, 0xb9b6ae, 0xc8c8c4, 0xd9b873];
const BRICKS = [0xb8664d, 0xa8553f, 0x9c4a3c, 0xc57b55, 0xd9b873, 0xb9b6ae];
/** La brique jaune des pavillons de l'université : les très grands immeubles sans couleur relevée. */
const PAVILION = 0xd9b873;
const PAVILION_AREA_M2 = 1500;
const CORNICES = [0x2f5d50, 0x7a2e2a, 0xf1e9d8, 0x3c4a63, 0x5a4632];
const ROOFS = [0x4d5560, 0x7a4a3a, 0x8b9096];
const SLAB = 0x6d7177;
const STONE = 0x9a968c;
/** Fenêtres : la couleur d'instance ne change rien, les teintes sont portées par les sommets. */
const PLAIN = 0xffffff;
const DOORS = [0x7a2e2a, 0x2f5d50, 0x3c4a63, 0xe8e2d4, 0x5a4632];
const IRON = 0x2b2f36;

export function kindOf(b: CityBuilding): BuildingKind {
  if (!b.flat && b.wallM <= HOUSE_MAX_M) return 'house';
  return b.wallM <= PLEX_MAX_M && b.w * b.d <= PLEX_MAX_AREA_M2 ? 'plex' : 'block';
}

/** Nombre de logements (ou de travées) le long d'une façade de `faceM` mètres. */
export function bayCount(faceM: number): number {
  return Math.max(1, Math.round(faceM / BAY_M));
}

const floorsOf = (wallM: number) => Math.max(1, Math.round(wallM / STOREY_M));

/** La façade : sa longueur, la profondeur de l'immeuble derrière elle, et comment y placer un point. */
function facade(b: CityBuilding, face: Face) {
  const length = face % 2 === 0 ? b.w : b.d;
  const depth = face % 2 === 0 ? b.d : b.w;
  const c = Math.cos(b.angle);
  const s = Math.sin(b.angle);
  const [nx, nz] = ([[0, 1], [1, 0], [0, -1], [-1, 0]] as const)[face];
  /** Un point à `along` m du milieu le long de la façade, à `out` m du centre vers l'extérieur. */
  const at = (along: number, out: number) => {
    const lx = along * nz + out * nx;
    const lz = -along * nx + out * nz;
    return { x: b.x + lx * c - lz * s, z: b.z + lx * s + lz * c };
  };
  return { length, depth, yaw: -b.angle + (face * Math.PI) / 2, at };
}

/** La façade sur rue : celle dont le milieu est le plus près d'une route. */
export function streetFace(b: CityBuilding, distToRoad: Site['distToRoad']): Face {
  let best: Face = 0;
  let near = Infinity;
  for (const face of [0, 1, 2, 3] as const) {
    const f = facade(b, face);
    const p = f.at(0, f.depth / 2);
    const d = distToRoad(p.x, p.z);
    if (d < near) [best, near] = [face, d];
  }
  return best;
}

const pick = <T>(list: readonly T[], r: number): T => list[Math.floor(r * list.length)]!;

/** La brique d'un mur, un peu plus claire ou plus sombre d'un logement à l'autre. */
function brick(b: CityBuilding, r: number): number {
  const base = b.wall >= 0 ? SURVEYED[b.wall]! : b.w * b.d >= PAVILION_AREA_M2 ? PAVILION : pick(BRICKS, r);
  return new THREE.Color(base).offsetHSL(0, 0, (hash(r * 91.7, b.z) - 0.5) * 0.08).getHex();
}

/** Les pièces d'un immeuble. */
export function partsOf(b: CityBuilding, site: Site): Placement[] {
  const out: Placement[] = [];
  const kind = kindOf(b);
  const street = streetFace(b, site.distToRoad);
  const front = facade(b, street);
  const floors = floorsOf(b.wallM);
  const floorM = b.wallM / floors;
  const seed = hash(b.x, b.z);
  const put = (part: PartName, p: { x: number; z: number }, y: number, yaw: number, sx: number, sy: number, sz: number, color: number) =>
    out.push({ part, x: p.x, y, z: p.z, yaw, sx, sy, sz, color });

  // Les logements d'un plex, ou le bloc entier : chacun posé sur le sol de sa façade sur rue.
  const bays = kind === 'plex' ? bayCount(front.length) : 1;
  const bayM = front.length / bays;
  const grounds: number[] = [];
  for (let i = 0; i < bays; i++) {
    const along = -front.length / 2 + (i + 0.5) * bayM;
    const ground = site.groundAt(front.at(along, front.depth / 2).x, front.at(along, front.depth / 2).z);
    grounds.push(ground);
    const top = ground + b.wallM;
    const r = hash(b.x + i * 7.3, b.z);
    put('wall', front.at(along, 0), site.baseY, front.yaw, bayM, top - site.baseY, front.depth, brick(b, r));
    if (kind === 'house') {
      // Le faîte le long du grand côté.
      const alongW = b.w >= b.d;
      const span = alongW ? b.d : b.w;
      put('gable', { x: b.x, z: b.z }, top, -b.angle + (alongW ? 0 : Math.PI / 2), (alongW ? b.w : b.d) + 0.8, Math.min(4, Math.max(1.4, span * 0.4)), span + 0.8, pick(ROOFS, hash(b.z, b.x * 1.7)));
    } else if (kind === 'plex') {
      put('trim', front.at(along, 0), top, front.yaw, bayM, 0.25, front.depth, SLAB);
      put('trim', front.at(along, front.depth / 2 + 0.1), top - 0.3, front.yaw, bayM, 0.55, 0.5, pick(CORNICES, hash(b.z + i * 3.1, b.x)));
    } else {
      put('trim', front.at(0, 0), top, front.yaw, front.length + 0.8, 0.5, front.depth + 0.8, SLAB);
      put('trim', front.at(0, 0), site.baseY, front.yaw, front.length + 0.08, ground + floorM - site.baseY, front.depth + 0.08, STONE);
    }
  }

  // Sur la rue : les portes, et l'escalier extérieur d'un plex, qui mène au logement du premier étage.
  const door = (along: number, y: number, scale: number, r: number) => put('door', front.at(along, front.depth / 2), y, front.yaw, scale, scale > 1 ? 1.2 : 1, 1, pick(DOORS, r));
  const middle = front.at(0, front.depth / 2);
  const stairs = kind === 'plex' && floors >= 2 && site.distToRoad(middle.x, middle.z) >= STAIR_CLEAR_M;
  if (kind === 'block') door(0, grounds[0]!, ENTRANCE_SCALE, seed);
  else if (kind === 'house') door(0, grounds[0]!, 1, seed);
  else {
    for (let i = 0; i < bays; i++) {
      const centre = -front.length / 2 + (i + 0.5) * bayM;
      const ground = grounds[i]!;
      door(centre - bayM / 4, ground, 1, hash(b.x + i, b.z));
      if (stairs) {
        put('stair', front.at(centre - bayM / 4, front.depth / 2), ground, front.yaw, 1, floorM, 1, IRON);
        door(centre - bayM / 4, ground + floorM, 1, hash(b.z + i, b.x));
      }
      if (floors >= BALCONY_FLOORS) put('balcony', front.at(centre + bayM / 4, front.depth / 2), ground + (floors - 1) * floorM, front.yaw, 1, 1, 1, IRON);
    }
  }

  // Les fenêtres : une paire par travée, par étage et par face. Les travées de la rue et de l'arrière suivent les
  // logements ; les côtés d'un plex prennent le sol du logement du bout.
  for (const face of [0, 1, 2, 3] as const) {
    const f = facade(b, face);
    const own = face % 2 === street % 2;
    const n = own && kind === 'plex' ? bays : bayCount(f.length);
    const w = f.length / n;
    for (let i = 0; i < n; i++) {
      const along = -f.length / 2 + (i + 0.5) * w;
      // L'arrière court à rebours de la rue ; le côté `street + 1` touche le dernier logement.
      const bay = kind !== 'plex' ? 0 : own ? (face === street ? i : bays - 1 - i) : face === (street + 1) % 4 ? bays - 1 : 0;
      const ground = grounds[bay]!;
      for (let floor = 0; floor < floors; floor++) {
        // Sur la rue d'un plex, la porte prend la moitié gauche : les fenêtres se serrent à droite.
        const doored = face === street && kind === 'plex' && (floor === 0 || (floor === 1 && stairs));
        put('windows', f.at(doored ? along + w / 4 : along, f.depth / 2), ground + floor * floorM + SILL_M, f.yaw, doored ? w / 2 : w, 1, 1, PLAIN);
      }
    }
  }
  return out;
}

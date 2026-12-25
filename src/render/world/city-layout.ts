import * as THREE from 'three/webgpu';
import type { CityBuilding, ShopKind } from '../../domain/course/courses/montreal-city';
import { hash } from './building-parts';
import { SIDEWALK_OUT_M } from './street-layout';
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
export type PartName = 'wall' | 'trim' | 'windows' | 'gable' | 'door' | 'stair' | 'balcony' | 'lawn' | 'fence' | 'hedge' | ShopPart | MuralPart
  // L'hiver (`winter-parts.ts`).
  | 'lights' | 'snowman';
export type ShopPart = 'shopDepanneur' | 'shopCafe' | 'shopResto';
const SHOP_PARTS: Record<ShopKind, ShopPart> = { depanneur: 'shopDepanneur', cafe: 'shopCafe', resto: 'shopResto' };
/** Les dessins des murales (`city-parts.ts`). */
export const MURALS = 4;
export type MuralPart = 'mural0' | 'mural1' | 'mural2' | 'mural3';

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
  dressing?: Dressing;
  /** L'hiver est là : guirlandes et bonshommes de neige. */
  snowy?: boolean;
}

/**
 * Ce que la ville accroche à un immeuble (`city-dressing.ts`) : les devantures des commerces, de `from` à `to` le long
 * de leur face (depuis son milieu), et la murale qui couvre un mur.
 */
export interface Dressing {
  shops?: readonly { kind: ShopKind; face: Face; from: number; to: number }[];
  mural?: { face: Face; design: number };
}

/** Une face : 0 `+z`, 1 `+x`, 2 `-z`, 3 `-x`, dans le repère de l'immeuble. */
export type Face = 0 | 1 | 2 | 3;

const HOUSE_MAX_M = 7;
const PLEX_MAX_M = 10.5;
const PLEX_MAX_AREA_M2 = 600;
/** Largeur visée d'un logement, en m. */
const BAY_M = 7.5;
/** Un étage ne fait jamais moins que ceci : ses fenêtres tiennent sous la corniche, en m. */
const STOREY_MIN_M = 2.9;
/** Appui des fenêtres au-dessus du plancher, en m. */
const SILL_M = 0.8;
/** Soubassement de pierre d'un plex, en m. */
const BASE_M = 0.55;
/** Aucun escalier sur une façade à moins de cette distance de l'axe de la route : il déborde d'un bon mètre, en m. */
export const STAIR_CLEAR_M = ROAD_HALF + 4.5;
/** Largeur d'une porte unité, et l'agrandissement de l'entrée d'un grand immeuble. */
const ENTRANCE_SCALE = 1.5;
/** Un jardin devant un plex : sa profondeur, au moins (la clôture passe devant l'escalier) et au plus, en m. */
const GARDEN_MIN_M = 1.5;
const GARDEN_MAX_M = 6;
/** Écart de hauteur toléré sous une pelouse, posée à plat depuis la façade, en m. */
const GARDEN_STEP_M = 0.3;
/** Étage à partir duquel le dernier a un balcon. */
const BALCONY_FLOORS = 3;
/** En hiver, la part des balcons, des portes et des jardins qu'on décore. */
const LIT_BALCONIES = 0.5;
const LIT_DOORS = 0.15;
const SNOWMEN = 0.2;

/** Couleurs relevées, dans l'ordre des codes du fichier de données : brique rouge, pierre grise, béton, brique jaune. */
const SURVEYED = [0xc57457, 0xc2beb5, 0xd0d0cc, 0xe0c07c];
const BRICKS = [0xcd7a5f, 0xbd6b55, 0xd9956c, 0xe3c585, 0xcac6bc, 0xb2634e];
/** La brique jaune des pavillons de l'université : les très grands immeubles sans couleur relevée. */
const PAVILION = 0xe0c07c;
const PAVILION_AREA_M2 = 1500;
const CORNICES = [0xeae2cc, 0x5e9a80, 0xc4594a, 0x7a93bd, 0xdcc897];
const MOULDING = 0xf2ead6;
const ROOFS = [0x4d5560, 0x7a4a3a, 0x8b9096];
const SLAB = 0x6d7177;
const STONE = 0x9a968c;
/** Fenêtres : la couleur d'instance ne change rien, les teintes sont portées par les sommets. */
const PLAIN = 0xffffff;
const DOORS = [0xd0493d, 0x3f9a76, 0x4a76c0, 0xf2eddf, 0xe0a93a];
/** Fer des escaliers et des balcons : noir ou peint en blanc, qui se lit sur la brique à l'ombre. */
const IRONS = [0x454c57, 0xeae6da];
const AWNING = 0x454c57;
/** Le couronnement de pierre d'un grand immeuble. */
const CROWN = 0xd8d2c4;

export function kindOf(b: CityBuilding): BuildingKind {
  if (!b.flat && b.wallM <= HOUSE_MAX_M) return 'house';
  return b.wallM <= PLEX_MAX_M && b.w * b.d <= PLEX_MAX_AREA_M2 ? 'plex' : 'block';
}

/** Nombre de logements (ou de travées) le long d'une façade de `faceM` mètres. */
export function bayCount(faceM: number): number {
  return Math.max(1, Math.round(faceM / BAY_M));
}

const floorsOf = (wallM: number) => Math.max(1, Math.floor(wallM / STOREY_MIN_M));

/** La façade : sa longueur, la profondeur de l'immeuble derrière elle, et comment y placer un point. */
export function facade(b: CityBuilding, face: Face) {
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
  const { shops = [], mural } = site.dressing ?? {};
  /** Une devanture couvre-t-elle la face `face` entre `a` et `z` le long d'elle ? */
  const shopped = (face: Face, a: number, z: number) => shops.some((s) => s.face === face && a < s.to && z > s.from);
  for (const s of shops) {
    const f = facade(b, s.face);
    const at = f.at((s.from + s.to) / 2, f.depth / 2);
    put(SHOP_PARTS[s.kind], at, site.groundAt(at.x, at.z), f.yaw, 1, 1, 1, PLAIN);
  }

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
    // Le soubassement de pierre tient lieu de bas de mur : le mur part de son dessus.
    // Un grand immeuble a tout un rez-de-chaussée de pierre ; d'un seul étage, il garde sa brique sur un soubassement.
    const stoneM = kind === 'house' ? 0 : kind === 'block' && floors > 1 ? floorM : BASE_M;
    const foot = stoneM ? ground + stoneM : site.baseY;
    put('wall', front.at(along, 0), foot, front.yaw, bayM, top - foot, front.depth, brick(b, r));
    if (stoneM) put('trim', front.at(along, 0), site.baseY, front.yaw, bayM, foot - site.baseY, front.depth, STONE);
    if (kind === 'house') {
      // Le faîte le long du grand côté.
      const alongW = b.w >= b.d;
      const span = alongW ? b.d : b.w;
      put('gable', { x: b.x, z: b.z }, top, -b.angle + (alongW ? 0 : Math.PI / 2), (alongW ? b.w : b.d) + 0.8, Math.min(4, Math.max(1.4, span * 0.4)), span + 0.8, pick(ROOFS, hash(b.z, b.x * 1.7)));
    } else if (kind === 'plex') {
      put('trim', front.at(along, 0), top, front.yaw, bayM, 0.25, front.depth, SLAB);
      // La corniche en saillie et, dessous, sa moulure claire.
      put('trim', front.at(along, front.depth / 2 + 0.15), top - 0.25, front.yaw, bayM, 0.65, 0.65, pick(CORNICES, hash(b.z + i * 3.1, b.x)));
      put('trim', front.at(along, front.depth / 2 + 0.05), top - 0.45, front.yaw, bayM, 0.2, 0.25, MOULDING);
    } else {
      put('trim', front.at(0, 0), top - 0.15, front.yaw, front.length + 0.8, 0.65, front.depth + 0.8, CROWN);
      if (floors === 1) continue;
      put('trim', front.at(0, 0), ground + floorM - 0.15, front.yaw, front.length + 0.3, 0.3, front.depth + 0.3, CROWN);
      // Des pilastres une travée sur deux, entre les fenêtres : une longue façade n'est plus une paroi unie.
      for (const face of [0, 1, 2, 3] as const) {
        const f = facade(b, face);
        const n = bayCount(f.length);
        for (let k = 0; k <= n; k += 2) {
          const along = -f.length / 2 + (k * f.length) / n;
          if ((face === street && Math.abs(along) < 1.5) || face === mural?.face) continue;
          put('trim', f.at(along, f.depth / 2 + 0.05), ground + floorM, f.yaw, 0.7, top - ground - floorM, 0.2, CROWN);
        }
      }
    }
  }

  // Sur la rue : les portes, et l'escalier extérieur d'un plex, qui mène au logement du premier étage.
  const door = (along: number, y: number, scale: number, r: number) => put('door', front.at(along, front.depth / 2), y, front.yaw, scale, scale > 1 ? 1.2 : 1, 1, pick(DOORS, r));
  const middle = front.at(0, front.depth / 2);
  const stairs = kind === 'plex' && floors >= 2 && site.distToRoad(middle.x, middle.z) >= STAIR_CLEAR_M;
  const iron = pick(IRONS, seed);
  /** Le balcon du dernier étage d'un logement, et en hiver la guirlande de son garde-corps. */
  const balcony = (along: number, y: number, r: number) => {
    put('balcony', front.at(along, front.depth / 2), y, front.yaw, 1, 1, 1, iron);
    if (site.snowy && r < LIT_BALCONIES) put('lights', front.at(along, front.depth / 2 + 0.82), y + 0.93, front.yaw, 1, 1, 1, PLAIN);
  };
  /** Une guirlande au-dessus d'une porte, parfois. */
  const lintel = (along: number, ground: number, r: number) => {
    if (site.snowy && r < LIT_DOORS) put('lights', front.at(along, front.depth / 2 + 0.16), ground + 2.55, front.yaw, 0.6, 1, 1, PLAIN);
  };
  if (kind !== 'plex') {
    if (kind === 'house' && !shopped(street, -1.5, 1.5)) lintel(0, grounds[0]!, hash(b.z, b.x * 2.9));
    if (!shopped(street, -1.5, 1.5)) {
      door(0, grounds[0]!, kind === 'block' ? ENTRANCE_SCALE : 1, seed);
      if (kind === 'block') put('trim', front.at(0, front.depth / 2 + 0.55), grounds[0]! + 2.9, front.yaw, 4, 0.2, 1.1, AWNING);
    }
  } else {
    for (let i = 0; i < bays; i++) {
      const centre = -front.length / 2 + (i + 0.5) * bayM;
      const ground = grounds[i]!;
      // Un logement devenu commerce : ni porte, ni escalier au rez-de-chaussée.
      if (shopped(street, centre - bayM / 2, centre + bayM / 2)) {
        if (floors >= BALCONY_FLOORS) balcony(centre + bayM / 4, ground + (floors - 1) * floorM, hash(b.x * 3.3 + i, b.z));
        continue;
      }
      door(centre - bayM / 4, ground, 1, hash(b.x + i, b.z));
      if (stairs) {
        put('stair', front.at(centre - bayM / 4, front.depth / 2), ground, front.yaw, 1, floorM, 1, iron);
        door(centre - bayM / 4, ground + floorM, 1, hash(b.z + i, b.x));
      }
      if (floors >= BALCONY_FLOORS) balcony(centre + bayM / 4, ground + (floors - 1) * floorM, hash(b.x * 3.3 + i, b.z));
      lintel(centre - bayM / 4, ground, hash(b.z * 2.9 + i, b.x));
    }
  }

  // Devant un plex reculé, un jardin par logement, clos d'une clôture ou d'une haie ; il s'arrête avant le trottoir.
  if (kind === 'plex') {
    const fence = hash(b.z, b.x * 0.37) < 0.6 ? 'fence' : 'hedge';
    for (let i = 0; i < bays; i++) {
      const centre = -front.length / 2 + (i + 0.5) * bayM;
      if (shopped(street, centre - bayM / 2, centre + bayM / 2)) continue;
      // La place qu'il reste, aux deux coins et au milieu : la façade n'est pas toujours parallèle à la rue.
      const room = Math.min(...[-bayM / 2, 0, bayM / 2].map((u) => {
        const p = front.at(centre + u, front.depth / 2);
        return site.distToRoad(p.x, p.z) - SIDEWALK_OUT_M - 0.2;
      }));
      let deep = Math.min(GARDEN_MAX_M, room);
      // La pelouse est plate : elle s'arrête là où le terrain s'en écarte.
      const level = (d: number) => {
        const p = front.at(centre, front.depth / 2 + d);
        return Math.abs(site.groundAt(p.x, p.z) - grounds[i]!) <= GARDEN_STEP_M;
      };
      for (let d = 0.5; d <= deep; d += 0.5) if (!level(d)) deep = d - 0.5;
      if (deep < GARDEN_MIN_M) continue;
      put('lawn', front.at(centre, front.depth / 2), grounds[i]!, front.yaw, bayM, 1, deep, PLAIN);
      put(fence, front.at(centre, front.depth / 2 + deep), grounds[i]!, front.yaw, bayM, 1, 1, PLAIN);
      // Le bonhomme de neige, près de la clôture, à côté de l'escalier.
      if (site.snowy && deep >= 1.9 && hash(b.x * 0.53 + i, b.z) < SNOWMEN) put('snowman', front.at(centre + bayM / 4, front.depth / 2 + deep - 0.7), grounds[i]!, front.yaw, 1, 1, 1, PLAIN);
    }
  }

  // Les fenêtres : une paire par travée, par étage et par face. Les travées de la rue et de l'arrière suivent les
  // logements ; les côtés d'un plex prennent le sol du logement du bout.
  for (const face of [0, 1, 2, 3] as const) {
    const f = facade(b, face);
    if (face === mural?.face) {
      const ground = Math.min(...grounds);
      // Devant le bandeau de pierre d'un grand immeuble, qui sinon la barrerait.
      put(`mural${mural.design}` as MuralPart, f.at(0, f.depth / 2 + (kind === 'block' ? 0.17 : 0.03)), ground + 0.8, f.yaw, f.length - 0.8, b.wallM - 1.5, 1, PLAIN);
      continue;
    }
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
        if (floor === 0 && shopped(face, along - w / 2, along + w / 2)) continue;
        const doored = face === street && kind === 'plex' && (floor === 0 || (floor === 1 && stairs));
        put('windows', f.at(doored ? along + w / 4 : along, f.depth / 2), ground + floor * floorM + SILL_M, f.yaw, doored ? w / 2 : w, 1, 1, PLAIN);
      }
    }
  }
  return out;
}

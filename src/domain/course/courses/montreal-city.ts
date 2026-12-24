import { regionToWorld } from '../network';
import { BUILDING_FIELDS, MONTREAL_BUILDINGS } from './montreal-buildings-data';
import { MONTREAL_REGION } from './montreal';
import { MONTREAL_JUNCTIONS } from './montreal-junctions-data';
import { MONTREAL_SHOPS } from './montreal-shops-data';

/**
 * La ville de Montréal : les immeubles relevés dans OpenStreetMap (`montreal-buildings-data.ts`), posés dans le monde,
 * et les rangées d'immeubles de la liaison inventée entre La Rive et le demi-tour, qu'aucun relevé ne couvre. Le dessin
 * est dans `src/render/world/city-buildings.ts`.
 */

/** Un immeuble dans le monde : centre, côtés (`w` le long de `angle`), angle (rad, `atan2(dz, dx)`), mur et toit. */
export interface CityBuilding {
  x: number;
  z: number;
  /** Largeur le long de `angle`, profondeur en travers, en m. */
  w: number;
  d: number;
  angle: number;
  /** Hauteur des murs, en m. */
  wallM: number;
  /** Couleur du mur : 0 brique rouge, 1 pierre grise, 2 béton, 3 brique jaune ; -1 : au hasard du lieu. */
  wall: number;
  flat: boolean;
}

/** Les immeubles relevés, tournés comme la région (`regionToWorld`). */
export function measuredBuildings(): CityBuilding[] {
  const out: CityBuilding[] = [];
  const b = MONTREAL_BUILDINGS;
  for (let i = 0; i + BUILDING_FIELDS <= b.length; i += BUILDING_FIELDS) {
    const [x, z] = regionToWorld(MONTREAL_REGION, b[i]!, b[i + 1]!);
    const a = (b[i + 4]! * Math.PI) / 180;
    const [ux, uz] = regionToWorld(MONTREAL_REGION, b[i]! + Math.cos(a), b[i + 1]! + Math.sin(a));
    out.push({ x, z, w: b[i + 2]!, d: b[i + 3]!, angle: Math.atan2(uz - z, ux - x), wallM: b[i + 5]!, wall: b[i + 6]!, flat: b[i + 7] === 1 });
  }
  return out;
}

export type ShopKind = 'depanneur' | 'cafe' | 'resto';
const SHOP_KINDS: readonly ShopKind[] = ['depanneur', 'cafe', 'resto'];

/** Un commerce relevé : sa place dans le monde et sa sorte. */
export interface Shop {
  x: number;
  z: number;
  kind: ShopKind;
}

/** Les commerces relevés (`montreal-shops-data.ts`), dans le monde. */
export function shops(): Shop[] {
  return MONTREAL_SHOPS.map(([px, pz, kind]) => {
    const [x, z] = regionToWorld(MONTREAL_REGION, px, pz);
    return { x, z, kind: SHOP_KINDS[kind]! };
  });
}

/** Une rue qui débouche sur le circuit : largeur de sa chaussée, feu, arrêt, et sa ligne, de l'axe du circuit vers l'extérieur. */
export interface CrossStreet {
  width: number;
  signals: boolean;
  stop: boolean;
  pts: Pt[];
}

/** Les rues transversales relevées (`montreal-junctions-data.ts`), dans le monde. */
export function crossStreets(): CrossStreet[] {
  const d = MONTREAL_JUNCTIONS;
  const out: CrossStreet[] = [];
  for (let i = 0; i + 4 <= d.length; i += 4 + 2 * d[i + 3]!) {
    const pts = Array.from({ length: d[i + 3]! }, (_, k) => {
      const [x, z] = regionToWorld(MONTREAL_REGION, d[i + 4 + 2 * k]!, d[i + 5 + 2 * k]!);
      return { x, z };
    });
    out.push({ width: d[i]!, signals: d[i + 1] === 1, stop: d[i + 2] === 1, pts });
  }
  return out;
}

/** Demi-largeur de la chaussée, comme `ROAD_HALF` du rendu, en m. */
const ROAD_HALF_M = 3.5;
/** Du bord de la chaussée au mur des rangées de la liaison, en m. */
const SETBACK_M = 11;
/** Aucun immeuble à moins de cette distance de l'axe, coins compris : le trottoir et le recul, en m. */
const CLEARANCE_M = ROAD_HALF_M + 6;
/** Les bouts de la liaison restent libres (les carrefours), en m. */
const ENDS_M = 40;
const DEPTH_M = 14;

/** Hasard reproductible, de 0 à 1. */
function hash(a: number, b: number): number {
  const s = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453;
  return s - Math.floor(s);
}

type Pt = { x: number; z: number };

/** Distance d'un point à une ligne brisée, en m. */
function distToLine(line: readonly Pt[], x: number, z: number): number {
  let best = Infinity;
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1]!;
    const b = line[i]!;
    const len2 = (b.x - a.x) ** 2 + (b.z - a.z) ** 2;
    const t = len2 > 0 ? Math.min(1, Math.max(0, ((x - a.x) * (b.x - a.x) + (z - a.z) * (b.z - a.z)) / len2)) : 0;
    best = Math.min(best, Math.hypot(x - (a.x + (b.x - a.x) * t), z - (a.z + (b.z - a.z) * t)));
  }
  return best;
}

/**
 * Les rangées d'immeubles de part et d'autre de `line` (la liaison, dans le monde) : des immeubles de 9 à 18 m à toit
 * plat, de 12 à 30 m de façade et 14 m de profondeur, séparés de 2 à 6 m, à 11 m du bord de la chaussée. Toujours les
 * mêmes pour la même ligne. Un immeuble dont un coin approche la route à moins de 9,5 m (l'intérieur d'un virage) est
 * laissé de côté.
 */
export function liaisonBuildings(line: readonly Pt[]): CityBuilding[] {
  const cum = [0];
  for (let i = 1; i < line.length; i++) cum.push(cum[i - 1]! + Math.hypot(line[i]!.x - line[i - 1]!.x, line[i]!.z - line[i - 1]!.z));
  const length = cum[cum.length - 1]!;
  /** Point, et direction de la route, à l'abscisse `s`. */
  const at = (s: number) => {
    let k = 1;
    while (k < cum.length - 1 && cum[k]! < s) k++;
    const a = line[k - 1]!;
    const b = line[k]!;
    const span = cum[k]! - cum[k - 1]! || 1;
    const t = (s - cum[k - 1]!) / span;
    return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, angle: Math.atan2(b.z - a.z, b.x - a.x) };
  };
  const out: CityBuilding[] = [];
  for (const side of [1, -1]) {
    let s = ENDS_M;
    for (;;) {
      const w = Math.round(12 + 18 * hash(s, side * 17.3));
      if (s + w > length - ENDS_M) break;
      const p = at(s + w / 2);
      const off = (side * (ROAD_HALF_M + SETBACK_M + DEPTH_M / 2));
      const b: CityBuilding = {
        x: p.x - Math.sin(p.angle) * off,
        z: p.z + Math.cos(p.angle) * off,
        w,
        d: DEPTH_M,
        angle: p.angle,
        wallM: Math.round((9 + 9 * hash(s + 3.1, side * 5.7)) * 2) / 2,
        wall: Math.floor(4 * hash(s + 9.9, side * 2.3)),
        flat: true,
      };
      const c = Math.cos(b.angle);
      const sn = Math.sin(b.angle);
      const clear = [[-1, -1], [1, -1], [1, 1], [-1, 1]].every(([u, v]) => distToLine(line, b.x + (u! * w * c) / 2 - (v! * DEPTH_M * sn) / 2, b.z + (u! * w * sn) / 2 + (v! * DEPTH_M * c) / 2) >= CLEARANCE_M);
      if (clear) out.push(b);
      s += w + 2 + Math.floor(5 * hash(s + 1.7, side * 11.9));
    }
  }
  return out;
}

/** Tous les immeubles : ceux du relevé, puis ceux des rangées de la liaison (`liaison` : sa ligne, dans le monde). */
export function montrealBuildings(liaison: readonly Pt[]): CityBuilding[] {
  return [...measuredBuildings(), ...liaisonBuildings(liaison)];
}

import { hash } from './building-parts';
import type { PlacedBuilding } from './real-buildings';

/**
 * Les façades des bâtiments de Mont-Tremblant : où va chaque fenêtre, galerie, devanture ou planche de coin, sans rien
 * dessiner. Les emprises et les hauteurs sont relevées ; les façades, elles, sont inventées.
 */

export type FacadePart =
  | 'window'
  | 'shutter'
  | 'porch'
  | 'porchRoof'
  | 'deck'
  | 'post'
  | 'chimney'
  | 'cap'
  | 'corner'
  | 'plinth'
  | 'path'
  | 'dormer'
  | 'shop-depanneur'
  | 'shop-cafe'
  | 'shop-resto';

/** Une pièce, son pied en `y`, son `+z` local tourné de `yaw` (vers l'extérieur du mur). */
export interface Facade {
  part: FacadePart;
  x: number;
  y: number;
  z: number;
  yaw: number;
  sx: number;
  sy: number;
  sz: number;
  color: number;
}

export interface FacadeSite {
  groundAt: (x: number, z: number) => number;
  /** Le pied des murs, sous le sol le plus bas de l'emprise. */
  base: number;
  /** La distance à l'axe de la route la plus proche. */
  roadDist: (x: number, z: number) => number;
  /** Une rue de village devant : des commerces au lieu d'une galerie. */
  shop: boolean;
  /** L'hiver : l'allée est sous la neige. */
  snowy?: boolean;
  roofHex: number;
  wallHex: number;
}

const WHITE = 0xffffff;
const TRIM = 0xf6f4ee;
const STONE = 0x9a958c;
const BRICK = 0x9c4a36;
const CAP = 0x4b4f57;
const DECK = 0xa9713f;
const PAVER = 0xb9b2a6;
/** Les volets des grands bâtiments plats : un gris, pour les encadrer sans les colorer. */
const PLAIN = 0x59606a;

/** Des fenêtres tous les tant le long d'un mur, leur allège, et d'un étage à l'autre, en m. */
const BAY_M = 2.9;
const SILL_M = 1;
const STOREY_M = 2.9;
const WINDOW_H = 1.2;
/** Un volet, et son écart au milieu de la fenêtre, en m. */
const SHUTTER_W = 0.32;
const SHUTTER_AT = 0.75;
/** Une galerie, et la place que sa porte prend sur la façade, en m. */
const PORCH_W = 3.2;
const PORCH_CLEAR_M = 1.5;
/** Une planche de coin s'arrête sous le débord du toit, en m. */
const CORNER_UNDER_M = 0.12;
/** Une devanture (`storefront-parts.ts`), et un commerce tous les tant, en m. */
const SHOP_W = 4.5;
const SHOP_EVERY_M = 6;
const MAX_SHOPS = 4;
const SHOPS = ['shop-depanneur', 'shop-cafe', 'shop-resto'] as const;
/** L'allée s'arrête au trottoir, en m depuis l'axe ; jamais plus longue que ça. */
const SIDEWALK_OUT_M = 4.5;
const PATH_MAX_M = 30;
const PATH_STEP_M = 2;
/** Des lucarnes sur un faîte au moins aussi long, une tous les tant ; où elles sortent du pan, en part de sa largeur. */
const DORMER_FROM_M = 14;
const DORMER_EVERY_M = 8;
const DORMER_AT = 0.62;

/** La hauteur d'un toit à deux pans au-dessus des murs, pour une largeur `span` sous le faîte. */
export const roofHeight = (span: number) => Math.min(5, Math.max(1.4, span * 0.38));

interface Face {
  /** Normale vers l'extérieur. */
  nx: number;
  nz: number;
  /** Du centre au mur, et longueur du mur, en m. */
  half: number;
  len: number;
}

const lightness = (hex: number) => (((hex >> 16) & 255) * 0.3 + ((hex >> 8) & 255) * 0.59 + (hex & 255) * 0.11) / 255;

export function facadesOf(b: PlacedBuilding, site: FacadeSite): Facade[] {
  const out: Facade[] = [];
  const ux = Math.cos(b.angle);
  const uz = Math.sin(b.angle);
  const faces: Face[] = [
    { nx: -uz, nz: ux, half: b.d / 2, len: b.w },
    { nx: uz, nz: -ux, half: b.d / 2, len: b.w },
    { nx: ux, nz: uz, half: b.w / 2, len: b.d },
    { nx: -ux, nz: -uz, half: b.w / 2, len: b.d },
  ];
  const floor = site.groundAt(b.x, b.z);
  const top = floor + b.wallM;
  const towardRoad = (f: Face) => site.roadDist(b.x + f.nx * (f.half + 1), b.z + f.nz * (f.half + 1));
  const front = faces.reduce((best, f) => (towardRoad(f) < towardRoad(best) ? f : best));
  /** Le point à `along` le long du mur de `f` (depuis son milieu) et `away` devant lui. */
  const at = (f: Face, along: number, away: number) => ({ x: b.x + f.nx * (f.half + away) + f.nz * along, z: b.z + f.nz * (f.half + away) - f.nx * along });
  const add = (part: FacadePart, p: { x: number; z: number }, y: number, yaw: number, color = WHITE, sx = 1, sy = 1, sz = 1) =>
    out.push({ part, x: p.x, y, z: p.z, yaw, sx, sy, sz, color });
  const yawOf = (f: Face) => Math.atan2(f.nx, f.nz);
  const shutter = b.flat ? PLAIN : site.roofHex;
  const window = (f: Face, along: number, sill: number, scale = 1) => {
    add('window', at(f, along, 0.02), sill, yawOf(f), WHITE, scale, scale, 1);
    for (const side of [-1, 1]) add('shutter', at(f, along + side * SHUTTER_AT * scale, 0.03), sill, yawOf(f), shutter, SHUTTER_W * scale, WINDOW_H * scale, 1);
  };

  for (const f of faces) {
    const bays = Math.floor((f.len - 1) / BAY_M);
    for (let k = 0; SILL_M + k * STOREY_M + WINDOW_H <= b.wallM - 0.2; k++) {
      // Le rez-de-chaussée de la façade est pris par la galerie ou les devantures.
      if (f === front && k === 0 && site.shop) continue;
      for (let i = 0; i < bays; i++) {
        const along = -f.len / 2 + (f.len / bays) * (i + 0.5);
        if (f === front && k === 0 && Math.abs(along) < PORCH_CLEAR_M) continue;
        const sill = floor + SILL_M + k * STOREY_M;
        const p = at(f, along, 0.3);
        if (site.groundAt(p.x, p.z) > sill - 0.3) continue;
        window(f, along, sill);
      }
    }
  }

  const yaw = yawOf(front);
  if (site.shop) {
    const count = Math.min(MAX_SHOPS, Math.max(1, Math.floor(front.len / SHOP_EVERY_M)));
    const scale = Math.min(1, (front.len - 0.4) / SHOP_W);
    for (let i = 0; i < count; i++) {
      const along = -front.len / 2 + (front.len / count) * (i + 0.5);
      const ground = at(front, along, 0.3);
      add(SHOPS[(Math.floor(hash(b.x, b.z) * SHOPS.length) + i) % SHOPS.length]!, at(front, along, 0), site.groundAt(ground.x, ground.z), yaw, WHITE, scale);
    }
    // L'allée, de la façade au trottoir, par dalles qui suivent le sol.
    let length = 0;
    for (; length < PATH_MAX_M; length += 0.25) {
      const p = at(front, 0, length);
      if (site.roadDist(p.x, p.z) <= SIDEWALK_OUT_M) break;
    }
    const tiles = site.snowy ? 0 : Math.ceil(length / PATH_STEP_M);
    for (let i = 0; i < tiles; i++) {
      const p = at(front, 0, (length / tiles) * (i + 0.5));
      add('path', p, site.groundAt(p.x, p.z) - 0.05, yaw, PAVER, 1.6, 0.1, length / tiles);
    }
  } else {
    const step = at(front, 0, 0.7);
    const ground = site.groundAt(step.x, step.z);
    add('deck', at(front, 0, 0.65), ground - 0.3, yaw, DECK, PORCH_W, 0.45, 1.3);
    add('porch', at(front, 0, 0.03), ground + 0.1, yaw, site.roofHex, 1.05, 2.15, 0.08);
    for (const side of [-1, 1]) add('post', at(front, side * (PORCH_W / 2 - 0.15), 1.2), ground + 0.1, yaw, TRIM, 0.12, 2.35, 0.12);
    add('porchRoof', at(front, 0, 0.75), ground + 2.45, yaw, site.roofHex, PORCH_W + 0.3, 0.14, 1.6);
  }

  if (!b.flat) {
    const along = b.w >= b.d;
    const ridge = Math.max(b.w, b.d);
    const span = Math.min(b.w, b.d);
    const height = roofHeight(span);
    // Une fenêtre dans chaque pignon.
    if (height >= 1.8) for (const f of along ? faces.slice(2) : faces.slice(0, 2)) window(f, 0, top + 0.2, 0.62);
    const [rx, rz] = along ? [ux, uz] : [-uz, ux];
    const onRidge = (s: number, across: number, fx: number, fz: number) => ({ x: b.x + rx * s + fx * across, z: b.z + rz * s + fz * across });
    // La cheminée, un peu derrière le faîte.
    const back = onRidge(ridge * 0.28, span * 0.18, -front.nx, -front.nz);
    add('chimney', back, top, -b.angle, BRICK, 0.55, height + 0.6, 0.55);
    add('cap', back, top + height + 0.6, -b.angle, CAP, 0.7, 0.12, 0.7);
    // Les lucarnes, sur le pan qui regarde la route.
    const facesRoad = Math.abs(front.nx * rx + front.nz * rz) < 0.5;
    if (facesRoad && ridge >= DORMER_FROM_M && span >= 6) {
      const count = Math.floor(ridge / DORMER_EVERY_M);
      for (let i = 0; i < count; i++) {
        const s = -ridge / 2 + (ridge / count) * (i + 0.5);
        add('dormer', onRidge(s, (DORMER_AT * span) / 2, front.nx, front.nz), top + height * (1 - DORMER_AT) - 0.15, yaw, site.wallHex);
      }
    }
  }

  const trim = lightness(site.wallHex) > 0.75 ? site.roofHex : TRIM;
  for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) {
    add('corner', { x: b.x + (u * b.w * ux) / 2 - (v * b.d * uz) / 2, z: b.z + (u * b.w * uz) / 2 + (v * b.d * ux) / 2 }, site.base, -b.angle, trim, 0.22, top - site.base - CORNER_UNDER_M, 0.22);
  }
  add('plinth', { x: b.x, z: b.z }, site.base, -b.angle, STONE, b.w + 0.12, floor + 0.45 - site.base, b.d + 0.12);
  return out;
}

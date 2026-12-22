import { drain, type Steps } from '../../shared/util/background';
import { mulberry32 } from '../core/noise';
import { groundJunctions } from './junctions';
import { forwardOf, ROAD_HALF, sideOf, type WorldLayout } from './world-layout';

/**
 * Où poser le décor de Noël : un bosquet de sapins à chaque carrefour, et tout le long des routes au sol des sapins, des
 * sucres d'orge, des bonshommes de neige, des cadeaux et des guirlandes au-dessus de la chaussée. Rien que des places,
 * sans dessin : `christmas.ts` les habille.
 */

export interface Spot {
  x: number;
  y: number;
  z: number;
  /** Tour sur soi, en rad. */
  yaw: number;
  scale: number;
}

/** Une guirlande tendue entre ses deux poteaux, de part et d'autre de la route. */
export interface Garland {
  a: Spot;
  b: Spot;
  /** Hauteur de la chaussée sous elle. */
  y: number;
}

export interface ChristmasLayout {
  trees: Spot[];
  canes: Spot[];
  snowmen: Spot[];
  gifts: Spot[];
  garlands: Garland[];
}

/** Écart entre deux décors d'un même genre le long d'une route, en m. */
const EVERY_M = { tree: 45, cane: 24, snowman: 170, gift: 110, garland: 120 };
/** Distance à l'axe de la route, en m : au plus près et au plus loin. */
const LATERAL_M = { tree: [8, 13], cane: [5, 5], snowman: [6, 8], gift: [5.8, 7.5] } as const;
/** Rayon au sol de chaque décor, en m. */
export const FOOTPRINT_M = { tree: 3.4, cane: 0.4, snowman: 1, gift: 0.8 };
/** Rien le long d'une route à cette distance de ses bouts : le carrefour a son propre décor. */
const END_CLEAR_M = 24;
/** Places essayées entre deux pauses : chacune cherche la route la plus proche (quelque 2 µs), la tranche reste sous 5 ms. */
const PLACES_PER_SLICE = 24;
export const POLE_LAT_M = ROAD_HALF + 1.4;
/** Sapins d'un carrefour et distances au nœud où les chercher, en m. */
const JUNCTION_TREES = 6;
const JUNCTION_AT_M = [19, 24, 30, 38];

/** Le décor de Noël d'un coup (tests, outils) : `christmasLayoutSteps` le rend par étapes. */
export function christmasLayout(layout: WorldLayout, clearings: readonly { x: number; z: number; r: number }[] = []): ChristmasLayout {
  return drain(christmasLayoutSteps(layout, clearings));
}

/** Les places du décor de Noël, par étapes : un carrefour, puis une route à la fois. */
export function* christmasLayoutSteps(layout: WorldLayout, clearings: readonly { x: number; z: number; r: number }[] = []): Steps<ChristmasLayout> {
  const out: ChristmasLayout = { trees: [], canes: [], snowmen: [], gifts: [], garlands: [] };
  const rand = mulberry32(2512);
  // La vraie distance à l'axe : `roadDistanceAt`, interpolée sur une grille de 48 m, laissait des sapins sur la chaussée.
  const offAxis = (x: number, z: number) => layout.nearestRoad(x, z).dist;

  /** La place en (x, z), si elle est libre : hors des routes, de l'eau et des bâtiments, et au niveau de la chaussée. */
  const free = (x: number, z: number, radius: number, roadY: number, taken: Spot[] = []): Spot | undefined => {
    if (offAxis(x, z) < ROAD_HALF + radius + 0.5) return;
    if (layout.underVelodrome(x, z) || layout.waterAt(x, z).sd < radius + 2) return;
    if (clearings.some((c) => (x - c.x) ** 2 + (z - c.z) ** 2 < (c.r + radius) ** 2)) return;
    if (taken.some((t) => (x - t.x) ** 2 + (z - t.z) ** 2 < (2 * radius) ** 2)) return;
    const y = layout.groundY(x, z);
    if (Math.abs(y - roadY) > 3.5) return; // ni au pied d'une paroi, ni au fond d'un ravin
    return { x, y, z, yaw: rand() * Math.PI * 2, scale: 0.75 + rand() * 0.45 };
  };

  const junctions = groundJunctions(layout).filter((j) => j.arms.length >= 2);
  for (const { node, arms } of junctions) {
    yield;
    const grove: Spot[] = [];
    const y = layout.y(node.altitude, node.x, node.z);
    for (const r of JUNCTION_AT_M) {
      for (let k = 0; k < 16 && grove.length < JUNCTION_TREES; k++) {
        const a = arms[0]!.heading + Math.PI + (k * Math.PI) / 8;
        const spot = free(node.x + Math.cos(a) * r, node.z + Math.sin(a) * r, FOOTPRINT_M.tree, y, grove);
        if (spot) grove.push(spot);
      }
    }
    // Le premier est le grand sapin du carrefour.
    if (grove[0]) grove[0].scale = 1.5;
    out.trees.push(...grove);
    for (const arm of arms) {
      if (arm.sky) continue;
      const at = layout.y(arm.edge.altitudeAt(arm.s), arm.at.x, arm.at.z);
      addGarland(arm.at, arm.heading, at);
    }
  }

  function addGarland(p: { x: number; z: number }, heading: number, y: number): void {
    const side = sideOf(heading);
    const [a, b] = [-1, 1].map((k) => ({ x: p.x + side.x * k * POLE_LAT_M, y, z: p.z + side.z * k * POLE_LAT_M, yaw: 0, scale: 1 }));
    // Deux routes presque côte à côte : un poteau ne se plante pas sur la chaussée de la voisine.
    if ([a!, b!].some((e) => offAxis(e.x, e.z) < ROAD_HALF + 0.5)) return;
    out.garlands.push({ a: a!, b: b!, y });
  }

  for (const e of layout.edges) {
    yield;
    if (e.def.surface === 'track') continue;
    // Une grande route compte des centaines de places à essayer : on rend la main toutes les quelques-unes.
    const along = function* (every: number, put: (s: number, i: number) => void): Steps {
      for (let s = END_CLEAR_M + every / 2, i = 0; s < e.lengthM - END_CLEAR_M; s += every, i++) {
        put(s, i);
        if (i % PLACES_PER_SLICE === PLACES_PER_SLICE - 1) yield;
      }
    };
    const beside = (kind: 'tree' | 'cane' | 'snowman' | 'gift', list: Spot[]) =>
      along(EVERY_M[kind], (s, i) => {
        const p = e.pointAt(s);
        const f = forwardOf(e.headingAt(s));
        const side = sideOf(e.headingAt(s));
        const [near, far] = LATERAL_M[kind];
        const lat = (i % 2 ? 1 : -1) * (near + rand() * (far - near));
        const jitter = (rand() - 0.5) * 8;
        const spot = free(p.x + side.x * lat + f.x * jitter, p.z + side.z * lat + f.z * jitter, FOOTPRINT_M[kind], layout.y(e.altitudeAt(s), p.x, p.z));
        if (spot) list.push(spot);
      });
    yield* beside('tree', out.trees);
    yield* beside('cane', out.canes);
    yield* beside('snowman', out.snowmen);
    yield* beside('gift', out.gifts);
    yield* along(EVERY_M.garland, (s) => {
      const p = e.pointAt(s);
      if (!layout.underVelodrome(p.x, p.z)) addGarland(p, e.headingAt(s), layout.y(e.altitudeAt(s), p.x, p.z));
    });
  }
  return out;
}

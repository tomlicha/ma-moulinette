/**
 * Les abords au ras des routes : quelques cailloux clairs sur le sable, une lisière d'herbe qui le borde, des feuilles
 * mortes sous les érables. Semés le long des tronçons (et non au hasard du morceau, qui raterait cette bande étroite) ;
 * `decor.ts` les dessine dans ses lots. Le même semis à chaque chargement.
 */
import * as THREE from 'three/webgpu';
import { drain, type Steps } from '../../shared/util/background';
import { mulberry32 } from '../core/noise';
import { PALETTE } from '../core/palette';
import { JUNCTION_REACH_M } from './junction-shape';
import { CHUNK_M, chunkKey } from './terrain';
import { ROAD_HALF, sideOf, type RoadHit, type WaterHit, type WorldLayout } from './world-layout';

/** Instances d'un morceau : matrices (16 flottants) et couleurs (3) à la suite. */
export interface Batch {
  matrices: number[];
  colors: number[];
}

type Edge = WorldLayout['edges'][number];

/** Un bout de route, de `from` à `to` mètres. */
export interface Span {
  edge: Edge;
  /** Rang de la route dans `layout.edges`, comme `RoadHit.edge`. */
  index: number;
  from: number;
  to: number;
  /** La part de la route dont les abords se sèment : hors des vrais carrefours et des demi-tours. */
  open: [number, number];
}

/** Longueur d'un tronçon rangé par morceau, en m. */
const SPAN_M = 32;
/** Pas du semis le long de la route à la densité 1, en m. */
const STEP_M = 0.55;
/** Écart de hauteur à la route au-delà duquel on ne plante plus de touffe, en m. */
const MAX_RISE_M = 1.2;
/** Dénivelé d'une maille au-delà duquel elle est une paroi : rien n'y pousse, en m. */
const WALL_RISE_M = 2.5;
/** Maille du relief dessiné près des routes (`NEAR_CELL_M` de `terrain.ts`), en m. */
const CELL_M = 4;
/** Pas des segments de route qui servent à mesurer un écart, et côté des cases qui les rangent, en m. */
const PIECE_M = 2;
const BUCKET_M = 8;

/**
 * La hauteur du relief tel qu'il est dessiné près des routes : le sol calculé aux sommets d'une maille de 4 m, et à plat
 * entre eux (mêmes triangles que `terrain.ts`). Au pied d'une paroi, il s'écarte du sol calculé de plusieurs mètres. Les
 * sommets déjà calculés sont gardés. `undefined` : maille en paroi.
 */
function drawnGround(layout: WorldLayout) {
  const heights = new Map<string, number>();
  const hit: RoadHit = { dist: Infinity, alt: 0, edge: -1, s: 0 };
  const corner = (a: number, b: number) => {
    const key = `${a},${b}`;
    let y = heights.get(key);
    if (y === undefined) heights.set(key, (y = layout.groundY(a * CELL_M, b * CELL_M, hit)));
    return y;
  };
  return (x: number, z: number): number | undefined => {
    const a = Math.floor(x / CELL_M);
    const b = Math.floor(z / CELL_M);
    const u = x / CELL_M - a;
    const v = z / CELL_M - b;
    const h00 = corner(a, b);
    const h10 = corner(a + 1, b);
    const h01 = corner(a, b + 1);
    const h11 = corner(a + 1, b + 1);
    if (Math.max(h00, h10, h01, h11) - Math.min(h00, h10, h01, h11) > WALL_RISE_M) return undefined;
    return u + v <= 1 ? h00 + (h10 - h00) * u + (h01 - h00) * v : h11 + (h01 - h11) * (1 - u) + (h10 - h11) * (1 - v);
  };
}

/** Teintes des cailloux : claires, celles du sable et du calcaire. */
const STONES = [0xc4c3bd, 0xd2cab4, 0xbfb49a];

/**
 * Toutes les routes au sol, par tronçons rangés par morceau de côté `chunkM`. Les abords d'un vrai carrefour et d'un
 * demi-tour ne se sèment pas (`open`) : leur revêtement est plus large que la route.
 */
export function roadSpans(layout: WorldLayout, chunkM: number): Map<number, Span[]> {
  const ground = new Set(layout.edges);
  const crossing = (node: Edge['from']) => node.turnaround || layout.network.incident(node.id).filter((e) => ground.has(e as Edge)).length > 2;
  const spans = new Map<number, Span[]>();
  layout.edges.forEach((edge, index) => {
    const reach = Math.min(JUNCTION_REACH_M, edge.lengthM / 2);
    const open: [number, number] = [crossing(edge.from) ? reach : 0, edge.lengthM - (crossing(edge.to) ? reach : 0)];
    for (let from = 0; from < edge.lengthM; from += SPAN_M) {
      const span: Span = { edge, index, from, to: Math.min(edge.lengthM, from + SPAN_M), open };
      const keys = new Set<number>();
      for (const at of [span.from, (span.from + span.to) / 2, span.to]) {
        const p = edge.pointAt(at);
        keys.add(chunkKey(Math.floor(p.x / chunkM), Math.floor(p.z / chunkM)));
      }
      for (const key of keys) {
        const list = spans.get(key);
        if (list) list.push(span);
        else spans.set(key, [span]);
      }
    }
  });
  return spans;
}

/**
 * Y a-t-il une route à moins de `reach` m (au plus `BUCKET_M`) du point ? Sur les tronçons du morceau (i, j) et de ses
 * voisins, rangés par case. `layout.nearestRoad`, appelé pour chaque touffe, coûtait la moitié du semis.
 */
function roadsAround(spans: Map<number, Span[]>, i: number, j: number) {
  const pieces = new Set<Span>();
  for (let a = i - 1; a <= i + 1; a++) for (let b = j - 1; b <= j + 1; b++) for (const span of spans.get(chunkKey(a, b)) ?? []) pieces.add(span);
  const buckets = new Map<string, number[][]>();
  const file = (x: number, z: number, piece: number[]) => {
    const key = `${Math.floor(x / BUCKET_M)},${Math.floor(z / BUCKET_M)}`;
    const list = buckets.get(key);
    if (list) list.push(piece);
    else buckets.set(key, [piece]);
  };
  for (const { edge, from, to } of pieces) {
    let p = edge.pointAt(from);
    for (let s = from; s < to; s += PIECE_M) {
      const q = edge.pointAt(Math.min(to, s + PIECE_M));
      const piece = [p.x, p.z, q.x, q.z];
      file(p.x, p.z, piece);
      file(q.x, q.z, piece);
      p = q;
    }
  }
  return (x: number, z: number, reach: number): boolean => {
    const cx = Math.floor(x / BUCKET_M);
    const cz = Math.floor(z / BUCKET_M);
    for (let a = cx - 1; a <= cx + 1; a++) {
      for (let b = cz - 1; b <= cz + 1; b++) {
        for (const [ax, az, bx, bz] of buckets.get(`${a},${b}`) ?? []) {
          const dx = bx! - ax!;
          const dz = bz! - az!;
          const t = Math.max(0, Math.min(1, ((x - ax!) * dx + (z - az!) * dz) / (dx * dx + dz * dz || 1)));
          if (Math.hypot(x - ax! - t * dx, z - az! - t * dz) < reach) return true;
        }
      }
    }
    return false;
  };
}

export interface VergeOptions {
  /** 1 sur ordinateur ; 0,5 : un pas deux fois plus long. */
  density: number;
  /** Vrai là où rien ne se pose (bâtiments, places, virages numérotés). */
  blocked: (x: number, z: number) => boolean;
}

/** Les abords semés d'un morceau. */
export interface Verges {
  pebble: Batch;
  tuft: Batch;
}

/** Points de route semés par étape : une étape reste sous la milliseconde sur un ordinateur. */
const POINTS_PER_STEP = 6;

/** Sème d'un coup les abords des routes du morceau (i, j) (tests). */
export function strewVerges(layout: WorldLayout, spans: Map<number, Span[]>, i: number, j: number, options: VergeOptions): Verges {
  return drain(strewVergesSteps(layout, spans, i, j, options));
}

/** Le même semis par petites étapes : d'un bloc, un morceau traversé de routes tenait l'image 30 ms sur un ordinateur. */
export function* strewVergesSteps(layout: WorldLayout, spans: Map<number, Span[]>, i: number, j: number, { density, blocked }: VergeOptions, chunkM = CHUNK_M): Steps<Verges> {
  const pebble: Batch = { matrices: [], colors: [] };
  const tuft: Batch = { matrices: [], colors: [] };
  const list = spans.get(chunkKey(i, j));
  if (!list) return { pebble, tuft };
  const roadWithin = roadsAround(spans, i, j);
  yield;
  let points = 0;

  const rand = mulberry32(Math.imul(i + 5413, 40503) ^ Math.imul(j + 9973, 62089));
  const x0 = i * chunkM;
  const z0 = j * chunkM;
  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  const water: WaterHit = { sd: Infinity, level: 0, beach: 0 };
  const heightAt = drawnGround(layout);
  const add = (batch: Batch) => {
    dummy.updateMatrix();
    batch.matrices.push(...dummy.matrix.elements);
    batch.colors.push(color.r, color.g, color.b);
  };

  for (const { edge, index, from, to, open } of list) {
    if (edge.def.surface === 'track') continue;
    for (let s = Math.max(from, open[0]); s < Math.min(to, open[1]); s += STEP_M / density) {
      const c = edge.pointAt(s);
      if (c.x < x0 || c.x >= x0 + chunkM || c.z < z0 || c.z >= z0 + chunkM) continue;
      if (++points % POINTS_PER_STEP === 0) yield;
      if (layout.network.characterAt(edge.id, s) !== undefined || layout.underVelodrome(c.x, c.z)) continue;
      const near: RoadHit = { dist: 0, alt: 0, edge: index, s };
      if (layout.hasCity && layout.urbanAt(near) > 0) continue;
      const fall = layout.autumnAt(near);
      const side = sideOf(edge.headingAt(s));
      /** Un point à `lat` m de l'axe, à peine dispersé. */
      const beside = (lat: number, spread: number) => ({ x: c.x + side.x * lat + (rand() - 0.5) * spread, z: c.z + side.z * lat + (rand() - 0.5) * spread });
      const onRoad = () => layout.y(edge.altitudeAt(s), c.x, c.z);

      // Feuilles mortes, sur le sable et au bord de la chaussée.
      for (let k = Math.floor(fall * 3.5 * rand()); k > 0; k--) {
        const lat = (rand() < 0.5 ? -1 : 1) * (4.9 - rand() * rand() * 1.6);
        const p = beside(lat, 0.7);
        dummy.position.set(p.x, onRoad() + 0.052, p.z);
        dummy.rotation.set((rand() - 0.5) * 0.3, rand() * 6.3, (rand() - 0.5) * 0.3);
        dummy.scale.set(0.07 + rand() * 0.05, 0.008, 0.045 + rand() * 0.03);
        color.copy(PALETTE.maple[Math.floor(rand() * PALETTE.maple.length)]!).offsetHSL(0, -0.05, (rand() - 0.6) * 0.15);
        add(pebble);
      }

      for (const way of [-1, 1]) {
        if (rand() < 0.16) {
          const p = beside(way * (ROAD_HALF + 0.35 + rand() * 0.7), 0.3);
          const r = 0.025 + rand() * rand() * 0.045;
          // Près d'une autre route (carrefour, lacet), ce bas-côté est sa chaussée.
          if (!roadWithin(p.x, p.z, ROAD_HALF + 0.3) && !blocked(p.x, p.z)) {
            dummy.position.set(p.x, onRoad() + 0.03, p.z);
            dummy.rotation.set(rand() * 3, rand() * 6.3, rand() * 3);
            dummy.scale.set(r * (1 + rand() * 0.5), Math.max(0.012, r * 0.6), r);
            color.set(STONES[Math.floor(rand() * STONES.length)]!);
            add(pebble);
          }
        }
        // La lisière : deux touffes au ras du sable, et parfois une plus loin dans le pré.
        for (let k = 0; k < 3; k++) {
          const lat = way * (k < 2 ? 4.35 + rand() * 0.9 : 5.4 + rand() * rand() * 6);
          if (k === 2 && rand() < 0.45) continue;
          const p = beside(lat, 0.6);
          const size = 0.12 + rand() * rand() * (k < 2 ? 0.3 : 0.45);
          const y = heightAt(p.x, p.z);
          if (y === undefined || Math.abs(y - onRoad()) > MAX_RISE_M) continue;
          if (roadWithin(p.x, p.z, ROAD_HALF + 0.6) || blocked(p.x, p.z) || layout.waterAt(p.x, p.z, water).sd < 2) continue;
          dummy.position.set(p.x, y - 0.02, p.z);
          dummy.rotation.set(0, rand() * 6.3, 0);
          dummy.scale.set(size * 1.9, size, size * 1.9);
          color.copy(PALETTE.grassDark).lerp(PALETTE.grassDry, rand() * rand()).offsetHSL(0, 0, (rand() - 0.5) * 0.1);
          add(tuft);
        }
      }
    }
  }
  return { pebble, tuft };
}

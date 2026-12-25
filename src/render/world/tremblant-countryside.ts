import { TREMBLANT_MAILBOXES } from '../../domain/course/courses/tremblant-roadside-data';
import type { Edge } from '../../domain/course/network';
import type { Steps } from '../../shared/util/background';
import { hash } from './building-parts';
import { placedBuildings } from './real-buildings';
import { EDGE } from './tremblant-roadside';
import { frontM, nearestOn, sideToward } from './tremblant-frontage';
import type { TremblantGround } from './tremblant-spots';
import { ROAD_HALF, sideOf, type WorldLayout } from './world-layout';

/**
 * Le bord des routes de campagne de Mont-Tremblant, sans rien dessiner : les boîtes aux lettres rurales (les entrées
 * relevées, et une devant les maisons en retrait), des cordes de bois près d'elles, et des canots là où un lac longe la
 * route (au village aussi). Rien sur la voie rapide ni ses bretelles ; les maisons des villages n'ont ni boîte ni bois.
 */

const BOX_LAT_M = ROAD_HALF + 2.4;
/** Une maison de ce recul (axe → mur) a sa boîte au bord de la route, en m. */
const HOUSE_MIN_M = 8;
const HOUSE_MAX_M = 90;
/** Deux boîtes de maisons au moins à cette distance. */
const BOX_APART_M = 25;
/** Part des maisons qui ont du bois au bord du chemin, et sa distance à l'axe, en m. */
const WOOD_SHARE = 0.55;
const WOOD_LAT_M = 7.4;
const CANOE_LAT_M = 7.6;
/** Un lac à moins de `LAKE_NEAR_M` d'un point à `LAKE_PROBE_M` de l'axe longe la route. */
const LAKE_PROBE_M = 35;
const LAKE_NEAR_M = 30;
const CANOES_APART_M = 250;
const PAINTS = [0x2b2f36, 0x2f6b4a, 0xc8202c, 0xf2f2ee, 0x2f6fd0];

/** Ni les bouts d'une route (un carrefour), en m. */
const END_CLEAR_M = 30;
const STEPS_PER_SLICE = 40;

export function* tremblantCountryside(ground: TremblantGround, layout: WorldLayout): Steps {
  const roads = [...layout.network.edges.values()].filter((e) => e.id.startsWith('tremblant') && e.id !== 'tremblant-liaison');
  if (!roads.length) return;
  const is = (e: Edge, s: number, ...kinds: string[]) => kinds.includes(layout.network.characterAt(e.id, s) ?? '');
  const open = (e: Edge, s: number) => s >= END_CLEAR_M && s <= e.lengthM - END_CLEAR_M && !is(e, s, 'highway', 'ramp', 'town');
  const paint = (x: number, z: number) => PAINTS[Math.floor(hash(x, z) * PAINTS.length)]!;

  // Les entrées relevées d'abord, à leur vraie place.
  for (const m of TREMBLANT_MAILBOXES) {
    const e = layout.network.edges.get(EDGE[m.road]!)!;
    const s = Math.min(Math.max(m.s, 5), e.lengthM - 5);
    ground.put('ruralbox', e, s, m.side, BOX_LAT_M, paint(s, m.side));
  }
  yield;

  const houses = placedBuildings();
  for (const [i, b] of houses.entries()) {
    if (i % STEPS_PER_SLICE === 0) yield;
    let near: { e: Edge; s: number; d: number } | undefined;
    for (const e of roads) {
      // D'abord à grands pas : la route fait des kilomètres.
      for (let s = 0; s <= e.lengthM; s += 40) {
        const p = e.pointAt(s);
        const d = Math.hypot(p.x - b.x, p.z - b.z);
        if (!near || d < near.d) near = { e, s, d };
      }
    }
    if (!near || near.d > HOUSE_MAX_M + 40) continue;
    const { e } = near;
    const from = Math.max(0, near.s - 60);
    const to = Math.min(e.lengthM, near.s + 60);
    const s = nearestOn(e, b.x, b.z, from, to).s;
    if (!open(e, s)) continue;
    const front = frontM(b, e, from, to);
    if (front < HOUSE_MIN_M || front > HOUSE_MAX_M) continue;
    const side = sideToward(e, s, b.x, b.z);
    const p = e.pointAt(s);
    if (ground.spots.some((o) => o.part === 'ruralbox' && Math.hypot(o.x - p.x, o.z - p.z) < BOX_APART_M)) continue;
    ground.put('ruralbox', e, s - 4, side, BOX_LAT_M, paint(b.x, b.z));
    if (hash(b.z, b.x) < WOOD_SHARE) ground.put('woodpile', e, s + 3, side, WOOD_LAT_M);
  }

  for (const e of roads) {
    for (let s = END_CLEAR_M, k = 0; s <= e.lengthM - END_CLEAR_M; s += 20, k++) {
      if (k % STEPS_PER_SLICE === 0) yield;
      if (is(e, s, 'highway', 'ramp')) continue;
      const p = e.pointAt(s);
      if (ground.spots.some((o) => o.part === 'canoes' && Math.hypot(o.x - p.x, o.z - p.z) < CANOES_APART_M)) continue;
      const across = sideOf(e.headingAt(s));
      for (const side of [1, -1] as const) {
        if (layout.waterAt(p.x + across.x * side * LAKE_PROBE_M, p.z + across.z * side * LAKE_PROBE_M).sd > LAKE_NEAR_M) continue;
        if (ground.put('canoes', e, s, side, CANOE_LAT_M)) break;
      }
    }
  }
}

import type { Steps } from '../../shared/util/background';
import { placedBuildings } from './real-buildings';
import { frontM, nearestOn, sideToward, type TremblantGround } from './tremblant-spots';
import type { WorldLayout } from './world-layout';

/**
 * La rue des villages de Mont-Tremblant (tronçons « town ») : des terrasses, des supports à vélos ou à skis et des bacs à
 * fleurs, sans rien dessiner. Les objets sont inventés ; les terrasses se tiennent devant les bâtiments proches de la rue.
 */

/** Un bac tous les tant, au bord du trottoir, et la marge au bout d'une route (un carrefour), en m. */
const TUB_EVERY_M = 14;
const TUB_LAT_M = 4.15;
const END_CLEAR_M = 20;
/** Les supports : derrière le parapet ; plus serrés à la station. */
const RACK_LAT_M = 6.5;
const RACK_EVERY_M = 90;
const STATION_RACK_EVERY_M = 45;
/** Une terrasse au plus près de la rue, et la façade qui peut en avoir une, en m depuis l'axe. */
const TERRACE_MIN_LAT_M = 6.2;
const NEAR_FRONT_M = 14;
/** La station n'a pas de façade sur sa rue : ses terrasses y sont posées au départ. */
const STATION = { edge: 'tremblant-station', from: 40, to: 320, every: 45, lat: 7.2 };

/** `snow(x, z)` : la part d'hiver. */
export function* tremblantVillage(ground: TremblantGround, layout: WorldLayout, snow: (x: number, z: number) => number): Steps {
  const towns = layout.network.landmarks.flatMap((l) => (l.kind === 'stretch' && l.character === 'town' && l.edge.startsWith('tremblant') ? [{ e: layout.network.edges.get(l.edge)!, from: l.from, to: l.to }] : []));
  const wintry = (e: (typeof towns)[number]['e'], s: number) => snow(e.pointAt(s).x, e.pointAt(s).z) > 0.5;

  // Les terrasses d'abord : elles gardent leur façade. L'hiver, elles sont rentrées.
  for (const town of towns) {
    yield;
    for (const b of placedBuildings()) {
      const near = nearestOn(town.e, b.x, b.z, town.from, town.to);
      if (near.d > 40 || wintry(town.e, near.s)) continue;
      const front = frontM(b, town.e, Math.max(town.from, near.s - 30), Math.min(town.to, near.s + 30));
      if (front > NEAR_FRONT_M) continue;
      const side = sideToward(town.e, near.s, b.x, b.z);
      for (const along of b.w >= 20 ? [-4, 4] : [0]) ground.put('terrace', town.e, near.s + along, side, Math.max(TERRACE_MIN_LAT_M, front - 0.9));
    }
  }
  const station = layout.network.edges.get(STATION.edge);
  for (let s = STATION.from, k = 0; station && s <= STATION.to; s += STATION.every, k++) {
    if (!wintry(station, s)) ground.put('terrace', station, s, k % 2 ? 1 : -1, STATION.lat);
  }

  for (const town of towns) {
    yield;
    const every = town.e.id === STATION.edge ? STATION_RACK_EVERY_M : RACK_EVERY_M;
    for (let s = town.from + every / 2, k = 0; s <= town.to; s += every, k++) ground.put(wintry(town.e, s) ? 'skirack' : 'bikerack', town.e, s, k % 2 ? -1 : 1, RACK_LAT_M);
    yield;
    const first = Math.max(town.from, END_CLEAR_M);
    const last = Math.min(town.to, town.e.lengthM - END_CLEAR_M);
    for (const side of [1, -1] as const) {
      // Les deux trottoirs ne se répondent pas.
      for (let s = first + (side === 1 ? 0 : TUB_EVERY_M / 2), k = 0; s <= last; s += TUB_EVERY_M, k++) {
        if (k % 20 === 19) yield;
        ground.put(wintry(town.e, s) ? 'firpot' : 'bush', town.e, s, side, TUB_LAT_M);
      }
    }
  }
}

import type { CityBuilding, Shop, ShopKind } from '../../domain/course/courses/montreal-city';
import { facade, streetFace, type Face, type Site } from './city-layout';

/**
 * Où sont les devantures des commerces de Montréal, sans rien dessiner : chaque commerce relevé sur la façade sur rue
 * de l'immeuble le plus proche, et des dépanneurs inventés au coin des rues là où le relevé n'en donne aucun.
 */

/** Largeur d'une devanture, en m. */
export const STOREFRONT_M = 4.6;
/** Une façade plus loin que cela de la route ne montre pas de commerce, en m. */
const ROAD_MAX_M = 30;
/** Un commerce se rattache à une façade à moins de cela, en m. */
const SNAP_M = 30;
/** Au coin d'une rue : la façade à moins de cela du débouché, et aucun autre dépanneur à moins de ceci, en m. */
const CORNER_M = 22;
const EVERY_M = 600;

/** Une devanture : sur la face `face` de `building`, de `from` à `to` le long d'elle ; (x, z) son milieu, sur le mur. */
export interface Storefront {
  kind: ShopKind;
  building: CityBuilding;
  face: Face;
  from: number;
  to: number;
  x: number;
  z: number;
  /** Rotation autour de y : `+z` de la devanture vers la rue. */
  yaw: number;
}

/** La place sur la façade sur rue de `b` la plus proche de (x, z), et à quelle distance. */
function frontSpot(b: CityBuilding, distToRoad: Site['distToRoad'], x: number, z: number) {
  const face = streetFace(b, distToRoad);
  const f = facade(b, face);
  const room = (f.length - STOREFRONT_M) / 2;
  const mid = f.at(0, f.depth / 2);
  if (room < 0 || distToRoad(mid.x, mid.z) > ROAD_MAX_M) return undefined;
  const end = f.at(1, f.depth / 2);
  const along = Math.min(room, Math.max(-room, (x - mid.x) * (end.x - mid.x) + (z - mid.z) * (end.z - mid.z)));
  const at = f.at(along, f.depth / 2);
  return { b, face, along, x: at.x, z: at.z, yaw: f.yaw, d: Math.hypot(at.x - x, at.z - z) };
}

/** `corners` : les débouchés des rues (un point sur la route) ; les dépanneurs inventés se tiennent à côté. */
export function storefronts(buildings: readonly CityBuilding[], distToRoad: Site['distToRoad'], shops: readonly Shop[], corners: readonly { x: number; z: number }[]): Storefront[] {
  const out: Storefront[] = [];
  const nearest = (x: number, z: number, within: number) => {
    let best: ReturnType<typeof frontSpot>;
    for (const b of buildings) {
      if (Math.hypot(b.x - x, b.z - z) > within + Math.hypot(b.w, b.d) / 2 + 3) continue;
      const spot = frontSpot(b, distToRoad, x, z);
      if (spot && spot.d <= within && (!best || spot.d < best.d)) best = spot;
    }
    return best;
  };
  const add = (kind: ShopKind, spot: NonNullable<ReturnType<typeof frontSpot>>) => {
    if (out.some((o) => o.building === spot.b && Math.hypot(o.x - spot.x, o.z - spot.z) < STOREFRONT_M + 0.4)) return;
    out.push({ kind, building: spot.b, face: spot.face, from: spot.along - STOREFRONT_M / 2, to: spot.along + STOREFRONT_M / 2, x: spot.x, z: spot.z, yaw: spot.yaw });
  };
  for (const s of shops) {
    const spot = nearest(s.x, s.z, SNAP_M);
    if (spot) add(s.kind, spot);
  }
  for (const c of corners) {
    if (out.some((o) => o.kind === 'depanneur' && Math.hypot(o.x - c.x, o.z - c.z) < EVERY_M)) continue;
    const spot = nearest(c.x, c.z, CORNER_M);
    if (spot) add('depanneur', spot);
  }
  return out;
}

import type { CityBuilding, Shop } from '../../domain/course/courses/montreal-city';
import type { Steps } from '../../shared/util/background';
import { facade, kindOf, MURALS, streetFace, type Dressing, type Face, type Site } from './city-layout';
import { storefronts, type Storefront } from './storefronts';

/**
 * Ce que la ville accroche à ses immeubles, sans rien dessiner : les devantures (`storefronts.ts`) et les murales, sur
 * des pignons dégagés que l'on voit du circuit.
 */

/** Une murale à cette distance au moins d'une autre, en m. */
export const MURAL_EVERY_M = 250;
/** Ni trop loin de la route, ni un mur trop bas, en m. */
const ROAD_MAX_M = 30;
const WALL_MIN_M = 7;
/** Le dessin, étiré au mur, reste lisible entre ces rapports largeur sur hauteur. */
const RATIO_MIN = 0.6;
const RATIO_MAX = 2;
/** Devant le mur, rien à moins de cela, en m. */
const OPEN_M = 6;
/** Un pignon à cette distance d'un débouché se voit de loin, en m. */
const MOUTH_M = 22;
/** Immeubles examinés entre deux pauses. */
const PER_SLICE = 30;

function inside(b: CityBuilding, x: number, z: number): boolean {
  const c = Math.cos(b.angle);
  const s = Math.sin(b.angle);
  const u = (x - b.x) * c + (z - b.z) * s;
  const v = -(x - b.x) * s + (z - b.z) * c;
  return Math.abs(u) <= b.w / 2 && Math.abs(v) <= b.d / 2;
}

interface Wall {
  b: CityBuilding;
  face: Face;
  x: number;
  z: number;
  /** Plus petit : mieux placé. */
  rank: number;
}

/** Les pignons qui peuvent porter une murale. */
function* walls(buildings: readonly CityBuilding[], distToRoad: Site['distToRoad'], corners: readonly { x: number; z: number }[]): Steps<Wall[]> {
  const out: Wall[] = [];
  for (const [k, b] of buildings.entries()) {
    if (k % PER_SLICE === 0) yield;
    if (b.wallM < WALL_MIN_M || kindOf(b) === 'house') continue;
    const street = streetFace(b, distToRoad);
    const near = buildings.filter((o) => o !== b && Math.hypot(o.x - b.x, o.z - b.z) < Math.hypot(b.w, b.d) / 2 + Math.hypot(o.w, o.d) / 2 + OPEN_M);
    for (const face of [((street + 1) % 4) as Face, ((street + 3) % 4) as Face]) {
      const f = facade(b, face);
      const ratio = (f.length - 0.8) / (b.wallM - 1.5);
      const mid = f.at(0, f.depth / 2);
      const road = distToRoad(mid.x, mid.z);
      if (ratio < RATIO_MIN || ratio > RATIO_MAX || road > ROAD_MAX_M) continue;
      const open = [-0.4, 0, 0.4].every((u) => [1, OPEN_M].every((d) => {
        const p = f.at(u * f.length, f.depth / 2 + d);
        return !near.some((o) => inside(o, p.x, p.z));
      }));
      if (!open) continue;
      const ahead = f.at(0, f.depth / 2 + OPEN_M);
      const mouth = corners.some((c) => Math.hypot(c.x - ahead.x, c.z - ahead.z) <= MOUTH_M);
      out.push({ b, face, x: mid.x, z: mid.z, rank: (mouth ? 0 : 100) + road });
    }
  }
  return out.sort((a, b) => a.rank - b.rank);
}

export function* dressCity(
  buildings: readonly CityBuilding[],
  distToRoad: Site['distToRoad'],
  shops: readonly Shop[],
  corners: readonly { x: number; z: number }[],
): Steps<{ storefronts: Storefront[]; dressing: Map<CityBuilding, Dressing> }> {
  const fronts = storefronts(buildings, distToRoad, shops, corners);
  const dressing = new Map<CityBuilding, Dressing>();
  for (const { building, kind, face, from, to } of fronts) {
    const d = dressing.get(building) ?? {};
    dressing.set(building, { ...d, shops: [...(d.shops ?? []), { kind, face, from, to }] });
  }
  const painted: Wall[] = [];
  for (const w of yield* walls(buildings, distToRoad, corners)) {
    if (dressing.get(w.b)?.mural || painted.some((p) => Math.hypot(p.x - w.x, p.z - w.z) < MURAL_EVERY_M)) continue;
    if (dressing.get(w.b)?.shops?.some((s) => s.face === w.face)) continue;
    dressing.set(w.b, { ...dressing.get(w.b), mural: { face: w.face, design: painted.length % MURALS } });
    painted.push(w);
  }
  return { storefronts: fronts, dressing };
}

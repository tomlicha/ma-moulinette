import type { Edge } from '../../domain/course/network';
import type { PlacedBuilding } from './real-buildings';
import { sideOf, type WorldLayout } from './world-layout';

/** Un bâtiment de Mont-Tremblant face à une route : sa distance, son côté, et la rue de village sur laquelle il donne. */

/** L'abscisse de `e` la plus proche de (x, z) entre `from` et `to`, et à quelle distance. */
export function nearestOn(e: Edge, x: number, z: number, from: number, to: number): { s: number; d: number } {
  let best = { s: from, d: Infinity };
  for (let s = from; s <= to; s += 4) {
    const p = e.pointAt(s);
    const d = Math.hypot(p.x - x, p.z - z);
    if (d < best.d) best = { s, d };
  }
  return best;
}

/** De quel côté de la route se trouve (x, z) en `s` : le `side` de `TremblantGround.put`. */
export function sideToward(e: Edge, s: number, x: number, z: number): 1 | -1 {
  const p = e.pointAt(s);
  const across = sideOf(e.headingAt(s));
  return (x - p.x) * across.x + (z - p.z) * across.z >= 0 ? 1 : -1;
}

/** La distance de l'axe de `e` (entre `from` et `to`) au mur le plus proche de `b`, en m. */
export function frontM(b: PlacedBuilding, e: Edge, from: number, to: number): number {
  const c = Math.cos(b.angle);
  const s = Math.sin(b.angle);
  let best = Infinity;
  for (const u of [-0.5, -0.25, 0, 0.25, 0.5])
    for (const v of [-0.5, -0.25, 0, 0.25, 0.5]) {
      if (Math.abs(u) !== 0.5 && Math.abs(v) !== 0.5) continue; // le tour seulement
      const x = b.x + c * u * b.w - s * v * b.d;
      const z = b.z + s * u * b.w + c * v * b.d;
      best = Math.min(best, nearestOn(e, x, z, from, to).d);
    }
  return best;
}

/** Une façade à moins de ça d'une rue de village donne sur elle, en m. */
export const FRONTAGE_M = 22;

/** Les tronçons de village de Mont-Tremblant. */
export const townStretches = (layout: WorldLayout) =>
  layout.network.landmarks.flatMap((l) => (l.kind === 'stretch' && l.character === 'town' && l.edge.startsWith('tremblant') ? [{ e: layout.network.edges.get(l.edge)!, from: l.from, to: l.to }] : []));

/** La rue de village sur laquelle donne `b` : l'abscisse en face de lui, et la distance de l'axe à son mur. */
export function townFrontage(layout: WorldLayout, b: PlacedBuilding): { e: Edge; s: number; from: number; to: number; front: number } | undefined {
  let best: { e: Edge; s: number; from: number; to: number; front: number } | undefined;
  for (const town of townStretches(layout)) {
    const near = nearestOn(town.e, b.x, b.z, town.from, town.to - 1);
    if (near.d > FRONTAGE_M + Math.hypot(b.w, b.d) / 2) continue;
    const front = frontM(b, town.e, Math.max(town.from, near.s - 40), Math.min(town.to, near.s + 40));
    if (front <= FRONTAGE_M && (!best || front < best.front)) best = { ...town, s: near.s, front };
  }
  return best;
}

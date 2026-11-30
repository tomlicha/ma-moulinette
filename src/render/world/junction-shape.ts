import type { Edge, NodeDef, RoadNetwork } from '../../domain/course/network';

/**
 * La forme d'un carrefour : à la place d'un disque, un revêtement qui épouse les routes qui s'y rejoignent, avec un angle
 * rond entre deux voisines. La même forme, un peu plus large, donne le bas-côté ; ses angles portent les lignes de bord.
 */

/** Distance du nœud où le carrefour se raccorde aux routes, en m : sous les 20 m plats de toute extrémité. */
export const JUNCTION_REACH_M = 16;
/** Points d'un angle rond, et longueur arrondie de chaque côté de l'extérieur d'un coude, en m. */
const CURVE_STEPS = 12;
const OUTER_ROUND_M = 6;

export interface Pt {
  x: number;
  z: number;
}

/** Une route qui part du nœud : où elle se raccorde au carrefour, son cap en s'éloignant, et si c'est une route du ciel. */
export interface Arm {
  edge: Edge;
  /** Abscisse du raccord sur la route, dans son sens de définition, en m. */
  s: number;
  at: Pt;
  heading: number;
  sky: boolean;
}

/** Les routes du nœud (ascenseurs exclus), rangées par cap croissant autour de lui. */
export function junctionArms(network: RoadNetwork, node: NodeDef): Arm[] {
  const arms: Arm[] = [];
  for (const edge of network.incident(node.id)) {
    if (edge.isLift) continue;
    const forward = edge.from.id === node.id;
    const reach = Math.min(JUNCTION_REACH_M, edge.lengthM / 2);
    const s = forward ? reach : edge.lengthM - reach;
    const heading = edge.smoothHeadingAt(s) + (forward ? 0 : Math.PI);
    arms.push({ edge, s, at: edge.pointAt(s), heading, sky: edge.def.surface === 'sky' });
  }
  const bearing = (a: Arm) => Math.atan2(a.at.z - node.z, a.at.x - node.x);
  return arms.sort((a, b) => bearing(a) - bearing(b));
}

/** Les deux coins du raccord d'une route, à `half` de son axe : `before` du côté de la voisine précédente. */
function corners(arm: Arm, half: number): { before: Pt; after: Pt } {
  const nx = -Math.sin(arm.heading) * half;
  const nz = Math.cos(arm.heading) * half;
  return { before: { x: arm.at.x - nx, z: arm.at.z - nz }, after: { x: arm.at.x + nx, z: arm.at.z + nz } };
}

/**
 * L'angle rond entre la route `a` et sa voisine `b`, du bord de l'une au bord de l'autre : une courbe tangente aux deux
 * bords, qui vise leur croisement. Des bords parallèles, ou qui se croisent trop loin, donnent une ligne droite.
 */
export function junctionCurve(a: Arm, b: Arm, halfA: number, halfB: number): Pt[] {
  const p = corners(a, halfA).after;
  const q = corners(b, halfB).before;
  // Du raccord vers le nœud.
  const u = { x: -Math.cos(a.heading), z: -Math.sin(a.heading) };
  const v = { x: -Math.cos(b.heading), z: -Math.sin(b.heading) };
  const det = u.x * v.z - u.z * v.x;
  let control = { x: (p.x + q.x) / 2, z: (p.z + q.z) / 2 };
  if (Math.abs(det) > 0.05) {
    const t = ((q.x - p.x) * v.z - (q.z - p.z) * v.x) / det;
    const w = ((q.x - p.x) * u.z - (q.z - p.z) * u.x) / det;
    const limit = 2 * JUNCTION_REACH_M;
    if (t > 0 && t < limit && w > 0 && w < limit) control = { x: p.x + u.x * t, z: p.z + u.z * t };
  }
  // À l'extérieur d'un coude (plus d'un demi-tour d'une route à l'autre), les bords vont tout droit jusqu'à l'angle, qui
  // seul s'arrondit : une courbe d'un raccord à l'autre couperait à travers le carrefour.
  const turn = (b.heading - a.heading + 4 * Math.PI) % (2 * Math.PI);
  const outside = turn > Math.PI;
  const near = (end: Pt): Pt => {
    const d = Math.hypot(end.x - control.x, end.z - control.z);
    const k = outside && d > OUTER_ROUND_M ? OUTER_ROUND_M / d : 1;
    return { x: control.x + (end.x - control.x) * k, z: control.z + (end.z - control.z) * k };
  };
  const p2 = near(p);
  const q2 = near(q);
  const out: Pt[] = [p];
  for (let i = 0; i <= CURVE_STEPS; i++) {
    const t = i / CURVE_STEPS;
    const k = 1 - t;
    out.push({ x: k * k * p2.x + 2 * k * t * control.x + t * t * q2.x, z: k * k * p2.z + 2 * k * t * control.z + t * t * q2.z });
  }
  out.push(q);
  return out;
}

/** Le contour du carrefour, à cap croissant autour du nœud. `half` : demi-largeur de chaque route. */
export function junctionOutline(arms: readonly Arm[], half: (arm: Arm) => number): Pt[] {
  return arms.flatMap((arm, i) => {
    const next = arms[(i + 1) % arms.length]!;
    return [corners(arm, half(arm)).before, ...junctionCurve(arm, next, half(arm), half(next))];
  });
}

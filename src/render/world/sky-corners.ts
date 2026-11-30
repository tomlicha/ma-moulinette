import type { Edge, RoadNetwork } from '../../domain/course/network';
import { CORNER_M } from '../../domain/course/track';

/**
 * Les coins ronds de la Route arc-en-ciel. Là où une route du ciel arrive à un nœud et qu'une autre en repart, leurs
 * rubans s'arrêtent à `CORNER_M` du nœud et un même arc les relie, les six bandes comprises : celui que suit le cycliste
 * (`trackPoint`). Sans lui, deux rubans carrés se chevauchent au même niveau, avec un coin cassé et des bandes en dents.
 * Un nœud qui touche le sol (le Sommet du col) garde ses rubans entiers sous sa plaque.
 */
export interface SkyCorner {
  /** La route qui arrive au nœud et celle qui en repart, dans leur sens de définition. */
  into: Edge;
  out: Edge;
  /** Enfoncement sous le premier coin du même nœud, en m : à une fourche, les deux arcs se superposent sans scintiller. */
  drop: number;
}

/** Écart de hauteur entre deux coins d'un même nœud, en m. */
const LAYER_M = 0.03;

export function skyCorners(network: RoadNetwork): SkyCorner[] {
  /** Les routes que les parcours enchaînent : à une fourche, leurs bandes passent au-dessus. */
  const guided = new Set(network.courses.flatMap((c) => c.guide.map((id, i) => `${id}>${c.guide[(i + 1) % c.guide.length]}`)));
  const rank = (p: { into: Edge; out: Edge }) => (guided.has(`${p.into.id}>${p.out.id}`) ? 0 : 1);
  const out: SkyCorner[] = [];
  for (const node of network.nodes.values()) {
    const roads = network.incident(node.id).filter((e) => !e.isLift);
    if (roads.some((e) => e.def.surface !== 'sky')) continue;
    const pairs = roads
      .filter((a) => a.to.id === node.id)
      .flatMap((into) => roads.filter((b) => b.from.id === node.id).map((next) => ({ into, out: next })))
      .sort((a, b) => rank(a) - rank(b));
    pairs.forEach((p, i) => out.push({ ...p, drop: i * LAYER_M }));
  }
  return out;
}

/** La part d'une route couverte par son propre ruban : le reste, aux bouts, revient aux coins. */
export function skyRibbonSpan(corners: readonly SkyCorner[], e: Edge): { from: number; to: number } {
  return {
    from: corners.some((c) => c.out === e) ? CORNER_M : 0,
    to: corners.some((c) => c.into === e) ? e.lengthM - CORNER_M : e.lengthM,
  };
}

/** Le point du coin `c` à `t` (0 : sur la route qui arrive, 1 : sur celle qui repart) : position, cap, altitude. */
export function skyCornerPoint(c: SkyCorner, t: number): { x: number; z: number; heading: number; altitude: number } {
  const sIn = c.into.lengthM - CORNER_M;
  const a = c.into.pointAt(sIn);
  const n = c.into.to;
  const b = c.out.pointAt(CORNER_M);
  const u = 1 - t;
  // Aux deux bouts, le cap de la route : les coupes du coin et du ruban se rejoignent sans cran.
  let heading: number;
  if (t <= 0) heading = c.into.smoothHeadingAt(sIn);
  else if (t >= 1) heading = c.out.smoothHeadingAt(CORNER_M);
  else heading = Math.atan2(u * (n.z - a.z) + t * (b.z - n.z), u * (n.x - a.x) + t * (b.x - n.x));
  return {
    x: u * u * a.x + 2 * u * t * n.x + t * t * b.x,
    z: u * u * a.z + 2 * u * t * n.z + t * t * b.z,
    heading,
    altitude: n.altitude,
  };
}

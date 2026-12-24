import { shoreDistance } from './shore';
import type { Edge, RoadNetwork } from './network';

/** Contrôle de cohérence d'un réseau de routes : les tests l'exigent sans défaut, l'application ne le charge pas. */

export const MAX_GRADE_PCT = 10;
/** Écart minimal entre deux routes qui ne se touchent pas, en m. */
export const MIN_SEPARATION_M = 60;
/** Écart minimal entre deux routes qui partent du même carrefour, mesuré au-delà de `JUNCTION_ZONE_M`, en m. */
const MIN_SIBLING_SEPARATION_M = 40;
const JUNCTION_ZONE_M = 100;
/** Angle minimal entre deux routes d'un même carrefour, en degrés. */
export const MIN_JUNCTION_ANGLE_DEG = 35;
export const MIN_EDGE_M = 150;
/** Écart minimal entre une route et la rive d'un lac, en m : la place de la berge. */
export const MIN_SHORE_M = 18;
/** Une route à moins de `SHORE_ZONE_M` d'un lac doit le dominer d'au moins `MIN_FREEBOARD_M`. */
const SHORE_ZONE_M = 150;
export const MIN_FREEBOARD_M = 1;
/**
 * Une route du ciel (`sky`) peut passer au-dessus ou au-dessous d'une autre route, et d'elle-même (la Spirale), sans
 * l'écart en plan exigé, pourvu qu'elles restent au moins à cette hauteur l'une de l'autre, en m.
 */
export const MIN_CLEARANCE_M = 30;

/**
 * Liste les défauts du réseau ; vide s'il est jouable. Les tests l'exigent vide, et le rendu s'y fie. Un ascenseur
 * n'est pas une route : ni longueur minimale, ni pente, ni écart, ni angle ; il compte seulement pour les culs-de-sac.
 */
export function validateNetwork(net: RoadNetwork): string[] {
  const issues: string[] = [];
  const edges = [...net.edges.values()].filter((e) => !e.isLift);
  const separation = (e: Edge) => e.def.minSeparationM ?? MIN_SEPARATION_M;

  for (const e of edges) {
    if (e.lengthM < MIN_EDGE_M) issues.push(`${e.id} : ${e.lengthM.toFixed(0)} m, moins de ${MIN_EDGE_M} m`);
    const maxGrade = e.def.maxGradePct ?? MAX_GRADE_PCT;
    let worst = 0;
    for (let s = 0; s <= e.lengthM; s += 5) worst = Math.max(worst, Math.abs(e.gradePctAt(s)));
    if (worst > maxGrade) issues.push(`${e.id} : pente maximale ${worst.toFixed(1)} % (plafond ${maxGrade} %)`);
  }

  for (const n of net.nodes.values()) {
    const degree = net.incident(n.id).length;
    if (degree < 2 && !n.turnaround) issues.push(`${n.id} : cul-de-sac (${degree} route)`);
    const around = net.incident(n.id).filter((e) => !e.isLift);
    const headings = around.map((e) => (e.from.id === n.id ? e.headingAt(0) : e.headingAt(e.lengthM) + Math.PI));
    for (let i = 0; i < headings.length; i++) {
      for (let j = i + 1; j < headings.length; j++) {
        let d = Math.abs(headings[i]! - headings[j]!) % (2 * Math.PI);
        if (d > Math.PI) d = 2 * Math.PI - d;
        const deg = (d * 180) / Math.PI;
        if (deg < MIN_JUNCTION_ANGLE_DEG) {
          issues.push(`${n.id} : ${around[i]!.id} et ${around[j]!.id} partent à ${deg.toFixed(0)}° l'une de l'autre`);
        }
      }
    }
  }

  const samples = edges.map((e) => e.sample(10));
  // Boîte de chaque route : deux routes dont les boîtes sont plus éloignées que l'écart exigé n'ont pas à être comparées
  // point à point (avec l'Alpe et ses 14 km, ce serait des millions de distances pour rien).
  const boxes = samples.map((pts) => ({
    minX: Math.min(...pts.map((p) => p.x)),
    maxX: Math.max(...pts.map((p) => p.x)),
    minZ: Math.min(...pts.map((p) => p.z)),
    maxZ: Math.max(...pts.map((p) => p.z)),
  }));
  const boxGap = (a: (typeof boxes)[number], b: (typeof boxes)[number]) =>
    Math.hypot(Math.max(a.minX - b.maxX, 0, b.minX - a.maxX), Math.max(a.minZ - b.maxZ, 0, b.minZ - a.maxZ));
  for (let i = 0; i < edges.length; i++) {
    for (let j = i; j < edges.length; j++) {
      const a = edges[i]!;
      const b = edges[j]!;
      // Au-dessus d'une route du ciel ou au-dessous, seuls comptent les points trop proches en hauteur.
      const stacked = a.def.surface === 'sky' || b.def.surface === 'sky';
      const apart = (p: { altitude: number }, q: { altitude: number }) => stacked && Math.abs(p.altitude - q.altitude) >= MIN_CLEARANCE_M;
      if (i === j) {
        let min2 = Infinity;
        for (const p of samples[i]!) {
          for (const q of samples[i]!) {
            const d2 = (p.x - q.x) * (p.x - q.x) + (p.z - q.z) * (p.z - q.z);
            if (d2 < min2 && Math.abs(p.s - q.s) > 300 && !apart(p, q)) min2 = d2;
          }
        }
        const min = Math.sqrt(min2);
        if (min < separation(a)) issues.push(`${a.id} : elle se rapproche d'elle-même à ${min.toFixed(0)} m`);
        continue;
      }
      if (boxGap(boxes[i]!, boxes[j]!) >= Math.max(separation(a), separation(b))) continue;
      const shared = [a.from.id, a.to.id].filter((id) => id === b.from.id || id === b.to.id);
      const zone = (e: Edge, s: number) => {
        let near = Infinity;
        for (const id of shared) {
          if (e.from.id === id) near = Math.min(near, s);
          if (e.to.id === id) near = Math.min(near, e.lengthM - s);
        }
        return near;
      };
      let min2 = Infinity;
      for (const p of samples[i]!) {
        if (shared.length && zone(a, p.s) < JUNCTION_ZONE_M) continue;
        for (const q of samples[j]!) {
          const d2 = (p.x - q.x) * (p.x - q.x) + (p.z - q.z) * (p.z - q.z);
          if (d2 >= min2 || (shared.length && zone(b, q.s) < JUNCTION_ZONE_M) || apart(p, q)) continue;
          min2 = d2;
        }
      }
      const min = Math.sqrt(min2);
      const apartM = Math.min(separation(a), separation(b));
      const need = shared.length ? Math.min(MIN_SIBLING_SEPARATION_M, apartM) : apartM;
      if (min < need) issues.push(`${a.id} et ${b.id} : ${min.toFixed(0)} m d'écart, moins de ${need} m`);
    }
  }

  // Lacs : aucune route dans l'eau ni au ras de la rive, et la chaussée au-dessus de la surface.
  for (const w of net.water) {
    if (w.shore.length < 3) issues.push(`${w.id} : contour de moins de trois points`);
    edges.forEach((e, i) => {
      let nearest = Infinity;
      let lowest = Infinity;
      for (const p of samples[i]!) {
        const d = shoreDistance(w.shore, p.x, p.z);
        nearest = Math.min(nearest, d);
        if (d < SHORE_ZONE_M) lowest = Math.min(lowest, p.altitude - w.level);
      }
      // Une rivière passe sous un pont : la route la franchit, seul compte qu'elle reste au-dessus de l'eau.
      if (nearest < MIN_SHORE_M && w.kind !== 'river') issues.push(`${e.id} : à ${nearest.toFixed(0)} m de la rive de ${w.id}, moins de ${MIN_SHORE_M} m`);
      if (lowest < MIN_FREEBOARD_M) issues.push(`${e.id} : ${lowest.toFixed(1)} m au-dessus de ${w.id}, moins de ${MIN_FREEBOARD_M} m`);
    });
  }
  return issues;
}

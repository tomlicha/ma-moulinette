import * as THREE from 'three/webgpu';
import type { NodeDef } from '../../domain/course/network';
import { junctionArms, junctionCurve, junctionOutline, type Arm, type Pt } from './junction-shape';
import { ROAD_HALF, type WorldLayout } from './world-layout';

/** Demi-largeur d'une route du ciel, en m (voir `sky-road.ts`). */
const SKY_HALF_M = 4;
/** Lignes de bord : distance au bord de la chaussée, des deux côtés du trait, en m. */
const LINE_IN_M = 0.25;
const LINE_OUT_M = 0.4;

/** Les carrefours au sol : ceux où deux routes au moins se rejoignent, dont une au sol. */
export function groundJunctions(layout: WorldLayout): { node: NodeDef; arms: Arm[] }[] {
  return [...layout.network.nodes.values()]
    .filter((n) => !layout.underVelodrome(n.x, n.z) && !layout.skyNodes.has(n.id))
    .map((node) => ({ node, arms: junctionArms(layout.network, node) }));
}

/** Géométrie plate, faces vers le haut, à partir de triangles posés à la hauteur `y`. */
function flat(triangles: Pt[], y: number): THREE.BufferGeometry {
  const pos = new Float32Array(triangles.length * 3);
  const normal = new Float32Array(triangles.length * 3);
  triangles.forEach((p, i) => {
    pos.set([p.x, y, p.z], 3 * i);
    normal[3 * i + 1] = 1;
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
  return g;
}

/** Le revêtement d'un carrefour, à `half` de l'axe des routes au sol : un éventail autour du nœud. */
export function junctionPad(layout: WorldLayout, node: NodeDef, arms: Arm[], half: number, lift: number): THREE.BufferGeometry {
  const pts = junctionOutline(arms, (a) => (a.sky ? SKY_HALF_M : half));
  const triangles = pts.flatMap((p, i) => [{ x: node.x, z: node.z }, pts[(i + 1) % pts.length]!, p]);
  return flat(triangles, layout.y(node.altitude, node.x, node.z) + lift);
}

/** Les lignes de bord qui tournent dans les angles ronds, d'une route au sol à sa voisine. */
export function junctionLines(layout: WorldLayout, node: NodeDef, arms: Arm[], lift: number): THREE.BufferGeometry[] {
  return arms.flatMap((a, i) => {
    const b = arms[(i + 1) % arms.length]!;
    if (a.sky || b.sky) return [];
    // Un trait entre deux courbes parallèles, tracées à `LINE_IN_M` et `LINE_OUT_M` du bord.
    const inner = junctionCurve(a, b, ROAD_HALF - LINE_IN_M, ROAD_HALF - LINE_IN_M);
    const outer = junctionCurve(a, b, ROAD_HALF - LINE_OUT_M, ROAD_HALF - LINE_OUT_M);
    const triangles: Pt[] = [];
    for (let k = 0; k + 1 < inner.length; k++) {
      for (const tri of [[inner[k]!, outer[k]!, inner[k + 1]!], [inner[k + 1]!, outer[k]!, outer[k + 1]!]]) {
        const [p, q, r] = tri as [Pt, Pt, Pt];
        const up = (q.z - p.z) * (r.x - p.x) - (q.x - p.x) * (r.z - p.z) > 0;
        triangles.push(p, up ? q : r, up ? r : q);
      }
    }
    return [flat(triangles, layout.y(node.altitude, node.x, node.z) + lift)];
  });
}

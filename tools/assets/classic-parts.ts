/** Les pièces simples de « La Classique » : tube rond, bague chromée et raccord. */
import { Vector3 } from 'three';
import { REGION } from '../../src/render/core/asset-contract.ts';
import { lerp, tube } from './bike.ts';
import { angleDiff, MeshBuilder, oval, polyline } from './mesh.ts';

const X = new Vector3(1, 0, 0);
const Y = new Vector3(0, 1, 0);

/** Un tube rond de rayon `r0` à `r1`, aux bouts plats à arête vive ; `caps: 'pole'` adoucit l'arête (bouchon, écrou). */
export function pipe(b: MeshBuilder, points: Vector3[], r0: number, r1 = r0, region: number = REGION.frame, { radial = 16, ds = 0.03, front = undefined as Vector3 | undefined, caps = 'flat' as 'flat' | 'pole' } = {}) {
  tube(b, points, { front, region, section: (t, th) => oval(th, lerp(r0, r1, t), lerp(r0, r1, t), lerp(r0, r1, t), lerp(r0, r1, t)), ds, radial, caps });
}

/** Bague chromée aux deux bouts d'un tube court (douille de direction, boîtier). */
export function band(b: MeshBuilder, center: Vector3, axis: Vector3, r: number, width: number) {
  const half = axis.clone().normalize().multiplyScalar(width / 2);
  pipe(b, [center.clone().sub(half), center.clone().add(half)], r, r, REGION.chrome, { radial: 20, ds: width, front: Math.abs(axis.x) > 0.9 ? Y : X });
}

/** Épaisseur d'un raccord sur son tube (m). */
export const LUG_T = 0.0016;
/** Ce que le raccord montre partout autour du tube, et ce que ses deux pointes ajoutent sur les flancs (m). */
const COLLAR = 0.012;
const TIP = 0.017;
/** Demi-largeur d'une pointe autour du tube (rad). */
const TIP_SPREAD = 1.3;

/** Le tube d'où repart un raccord : son axe, qui passe par le joint, et son rayon extérieur. */
export interface Host {
  axis: Vector3;
  r: number;
}

/** Distance, le long de `dir`, où la droite partie de `offset` (relatif au joint) sort du tube hôte. */
function leaves(offset: Vector3, dir: Vector3, host: Host): number {
  const h = host.axis.clone().normalize();
  const u = offset.clone().addScaledVector(h, -offset.dot(h));
  const v = dir.clone().addScaledVector(h, -dir.dot(h));
  const a = v.lengthSq();
  const half = u.dot(v);
  return (-half + Math.sqrt(Math.max(0, half * half - a * (u.lengthSq() - host.r * host.r)))) / a;
}

/**
 * Raccord chromé : un manchon autour d'un tube de rayon `r`, du joint `from` vers `toward`, dont le bord finit en deux
 * pointes sur les flancs, comme un raccord découpé. Sa longueur se compte depuis la surface du tube `host` : il se voit
 * pareil quel que soit l'angle des deux tubes. Le bord est fait des sommets mêmes du manchon, pas d'un seuil sur une
 * grille (qui le rendait en dents de scie).
 */
export function lug(b: MeshBuilder, from: Vector3, toward: Vector3, r: number, { host, collar = COLLAR }: { host?: Host; collar?: number } = {}) {
  const dir = toward.clone().sub(from).normalize();
  const radius = r + LUG_T;
  const front = (Math.abs(dir.x) > 0.9 ? Y : X).clone();
  front.addScaledVector(dir, -front.dot(dir)).normalize();
  const side = new Vector3().crossVectors(front, dir);
  // Le long du chemin (repère à part, de 0 à 1) : le manchon jusqu'au bord, puis la lèvre qui rentre dans la peinture.
  const EDGE = 0.8;
  const span = 0.05;
  b.sweep({
    path: polyline([from, from.clone().addScaledVector(dir, span)]),
    ds: span,
    sCuts: [0.25, 0.5, 0.7, 0.78, EDGE].map((u) => u * span),
    radial: 48,
    front,
    section: (s, th) => {
      const offset = front.clone().multiplyScalar(Math.cos(th)).addScaledVector(side, Math.sin(th)).multiplyScalar(radius);
      const seam = host ? leaves(offset, dir, host) : 0;
      const off = Math.min(Math.abs(angleDiff(th, 0)), Math.abs(angleDiff(th, Math.PI)));
      const edge = seam + collar + TIP * Math.max(0, 1 - off / TIP_SPREAD) ** 1.6;
      const u = s / span;
      // Le départ est caché dans le tube hôte.
      const start = host ? seam - 0.005 : 0;
      const lip = u > EDGE + 1e-6;
      const along = lip ? edge + 0.0003 : start + (u / EDGE) * (edge - start);
      const k = lip ? r - 0.0006 : radius;
      const [a, c] = oval(th, k, k, k, k);
      return [a, c, along - s];
    },
    region: REGION.chrome,
  });
}

/** Les pièces simples de « La Classique » : tube rond et bague chromée. */
import { Vector3 } from 'three';
import { REGION } from '../../src/render/core/asset-contract.ts';
import { lerp, tube } from './bike.ts';
import { MeshBuilder, oval } from './mesh.ts';

const X = new Vector3(1, 0, 0);
const Y = new Vector3(0, 1, 0);

/**
 * Un tube rond de rayon `r0` à `r1`. Les bouts plats de `sweep` regardent vers l'intérieur (ils ne se voient pas) :
 * une pièce dont on voit le bout (bouchon, écrou, trou) demande `caps: 'pole'`.
 */
export function pipe(b: MeshBuilder, points: Vector3[], r0: number, r1 = r0, region: number = REGION.frame, { radial = 16, ds = 0.03, front = undefined as Vector3 | undefined, caps = 'flat' as 'flat' | 'pole' } = {}) {
  tube(b, points, { front, region, section: (t, th) => oval(th, lerp(r0, r1, t), lerp(r0, r1, t), lerp(r0, r1, t), lerp(r0, r1, t)), ds, radial, caps });
}

/** Bague chromée aux deux bouts d'un tube court (douille de direction, boîtier). */
export function band(b: MeshBuilder, center: Vector3, axis: Vector3, r: number, width: number) {
  const half = axis.clone().normalize().multiplyScalar(width / 2);
  pipe(b, [center.clone().sub(half), center.clone().add(half)], r, r, REGION.chrome, { radial: 20, ds: width, front: Math.abs(axis.x) > 0.9 ? Y : X });
}

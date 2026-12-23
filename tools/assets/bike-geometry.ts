/** Les cotes du vélo (m) : axes des roues, boîtier, tubes, poste de pilotage. */
import { Vector3 } from 'three';

const V = (x: number, y: number, z: number) => new Vector3(x, y, z);

export const TIRE_R = 0.34; // rayon extérieur du pneu
export const TIRE_HALF = 0.014; // demi-largeur d'un pneu de 28 mm
export const BB = V(0, 0.27, 0);
export const REAR_AXLE = V(0, TIRE_R, -0.405);
export const FRONT_AXLE = V(0, TIRE_R, 0.585);
export const SEAT_DIR = V(0, Math.sin((73.5 * Math.PI) / 180), -Math.cos((73.5 * Math.PI) / 180));
export const STEER_UP = V(0, Math.sin((73 * Math.PI) / 180), -Math.cos((73 * Math.PI) / 180));
/** Perpendiculaire au tube de direction, vers l'avant. */
export const STEER_FWD = V(0, -STEER_UP.z, STEER_UP.y);
export const HEAD_TOP = V(0, 0.82, 0.385);
export const HEAD_BOTTOM = HEAD_TOP.clone().addScaledVector(STEER_UP, -0.15);
export const SEAT_CLUSTER = BB.clone().addScaledVector(SEAT_DIR, 0.5);
export const SADDLE_CLAMP = BB.clone().addScaledVector(SEAT_DIR, 0.69);
export const STEM_BASE = HEAD_TOP.clone().addScaledVector(STEER_UP, 0.04);
export const BAR_CENTER = STEM_BASE.clone().add(V(0, -0.01, 0.11));

/** Perpendiculaire à `dir` dans le plan du vélo, orientée vers l'avant. */
export function forwardPerp(dir: Vector3): Vector3 {
  const p = V(0, dir.z, -dir.y).normalize();
  return p.z < 0 ? p.negate() : p;
}

/**
 * Un coureur posé sur la route : dans l'axe, et quand il change de ligne, tourné vers où il va et un peu penché, au lieu
 * de glisser de côté.
 */
import type * as THREE from 'three/webgpu';
import { forwardOf, sideOf } from '../world/world-layout';

/** En dessous de cette allure, l'angle se calcule comme à celle-ci : à l'arrêt, on ne se met pas en travers, en m/s. */
const STEER_MIN_SPEED_MS = 4;
const YAW_MAX_RAD = (12 * Math.PI) / 180;
/** Inclinaison par mètre par seconde de déport, en rad, et son plafond. Elle suit la vitesse, donc sans à-coup. */
const LEAN_PER_MS = 0.08;
const LEAN_MAX_RAD = (6 * Math.PI) / 180;

export interface Steer {
  /** Orientation par rapport à la route, positive vers la gauche, en rad. */
  yawRad: number;
  /** Inclinaison, positive vers la gauche, en rad. */
  leanRad: number;
}

const clamp = (v: number, max: number) => Math.max(-max, Math.min(max, v));

/** `driftMs` : vitesse en travers, positive vers la gauche ; `speedMs` : allure. */
export function steerOf(driftMs: number, speedMs: number): Steer {
  return {
    yawRad: clamp(Math.atan2(driftMs, Math.max(speedMs, STEER_MIN_SPEED_MS)), YAW_MAX_RAD),
    leanRad: clamp(driftMs * LEAN_PER_MS, LEAN_MAX_RAD),
  };
}

/** Pose `o` en `at`, au cap `heading` de la route qui monte de `riseM` sur les 2 m suivants, avec son dévers. */
export function poseOnRoad(o: THREE.Object3D, at: { x: number; y: number; z: number }, heading: number, riseM: number, bankRad: number, steer: Steer): void {
  const f = forwardOf(heading);
  const side = sideOf(heading);
  const c = Math.cos(steer.yawRad);
  const s = Math.sin(steer.yawRad);
  o.position.set(at.x, at.y, at.z);
  o.lookAt(at.x + (f.x * c + side.x * s) * 2, at.y + riseM, at.z + (f.z * c + side.z * s) * 2);
  const roll = bankRad + steer.leanRad;
  if (roll) o.rotateZ(-roll);
}

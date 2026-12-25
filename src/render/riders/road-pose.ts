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

const GRAVITY = 9.81;
/** Au plus : au-delà, on ne pédale plus sans toucher le sol du pied intérieur, en rad. */
const CORNER_LEAN_MAX_RAD = (18 * Math.PI) / 180;
/** Part de l'équilibre réel qu'on montre : la caméra reste droite, l'angle entier paraît exagéré. */
const CORNER_LEAN_SHOWN = 0.6;
/** Raideur avec laquelle on se couche et on se relève, en 1/s. */
const CORNER_LEAN_RATE = 6;

/**
 * Inclinaison d'un cycliste qui vire : l'équilibre entre son poids et la force centrifuge (tan θ = v·ω / g), montré en partie.
 * `turnRadS` : vitesse de rotation du cap, positive vers la droite. Le résultat est positif vers la gauche.
 */
export function cornerLean(turnRadS: number, speedMs: number): number {
  return clamp(-CORNER_LEAN_SHOWN * Math.atan((speedMs * turnRadS) / GRAVITY), CORNER_LEAN_MAX_RAD);
}

/** L'inclinaison d'un coureur dans les virages, image après image, d'après la rotation de son cap. */
export class CornerLean {
  private heading: number | undefined;
  private lean = 0;

  step(heading: number, speedMs: number, dtS: number): number {
    const last = this.heading;
    this.heading = heading;
    if (last === undefined || dtS <= 0) return this.lean;
    const turned = Math.atan2(Math.sin(heading - last), Math.cos(heading - last));
    this.lean += (cornerLean(turned / dtS, speedMs) - this.lean) * (1 - Math.exp(-dtS * CORNER_LEAN_RATE));
    return this.lean;
  }

  reset(): void {
    this.heading = undefined;
    this.lean = 0;
  }
}

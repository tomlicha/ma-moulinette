import * as THREE from 'three/webgpu';
import { bendView } from '../core/road-bend';

/** Où chercher un meneur qui n'est pas à l'écran. */
export interface LeaderBeacon {
  name: string;
  /** Distance à plat depuis le joueur, en m. */
  distanceM: number;
  /** Cap vu de la caméra, en degrés : 0 devant, 90 à droite, ±180 derrière. */
  bearingDeg: number;
}

/** Plus près de la caméra que cela, ou derrière elle : hors de vue, en m. */
const NEAR_M = 0.5;
/** Bords de l'écran (repère normalisé, x puis y) : on en sort au premier couple, on n'y revient qu'en deçà du second. */
const LEAVE = [1, 1.1] as const;
const BACK = [0.9, 1] as const;

/** Le meneur est-il à l'écran ? Avec de la marge entre la sortie et le retour, pour ne pas clignoter au bord. */
export class LeaderSight {
  private out = false;
  private readonly p = new THREE.Vector3();

  /** `drawn` : il est dessiné dans la scène. Renvoie où le chercher, seulement quand il est hors de vue. */
  look(
    leader: { name: string; x: number; y: number; z: number } | undefined,
    drawn: boolean,
    self: { x: number; z: number },
    camera: THREE.Camera,
  ): LeaderBeacon | undefined {
    if (!leader) {
      this.out = false;
      return undefined;
    }
    this.p.set(leader.x, leader.y, leader.z).applyMatrix4(camera.matrixWorldInverse);
    const bearingDeg = (Math.atan2(this.p.x, -this.p.z) * 180) / Math.PI;
    const inFront = this.p.z < -NEAR_M;
    bendView(this.p, camera).applyMatrix4(camera.projectionMatrix);
    const [maxX, maxY] = this.out ? BACK : LEAVE;
    this.out = !(drawn && inFront && Math.abs(this.p.x) <= maxX && Math.abs(this.p.y) <= maxY);
    return this.out ? { name: leader.name, distanceM: Math.hypot(leader.x - self.x, leader.z - self.z), bearingDeg } : undefined;
  }
}

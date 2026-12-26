/**
 * Le regard dans les virages : un cycliste tourne la tête vers la sortie avant d'y être, et la garde à peu près droite
 * pendant que le vélo se couche.
 */
import * as THREE from 'three/webgpu';
import { SKELETON } from './rider-pose';

/** Part de la rotation de la route à venir que la tête accompagne, et son plafond, en rad. */
const YAW_SHARE = 0.6;
const YAW_MAX_RAD = (22 * Math.PI) / 180;
/** Part de l'inclinaison du vélo que la tête rattrape. */
const LEVEL_SHARE = 0.7;
/** Raideur avec laquelle la tête se tourne, en 1/s. */
const TURN_RATE = 4;

const clamp = (v: number) => Math.max(-YAW_MAX_RAD, Math.min(YAW_MAX_RAD, v));

/** Où regarder quand la route devant tourne de `turnRad` (positif vers la droite) : un lacet, positif vers la gauche. */
export const lookYaw = (turnRad: number): number => clamp(-YAW_SHARE * turnRad);

const UP = new THREE.Vector3(0, 1, 0);
const FORWARD = new THREE.Vector3(0, 0, 1);
const NECK = SKELETON.findIndex((b) => b.bone === 'neck');
const HEAD = SKELETON.findIndex((b) => b.bone === 'head');
/** Les os au-dessus du cou, du bassin à la poitrine. */
const BELOW_NECK = ['pelvis', 'spine', 'chest'].map((name) => SKELETON.findIndex((b) => b.bone === name));

/** La tête d'un cycliste : elle s'ajoute à la pose de pédalage, moitié au cou, moitié à la tête. */
export class HeadLook {
  private yaw = 0;
  private roll = 0;
  private readonly turn = new THREE.Quaternion();
  private readonly half = new THREE.Quaternion();
  private readonly parent = new THREE.Quaternion();
  private readonly local = new THREE.Quaternion();

  /** Se tourne vers `yawRad` (positif à gauche) alors que le vélo penche de `leanRad` (positif à gauche). */
  step(yawRad: number, leanRad: number, dtS: number): void {
    const k = 1 - Math.exp(-dtS * TURN_RATE);
    this.yaw += (clamp(yawRad) - this.yaw) * k;
    this.roll += (LEVEL_SHARE * leanRad - this.roll) * k;
  }

  reset(): void {
    this.yaw = this.roll = 0;
  }

  /** Après la pose de l'image : `bones` dans l'ordre de `SKELETON`. */
  apply(bones: readonly THREE.Object3D[]): void {
    if (!this.yaw && !this.roll) return;
    // La moitié de la rotation, dans le repère de l'avatar : autour de la verticale, puis de l'axe du vélo.
    this.turn.setFromAxisAngle(UP, this.yaw / 2).multiply(this.half.setFromAxisAngle(FORWARD, this.roll / 2));
    this.parent.identity();
    for (const i of BELOW_NECK) this.parent.multiply(bones[i]!.quaternion);
    for (const i of [NECK, HEAD]) {
      const bone = bones[i]!;
      this.local.copy(this.parent).invert().multiply(this.turn).multiply(this.parent).multiply(bone.quaternion);
      bone.quaternion.copy(this.local);
      this.parent.multiply(bone.quaternion);
    }
  }
}

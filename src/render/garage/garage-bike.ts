import * as THREE from 'three/webgpu';
import type { BikePlace } from '../../domain/garage/director';
import { BIKE_NODE } from '../core/asset-contract';
import { footPitch } from '../riders/rider-pose';

/** Vitesse à laquelle le vélo, qui vient de quitter le trainer, rejoint sa place à côté du personnage, en 1/s. */
const EASE_RATE = 9;
const TAU = Math.PI * 2;

/** Où était le vélo sur son trainer : au sol sous le pédalier, cap `yaw` (0 regarde +z). */
export interface BikeSpot {
  x: number;
  z: number;
  yaw: number;
}

/**
 * Le vélo hors du trainer (poussé ou monté), avec sa roue arrière : un second clone du modèle, construit avec la vue et
 * caché jusqu'au départ. Il est posé au sol selon `BikePlace` ; en quittant le trainer il glisse de sa place d'avant à la
 * sienne au lieu d'y sauter. Ses roues tournent avec la vitesse, son pédalier avec l'angle que le personnage lui donne.
 */
export class DetachedBike {
  readonly group: THREE.Object3D;
  private readonly frontWheel: THREE.Object3D;
  private readonly rearWheel: THREE.Object3D;
  private readonly crankset: THREE.Object3D;
  private readonly pedalL: THREE.Object3D;
  private readonly pedalR: THREE.Object3D;
  private readonly wheelRadius: number;
  private away = false;
  /** Écart restant avec sa place réelle, qui s'éteint. */
  private readonly gap = { x: 0, z: 0, yaw: 0 };

  constructor(
    model: THREE.Object3D,
    material: THREE.Material,
    private readonly from: BikeSpot,
  ) {
    this.group = model.clone(true);
    this.group.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.material = material;
      mesh.castShadow = true;
    });
    const find = (name: string) => {
      const o = this.group.getObjectByName(name);
      if (!o) throw new Error(`modèle de vélo incomplet : ${name} absent`);
      return o;
    };
    this.frontWheel = find(BIKE_NODE.frontWheel);
    this.rearWheel = find(BIKE_NODE.rearWheel);
    this.crankset = find(BIKE_NODE.crankset);
    this.pedalL = find(BIKE_NODE.pedalL);
    this.pedalR = find(BIKE_NODE.pedalR);
    this.wheelRadius = this.frontWheel.position.y;
    this.rearWheel.visible = true;
    this.group.visible = false;
  }

  /** Pose le vélo d'après l'image : `speed` en m/s fait tourner les roues, `crank` (rad) place le pédalier. */
  show(place: BikePlace, dtS: number, speed: number, crank: number, lean = 0): void {
    if (place.on === 'trainer') {
      this.away = false;
      this.group.visible = false;
      return;
    }
    if (!this.away) {
      // Il vient de quitter le trainer : il glisse de là vers sa place.
      this.away = true;
      this.gap.x = this.from.x - place.x;
      this.gap.z = this.from.z - place.z;
      this.gap.yaw = Math.atan2(Math.sin(this.from.yaw - place.yaw), Math.cos(this.from.yaw - place.yaw));
    }
    const k = Math.exp(-dtS * EASE_RATE);
    this.gap.x *= k;
    this.gap.z *= k;
    this.gap.yaw *= k;
    if (!this.easing) this.gap.x = this.gap.z = this.gap.yaw = 0;
    this.group.visible = true;
    this.group.position.set(place.x + this.gap.x, 0, place.z + this.gap.z);
    // Penché de `lean` rad vers la gauche du personnage, sur le point de contact des roues (l'origine du modèle).
    this.group.rotation.set(0, place.yaw + this.gap.yaw, -lean, 'YXZ');
    const spin = (speed / this.wheelRadius) * dtS;
    this.frontWheel.rotation.x += spin;
    this.rearWheel.rotation.x += spin;
    const a = ((crank % TAU) + TAU) % TAU;
    this.crankset.rotation.x = a;
    this.pedalL.rotation.x = footPitch(a) - a;
    this.pedalR.rotation.x = footPitch(a + Math.PI) - a;
  }

  /** Il glisse encore vers sa place : la vue doit continuer de dessiner. */
  get easing(): boolean {
    return this.away && Math.abs(this.gap.x) + Math.abs(this.gap.z) + Math.abs(this.gap.yaw) > 1e-3;
  }
}

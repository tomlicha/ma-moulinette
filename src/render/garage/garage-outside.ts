import * as THREE from 'three/webgpu';
import { VISITOR_PLACES } from '../../domain/garage/layout';
import { BIKE_NODE } from '../core/asset-contract';
import type { RiderAssets } from '../core/assets';
import { mergeStatic } from '../core/merge-static';
import type { Kit } from '../core/region-material';
import { kitFor } from '../riders/jersey';
import { Rider } from '../riders/rider';
import { buildTrainer, TRAINER_AXLE_Y } from './garage-trainer';

/** Un ami à dessiner dehors. */
export interface OutsideFriend {
  slot: number;
  riding: boolean;
}

/** Les amis sont tournés de trois quarts vers la porte, en rad. */
const YAW = -0.45;
/** Pédalage de ceux qui roulent : cadence (tr/min) et vitesse des roues (m/s). */
const CADENCE = 82;
const SPEED = 7;

/** Ce que le dehors demande à un cycliste (`riders/rider.ts`). */
export interface OutsideRider {
  group: THREE.Group;
  material: { paint(kit: Kit): void };
  animate(dtS: number, cadenceRpm: number, speedMs: number): void;
}

const flat = (color: number) => new THREE.MeshBasicMaterial({ color });

/** Le ciel et la pelouse, et le blanc chaud du calque de départ vers lequel la lumière du dehors tend. */
const SKY = new THREE.Color(0x9fd4f5);
const LAWN = new THREE.Color(0x8fc76a);
export const WARM_WHITE = new THREE.Color(0xfff6e8);
/** Part du blanc que prend la pelouse quand le ciel est tout blanc. */
const LAWN_GLOW = 0.45;

/**
 * Le dehors, derrière la porte du garage (docs/design/accueil-garage.md) : une allée au soleil, des arbres à facettes,
 * et les places de mes amis sur leurs home trainers. Une place sans ami garde son trainer libre.
 *
 * Un cycliste par place attend, caché : le créer à l'ouverture de la porte compilait ses matières sous les yeux du
 * coureur (0,25 à 1,7 s figées). Son modèle arrive après la première image du garage (`setRiders`).
 */
export class GarageOutside {
  readonly group = new THREE.Group();
  /** Le ciel vu par la porte, et la pelouse : surexposés pendant le départ (`setGlow`). */
  readonly sky: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private readonly lawn: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private readonly places: { root: THREE.Group; rider?: OutsideRider; slot?: number; riding: boolean }[];
  private friends: readonly OutsideFriend[] = [];

  constructor(private readonly makeRider: (assets: RiderAssets) => OutsideRider = (assets) => new Rider(assets)) {
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(7, 5), new THREE.MeshStandardMaterial({ color: 0xe9d3a6, roughness: 1 }));
    ground.rotation.x = -Math.PI / 2;
    ground.position.set(2, -0.001, -4.5);
    const sky = new THREE.Mesh(new THREE.PlaneGeometry(10, 3), flat(0x9fd4f5));
    this.sky = sky;
    sky.position.set(2, 1.5, -6.5);
    const lawn = new THREE.Mesh(new THREE.PlaneGeometry(10, 1), flat(0x8fc76a));
    this.lawn = lawn;
    lawn.position.set(2, 0.5, -6.45);
    const trees = new THREE.Group();
    for (const [x, h, color] of [[0.7, 1.7, 0x5e9a48], [1.9, 1.1, 0xe58a2b], [2.9, 1.5, 0x6aa84f], [4.1, 1.2, 0xd9a72e]] as const) {
      const tree = new THREE.Mesh(new THREE.ConeGeometry(h * 0.27, h, 5), new THREE.MeshStandardMaterial({ color, roughness: 0.9, flatShading: true }));
      tree.position.set(x, h / 2 + 0.15, -5.6);
      trees.add(tree);
    }
    mergeStatic(trees);
    this.group.add(ground, sky, lawn, trees);
    this.places = VISITOR_PLACES.map((b) => {
      const root = new THREE.Group();
      root.position.set((b.min[0] + b.max[0]) / 2, 0, (b.min[2] + b.max[2]) / 2);
      root.rotation.y = YAW;
      // Le trainer tourné vers l'avant du vélo (+z), sous l'axe arrière.
      const trainer = buildTrainer();
      trainer.rotation.y = -Math.PI / 2;
      trainer.position.z = -0.405;
      trainer.traverse((o) => (o.castShadow = false));
      root.add(trainer);
      this.group.add(root);
      return { root, riding: false } as GarageOutside['places'][number];
    });
    this.group.visible = false;
  }

  /** Le modèle des amis est là : leurs places reçoivent leur cycliste. */
  setRiders(assets: RiderAssets): void {
    for (const p of this.places) {
      const rider = (p.rider = this.makeRider(assets));
      const rear = rider.group.getObjectByName(BIKE_NODE.rearWheel)!;
      rear.visible = false;
      rider.group.position.y = TRAINER_AXLE_Y - rear.position.y;
      // Dehors, derrière le mur : leur ombre ne tombe sur rien, la calculer doublait leur prix.
      rider.group.traverse((o) => (o.castShadow = o.receiveShadow = false));
      p.root.add(rider.group);
    }
    this.setFriends(this.friends);
  }

  /** Le dehors vu par la porte, de son jour (0) vers le blanc chaud du calque de départ (1) ; les amis ne changent pas. */
  setGlow(k: number): void {
    const g = Math.min(1, Math.max(0, k));
    this.sky.material.color.lerpColors(SKY, WARM_WHITE, g);
    this.lawn.material.color.lerpColors(LAWN, WARM_WHITE, g * LAWN_GLOW);
  }

  /** Qui occupe les places, dans l'ordre. */
  setFriends(friends: readonly OutsideFriend[]): void {
    this.friends = friends;
    this.places.forEach((p, k) => {
      const f = friends[k];
      p.riding = !!f?.riding;
      if (!p.rider) return;
      p.rider.group.visible = !!f;
      if (!f || p.slot === f.slot) return;
      p.slot = f.slot;
      p.rider.material.paint(kitFor(f.slot));
    });
  }

  /** Quelqu'un pédale : la vue doit continuer de dessiner. */
  get pedalling(): boolean {
    return this.group.visible && this.places.some((p) => p.riding && p.rider);
  }

  animate(dtS: number): void {
    for (const p of this.places) if (p.riding) p.rider?.animate(dtS, CADENCE, SPEED);
  }
}

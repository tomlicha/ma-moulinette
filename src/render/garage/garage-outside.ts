import * as THREE from 'three/webgpu';
import { VISITOR_PLACES } from '../../domain/garage/layout';
import { BIKE_NODE } from '../core/asset-contract';
import type { RiderAssets } from '../core/assets';
import { kitFor } from '../riders/others';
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

const flat = (color: number) => new THREE.MeshBasicMaterial({ color });

/**
 * Le dehors, derrière la porte du garage (docs/design/accueil-garage.md) : une allée au soleil, des arbres à facettes,
 * et les places de mes amis sur leurs home trainers. Une place sans ami garde son trainer libre.
 */
export class GarageOutside {
  readonly group = new THREE.Group();
  private readonly places: { root: THREE.Group; trainer: THREE.Group; rider?: Rider; slot?: number; riding: boolean }[];

  constructor(private readonly assets: RiderAssets) {
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(7, 5), new THREE.MeshStandardMaterial({ color: 0xe9d3a6, roughness: 1 }));
    ground.rotation.x = -Math.PI / 2;
    ground.position.set(2, -0.001, -4.5);
    const sky = new THREE.Mesh(new THREE.PlaneGeometry(10, 3), flat(0x9fd4f5));
    sky.position.set(2, 1.5, -6.5);
    const lawn = new THREE.Mesh(new THREE.PlaneGeometry(10, 1), flat(0x8fc76a));
    lawn.position.set(2, 0.5, -6.45);
    this.group.add(ground, sky, lawn);
    for (const [x, h, color] of [[0.7, 1.7, 0x5e9a48], [1.9, 1.1, 0xe58a2b], [2.9, 1.5, 0x6aa84f], [4.1, 1.2, 0xd9a72e]] as const) {
      const tree = new THREE.Mesh(new THREE.ConeGeometry(h * 0.27, h, 5), new THREE.MeshStandardMaterial({ color, roughness: 0.9, flatShading: true }));
      tree.position.set(x, h / 2 + 0.15, -5.6);
      this.group.add(tree);
    }
    this.places = VISITOR_PLACES.map((b) => {
      const root = new THREE.Group();
      root.position.set((b.min[0] + b.max[0]) / 2, 0, (b.min[2] + b.max[2]) / 2);
      root.rotation.y = YAW;
      // Le trainer tourné vers l'avant du vélo (+z), sous l'axe arrière.
      const trainer = buildTrainer();
      trainer.rotation.y = -Math.PI / 2;
      trainer.position.z = -0.405;
      root.add(trainer);
      this.group.add(root);
      return { root, trainer, riding: false } as GarageOutside['places'][number];
    });
    this.group.visible = false;
  }

  /** Qui occupe les places, dans l'ordre. */
  setFriends(friends: readonly OutsideFriend[]): void {
    this.places.forEach((p, k) => {
      const f = friends[k];
      p.riding = !!f?.riding;
      if (p.slot === f?.slot) return;
      if (p.rider) {
        p.root.remove(p.rider.group);
        p.rider.material.dispose();
        p.rider = undefined;
      }
      p.slot = f?.slot;
      if (!f) return;
      p.rider = new Rider(this.assets, kitFor(f.slot));
      const rear = p.rider.group.getObjectByName(BIKE_NODE.rearWheel)!;
      rear.visible = false;
      p.rider.group.position.y = TRAINER_AXLE_Y - rear.position.y;
      p.root.add(p.rider.group);
    });
  }

  /** Quelqu'un pédale : la vue doit continuer de dessiner. */
  get pedalling(): boolean {
    return this.group.visible && this.places.some((p) => p.riding);
  }

  animate(dtS: number): void {
    for (const p of this.places) if (p.riding) p.rider?.animate(dtS, CADENCE, SPEED);
  }
}

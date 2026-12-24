import type * as THREE from 'three/webgpu';
import type { BikeModel } from '../../domain/progress/wardrobe/bike-model';
import { BIKE_NODE } from './asset-contract';
import type { Kit } from './region-material';

/** Les nœuds que la tenue montre à la place des rayons, ou en plus. */
const EXTRAS = [BIKE_NODE.frontBatons, BIKE_NODE.rearDisc, BIKE_NODE.frontBottle, BIKE_NODE.rearBottle];

/**
 * Les options du vélo de triathlon que porte la tenue : la roue pleine à la place des rayons, les bidons. Sans elles, le
 * modèle roule avec ses rayons et sans bidon. Sur le vélo de route, qui n'a pas ces nœuds, rien ne change.
 */
export function showBikeOptions(bike: THREE.Object3D, kit: Kit): void {
  const show = (name: string, visible: boolean) => {
    const node = bike.getObjectByName(name);
    if (node) node.visible = visible;
  };
  show(BIKE_NODE.frontSpokes, !kit.batons);
  show(BIKE_NODE.frontBatons, !!kit.batons);
  show(BIKE_NODE.rearSpokes, !kit.disc);
  show(BIKE_NODE.rearDisc, !!kit.disc);
  show(BIKE_NODE.frontBottle, !!kit.frontBottle);
  show(BIKE_NODE.rearBottle, !!kit.rearBottle);
}

/** Toutes les options montrées à la fois, le temps de compiler leurs programmes : `showBikeOptions` les retrie ensuite. */
export function unveilBikeOptions(bike: THREE.Object3D): void {
  for (const name of [...EXTRAS, BIKE_NODE.frontSpokes, BIKE_NODE.rearSpokes]) {
    const node = bike.getObjectByName(name);
    if (node) node.visible = true;
  }
}

/**
 * Le vélo qu'on voit sous `root` (un coureur dessiné), lu sur ses nœuds, pour les scénarios de bout en bout : son modèle
 * (les appuis des prolongateurs font le triathlon) et les options montrées. Rien sans pédalier.
 */
export function bikeShown(root: THREE.Object3D): { bike: BikeModel; options: string[] } | undefined {
  if (!root.getObjectByName(BIKE_NODE.crankset)) return undefined;
  return {
    bike: root.getObjectByName(BIKE_NODE.padL) ? 'tri' : 'road',
    options: EXTRAS.filter((name) => root.getObjectByName(name)?.visible),
  };
}

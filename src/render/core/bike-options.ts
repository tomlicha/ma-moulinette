import type * as THREE from 'three/webgpu';
import { BIKE_NODE } from './asset-contract';
import type { Kit } from './region-material';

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
  for (const name of [BIKE_NODE.frontSpokes, BIKE_NODE.frontBatons, BIKE_NODE.rearSpokes, BIKE_NODE.rearDisc, BIKE_NODE.frontBottle, BIKE_NODE.rearBottle]) {
    const node = bike.getObjectByName(name);
    if (node) node.visible = true;
  }
}

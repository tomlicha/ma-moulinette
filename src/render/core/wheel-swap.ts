import type * as THREE from 'three/webgpu';
import { BIKE_NODE } from './asset-contract';

/** Une copie du vélo `bike` roulant sur les roues de `wheels` (deux nœuds `wheel_front` et `wheel_rear`). Les sources restent intactes. */
export function withWheels(bike: THREE.Group, wheels: THREE.Group): THREE.Group {
  const copy = bike.clone(true);
  for (const name of [BIKE_NODE.frontWheel, BIKE_NODE.rearWheel]) {
    const old = copy.getObjectByName(name);
    const next = wheels.getObjectByName(name);
    if (!old || !next) throw new Error(`roues : nœud ${name} introuvable`);
    old.parent!.add(next.clone(true));
    old.removeFromParent();
  }
  return copy;
}

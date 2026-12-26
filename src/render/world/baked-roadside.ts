import type * as THREE from 'three/webgpu';
import { bakeLots } from './baked-instances';

/** Le mobilier de bord de route précalculé : les instances de chaque lot (`RoadsideLots`), écrites par `tools/bake/`. */
export function bakeRoadside(group: THREE.Group): ArrayBuffer {
  return bakeLots(group.userData.lots as THREE.InstancedMesh[], (m) => m.userData.part as string, {});
}

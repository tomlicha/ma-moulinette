import type { Vec3, WorldAnchor } from '../domain/garage/portal';
import { CHASE_BACK_M, CHASE_UP_M, FOV_BASE, LOOK_AHEAD_M, lookHeight } from './core/ride-feel';
import { forwardOf, sideOf } from './world/world-layout';

/**
 * Le départ du garage vu par la route (docs/superpowers/specs/2026-12-08-porte-sur-le-monde-design.md) : à chaque image
 * du garage, la route se dessine avec la caméra et l'avatar du garage ramenés dans le monde. Sans three.js.
 */
export interface DepartureCamera {
  position: Vec3;
  target: Vec3;
  fovDeg: number;
}

export interface DepartureFrame {
  camera: DepartureCamera;
  /** Avatar de la route : caché tant que le personnage est dans le garage. */
  rider: { visible: boolean; position: Vec3; heading: number; cadenceRpm: number; speedMs: number };
}

/** La place de l'avatar au point `pt` du trajet, décalé de `lane` sur le côté, à la hauteur `y` (route et surface). */
export function anchorAt(pt: { x: number; z: number; heading: number }, lane: number, y: number): WorldAnchor {
  const side = sideOf(pt.heading);
  return { x: pt.x + side.x * lane, y, z: pt.z + side.z * lane, heading: pt.heading };
}

/** La caméra de poursuite de la première image, pour l'avatar à `a` et la route `LOOK_AHEAD_M` devant à `aheadRoadY`. */
export function chaseCameraAt(a: WorldAnchor, aheadRoadY: number): DepartureCamera {
  const f = forwardOf(a.heading);
  return {
    position: { x: a.x - f.x * CHASE_BACK_M, y: a.y + CHASE_UP_M, z: a.z - f.z * CHASE_BACK_M },
    target: { x: a.x + f.x * LOOK_AHEAD_M, y: lookHeight(a.y, aheadRoadY), z: a.z + f.z * LOOK_AHEAD_M },
    fovDeg: FOV_BASE,
  };
}

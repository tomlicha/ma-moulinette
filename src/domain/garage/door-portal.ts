import type { GarageFrame } from './director';
import { cameraOutside, DOOR_PLANE_Z, riderOutside, toWorld, yawToHeading, type Placement, type Vec3 } from './portal';

/** Plan proche de la caméra de la route (`RideView`), en m. */
export const DEFAULT_NEAR_M = 0.3;
/** Part de la distance caméra–porte où s'arrête le plan proche : la route commence juste avant la porte. */
const NEAR_AT_DOOR = 0.9;

/** Un cadrage du garage (`render/garage/garage-camera.ts`, `CameraFrame`). */
export interface PortalCamera {
  fov: number;
  position: Vec3;
  target: Vec3;
}

/** Ce que la route dessine pour une image du départ (`RideView.drawDeparture`). */
export interface DepartureFrame {
  /** `near` : tant que la caméra est dans le garage, rien du monde entre elle et la porte (murs, grilles, relief). */
  camera: { position: Vec3; target: Vec3; fovDeg: number; near: number };
  /** Avatar de la route : caché tant que le personnage est dans le garage. */
  rider: { visible: boolean; position: Vec3; heading: number; cadenceRpm: number; speedMs: number; grounded: number };
}

/**
 * La porte sur le monde, image par image (docs/superpowers/specs/2026-12-08-porte-sur-le-monde-design.md) : la caméra
 * du garage ramenée dans le monde ; l'avatar de la route caché tant que le personnage est dedans, à sa place dès qu'il a
 * passé le seuil (il prend le relais, éclairé par le monde) ; `cameraOut` : la caméra a passé la porte, c'est le passage.
 */
export class DoorPortal {
  constructor(private readonly placement: Placement) {}

  frame(f: GarageFrame, camera: PortalCamera, cadenceRpm: number): { ride: DepartureFrame; riderOut: boolean; cameraOut: boolean } {
    const p = this.placement;
    const riderOut = f.act === 'ride' && riderOutside(f.z);
    const cameraOut = cameraOutside(camera.position.z);
    const toDoor = camera.position.z - DOOR_PLANE_Z;
    const near = cameraOut ? DEFAULT_NEAR_M : Math.max(DEFAULT_NEAR_M, toDoor * NEAR_AT_DOOR);
    return {
      ride: {
        camera: { position: toWorld(p, camera.position), target: toWorld(p, camera.target), fovDeg: camera.fov, near },
        rider: { visible: riderOut, position: toWorld(p, { x: f.x, y: 0, z: f.z }), heading: yawToHeading(p, f.yaw), cadenceRpm, speedMs: f.speed, grounded: f.grounded },
      },
      riderOut,
      cameraOut,
    };
  }
}

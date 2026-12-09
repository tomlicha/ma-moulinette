import type { GarageFrame } from './director';
import { cameraOutside, riderOutside, toWorld, yawToHeading, type Placement, type Vec3 } from './portal';

/** Un cadrage du garage (`render/garage/garage-camera.ts`, `CameraFrame`). */
export interface PortalCamera {
  fov: number;
  position: Vec3;
  target: Vec3;
}

/** Ce que la route dessine pour une image du départ (`RideView.drawDeparture`). */
export interface DepartureFrame {
  camera: { position: Vec3; target: Vec3; fovDeg: number };
  /** Avatar de la route : caché tant que le personnage est dans le garage. */
  rider: { visible: boolean; position: Vec3; heading: number; cadenceRpm: number; speedMs: number };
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
    return {
      ride: {
        camera: { position: toWorld(p, camera.position), target: toWorld(p, camera.target), fovDeg: camera.fov },
        rider: { visible: riderOut, position: toWorld(p, { x: f.x, y: 0, z: f.z }), heading: yawToHeading(p, f.yaw), cadenceRpm, speedMs: f.speed },
      },
      riderOut,
      cameraOut: cameraOutside(camera.position.z),
    };
  }
}

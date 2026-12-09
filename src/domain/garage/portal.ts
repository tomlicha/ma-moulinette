import { SPOTS } from './layout';

/**
 * La porte du garage donne sur le vrai monde (docs/superpowers/specs/2026-12-08-porte-sur-le-monde-design.md) : une
 * transformation rigide relie le garage au monde, ancrée sur la place du personnage au moment du passage (la caméra
 * franchit la porte), qui correspond au point 0 du trajet. Sans three.js : se teste seul.
 */

/** Une place dans le garage ; `yaw` 0 regarde +z (convention du metteur en scène). */
export interface GaragePose {
  x: number;
  z: number;
  yaw: number;
}

/** Une place dans le monde ; l'avant est (cos heading, sin heading) (`forwardOf`). */
export interface WorldAnchor {
  x: number;
  y: number;
  z: number;
  heading: number;
}

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface Placement {
  garage: GaragePose;
  world: WorldAnchor;
}

/** Plan de la porte du garage (layout.ts : la porte va de z -2 à -1.96). */
export const DOOR_PLANE_Z = -1.98;
/** Demi-longueur du vélo et marge : au-delà, il est tout entier dehors. */
export const RIDER_CLEAR_M = 0.95;
/** La caméra a passé la porte (son plan proche ne la coupe plus). */
export const CAMERA_CLEAR_M = 0.1;
/** Recul de la caméra de poursuite de la route (`render/core/ride-feel.ts`, vérifié égal par son test). */
export const CHASE_BACK_M = 4.4;

/** La place du personnage quand la caméra, `CHASE_BACK_M` derrière lui, passe la porte. */
export function passagePose(): GaragePose {
  return { x: SPOTS.exit.x, z: DOOR_PLANE_Z - CHASE_BACK_M - CAMERA_CLEAR_M, yaw: Math.PI };
}

/** Angle de l'avant du garage pour `yaw`, mesuré dans le plan (x, z) comme le cap du monde. */
const garageAngle = (yaw: number) => Math.atan2(Math.cos(yaw), Math.sin(yaw));

/** Rotation du garage vers le monde, dans le plan (x, z). */
const turn = (p: Placement) => p.world.heading - garageAngle(p.garage.yaw);

export function toWorld(p: Placement, v: Vec3): Vec3 {
  const t = turn(p);
  const dx = v.x - p.garage.x;
  const dz = v.z - p.garage.z;
  const c = Math.cos(t);
  const s = Math.sin(t);
  return { x: p.world.x + dx * c - dz * s, y: p.world.y + v.y, z: p.world.z + dx * s + dz * c };
}

export function yawToHeading(p: Placement, yaw: number): number {
  return garageAngle(yaw) + turn(p);
}

export function riderOutside(z: number): boolean {
  return z <= DOOR_PLANE_Z - RIDER_CLEAR_M;
}

export function cameraOutside(cameraZ: number): boolean {
  return cameraZ <= DOOR_PLANE_Z - CAMERA_CLEAR_M + 1e-9;
}

/**
 * Cadrage du garage selon la forme de l'écran (docs/design/accueil-garage.md) : toute la largeur du garage tient à
 * l'écran (le placard à gauche, la porte à droite), et assez de hauteur pour voir le sol sous les pieds au-dessus du
 * bouton « Rouler » et le haut de l'affiche sous la marque. Sans three.js : se teste seul.
 */

import { LOOK_AHEAD_M, type ChaseStart } from '../core/ride-feel';

export interface CameraFrame {
  fov: number;
  position: { x: number; y: number; z: number };
  target: { x: number; y: number; z: number };
}

/** Demi-largeur et demi-hauteur à voir autour de la cible, en m. */
export const HALF_WIDTH = 3.15;
export const HALF_HEIGHT = 1.45;
const FOV = 36;
const TARGET = { x: 0.15, y: 0.85, z: -0.9 };

export function garageCamera(aspect: number): CameraFrame {
  const t = Math.tan((FOV * Math.PI) / 360);
  const d = Math.max(HALF_WIDTH / (Math.max(0.3, aspect) * t), HALF_HEIGHT / t);
  // Un peu en plongée : la caméra est au-dessus de la cible, à hauteur d'yeux pour les petits écrans.
  return { fov: FOV, position: { x: TARGET.x, y: TARGET.y + d * 0.13, z: TARGET.z + d }, target: { ...TARGET } };
}

/**
 * La caméra de poursuite de la route, posée derrière le personnage du garage (cap `yaw` : 0 regarde la caméra du garage,
 * +z) : là où le plan du garage finit quand il part, pour que la route prenne le relais sans saut de cadrage
 * (docs/superpowers/specs/2026-12-08-garage-vers-sortie-design.md).
 */
export function chaseFrame(rider: { x: number; z: number; yaw: number }, pose: ChaseStart): CameraFrame {
  const fx = Math.sin(rider.yaw);
  const fz = Math.cos(rider.yaw);
  const position = { x: rider.x - fx * pose.backM, y: pose.upM, z: rider.z - fz * pose.backM };
  const reach = pose.backM + LOOK_AHEAD_M;
  const flat = Math.cos(pose.pitchRad) * reach;
  return {
    fov: pose.fovDeg,
    position,
    target: { x: position.x + fx * flat, y: position.y + Math.sin(pose.pitchRad) * reach, z: position.z + fz * flat },
  };
}

/** Entre deux cadrages : `k` de 0 (`a`) à 1 (`b`), borné. */
export function blendFrames(a: CameraFrame, b: CameraFrame, k: number): CameraFrame {
  const t = Math.min(1, Math.max(0, k));
  if (t === 0) return a;
  if (t === 1) return b;
  const mix = (u: number, v: number) => u + (v - u) * t;
  const vec = (u: CameraFrame['position'], v: CameraFrame['position']) => ({ x: mix(u.x, v.x), y: mix(u.y, v.y), z: mix(u.z, v.z) });
  return { fov: mix(a.fov, b.fov), position: vec(a.position, b.position), target: vec(a.target, b.target) };
}

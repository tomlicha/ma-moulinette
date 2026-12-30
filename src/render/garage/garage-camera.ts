/**
 * Cadrage du garage selon la forme de l'écran (docs/design/accueil-garage.md) : toute la largeur du garage tient à
 * l'écran (le placard à gauche, la porte à droite), et assez de hauteur pour voir le sol sous les pieds au-dessus du
 * bouton « Rouler » et le haut de l'affiche sous la marque. Sans three.js : se teste seul.
 */

import { cornersOf, OBJECTS, SCREEN_FACE, WALL_POSTERS, type Box, type Vec3 } from '../../domain/garage/layout';
import { LOOK_AHEAD_M, type ChaseStart } from '../core/ride-feel';

export interface CameraFrame {
  fov: number;
  position: { x: number; y: number; z: number };
  target: { x: number; y: number; z: number };
}

/** Demi-largeur et demi-hauteur à voir autour de la cible, en m. */
export const HALF_WIDTH = 3.15;
export const HALF_HEIGHT = 1.7;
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

/** Le personnage debout, pour le cadrer : demi-largeur, hauteur et demi-profondeur, en m. */
export const RIDER_BOX = { halfWidth: 0.3, height: 1.9, halfDepth: 0.2 } as const;
/** Marge autour de ce qu'on cadre, en part de l'écran. */
const MARGIN = 0.06;
/** Plongée de la caméra du vestiaire, comme celle du garage. */
const PLUNGE = 0.13;

export type GarageFocus = 'room' | 'rider' | 'sheet' | 'bike' | 'showcase' | 'computer' | 'wall';

/** Où tombe le point `p` sur l'écran de la caméra `c`, de 0 à 1 (x vers la droite, y vers le bas). */
function screenOf(c: CameraFrame, aspect: number, p: Vec3): { x: number; y: number } {
  const f = norm(sub(c.target, c.position));
  const r = norm({ x: -f.z, y: 0, z: f.x }); // f × haut
  const u = { x: r.y * f.z - r.z * f.y, y: r.z * f.x - r.x * f.z, z: r.x * f.y - r.y * f.x };
  const v = sub({ x: p[0], y: p[1], z: p[2] }, c.position);
  const depth = dot(v, f);
  const t = Math.tan((c.fov * Math.PI) / 360);
  return { x: (dot(v, r) / (depth * t * aspect) + 1) / 2, y: (1 - dot(v, u) / (depth * t)) / 2 };
}
type V = { x: number; y: number; z: number };
const sub = (a: V, b: V): V => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const dot = (a: V, b: V) => a.x * b.x + a.y * b.y + a.z * b.z;
const norm = (a: V): V => {
  const l = Math.hypot(a.x, a.y, a.z);
  return { x: a.x / l, y: a.y / l, z: a.z / l };
};

/**
 * La caméra du vestiaire (docs/superpowers/specs/2026-12-15-vestiaire-garage-design.md) : le personnage en pied à la place
 * `at`, le vélo sur son support, ou la vitrine des défis, dans la part gauche `freeShare` de l'écran que le panneau laisse libre. De face, un peu
 * en plongée comme le garage : on recule jusqu'à ce que tout tienne avec sa marge, le centre de ce qu'on cadre au milieu
 * de la part libre.
 */
export function focusFrame(aspect: number, focus: 'rider' | 'bike' | 'showcase', at: { x: number; z: number }, freeShare: number): CameraFrame {
  const box: Box =
    focus === 'bike'
      ? OBJECTS.bike
      : focus === 'showcase'
        ? OBJECTS.showcase
      : { min: [at.x - RIDER_BOX.halfWidth, 0, at.z - RIDER_BOX.halfDepth], max: [at.x + RIDER_BOX.halfWidth, RIDER_BOX.height, at.z + RIDER_BOX.halfDepth] };
  const corners = cornersOf(box);
  const centre = { x: (box.min[0] + box.max[0]) / 2, y: (box.min[1] + box.max[1]) / 2, z: (box.min[2] + box.max[2]) / 2 };
  // La vitrine, haut au mur : regardée de face, sans plongée (la caméra resterait sous la verrière).
  const back = norm({ x: 0, y: focus === 'showcase' ? 0 : PLUNGE, z: 1 });
  const t = Math.tan((FOV * Math.PI) / 360);
  const x0 = freeShare - 1; // le milieu de la part libre, en coordonnées d'écran de −1 à 1
  const frameAt = (d: number): CameraFrame => {
    const shift = -x0 * d * t * aspect;
    const aim = { x: centre.x + shift, y: centre.y, z: centre.z };
    return { fov: FOV, position: { x: aim.x + back.x * d, y: aim.y + back.y * d, z: aim.z + back.z * d }, target: aim };
  };
  const fits = (c: CameraFrame) =>
    corners.every((p) => {
      const s = screenOf(c, aspect, p);
      return s.x >= MARGIN && s.x <= freeShare - MARGIN && s.y >= MARGIN && s.y <= 1 - MARGIN;
    });
  let d = 0.5;
  while (d < 30 && !fits(frameAt(d))) d *= 1.01;
  return frameAt(d);
}

/**
 * Devant l'ordinateur (docs/design/ordinateur.md) : la dalle de face, sans plongée, sur 80 % de la largeur ou 78 % de la
 * hauteur ; l'écran de la page vient s'y poser (composition/garage-kit.ts).
 */
export function computerFrame(aspect: number): CameraFrame {
  const [x, y] = [0, 1].map((i) => (SCREEN_FACE.min[i]! + SCREEN_FACE.max[i]!) / 2) as [number, number];
  const [w, h] = [0, 1].map((i) => SCREEN_FACE.max[i]! - SCREEN_FACE.min[i]!) as [number, number];
  const t = Math.tan((FOV * Math.PI) / 360);
  const d = Math.max(w / (2 * t * Math.max(0.3, aspect) * 0.8), h / (2 * t * 0.78));
  const target = { x, y: y - 0.012, z: SCREEN_FACE.min[2] };
  return { fov: FOV, position: { ...target, z: target.z + d }, target };
}

/** La part de la hauteur d'écran laissée aux affiches du mur, de `top` à `bottom` (0 en haut, 1 en bas). */
export interface Band {
  top: number;
  bottom: number;
}
/** Sous le titre, au-dessus de la barre d'une sortie. */
export const WALL_BAND: Band = { top: 0.14, bottom: 0.74 };
/** Marge de chaque côté des affiches, en part de la largeur. */
const WALL_MARGIN = 0.04;

/**
 * Face au mur de droite, de niveau : assez loin pour que les quatre affiches tiennent en largeur et qu'une tienne dans la
 * bande, à la hauteur qui met leur centre au milieu de celle-ci.
 */
export function wallFrame(aspect: number, band: Band): CameraFrame {
  const [first, last] = [WALL_POSTERS[0]!, WALL_POSTERS.at(-1)!];
  const front = first.min[0];
  const z = (first.min[2] + last.max[2]) / 2;
  const t = Math.tan((FOV * Math.PI) / 360);
  const d = Math.max((last.max[2] - first.min[2]) / (2 * t * Math.max(0.3, aspect) * (1 - 2 * WALL_MARGIN)), (first.max[1] - first.min[1]) / (2 * t * (band.bottom - band.top)));
  const y = (first.min[1] + first.max[1]) / 2 - d * t * (1 - (band.top + band.bottom));
  return { fov: FOV, position: { x: front - d, y, z }, target: { x: front, y, z } };
}

/**
 * Le cadrage d'un point de vue : tout le garage, le personnage au vestiaire, sa fiche (`sheet` : le même cadrage, `at` étant
 * là où il se tient), le vélo, la vitrine, l'ordinateur, ou le mur des sorties (`band`).
 */
export function frameFor(focus: GarageFocus, aspect: number, at: { x: number; z: number }, freeShare: number, band: Band = WALL_BAND): CameraFrame {
  if (focus === 'computer') return computerFrame(aspect);
  if (focus === 'wall') return wallFrame(aspect, band);
  return focus === 'room' ? garageCamera(aspect) : focusFrame(aspect, focus === 'sheet' ? 'rider' : focus, at, freeShare);
}

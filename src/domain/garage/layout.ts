/**
 * Le plan du garage de l'accueil (docs/design/accueil-garage.md) : où sont les objets et où se tient le personnage.
 * En mètres, dans le repère de la vue 3D : x vers la droite de l'écran, y vers le haut, z vers la caméra ; le mur du fond
 * est en z = −2, le sol en y = 0. Un cap (`yaw`) de 0 regarde la caméra, π le mur du fond.
 *
 * Aucun import : la vue 3D place ses objets d'après ce plan, le metteur en scène (`director.ts`) y fait marcher le
 * personnage, et l'accueil y pose ses boutons.
 */

export type Vec3 = readonly [number, number, number];

/** Boîte alignée sur les axes : ce qu'occupe un objet (sert à le placer et à poser son bouton sur l'écran). */
export interface Box {
  min: Vec3;
  max: Vec3;
}

export const ROOM = { halfWidth: 3, back: -2, front: 2, height: 2.7 } as const;

/** Les objets qu'on peut toucher (le personnage, mobile, à part). */
export type GarageObject = 'locker' | 'board' | 'poster' | 'computer' | 'envelope' | 'door' | 'bike' | 'treadmill';

export const OBJECTS: Record<GarageObject, Box> = {
  // Le placard du matériel, contre le mur du fond à gauche ; ses portes regardent la caméra.
  locker: { min: [-2.6, 0, -2], max: [-1.85, 1.95, -1.5] },
  // Le tableau blanc, au mur du fond.
  board: { min: [-1.8, 1.0, -2], max: [-0.55, 1.9, -1.96] },
  // L'affiche du parcours, au mur, entre le personnage et la porte.
  poster: { min: [-0.02, 1.05, -2], max: [0.63, 1.98, -1.98] },
  // L'écran de l'ordinateur, sur le bureau, à droite et en avant : il ne cache pas la porte.
  computer: { min: [2.17, 0.78, -0.4], max: [2.73, 1.22, -0.2] },
  // L'enveloppe des nouveautés, posée sur le bureau.
  envelope: { min: [2.2, 0.76, -0.1], max: [2.44, 0.8, 0.06] },
  // La porte du garage, dans le mur du fond à droite : levée, on voit les amis sur leurs home trainers.
  door: { min: [0.8, 0, -2], max: [2.95, 2.1, -1.96] },
  // Le vélo sur son home trainer, de profil, roue avant vers la droite.
  bike: { min: [0.05, 0, -1.0], max: [1.7, 1.1, -0.35] },
  // Le tapis de course, à gauche, devant le tableau, dans la longueur : entier à l’écran sur les cinq appareils.
  treadmill: { min: [-1.98, 0, -0.55], max: [-0.53, 1.3, 0.2] },
};

/** Le bureau sous l'ordinateur (décor). */
export const DESK: Box = { min: [2.1, 0, -0.5], max: [2.82, 0.76, 0.1] };

/** Où se tient le personnage, et vers où il regarde. */
export interface Spot {
  x: number;
  z: number;
  yaw: number;
}

export type SpotId = 'home' | 'locker' | 'board' | 'bike' | 'poster' | 'computer' | 'door' | 'treadmill' | 'exit';

export const SPOTS: Record<SpotId, Spot> = {
  // Au repos : adossé au mur du fond, entre le tableau et l'affiche (il ne cache ni l'un ni l'autre), face à la caméra.
  home: { x: -0.28, z: -1.74, yaw: 0 },
  // Devant le placard ouvert.
  locker: { x: -2.22, z: -0.95, yaw: Math.PI },
  // Devant le tableau, la main droite sur sa moitié droite.
  board: { x: -1.15, z: -1.48, yaw: Math.PI },
  // Derrière le vélo, face au guidon, prêt à l'enjamber : du mur, il y va sans le traverser.
  bike: { x: -0.18, z: -0.6, yaw: Math.PI / 2 },
  // Entre l'affiche et la porte, tourné vers l'affiche.
  poster: { x: 0.8, z: -1.68, yaw: -2.1 },
  // Devant le bureau, à gauche de l'écran.
  computer: { x: 1.9, z: -0.55, yaw: 1.09 },
  // Devant la porte, sur le côté pour voir dehors.
  door: { x: 0.5, z: -1.4, yaw: 2.25 },
  // Derrière le tapis de course, face à la caméra.
  treadmill: { x: -1.26, z: -0.78, yaw: 0 },
  // Au milieu de la porte du garage, tourné vers dehors : là où il attend pour partir (docs/superpowers/specs/2026-12-08-garage-vers-sortie-design.md).
  exit: { x: 1.875, z: -1.5, yaw: Math.PI },
};

/** Les places des amis, dehors derrière la porte : leur boîte (pour leur nom à l'écran). */
export const VISITOR_PLACES: readonly Box[] = [
  { min: [1.25, 0, -4.2], max: [1.75, 1.65, -3.4] },
  { min: [2.15, 0, -4.8], max: [2.65, 1.65, -4.0] },
  { min: [3.0, 0, -4.2], max: [3.5, 1.65, -3.4] },
];

/** Ce qu'on range dans le placard et que le personnage installe. */
export type GarageItem = 'trainer' | 'hr' | 'footpod' | 'treadmill';

/** Centre d'une boîte. */
export const centerOf = (b: Box): Vec3 => [(b.min[0] + b.max[0]) / 2, (b.min[1] + b.max[1]) / 2, (b.min[2] + b.max[2]) / 2];

/** Les huit coins d'une boîte (pour la projeter à l'écran). */
export function cornersOf(b: Box): Vec3[] {
  const out: Vec3[] = [];
  for (const x of [b.min[0], b.max[0]]) for (const y of [b.min[1], b.max[1]]) for (const z of [b.min[2], b.max[2]]) out.push([x, y, z]);
  return out;
}

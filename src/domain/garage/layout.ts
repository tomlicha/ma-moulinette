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
  board: { min: [-1.75, 1.0, -2], max: [-0.35, 1.9, -1.96] },
  // L'affiche du parcours, au mur, au-dessus du vélo.
  poster: { min: [0.35, 1.05, -2], max: [1.05, 2.05, -1.98] },
  // L'écran de l'ordinateur, sur le bureau de droite.
  computer: { min: [2.12, 0.78, -1.86], max: [2.74, 1.22, -1.66] },
  // L'enveloppe des nouveautés, posée sur le bureau.
  envelope: { min: [2.16, 0.76, -1.56], max: [2.4, 0.8, -1.4] },
  // La porte du garage, dans le mur de droite : dehors, les autres roulent.
  door: { min: [2.96, 0, -1.3], max: [3, 2.1, 0.9] },
  // Le vélo sur son home trainer, de profil, roue avant vers la droite.
  bike: { min: [0.35, 0, -1.25], max: [2.0, 1.1, -0.6] },
  // Le tapis de course, à gauche, devant le tableau, dans la longueur : entier à l’écran sur les cinq appareils.
  treadmill: { min: [-1.98, 0, -0.55], max: [-0.53, 1.3, 0.2] },
};

/** Le bureau sous l'ordinateur (décor). */
export const DESK: Box = { min: [2.05, 0, -2], max: [2.85, 0.76, -1.4] };

/** Où se tient le personnage, et vers où il regarde. */
export interface Spot {
  x: number;
  z: number;
  yaw: number;
}

export type SpotId = 'home' | 'locker' | 'board' | 'bike' | 'poster' | 'computer' | 'door' | 'treadmill';

export const SPOTS: Record<SpotId, Spot> = {
  // Au repos : adossé au mur du fond, entre le tableau et l'affiche (il ne cache ni l'un ni l'autre), face à la caméra.
  home: { x: 0, z: -1.74, yaw: 0 },
  // Devant le placard ouvert.
  locker: { x: -2.22, z: -0.95, yaw: Math.PI },
  // Devant le tableau, la main droite sur sa moitié droite.
  board: { x: -1.15, z: -1.48, yaw: Math.PI },
  // Derrière le vélo, face au guidon, prêt à l'enjamber : du mur, il y va sans le traverser.
  bike: { x: 0.12, z: -0.85, yaw: Math.PI / 2 },
  // À droite de l'affiche, tourné vers elle, sans la cacher.
  poster: { x: 1.28, z: -1.7, yaw: -2.05 },
  // Devant le bureau, à gauche de l'écran.
  computer: { x: 1.85, z: -1.5, yaw: 1.99 },
  // Devant la porte du garage.
  door: { x: 2.55, z: -0.35, yaw: Math.PI / 2 },
  // Derrière le tapis de course, face à la caméra.
  treadmill: { x: -1.26, z: -0.78, yaw: 0 },
};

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

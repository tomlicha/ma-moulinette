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

export const ROOM = { halfWidth: 3, back: -2, front: 2, height: 2.5 } as const;

/** Les objets qu'on peut toucher (le personnage, mobile, à part). */
export type GarageObject = 'wardrobe' | 'board' | 'poster' | 'computer' | 'envelope' | 'door' | 'bike' | 'shoes' | 'posterPrev' | 'posterNext' | 'showcase' | 'records' | 'rides';

export const OBJECTS: Record<GarageObject, Box> = {
  // La penderie, adossée au mur de gauche ; ses portes regardent la pièce (+x). Assez en avant pour ne pas mordre sur
  // l’affiche (garage-camera.test.ts).
  wardrobe: { min: [-3, 0, -1.5], max: [-2.58, 2.15, -0.82] },
  // Le tableau blanc, au mur du fond, à gauche de la porte : grand, il porte la séance du jour.
  board: { min: [-1.4, 0.66, -2], max: [-0.26, 1.6, -1.96] },
  // La vitrine, au mur au-dessus du tableau, de sa largeur (choix de Tom, 15/12/2026) : les défis en bas…
  showcase: { min: [-1.43, 1.65, -2], max: [-0.23, 2.06, -1.8] },
  // … et à l'étage, sous la verrière, le Hall of fame (choix de Tom, 30/12/2026).
  records: { min: [-1.43, 2.06, -2], max: [-0.23, 2.46, -1.8] },
  // La grande affiche du parcours, au mur du fond à gauche.
  poster: { min: [-2.65, 0.58, -2], max: [-1.51, 2.18, -1.95] },
  // Les flèches ‹ › dessinées sur l'affiche.
  posterPrev: { min: [-2.59, 1.54, -1.96], max: [-2.37, 1.76, -1.94] },
  posterNext: { min: [-1.79, 1.54, -1.96], max: [-1.57, 1.76, -1.94] },
  // L'écran de l'ordinateur, sur le bureau, à droite et en avant : il ne cache pas la porte.
  computer: { min: [2.11, 0.81, -0.4], max: [2.81, 1.25, -0.2] },
  // L'enveloppe des nouveautés, posée sur le bureau.
  envelope: { min: [2.2, 0.76, -0.1], max: [2.44, 0.8, 0.06] },
  // La porte du garage, dans le mur du fond à droite : levée sur la route, où sont les amis.
  door: { min: [0.05, 0, -2], max: [2.92, 2.34, -1.96] },
  // Le vélo sur son petit support, de profil devant la porte, roue avant vers la droite.
  bike: { min: [0.23, 0, -1.0], max: [1.88, 1.1, -0.35] },
  // Les chaussures de course sur leur paillasson, devant le banc.
  shoes: { min: [-1.73, 0, 0.07], max: [-0.87, 0.25, 0.49] },
  // Les affiches des sorties, au mur de droite.
  rides: { min: [2.96, 1.29, -1.84], max: [3, 2, -0.45] },
};

/**
 * Les quatre affiches du mur de droite, les sorties de groupe (docs/superpowers/specs/2026-12-30-sorties-au-mur-design.md) :
 * 0,56 × 0,784 m, de gauche à droite vues de face, donc vers +z. Elles partent près du coin du fond, sans le toucher : au
 * repos, les trois premières se voient aussi sur ordinateur et tablette.
 */
const wallPlace = (z: number): Box => ({ min: [ROOM.halfWidth - 0.04, 1.208, z - 0.28], max: [ROOM.halfWidth, 1.992, z + 0.28] });
export const WALL_POSTERS: readonly Box[] = [0, 1, 2, 3].map((i) => wallPlace(-1.54 + i * 0.6));

/**
 * Les places du mur. `alone` : une seule affiche (« Proposer », aucune sortie), qui glisse du coin vers le milieu à mesure
 * qu'on se tourne vers le mur (`facing`, de 0 à 1). Au repos, au milieu, le bouton du son la cacherait sur téléphone.
 */
export function wallPlaces(alone: boolean, facing: number): readonly Box[] {
  if (!alone || facing === 0) return WALL_POSTERS;
  const rest = (WALL_POSTERS[0]!.min[2] + WALL_POSTERS[0]!.max[2]) / 2;
  const middle = (WALL_POSTERS[0]!.min[2] + WALL_POSTERS[3]!.max[2]) / 2;
  return [wallPlace(rest + (middle - rest) * facing), ...WALL_POSTERS.slice(1)];
}

/** Le bureau sous l'ordinateur (décor). */
/** La dalle de cet écran, au format large : le trajet s'y dessine en petit, et l'écran de la page s'ouvre dessus. */
export const SCREEN_FACE: Box = { min: [2.13, 0.84, -0.281], max: [2.79, 1.24, -0.281] };
export const DESK: Box = { min: [2.04, 0, -0.52], max: [2.86, 0.76, 0.1] };

/**
 * Le banc devant l'affiche (décor), qu'on contourne. Décalé vers le centre pour dégager la penderie : le personnage s'y
 * habille face à la caméra, et un banc plus à gauche lui cacherait les jambes.
 */
export const BENCH: Box = { min: [-1.32, 0, -0.45], max: [-0.12, 0.49, -0.05] };

/** Où se tient le personnage, et vers où il regarde. */
export interface Spot {
  x: number;
  z: number;
  yaw: number;
}

export type SpotId = 'home' | 'wardrobe' | 'dressing' | 'board' | 'showcase' | 'bike' | 'grab' | 'poster' | 'computer' | 'door' | 'shoes' | 'exit';

export const SPOTS: Record<SpotId, Spot> = {
  // Au repos : adossé au montant gauche de la porte, face à la caméra.
  home: { x: 0, z: -1.74, yaw: 0 },
  // Devant la penderie ouverte, tournée vers elle.
  wardrobe: { x: -2.09, z: -1.16, yaw: -Math.PI / 2 },
  // Devant la penderie, face à la caméra : là où il s'habille (vestiaire). Même place que `wardrobe`, retourné vers la pièce.
  dressing: { x: -2.09, z: -1.16, yaw: 0 },
  // Devant le tableau, la main droite sur sa moitié droite.
  board: { x: -0.8, z: -1.48, yaw: Math.PI },
  // Contre le vélo, côté porte, à hauteur du pédalier et face au guidon : il le prend là où il est, sans le tirer en
  // arrière, et part droit vers la porte. Du mur, il y va sans le traverser.
  bike: { x: 1.06, z: -1, yaw: Math.PI / 2 },
  // Pour partir : à hauteur du guidon (`BIKE_AHEAD_M` en avant du pédalier), les deux mains aux cocottes.
  grab: { x: 1.355, z: -1, yaw: Math.PI / 2 },
  // À droite de la vitrine, entre le tableau et la porte, tourné vers elle : il la regarde sans passer devant la caméra.
  showcase: { x: 0.15, z: -1.3, yaw: -2.1 },
  // À droite de l'affiche, tourné vers elle.
  poster: { x: -1.4, z: -1.5, yaw: -2.2 },
  // Devant le bureau, à gauche de l'écran.
  computer: { x: 1.9, z: -0.55, yaw: 1.09 },
  // Devant la porte, sur le côté pour voir dehors.
  door: { x: 0.5, z: -1.4, yaw: 2.25 },
  // À côté du paillasson, tourné vers les chaussures.
  shoes: { x: -0.65, z: 0.15, yaw: -1.35 },
  // Au milieu de la porte du garage, tourné vers dehors : là où il attend pour partir (docs/superpowers/specs/2026-12-08-garage-vers-sortie-design.md).
  exit: { x: 1.875, z: -1.5, yaw: Math.PI },
};

/** Les places des amis, dehors derrière la porte : leur boîte (pour leur nom à l'écran). */
export const VISITOR_PLACES: readonly Box[] = [
  { min: [0.7, 0, -4.9], max: [1.2, 1.65, -4.1] },
  { min: [1.7, 0, -5.8], max: [2.2, 1.65, -5.0] },
  { min: [2.55, 0, -4.6], max: [3.05, 1.65, -3.8] },
];

/** Les appareils que le personnage installe, au vélo ou aux chaussures. */
export type GarageItem = 'trainer' | 'hr' | 'footpod' | 'treadmill';

/** Centre d'une boîte. */
export const centerOf = (b: Box): Vec3 => [(b.min[0] + b.max[0]) / 2, (b.min[1] + b.max[1]) / 2, (b.min[2] + b.max[2]) / 2];

/** Les huit coins d'une boîte (pour la projeter à l'écran). */
export function cornersOf(b: Box): Vec3[] {
  const out: Vec3[] = [];
  for (const x of [b.min[0], b.max[0]]) for (const y of [b.min[1], b.max[1]]) for (const z of [b.min[2], b.max[2]]) out.push([x, y, z]);
  return out;
}

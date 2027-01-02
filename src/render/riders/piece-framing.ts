import type { Slot, WardrobeSport } from '../../domain/progress/wardrobe/pieces';
import { BIKE_NODE, BONE, type RegionName } from '../core/asset-contract';
import { FOLLOWS, type Kit } from '../core/region-material';

/**
 * La photo d'une pièce du vestiaire, seule (docs/superpowers/specs/2026-12-15-vestiaire-garage-design.md) : les zones du
 * vrai modèle qu'elle habille (tout le reste est masqué), sur quel personnage (debout pour les vêtements, le cycliste pour
 * son casque et ses chaussures, le vélo pour ses pièces), vue de quelle direction (l'avant du personnage est vers +Z, sa
 * droite vers -X) ; la caméra se cadre ensuite sur les sommets mêmes de la pièce.
 */
export interface Framing {
  regions: readonly RegionName[];
  figure: WardrobeSport;
  /** D'où on la regarde, depuis son centre. */
  view: readonly [number, number, number];
  /** L'écusson du maillot fait partie de la photo. */
  logo: boolean;
  /**
   * Seuls les sommets portés surtout par ces os : une chaussure, pas la paire ; le maillot sans les chaussures et
   * chaussettes du modèle qui reprennent ses couleurs.
   */
  bones?: readonly string[];
  /** Seuls les maillages sous ce nœud du vélo (une roue, un bidon). */
  under?: string;
  /** Seuls les sommets dans cette boîte, en mètres autour du personnage (le poste de pilotage du vélo). */
  within?: { min: readonly [number, number, number]; max: readonly [number, number, number] };
  /**
   * Une forme générique à la place du personnage, peinte de la couleur de `regions[0]` : la chaussette, que le modèle
   * n'a pas sous la chaussure.
   */
  stand?: 'sock';
}

const GLASSES: readonly RegionName[] = ['lens', 'eyewear', 'lensHalf', 'eyewearHalf', 'lensRound', 'eyewearRound'];

/** La coque d'origine et les autres, avec les sangles. */
const HELMET: readonly RegionName[] = ['helmet', 'helmetAlt', 'badge', 'liner', 'helmetLiner', 'shell', 'shellAlt', 'shellCore', 'visor', 'leather', 'thread', 'fluoPink', 'fluoYellow'];

const UPPER = [BONE.pelvis, BONE.spine, BONE.chest, BONE.neck, BONE.upperArmL, BONE.forearmL, BONE.upperArmR, BONE.forearmR];

/** Les zones du modèle de vélo entier : une roue ou un bidon les mêlent, le nœud du cadrage les isole. */
const BIKE_REGIONS: readonly RegionName[] = ['rubber', 'gum', 'carbon', 'alloy', 'steel', 'chrome', 'decal', 'frame', 'frameAlt'];

type Own = Pick<Framing, 'regions' | 'view' | 'bones' | 'under' | 'within' | 'stand'> & { figure: WardrobeSport | 'sport' };

const OWN: Record<Slot, Own> = {
  jersey: { regions: ['jersey', 'jerseyAlt', 'jerseyAccent'], figure: 'run', view: [0.35, 0.12, 1], bones: UPPER },
  shorts: { regions: ['shorts', 'shortsBand'], figure: 'run', view: [0.3, 0.1, 1] },
  helmet: { regions: HELMET, figure: 'sport', view: [0.7, 0.35, 1] },
  helmetmodel: { regions: HELMET, figure: 'sport', view: [0.7, 0.35, 1] },
  leather: { regions: HELMET, figure: 'sport', view: [0.7, 0.35, 1] },
  glasses: { regions: GLASSES, figure: 'sport', view: [0.45, 0.1, 1] },
  lens: { regions: GLASSES, figure: 'sport', view: [0.3, 0.05, 1] },
  // Toute la chaussure du pied droit : ses accents au maillot, son contrefort, ses câbles et molettes.
  shoe: { regions: ['shoe', 'sole', 'jersey', 'carbon', 'steel', 'alloy', 'runUpper', 'runFoam'], figure: 'sport', view: [-1, 0.35, 0.25], bones: [BONE.footR] },
  sock: { regions: ['sock'], figure: 'run', view: [-1, 0.3, 0.55], stand: 'sock' },
  glove: { regions: ['glove'], figure: 'bike', view: [-0.6, 0.5, 1], bones: [BONE.handR] },
  // Le vélo entier : route ou triathlon.
  bike: { regions: [...BIKE_REGIONS, 'tape', 'saddle'], figure: 'bike', view: [-1, 0.12, 0.05] },
  frame: { regions: ['frame', 'frameAlt', 'decal'], figure: 'bike', view: [-1, 0.12, 0.05] },
  // La guidoline sur tout le guidon : cintre, potence et cocottes, au-dessus de la roue et devant le tube de direction.
  tape: { regions: ['tape', 'carbon', 'rubber', 'gum', 'chrome'], figure: 'bike', view: [-0.5, 0.55, 1], within: { min: [-0.4, 0.7, 0.42], max: [0.4, 1.1, 0.9] } },
  saddle: { regions: ['saddle'], figure: 'bike', view: [-1, 0.5, 0.35] },
  // Le pneu sur sa roue : la roue avant entière.
  tyre: { regions: BIKE_REGIONS, figure: 'bike', view: [-1, 0.1, 0.12], under: BIKE_NODE.frontWheel },
  // Les roues achetées : la jante haute se lit sur la roue avant.
  wheels: { regions: BIKE_REGIONS, figure: 'bike', view: [-1, 0.1, 0.12], under: BIKE_NODE.frontWheel },
  // La roue avant : à rayons ou à bâtons.
  frontwheel: { regions: BIKE_REGIONS, figure: 'bike', view: [-1, 0.1, 0.12], under: BIKE_NODE.frontWheel },
  // La roue arrière, du côté sans cassette : à rayons ou pleine.
  wheel: { regions: BIKE_REGIONS, figure: 'bike', view: [1, 0.1, -0.12], under: BIKE_NODE.rearWheel },
  frontbottle: { regions: BIKE_REGIONS, figure: 'bike', view: [-1, 0.4, 0.5], under: BIKE_NODE.frontBottle },
  rearbottle: { regions: BIKE_REGIONS, figure: 'bike', view: [-1, 0.3, -0.45], under: BIKE_NODE.rearBottle },
};

export function framingOf(slot: Slot, sport: WardrobeSport, helmetModel?: Kit['helmetModel']): Framing {
  const { figure, ...own } = OWN[slot];
  // La queue pointue du casque de 1989 ne se voit que de profil.
  const view = own.regions === HELMET && helmetModel === 'tt89' ? ([1, 0.3, 0.2] as const) : own.view;
  // À pied, `liner` est la doublure des chaussures : la casquette s'y photographiait en pied, grosse comme un point.
  const regions = own.regions === HELMET && sport === 'run' ? own.regions.filter((r) => r !== 'liner') : own.regions;
  return { ...own, regions, view, figure: figure === 'sport' ? sport : figure, logo: slot === 'jersey' };
}

/**
 * La part de la tenue `kit` qui change la photo de la pièce : les couleurs de ses zones (et de celles qu'elles suivent),
 * le modèle de lunettes porté, l'écusson du maillot, et sur le vélo son modèle et ses options. Le reste n'y paraît pas : la photo d'une pièce ne se refait pas
 * quand une autre change.
 */
export function pieceKit(kit: Kit, f: Framing): Kit {
  const keys = new Set<string>();
  for (const r of f.regions) {
    keys.add(r);
    const followed = FOLLOWS[r];
    if (followed) keys.add(followed);
    if (r === 'runUpper') keys.add('shoe').add('jersey');
    if (GLASSES.includes(r)) keys.add('glasses');
    if (r === 'shell') keys.add('helmetModel');
    if (r === 'jersey') keys.add('dots');
  }
  if (f.logo) keys.add('logo');
  if (f.figure === 'bike') keys.add('bike').add('wheels').add('batons').add('disc').add('frontBottle').add('rearBottle');
  return Object.fromEntries(Object.entries(kit).filter(([k]) => keys.has(k))) as Kit;
}

/**
 * Où mettre la caméra (champ vertical `fovDeg`) pour voir, depuis la direction `view`, une pièce de centre `center` qui
 * tient dans une sphère de rayon `radius` : assez loin pour que la sphère entière tienne dans l'image, sans plus.
 */
export function shotPose(center: readonly [number, number, number], radius: number, view: readonly [number, number, number], fovDeg: number): [number, number, number] {
  const length = Math.hypot(...view) || 1;
  const distance = (radius / Math.sin((fovDeg * Math.PI) / 360)) * 1.04;
  return [0, 1, 2].map((i) => center[i]! + (view[i]! / length) * distance) as [number, number, number];
}

/**
 * La sphère qui contient les points `points` (x, y, z à la suite) : centrée sur leur boîte. Sans point (aucune face de la
 * pièce gardée), une erreur : la case garde alors le dessin plutôt qu'une photo vide.
 */
export function sphereOf(points: readonly number[]): { center: [number, number, number]; radius: number } {
  if (points.length < 3) throw new Error('vestiaire : pièce sans face à photographier');
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < points.length; i += 3)
    for (let k = 0; k < 3; k++) {
      min[k] = Math.min(min[k]!, points[i + k]!);
      max[k] = Math.max(max[k]!, points[i + k]!);
    }
  const center = [0, 1, 2].map((k) => (min[k]! + max[k]!) / 2) as [number, number, number];
  let r2 = 0;
  for (let i = 0; i < points.length; i += 3) r2 = Math.max(r2, (points[i]! - center[0]) ** 2 + (points[i + 1]! - center[1]) ** 2 + (points[i + 2]! - center[2]) ** 2);
  return { center, radius: Math.sqrt(r2) || 0.1 };
}

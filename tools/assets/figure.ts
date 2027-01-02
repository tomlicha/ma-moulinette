/**
 * Ce qui distingue les deux personnages (src/shared/figure.ts) : la tête (modelée, heads/) et le torse, cou compris.
 * Le torse de `f` part de photos de cyclistes : épaules et cou plus fins, taille marquée, poitrine.
 */
import type { Figure } from '../../src/shared/figure.ts';
import type { V3 as CageV3 } from './cage.ts';
import { TORSO_M } from './cages/torso-m.ts';
import { TORSO_F } from './cages/torso-f.ts';
import type { Bump } from './mesh.ts';

type V3 = [number, number, number];
type Keys = [number, number][];

export interface TorsoShape {
  /** Demi-largeur du buste le long de son axe (depuis le bas du bassin), puis au bout, au-dessus de la base du cou. */
  width: Keys;
  widthEnd: number;
  /** Demi-épaisseurs vers le ventre et vers le dos, mêmes abscisses. */
  front: Keys;
  frontEnd: number;
  back: Keys;
  backEnd: number;
  /** Pectoraux, ou poitrine. */
  chest: Bump[];
  /** Deltoïde : demi-axes (vers l'extérieur, le long du bras, vers l'avant). */
  deltoid: V3;
  /**
   * Arrière de l'épaule, entre le dos et le bras : sans lui, un sillon sépare le bras du buste, très visible de dos.
   * `side` et `back` : son centre, à côté de la colonne et en arrière d'elle ; `radii` : vers l'extérieur, le haut, l'arrière.
   */
  rearShoulder: { side: number; back: number; radii: V3 };
  /** Trapèze : part de la demi-largeur d'épaules, demi-hauteur, demi-profondeur. */
  trapezius: V3;
  /** Échelle du cou, et sa pomme d'Adam. */
  neck: number;
  /**
   * Debout, l'axe du cou penche vers l'avant : il part en arrière de l'articulation (les vertèbres sont à l'arrière du
   * buste) et monte vers le crâne ; ce recul, en m. Sur le vélo, la pose couche déjà le cou.
   */
  neckBack: number;
  adamsApple: boolean;
  /** Genou affiné : part retirée à son rayon (plus devant que sur les côtés), 0 par défaut. */
  kneeSlim?: number;
  /** Relief des muscles du cou (sterno-cléido-mastoïdiens), 1 par défaut. */
  neckRelief?: number;
  /**
   * Demi-cage du buste (cages/torso.ts) dans le repère du tronc, `[côté, s, avant]` : présente, elle remplace le tube
   * et le trapèze (les profils ci-dessus ne servent plus qu'aux zones du maillot et au repli).
   */
  cage?: CageV3[][];
  /** Épaisseur des bras : facteurs sur leur profil (avatar.ts). */
  arm: ArmShape;
}

/** Facteurs sur le profil du bras : haut du bras, avant-bras, et poignet (qui doit rester raccordé à la main). */
export interface ArmShape {
  /** De combien le haut du bras et le deltoïde sont rentrés vers l'axe (m), sans déplacer l'épaule du squelette. */
  inset: number;
  upper: number;
  forearm: number;
  wrist: number;
}

export interface FaceShape {
  /** Tête modelée à la main (heads/head-m.glb, head-f.glb) : traits, peinture, coupe. */
  head: Figure;
  /** Yeux : demi-écart des centres, rayon des globes (m), rayon de l'iris (angle autour du regard) et sa couleur. */
  eye: { x: number; radius: number; iris: number; colour: number };
  /** La ligne des lèvres : hauteur au milieu, demi-largeur, et ce dont les commissures remontent. */
  mouth: { y: number; half: number; smile: number };
  /** Couleur des cheveux, pour la queue de cheval (la coupe porte la sienne). */
  hairColour: number;
  ponytail: boolean;
  /**
   * Profondeurs (repère de la tête, m) entre lesquelles le passage en douceur du cou à la tête (côtés, nuque) rend la place
   * à la fusion sous le menton. Trop en avant, la mâchoire se creuse et la jugulaire se tord ; trop en arrière, le côté du
   * cou garde un relief. Le cou de la femme, plus fin que sa tête modelée, demande de passer plus en avant.
   */
  nape: [number, number];
}

export interface FigureShape {
  torso: TorsoShape;
  face: FaceShape;
}

const MALE: FigureShape = {
  torso: {
    width: [[0, 0.088], [0.05, 0.122], [0.12, 0.134], [0.2, 0.132], [0.28, 0.132], [0.36, 0.141], [0.45, 0.153], [0.53, 0.152], [0.58, 0.133], [0.625, 0.095]],
    widthEnd: 0.055,
    front: [[0, 0.068], [0.06, 0.084], [0.12, 0.092], [0.23, 0.087], [0.32, 0.09], [0.45, 0.102], [0.53, 0.1], [0.6, 0.074]],
    frontEnd: 0.042,
    back: [[0, 0.068], [0.06, 0.085], [0.14, 0.088], [0.23, 0.083], [0.32, 0.086], [0.45, 0.097], [0.54, 0.099], [0.62, 0.074]],
    backEnd: 0.042,
    chest: [
      { s: 0.5, theta: 0.5, h: 0.003, ws: 0.06, wt: 0.45 }, // pectoraux
      { s: 0.5, theta: -0.5, h: 0.003, ws: 0.06, wt: 0.45 },
    ],
    deltoid: [0.031, 0.07, 0.047],
    rearShoulder: { side: 0.136, back: 0.028, radii: [0.046, 0.07, 0.044] },
    trapezius: [0.82, 0.052, 0.062],
    neck: 0.93,
    kneeSlim: 0.12,
    neckBack: 0.018,
    adamsApple: true,
    cage: TORSO_M,
    // Bras d'un cycliste bien bâti (tour de bras d'environ 33 cm) : Tom le veut nettement épais.
    arm: { inset: 0.015, upper: 1.16, forearm: 1.28, wrist: 1 },
  },
  face: { head: 'm', eye: { x: 0.0323, radius: 0.01364, iris: 0.539, colour: 0x407a86 }, mouth: { y: -0.0616, half: 0.0262, smile: 0.004 }, hairColour: 0x62361e, ponytail: false, nape: [-0.03, 0.02] },
};

const FEMALE: FigureShape = {
  torso: {
    // Le bassin (jusqu'à 0,14) ne change pas : les jambes s'y raccordent comme chez le cycliste.
    width: [[0, 0.088], [0.05, 0.122], [0.12, 0.134], [0.2, 0.124], [0.28, 0.116], [0.36, 0.126], [0.45, 0.138], [0.53, 0.138], [0.58, 0.122], [0.625, 0.087]],
    widthEnd: 0.05,
    front: [[0, 0.068], [0.06, 0.084], [0.12, 0.092], [0.23, 0.081], [0.32, 0.083], [0.45, 0.096], [0.53, 0.094], [0.6, 0.068]],
    frontEnd: 0.038,
    back: [[0, 0.068], [0.06, 0.085], [0.14, 0.088], [0.23, 0.079], [0.32, 0.081], [0.45, 0.089], [0.54, 0.091], [0.62, 0.068]],
    backEnd: 0.038,
    chest: [
      { s: 0.455, theta: 0.42, h: 0.034, ws: 0.05, wt: 0.36 }, // poitrine, sous le maillot
      { s: 0.455, theta: -0.42, h: 0.034, ws: 0.05, wt: 0.36 },
    ],
    deltoid: [0.023, 0.061, 0.036],
    rearShoulder: { side: 0.112, back: 0.022, radii: [0.04, 0.062, 0.036] },
    trapezius: [0.76, 0.043, 0.055],
    neckRelief: 0, // cou lisse : trois bosses par côté, sur un cou plus fin, s'y lisaient en bosses
    neck: 0.78, // cou de femme : 31 à 33 cm de tour contre 38 à 40 pour l'homme ; plus large, il débordait de la mâchoire
    neckBack: 0, // reculé, le dessous de la mâchoire modelée dépassait de la gorge : un cran sous le menton
    adamsApple: false,
    // La cage porte la forme visible ; les profils et les bosses de poitrine ci-dessus restent la référence du tube
    // (zones du maillot, repli sans cage).
    cage: TORSO_F,
    arm: { inset: 0.023, upper: 0.94, forearm: 1.04, wrist: 0.91 }, // plus fins que ceux de l'homme (Tom : trop costauds pour une femme)
  },
  face: { head: 'f', eye: { x: 0.0329, radius: 0.01452, iris: 0.535, colour: 0x7a502a }, mouth: { y: -0.0536, half: 0.0245, smile: 0.0035 }, hairColour: 0x6c3a1e, ponytail: true, nape: [-0.012, 0.045] },
};

export const FIGURE: Record<Figure, FigureShape> = { m: MALE, f: FEMALE };

/**
 * Ce qui distingue les deux personnages (src/shared/figure.ts) : le visage (oreilles et yeux exclus), les cheveux et
 * le torse, cou compris. Les valeurs de `m` sont celles du personnage d'origine, à l'identique : ses fichiers ne
 * changent pas d'un octet. Celles de `f` partent de photos de cyclistes : épaules et cou plus fins, taille marquée,
 * poitrine, mâchoire et menton plus étroits, arcades effacées, nez plus fin, lèvres plus pleines, queue de cheval.
 */
import type { Figure } from '../../src/shared/figure.ts';
import type { V3 as CageV3 } from './cage.ts';
import { FEATURES_F, HEAD_F, LIPS_F, NOSE_F } from './cages/head-f.ts';
import { FEATURES_M, HEAD_M, LIPS_M, NOSE_M } from './cages/head-m.ts';
import { TORSO_M } from './cages/torso-m.ts';
import { TORSO_F } from './cages/torso-f.ts';
import type { CageFeatures } from './cages/head-cage.ts';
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
  /** Trapèze : part de la demi-largeur d'épaules, demi-hauteur, demi-profondeur. */
  trapezius: V3;
  /** Échelle du cou, et sa pomme d'Adam. */
  neck: number;
  adamsApple: boolean;
  /** Relief des muscles du cou (sterno-cléido-mastoïdiens), 1 par défaut. */
  neckRelief?: number;
  /**
   * Demi-cage du buste (cages/torso.ts) dans le repère du tronc, `[côté, s, avant]` : présente, elle remplace le tube
   * et le trapèze (les profils ci-dessus ne servent plus qu'aux zones du maillot et au repli).
   */
  cage?: CageV3[][];
  /** Épaisseur des bras (facteur sur leur profil) ; par défaut celle de l'homme (`CHUNK.arm`, avatar.ts). */
  arm?: number;
}

export interface FaceShape {
  /** Masse du visage (demi-axes), sous le crâne. */
  mass: V3;
  /** Mâchoire : demi-axes de la masse ; angle de la mandibule (centre, demi-axes). */
  jaw: V3;
  jawAngle: { c: V3; r: V3 };
  chin: { c: V3; r: V3 };
  /** Arcades sourcilières : capsule d'un bout à l'autre, rayons. */
  brow: { a: V3; b: V3; ra: number; rb: number };
  /** Épaisseur des sourcils, relative, et montée de leur arc (m). */
  browWeight: number;
  browLift: number;
  /** Épaisseur de la ligne des cils, relative. */
  lashWeight: number;
  /** Échelle du nez (dos, pointe, ailes, narines), autour de sa racine. */
  nose: number;
  /** Épaisseur des lèvres, relative. */
  lips: number;
  /** Ligne des cheveux, en fonction de l'angle autour du crâne (0 devant, π derrière). */
  hairline: Keys;
  /** Épaisseur de la coque des cheveux. */
  hair: number;
  /**
   * Coupe en volume (sinon, la coque mince `hair`) : épaisseur autour du crâne en fonction de l'angle (0 devant, π
   * derrière), et sur le dessus. Sous le casque ou la casquette, la coupe s'écrase jusqu'à la coque mince.
   */
  hairVolume?: { around: Keys; top: number };
  ponytail: boolean;
  /**
   * Demi-cage du visage et du crâne (cages/), points sur la surface voulue : présente, elle remplace les volumes
   * ci-dessus (masse, mâchoire, menton, arcades, nez, lèvres) ; les paupières, la fente des lèvres et les narines
   * restent des découpes (head.ts).
   */
  cage?: CageV3[][];
  /** Demi-cage du nez, fondue sur le visage de la cage. */
  noseCage?: CageV3[][];
  /** Demi-cage des lèvres, fondue sur le visage de la cage. */
  lipsCage?: CageV3[][];
  /** Détails creusés et peints sur le visage en cage (fente des lèvres, narines, sillon des ailes…). */
  features?: CageFeatures;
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
    deltoid: [0.041, 0.076, 0.05],
    trapezius: [0.82, 0.052, 0.062],
    neck: 1,
    adamsApple: true,
    cage: TORSO_M,
  },
  face: {
    mass: [0.051, 0.064, 0.062],
    jaw: [0.052, 0.05, 0.062],
    jawAngle: { c: [0.0505, -0.062, -0.002], r: [0.0155, 0.024, 0.022] },
    chin: { c: [0, -0.0952, 0.0735], r: [0.023, 0.0135, 0.015] },
    brow: { a: [0, 0.026, 0.0882], b: [0.044, 0.024, 0.0755], ra: 0.0065, rb: 0.005 },
    browWeight: 1,
    browLift: 0,
    lashWeight: 1,
    nose: 1,
    lips: 1,
    hairline: [
      [0, 0.074], // front : une lisière presque droite
      [0.45, 0.073],
      [0.72, 0.066], // léger recul aux tempes
      [0.98, 0.04],
      [1.16, 0.012],
      [1.26, 0.006], // pattes, devant les oreilles
      [1.37, 0.009],
      [1.5, 0.028], // contour au-dessus de l'oreille
      [1.9, 0.031],
      [2.35, -0.018],
      [2.8, -0.044], // nuque
      [Math.PI, -0.047],
    ],
    hair: 0.0035,
    // Cheveux courts d'homme : du volume dessus, un peu de hauteur devant, les côtés et la nuque courts.
    hairVolume: {
      around: [
        [0, 0.012],
        [0.6, 0.011],
        [0.95, 0.004], // tempes et côtés courts : les branches des lunettes y passent
        [1.95, 0.004],
        [2.5, 0.0065],
        [Math.PI, 0.007], // arrière du crâne
      ],
      top: 0.017,
    },
    ponytail: false,
    cage: HEAD_M,
    noseCage: NOSE_M,
    lipsCage: LIPS_M,
    features: FEATURES_M,
  },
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
    deltoid: [0.036, 0.07, 0.045],
    trapezius: [0.76, 0.043, 0.055],
    neckRelief: 0, // cou lisse : trois bosses par côté, sur un cou plus fin, s'y lisaient en bosses
    neck: 0.82, // cou de femme : 31 à 33 cm de tour contre 38 à 40 pour l'homme ; plus large, il débordait de la mâchoire
    adamsApple: false,
    // La cage porte la forme visible ; les profils et les bosses de poitrine ci-dessus restent la référence du tube
    // (zones du maillot, repli sans cage).
    cage: TORSO_F,
    arm: 1.09, // bras plus fins que ceux de l'homme (Tom : à 1,2, trop costauds pour une femme)
  },
  face: {
    mass: [0.0465, 0.061, 0.062],
    jaw: [0.042, 0.043, 0.058],
    jawAngle: { c: [0.04, -0.057, 0.004], r: [0.01, 0.017, 0.016] },
    chin: { c: [0, -0.091, 0.07], r: [0.0145, 0.0115, 0.0125] },
    brow: { a: [0, 0.026, 0.0858], b: [0.044, 0.025, 0.0745], ra: 0.0045, rb: 0.0038 },
    browWeight: 0.5,
    browLift: 0.003,
    lashWeight: 2,
    nose: 0.84,
    lips: 1.5,
    hairline: [
      [0, 0.071], // front arrondi, sans recul aux tempes
      [0.45, 0.071],
      [0.72, 0.068],
      [0.98, 0.044],
      [1.16, 0.014],
      [1.26, 0.006],
      [1.37, 0.009],
      [1.5, 0.028],
      [1.9, 0.031],
      [2.35, -0.022],
      [2.8, -0.05],
      [Math.PI, -0.053],
    ],
    hair: 0.005,
    ponytail: true,
    cage: HEAD_F,
    noseCage: NOSE_F,
    lipsCage: LIPS_F,
    features: FEATURES_F,
  },
};

export const FIGURE: Record<Figure, FigureShape> = { m: MALE, f: FEMALE };

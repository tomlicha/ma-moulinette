/**
 * Tête de la femme : le visage de l'homme (head-m.ts) remodelé, pas un autre dessin. Mêmes rangées et colonnes, même
 * oreille et même crâne (casque, casquette et queue de cheval y restent ajustés) ; seul le visage change, par des
 * transformations lisibles, chacune avec sa raison.
 *
 * Caractère visé (spec, § Caractère, femme) : même sécheresse athlétique, pas un visage de poupée. Mâchoire fine mais
 * dessinée, menton petit et net (pas pointu), pommettes hautes, nez droit plus fin et plus court, lèvres plus pleines,
 * arcades moins saillantes.
 */
import type { V3 } from '../cage.ts';
import { buildHeadCage, type CageFeatures, type HeadDesign, type Mm } from './head-cage.ts';
import { FEATURES_M, MALE_DESIGN } from './head-m.ts';

/** Rangées du visage (head-m.ts, `FACE`) : leur rôle, pour lire les réglages ci-dessous. */
const ROW = { under: 0, border: 1, chin: 2, chinFold: 3, lowerLip: 4, slit: 5, upperLip: 6, noseBase: 7, lowCheek: 8, cheekbone: 9, noseRoot: 12, brow: 13 };

/**
 * Largeur relative par rangée, des colonnes 3 à 7 (joue, mâchoire) : mâchoire et bas du visage resserrés de 10 %,
 * puis de moins en moins jusqu'aux pommettes (4 %) et aux yeux ; au front, rien (les tempes ne bougent pas).
 */
const SIDE = [0.9, 0.9, 0.9, 0.9, 0.9, 0.92, 0.93, 0.95, 0.96, 0.96, 0.96, 0.97, 0.98, 1, 1];
/** Menton plus petit : colonnes 1 à 3 du bas du visage resserrées en plus. */
const CHIN = 0.88;
/** Bouche un peu moins large (colonnes 0 à 3 des rangées des lèvres, et cage des lèvres). */
const MOUTH = 0.95;
/** Arcades moins saillantes : la rangée des arcades recule (colonnes 0 à 5), et la racine du nez avec elle. */
const BROW_BACK = 2.5;
const ROOT_BACK = 3.5;
/** Joues plus pleines devant (mm). */
const CHEEK_FULL = 1.5;

function face(p: Mm, row: number, c: number): Mm {
  let x = p[0];
  if (c >= 3) x *= SIDE[row]!;
  if (c >= 1 && c <= 3 && row <= ROW.chinFold) x *= CHIN;
  if (c <= 3 && row >= ROW.lowerLip && row <= ROW.upperLip) x *= MOUTH;
  // Les lèvres, plus hautes, écartent de la fente les rangées qui les portent.
  const y = row === ROW.lowerLip ? SLIT + (p[1] - SLIT) * LOWER_LIP : row === ROW.upperLip ? SLIT + (p[1] - SLIT) * UPPER_LIP : p[1];
  let z = row === ROW.brow && c <= 5 ? p[2] - BROW_BACK : row === ROW.noseRoot && c <= 2 ? p[2] - ROOT_BACK : p[2];
  // Joues plus pleines devant : un visage moins sec. Pleines au milieu (colonnes 3 et 4, bas de la joue et pommette),
  // à moitié autour : posé sur une seule tache, le surplus faisait un pli sous la pommette.
  const rowW = row >= ROW.noseBase && row <= ROW.cheekbone ? 1 : row === ROW.upperLip || row === ROW.cheekbone + 1 ? 0.5 : 0;
  const colW = c === 3 || c === 4 ? 1 : c === 2 || c === 5 ? 0.5 : 0;
  z += CHEEK_FULL * rowW * colW;
  return [x, y, z];
}

/** Fente des lèvres (mm, avant le resserrement du bas du visage) et hauteur relative des deux lèvres. */
const SLIT = -60.3;
const LOWER_LIP = 1.25;
const UPPER_LIP = 1.08;
/** Lèvres avancées d'un millimètre : plus pleines de profil. */
const LIP_FORWARD = 1;

function lips(p: Mm, row: number, c: number): Mm {
  const enfoui = c >= 5; // points enfouis : suivent la hauteur, pas l'avancée
  const k = p[1] < SLIT ? LOWER_LIP : UPPER_LIP;
  return [p[0] * MOUTH, SLIT + (p[1] - SLIT) * k, p[2] + (enfoui || row === 2 ? 0 : LIP_FORWARD)];
}

/**
 * Nez plus fin et plus court : resserré (× 0,8), moins saillant (× 0,86 de son avancée sur le visage, à z = 92 mm)
 * et raccourci vers sa racine (× 0,93).
 */
const NOSE = { x: 0.8, z: 0.86, y: 0.93, rootY: 19, faceZ: 92 };
// À la racine (rangée la plus haute), le nez s'enfonce avec le visage qui recule sous les arcades (`ROOT_BACK`).
const nose = (p: Mm): Mm => [p[0] * NOSE.x, NOSE.rootY + (p[1] - NOSE.rootY) * NOSE.y, NOSE.faceZ + (p[2] - NOSE.faceZ) * NOSE.z - (p[1] >= NOSE.rootY ? 1.5 : 0)];
const noseM = (p: V3): V3 => {
  const q = nose([p[0] * 1000, p[1] * 1000, p[2] * 1000]);
  return [q[0] / 1000, q[1] / 1000, q[2] / 1000];
};

/** Bas du visage plus court que celui de l'homme (0,9). */
const LOWER_FACE = 0.85;

export const FEMALE_DESIGN: HeadDesign = {
  ...MALE_DESIGN,
  face: MALE_DESIGN.face.map((row, r) => row.map((p, c) => face(p, r, c))),
  throat: MALE_DESIGN.throat.map((p, c): Mm => [c >= 3 ? p[0] * SIDE[0]! : c >= 1 ? p[0] * CHIN : p[0], p[1], p[2]]),
  nose: MALE_DESIGN.nose.map((row) => row.map(nose)),
  lips: MALE_DESIGN.lips.map((row, r) => row.map((p, c) => lips(p, r, c))),
  lowerFace: LOWER_FACE,
  // Fermeture et nuque dans le cou plus fin, dans les deux poses : devant à −24 mm (cou du cycliste à −15), derrière à
  // −38 mm (cou debout à −45), côtés à 42 mm (cou à 43 ; plus étroite, la cage ajustée se repliait derrière la mâchoire).
  closure: { z: -0.031, rx: 0.042, rz: 0.007 },
};

const built = buildHeadCage(FEMALE_DESIGN);
export const HEAD_F: V3[][] = built.head;
export const NOSE_F: V3[][] = built.nose;
export const LIPS_F: V3[][] = built.lips;

/** Hauteur (m) d'un point posé sous la base du nez, une fois le bas du visage resserré. */
const lowered = (yMm: number, lowerFace: number) => (MALE_DESIGN.noseBase + (yMm - MALE_DESIGN.noseBase) * lowerFace) / 1000;
/** Hauteur posée (mm) d'un point de l'homme, avant son resserrement. */
const posedM = (y: number) => MALE_DESIGN.noseBase + (y * 1000 - MALE_DESIGN.noseBase) / MALE_DESIGN.lowerFace;
const ratio = LOWER_FACE / MALE_DESIGN.lowerFace;

/** Détails du visage de l'homme, passés par les mêmes transformations. */
export const FEATURES_F: CageFeatures = {
  mouth: { line: lowered(SLIT, LOWER_FACE), half: FEATURES_M.mouth.half * MOUTH, front: FEATURES_M.mouth.front + LIP_FORWARD / 1000 },
  lipRed: { up: FEATURES_M.lipRed.up * UPPER_LIP * ratio, down: FEATURES_M.lipRed.down * LOWER_LIP * ratio },
  groove: FEATURES_M.groove.map(noseM),
  nostril: { ...FEATURES_M.nostril, a: noseM(FEATURES_M.nostril.a), b: noseM(FEATURES_M.nostril.b), ra: FEATURES_M.nostril.ra * NOSE.x, rb: FEATURES_M.nostril.rb * NOSE.x },
  hull: {
    nose: FEATURES_M.hull.nose,
    lips: {
      c: [0, lowered(posedM(FEATURES_M.hull.lips.c[1]), LOWER_FACE), FEATURES_M.hull.lips.c[2]],
      r: [FEATURES_M.hull.lips.r[0] * MOUTH, FEATURES_M.hull.lips.r[1] * 1.12, FEATURES_M.hull.lips.r[2]],
    },
  },
  // Sans creux du cou sous l'angle : la tête rentrée dans le cou, il y creusait un sillon sous le bord de la mâchoire.
  jawAngle: { ...FEATURES_M.jawAngle, x: FEATURES_M.jawAngle.x * SIDE[ROW.border]!, y: lowered(posedM(FEATURES_M.jawAngle.y), LOWER_FACE), recess: 0 },
};

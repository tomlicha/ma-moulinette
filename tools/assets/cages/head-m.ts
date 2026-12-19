/**
 * Tête de l'homme : demi-cage (x ≥ 0) dans le repère de la tête (head.ts : x vers la gauche, y vers le haut, z vers le
 * visage ; origine aux conduits auditifs ; taille réelle, en mètres). Les points sont **sur** la surface voulue
 * (`fitCage` en tire la cage) : ce sont des cotes de visage, lisibles et mesurables.
 *
 * Colonnes 0 à 7 posées à la main, de l'axe du visage au devant de l'oreille : axe, aile du nez, coin intérieur de
 * l'œil, milieu de l'œil, coin extérieur et pommette, rebord de l'orbite, tempe, devant de l'oreille. Le reste de la
 * cage (derrière la mâchoire, arrière du crâne, cou) est construit par `head-cage.ts`.
 *
 * Caractère visé (spec, § Caractère) : cycliste d'une trentaine d'années, visage sec ; pommettes marquées, joue un
 * peu creusée dessous, mâchoire nette et carrée, menton franc, nez droit, arcades présentes, racine du nez creusée.
 */
import type { V3 } from '../cage.ts';
import { buildHeadCage, type CageFeatures, type HeadDesign, type Mm } from './head-cage.ts';

/**
 * Colonnes 0 à 7 de chaque rangée du visage, du bas (sous le menton) vers le haut (front). Le nez n'y est pas : il a
 * sa propre cage (`NOSE_M`), fondue par-dessus ; sous lui, la cage passe au ras du visage. Des rangées régulières,
 * sans détail fin : une rangée fait le tour de la tête, un détail serré s'y propagerait en vagues jusqu'aux oreilles.
 */
// Colonne 7, devant l'oreille : à la largeur de la tête d'origine (2 à 4,5 mm de plus qu'avant, sous la limite des
// pommettes) : l'oreille s'y enfonce comme sur la tête d'origine au lieu de paraître collée (Tom : « l'oreille n'est
// toujours pas bonne »).
const FACE: Mm[][] = [
  // dessous de la mâchoire : il file presque à plat vers l'arrière, puis la cage plonge dans le cou : le cou du corps
  // sort sous la mâchoire en creux (le « coude » du menton de l'ancienne tête, que Tom préférait)
  [[0, -104, 44], [10, -103.5, 43.5], [19, -102.5, 41], [28, -100, 37], [39, -96, 30], [48.5, -92, 24], [46, -86, 8], [45, -80, -2]],
  // bord de la mandibule : bas du menton, carré, puis une ligne presque droite jusqu'à l'angle, bas et marqué
  [[0, -101, 88], [10, -100.5, 87], [20, -99.5, 82.5], [33, -96, 72], [43.5, -90.5, 56], [50.5, -84, 36], [53, -78, 14], [52.5, -70.5, 8]],
  // menton (le point le plus avancé), large et carré
  [[0, -90, 96], [9, -90, 95.5], [18, -89, 92], [30, -86.5, 85], [39, -82, 74], [48.5, -76, 58], [54.5, -68, 31], [54.5, -61, 8]],
  // pli du menton, sous la lèvre
  [[0, -78, 90.5], [8, -78, 90.5], [17, -77, 90], [28, -75, 86], [39, -71, 77], [50, -67, 63], [54, -59, 40], [55.5, -52, 7.5]],
  // lèvre inférieure ; sur le côté, le masséter plein (la mâchoire carrée)
  [[0, -67, 96.5], [8, -67, 96], [16, -66.5, 92], [26, -65, 87], [38.5, -64, 79], [51, -61, 66.5], [56, -54, 44], [57.5, -45, 11]],
  // fente des lèvres ; commissure à 25,5 mm
  [[0, -60, 96], [8, -60, 95.5], [17, -59.5, 92.5], [25.5, -59.5, 88], [38.5, -58.5, 79], [51.5, -55.5, 66.5], [57, -49, 45.5], [61.5, -40, 15]],
  // lèvre supérieure, philtrum
  [[0, -51, 99.5], [8, -51, 99], [17, -50, 94.5], [27, -49.5, 89.5], [40, -48.5, 77.5], [51.5, -46, 65.5], [58, -42, 45.5], [64, -35, 16.5]],
  // base du nez (sous la cage du nez) ; joue à peine creusée sous la pommette (Tom : un visage plein, pas émacié)
  [[0, -38.5, 98], [9, -38, 97.5], [18, -38, 94.5], [28, -38.5, 90], [43, -37.5, 77], [54, -35.5, 66.5], [60, -32, 46], [66.5, -26, 17]],
  // bas de la joue, pleine
  [[0, -30, 97], [8, -30, 95], [17, -31, 94], [29, -32, 91], [44, -30, 81], [55, -28, 69], [61, -25, 46.5], [67.5, -20, 18]],
  // sommet de la pommette
  [[0, -14, 98], [8, -14, 93.5], [16, -14, 92], [30, -14, 91], [46, -13, 85], [58, -12, 73], [64, -10, 48], [69, -8, 20]],
  // sous l'œil
  [[0, 0, 97.5], [8, 0, 92.5], [16, -1, 91], [31, -2, 90.5], [45, -3, 84], [57, -2, 72], [65, -1, 50], [69.5, 0, 20]],
  // ligne des yeux : le visage passe derrière la coque des paupières (head.ts)
  [[0, 11, 98], [8, 11, 94], [16.5, 11, 92], [31.5, 11, 88], [46, 12, 80], [56, 12, 70], [63.5, 12, 50], [69.5, 12, 20]],
  // racine du nez, creux sous l'arcade
  [[0, 20, 98], [9, 20, 97.5], [18, 20.5, 95.5], [31.5, 21, 93], [45, 21, 85], [56, 21, 72], [64, 21, 52], [70, 21, 20]],
  // arcades sourcilières, glabelle
  [[0, 30, 106], [10, 30, 105.5], [19, 30, 104], [32, 31, 101.5], [45, 30, 95], [56, 30, 82], [64, 30, 60], [70.5, 31, 22]],
  // front, sous le bord du casque et de la casquette
  [[0, 50, 97], [10, 50, 96.7], [20, 50, 95.6], [32, 50, 92.5], [45, 50, 84.5], [56, 50, 74], [64, 50, 55], [70.5, 50, 22]],
];

/**
 * Nez : demi-cage à part, tranches horizontales de la base à la racine. Colonnes : arête (axe), flanc, côté, puis
 * deux points enfouis dans le visage (côté et axe), qui ferment la cage sous la peau. Nez droit, dos étroit entre les
 * yeux qui s'élargit vers la pointe et les ailes (32 mm en tout), d'un seul tenant ; le sillon des ailes et les narines
 * sont creusés dedans (head.ts).
 */
const NOSE: Mm[][] = [
  [[0, -35, 111], [7, -35, 108], [15.5, -34.5, 99], [12, -36, 90], [0, -37, 90]], // dessous : columelle, narines, ailes
  [[0, -29, 119.5], [7, -29.5, 115.5], [16, -30, 100], [12, -30, 90], [0, -30, 90]], // bas de la pointe, ailes
  [[0, -22.5, 121.5], [7.5, -22.5, 118], [13, -24, 103.5], [10, -22.5, 92], [0, -22.5, 92]], // pointe, haut des ailes
  [[0, -12, 116], [5.5, -12, 114], [10, -12, 99], [8.5, -12, 92], [0, -12, 95]], // au-dessus de la pointe
  [[0, 1, 110], [4.5, 1, 108.3], [9, 1, 97], [7.5, 1, 92], [0, 1, 96]], // dos du nez, étroit
  [[0, 12, 104.5], [3.5, 12, 103], [7.5, 12, 95.5], [7, 12, 95], [0, 12, 95]], // arête, entre les yeux : la plus étroite
  [[0, 19, 97.5], [4, 19, 96.8], [7.5, 19, 94.5], [4.5, 19, 92], [0, 19, 92]], // racine, fondue dans le visage
];

/**
 * Lèvres : demi-cage à part, tranches de bas en haut. Colonnes : milieu, 7 mm, 15 mm, 22 mm, commissure, puis deux
 * points enfouis. Lèvre inférieure pleine au milieu, supérieure en arc de Cupidon (deux pointes à 5,5 mm de l'axe),
 * coins rentrés : la bouche ne fait plus une barre.
 */
const LIPS: Mm[][] = [
  // bord bas de la lèvre inférieure : elle s'enroule vers le pli du menton en pente douce, sans corniche
  [[0, -71, 94.5], [7, -71, 94], [15, -70, 92], [22, -66.5, 88.5], [26, -62, 86], [15, -68, 88.5], [0, -70, 89]],
  [[0, -67, 100.3], [7, -66.7, 99.6], [15, -65.2, 95.5], [22, -62.8, 90.5], [26.5, -61, 86.5], [15, -64, 90], [0, -65, 90]], // lèvre inférieure, pleine au milieu, mince vers les coins
  [[0, -60.3, 98], [7, -60.3, 97.6], [15, -60.2, 95], [22, -60, 90.3], [27, -59.8, 86.5], [15, -60.2, 90], [0, -60.3, 90]], // fente : les lèvres s'y rejoignent en creux
  [[0, -56.5, 101.5], [7, -56, 101.2], [15, -56.8, 97.5], [22, -58, 91.5], [26.5, -59, 86.5], [15, -57, 90], [0, -57, 90]], // lèvre supérieure, sans bec
  [[0, -53.6, 100.8], [5.5, -51.8, 101], [15, -54, 96.6], [22, -56.5, 90.6], [26, -58.5, 86.2], [15, -55, 89.5], [0, -54, 89.5]], // arc de Cupidon, creux au milieu
];

/**
 * Gorge : à la hauteur du dessous du menton, plus en arrière, pour que ce dessous reste presque à plat ; derrière
 * elle, la cage plonge dans le cou du corps, qui sort sous la mâchoire en creux.
 */
const THROAT: Mm[] = [[0, -106, 18], [10, -105.5, 18], [19, -104.5, 17], [28, -102, 14], [39, -98, 10], [43, -95, 12], [42, -90, 0], [42, -85, -18]];

export const MALE_DESIGN: HeadDesign = {
  face: FACE,
  throat: THROAT,
  nose: NOSE,
  lips: LIPS,
  // Bas du visage raccourci : sous la base du nez, les hauteurs posées plus haut sont resserrées vers elle (Tom : le
  // visage était trop allongé). Les points restent écrits à leurs cotes d'origine, lisibles ; la fente des lèvres
  // (`FEATURES_M`) est à la hauteur resserrée.
  noseBase: -38.5,
  lowerFace: 0.9,
  // Visage un peu élargi (Tom : « élargis légèrement la face ») : joues, pommettes et mâchoire de 4 %, rien devant
  // l'oreille ; l'axe, le nez et la bouche (colonnes 0 à 2) ne bougent pas, ni le front sous le casque.
  widen: [1, 1, 1, 1.02, 1.04, 1.04, 1.04, 1],
  // Fermeture et nuque dans le cou, dans les deux poses : devant à −10 mm (cou du cycliste à −1,5), derrière à −48 mm
  // (cou debout à −56).
  closure: { z: -0.029, rx: 0.045, rz: 0.019 },
};

const built = buildHeadCage(MALE_DESIGN);
export const HEAD_M: V3[][] = built.head;
export const NOSE_M: V3[][] = built.nose;
export const LIPS_M: V3[][] = built.lips;

/** Détails creusés et peints sur le visage de l'homme (relevés sur sa cage). */
export const FEATURES_M: CageFeatures = {
  mouth: { line: -0.0581, half: 0.027, front: 0.1 },
  lipRed: { up: 0.0066, down: 0.0076 },
  groove: [[0.0085, -0.0215, 0.111], [0.0128, -0.0242, 0.1055], [0.0158, -0.0282, 0.1005], [0.0166, -0.0335, 0.0965]],
  nostril: { a: [0.0037, -0.0352, 0.1085], b: [0.0088, -0.0349, 0.1018], ra: 0.0017, rb: 0.0022 },
  hull: { nose: { c: [0, -0.008, 0.106], r: [0.024, 0.036, 0.024] }, lips: { c: [0, -0.0598, 0.094], r: [0.031, 0.0125, 0.014] } },
  jawAngle: { x: 0.052, y: -0.068, z: -0.024, rx: 0.016, ry: 0.026, rz: 0.028, recess: 0.0065 },
};

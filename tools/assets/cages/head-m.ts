/**
 * Tête de l'homme : demi-cage (x ≥ 0) dans le repère de la tête (head.ts : x vers la gauche, y vers le haut, z vers le
 * visage ; origine aux conduits auditifs ; taille réelle, en mètres). Les points sont **sur** la surface voulue
 * (`fitCage` en tire la cage) : ce sont des cotes de visage, lisibles et mesurables.
 *
 * Colonnes 0 à 7 posées à la main, de l'axe du visage au devant de l'oreille : axe, aile du nez, coin intérieur de
 * l'œil, milieu de l'œil, coin extérieur et pommette, rebord de l'orbite, tempe, devant de l'oreille ; colonne 8 juste derrière la branche de la mâchoire (`behindRamus`). Colonnes 9 à 13
 * (de derrière l'oreille à la nuque) et rangées du haut du crâne : reprises du crâne d'origine (`skull.ts`), sur
 * lequel casque, casquette et cheveux sont ajustés ; sous l'occiput, le cou.
 *
 * Caractère visé (spec, § Caractère) : cycliste d'une trentaine d'années, visage sec ; pommettes marquées, joue un
 * peu creusée dessous, mâchoire nette et carrée, menton franc, nez droit, arcades présentes, racine du nez creusée.
 */
import type { V3 } from '../cage.ts';
import { cranium } from '../skull.ts';

/** Points posés à la main, en millimètres : [x, y, z]. */
type Mm = [number, number, number];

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
  [[0, -66.5, 100], [7, -66.5, 99.5], [15, -65.5, 96.5], [22, -63.5, 91.5], [26.5, -61, 87], [15, -64, 90], [0, -65, 90]], // lèvre inférieure
  [[0, -60.3, 100], [7, -60.3, 99.5], [15, -60.2, 96.5], [22, -60, 91.5], [27, -59.8, 87], [15, -60.2, 90], [0, -60.3, 90]], // fente
  [[0, -56.5, 102.5], [7, -56, 102], [15, -56.8, 98], [22, -58, 92], [26.5, -59, 87], [15, -57, 90], [0, -57, 90]], // lèvre supérieure
  [[0, -53, 101.5], [5.5, -52, 101.5], [15, -54, 97], [22, -56.5, 91], [26, -58.5, 86.5], [15, -55, 89.5], [0, -54, 89.5]], // arc de Cupidon
];

/**
 * Bas du visage raccourci : sous la base du nez, les hauteurs posées plus haut sont resserrées vers elle (Tom : le
 * visage était trop allongé). Les points restent écrits à leurs cotes d'origine, lisibles ; la fente des lèvres
 * (head.ts, `mouthSlit`) est à la hauteur resserrée.
 */
const NOSE_BASE = -38.5;
const LOWER_FACE = 0.9;
const shorten = (p: Mm): Mm => (p[1] < NOSE_BASE ? [p[0], NOSE_BASE + (p[1] - NOSE_BASE) * LOWER_FACE, p[2]] : p);

export const LIPS_M: V3[][] = LIPS.map((row) => row.map((q): V3 => {
  const p = shorten(q);
  return [p[0] / 1000, p[1] / 1000, p[2] / 1000];
}));

export const NOSE_M: V3[][] = NOSE.map((row) => row.map((p): V3 => [p[0] / 1000, p[1] / 1000, p[2] / 1000]));

/** Hauteurs des rangées du crâne, au-dessus du front : reprises du crâne d'origine. */
const SKULL_ROWS = [0.075, 0.1, 0.118, 0.124];
/** Rangées qui ferment la cage sous la mâchoire. */
const NECK_ROWS = [-0.125, -0.112];

/**
 * Fermeture de la cage sous la mâchoire : une petite ellipse, rentrée dans le cou du corps quelle que soit la pose.
 * Le cou du corps (avatar.ts, `neckTube`) fait seul la jonction : dans le repère de la tête, il descend vers
 * l'arrière à 36° chez le cycliste (avant à 6 mm sous la mâchoire), droit et bien en avant debout (avant à 56 mm).
 * Un cou de cage qui dépasse du premier fait une bosse sous le menton (Tom : « la jonction cou-menton n'est pas
 * bonne »).
 */
const NECK = { z: -0.035, rx: 0.045, rz: 0.02 };
const neckAt = (y: number, az: number): V3 => [NECK.rx * Math.sin(az), y, NECK.z + NECK.rz * Math.cos(az)];

/** Surface du crâne d'origine à la hauteur `y`, dans la direction `az` (0 devant, π derrière) ; `undefined` au-dessus. */
function skullAt(y: number, az: number): V3 | undefined {
  const c: V3 = [0, y, -0.008];
  const at = (r: number): V3 => [c[0] + r * Math.sin(az), y, c[2] + r * Math.cos(az)];
  if (cranium(...at(0)) > 0) return undefined;
  let lo = 0;
  let hi = 0.15;
  for (let i = 0; i < 40; i++) {
    const m = (lo + hi) / 2;
    if (cranium(...at(m)) < 0) lo = m;
    else hi = m;
  }
  return at(lo);
}

/** Derrière l'oreille : le plus extérieur du crâne et du cou. */
function backAt(y: number, az: number): V3 {
  const n = neckAt(y, az);
  const s = skullAt(y, az);
  if (!s) return n;
  const r = (p: V3) => Math.hypot(p[0], p[2] + 0.012);
  return r(s) > r(n) ? s : n;
}

const azimuth = (p: V3) => Math.atan2(p[0], p[2] + 0.008);
const toM = (p: Mm): V3 => [p[0] / 1000, p[1] / 1000, p[2] / 1000];

/**
 * Visage un peu élargi (Tom : « élargis légèrement la face ») : joues, pommettes et mâchoire de 4 %, rien devant
 * l'oreille ; l'axe, le nez et la bouche (colonnes 0 à 2) ne bougent pas, ni le front sous le casque (au-dessus des
 * arcades, l'élargissement s'efface).
 */
const WIDEN = [1, 1, 1, 1.02, 1.04, 1.04, 1.04, 1];
function widen(p: Mm, c: number): Mm {
  const t = Math.min(1, Math.max(0, (40 - p[1]) / 20));
  return [p[0] * (1 + (WIDEN[c]! - 1) * t), p[1], p[2]];
}

/** Colonnes 9 à 13 : de l'azimut du devant de l'oreille jusqu'à la nuque, à la hauteur de la colonne 7. */
function backColumns(c7: V3): V3[] {
  const a0 = azimuth(c7);
  return [1, 2, 3, 4, 5].map((k) => backAt(c7[1], a0 + ((Math.PI - a0) * k) / 5));
}

/**
 * Lisse les colonnes de côté (5 à 13) le long de la tête : les points posés à la main y ondulent un peu d'une rangée
 * à l'autre, et la cage ajustée amplifierait ces écarts en vagues sur la joue. Le milieu du visage n'est pas touché.
 */
function relax(rows: V3[][], from: number, passes: number, firstRow: number, lastRow = rows.length - 2) {
  for (let p = 0; p < passes; p++) {
    const prev = rows.map((r) => r.map((q): V3 => [...q]));
    for (let i = Math.max(1, firstRow); i <= Math.min(lastRow, rows.length - 2); i++)
      for (let c = from; c < rows[i]!.length; c++)
        for (let a = 0; a < 3; a++) rows[i]![c]![a] = 0.5 * prev[i]![c]![a]! + 0.25 * (prev[i - 1]![c]![a]! + prev[i + 1]![c]![a]!);
  }
}

const lerpMm = (a: Mm, b: Mm, t: number): Mm => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

/**
 * Rangées du visage, avec deux rangées serrées de part et d'autre du bord de la mâchoire, sur les segments qui y
 * mènent (à 45 % du bord) : le lissage garde alors une arête nette du menton à l'angle, au lieu d'un bord roulé.
 */
function faceRows(): Mm[][] {
  const [under, border, chin, ...rest] = FACE;
  // À l'angle (colonnes 6 et 7), les rangées s'écartent : l'angle s'arrondit au lieu de faire une arête.
  const near = (other: Mm[]) => border!.map((p, c) => lerpMm(p, other[c]!, c >= 6 ? 0.75 : 0.45));
  return [THROAT, under!, near(under!), border!, near(chin!), chin!, ...rest];
}

/**
 * Gorge : à la hauteur du dessous du menton, plus en arrière, pour que ce dessous reste presque à plat ; derrière
 * elle, la cage plonge dans le cou du corps, qui sort sous la mâchoire en creux.
 */
const THROAT: Mm[] = [[0, -106, 18], [10, -105.5, 18], [19, -104.5, 17], [28, -102, 14], [39, -98, 10], [43, -95, 12], [42, -90, 0], [42, -85, -18]];

/**
 * Derrière la branche montante de la mâchoire : sous le lobe de l'oreille, un point juste derrière la colonne 7 et
 * rentré vers le cou, pour que le bord arrière de la mâchoire se lise de l'angle jusqu'au lobe, comme sur un vrai
 * visage (Tom : « il manque la fin de la mâchoire sous l'oreille »). Au-dessus du lobe, le point se fond entre la
 * colonne 7 et le crâne, sans rien marquer.
 */
const RAMUS = { top: -0.042, full: -0.058, inset: 0.003, back: 0.014, floor: 0.04, corner: -0.074 };
function behindRamus(c7: V3, next: V3): V3 {
  const t = Math.min(1, Math.max(0, (RAMUS.top - c7[1]) / (RAMUS.top - RAMUS.full)));
  // Sous l'angle (rangées du dessous de la mâchoire), plus de marche : elle y creusait un sillon entre la mâchoire et
  // le cou, un pli pincé au coin (Tom : « le coin de la jaw line n'est pas bon »).
  const below = Math.min(1, Math.max(0, (c7[1] - RAMUS.corner) / 0.006));
  const u = t * t * (3 - 2 * t) * below;
  // Au-dessus : sous le lobe et jusqu'aux yeux, la joue reste pleine jusqu'à l'oreille (comme la tête d'origine), au
  // lieu de suivre la corde vers le cou ; plus haut, la corde vers le crâne.
  const chord: V3 = [c7[0] + (next[0] - c7[0]) * 0.35, c7[1], c7[2] + (next[2] - c7[2]) * 0.35];
  const full: V3 = [c7[0] + 0.0015, c7[1], c7[2] - 0.012];
  const f = Math.min(1, Math.max(0, (0.005 - c7[1]) / 0.015));
  const plain: V3 = [Math.max(chord[0], chord[0] + (full[0] - chord[0]) * f), c7[1], chord[2] + (full[2] - chord[2]) * f];
  const step: V3 = [c7[0] - RAMUS.inset, c7[1], c7[2] - RAMUS.back];
  return [Math.max(RAMUS.floor, plain[0] + (step[0] - plain[0]) * u), c7[1], plain[2] + (step[2] - plain[2]) * u];
}

function build(): V3[][] {
  const rows: V3[][] = [];
  const evenly = Array.from({ length: 14 }, (_, k) => (Math.PI * k) / 13);
  for (const y of NECK_ROWS) rows.push(evenly.map((az) => neckAt(y, az)));
  for (const face of faceRows()) {
    const front = face.map((p, c) => toM(shorten(widen(p, c))));
    const back = backColumns(front[7]!);
    rows.push([...front, behindRamus(front[7]!, back[0]!), ...back]);
  }
  // Haut du crâne : mêmes azimuts que le front, pour que les colonnes ne se tordent pas.
  const top = rows[rows.length - 1]!.map(azimuth);
  for (const y of SKULL_ROWS) rows.push(top.map((az) => skullAt(y, az)!));
  // Côté du visage, du pli du menton à la pommette (la rangée du menton reste fixe, et l'arête de la mâchoire sous
  // elle ; le crâne, où s'ajustent casque et casquette, aussi) : quatre passes, assez pour effacer les ondulations
  // des points posés à la main, qui faisaient des plis horizontaux de la bouche à l'oreille.
  const fold = NECK_ROWS.length + 6; // gorge, dessous, bord de la mâchoire (et ses deux rangées serrées), menton
  relax(rows, 5, 4, fold, fold + 6); // jusqu'à la pommette
  return rows;
}

export const HEAD_M: V3[][] = build();

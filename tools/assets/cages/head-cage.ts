/**
 * Construction d'une tête en cage (cages/head-m.ts, cages/head-f.ts) : à partir des points d'un visage posés à la main
 * (colonnes 0 à 7, de l'axe du visage au devant de l'oreille), la cage entière — colonne derrière la branche de la
 * mâchoire, colonnes de l'arrière reprises du crâne d'origine (`skull.ts`, sur lequel casque, casquette et cheveux sont
 * ajustés), rangées du haut du crâne et fermeture dans le cou — et les petites cages du nez et des lèvres, en mètres.
 */
import type { V3 } from '../cage.ts';
import { cranium } from '../skull.ts';

/** Points posés à la main, en millimètres : [x, y, z]. */
export type Mm = [number, number, number];

/** Un visage : ses points posés à la main et ses réglages. */
export interface HeadDesign {
  /** Colonnes 0 à 7 de chaque rangée, du dessous de la mâchoire au front (15 rangées). */
  face: Mm[][];
  /** Gorge : sous le menton, plus en arrière. */
  throat: Mm[];
  /** Nez : tranches de la base à la racine ; arête, flanc, côté, côté enfoui, axe enfoui. */
  nose: Mm[][];
  /** Lèvres : tranches de bas en haut ; milieu, 7, 15, 22 mm, commissure, deux points enfouis. */
  lips: Mm[][];
  /** Sous la base du nez (mm), les hauteurs sont resserrées vers elle de `lowerFace`. */
  noseBase: number;
  lowerFace: number;
  /** Élargissement par colonne (0 à 7), effacé au-dessus des arcades. */
  widen: number[];
  /**
   * Fermeture sous la mâchoire et nuque sous le crâne (`NECK` par défaut) : une ellipse à garder dans le cou du corps
   * dans les deux poses, avec quelques millimètres de marge (devant, le cou du cycliste ; derrière, le cou debout).
   * À fleur du cou, la fusion les gonflait ensemble en plis.
   */
  closure?: { z: number; rx: number; rz: number };
}

/** Détails creusés ou peints sur le visage (head.ts), propres à chaque visage : en mètres, repère de la tête. */
export interface CageFeatures {
  /** Fente des lèvres : hauteur, demi-largeur, et avancée du devant des lèvres au milieu. */
  mouth: { line: number; half: number; front: number };
  /** Rouge des lèvres : demi-hauteurs au milieu, au-dessus et au-dessous de la fente. */
  lipRed: { up: number; down: number };
  /** Sillon de l'aile du nez (polyligne) et narine (capsule). */
  groove: V3[];
  nostril: { a: V3; b: V3; ra: number; rb: number };
  /** Enveloppes hors desquelles les petites cages ne comptent pas. */
  hull: { nose: { c: V3; r: V3 }; lips: { c: V3; r: V3 } };
  /** Creux du cou sous l'angle de la mâchoire (centre et demi-étendues de la cloche, profondeur). */
  jawAngle: { x: number; y: number; z: number; rx: number; ry: number; rz: number; recess: number };
}

export const toM = (p: Mm): V3 => [p[0] / 1000, p[1] / 1000, p[2] / 1000];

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
type Closure = { z: number; rx: number; rz: number };
const neckAt = (y: number, az: number, c: Closure = NECK): V3 => [c.rx * Math.sin(az), y, c.z + c.rz * Math.cos(az)];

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
function backAt(y: number, az: number, c: Closure): V3 {
  const n = neckAt(y, az, c);
  const s = skullAt(y, az);
  if (!s) return n;
  const r = (p: V3) => Math.hypot(p[0], p[2] + 0.012);
  return r(s) > r(n) ? s : n;
}

const azimuth = (p: V3) => Math.atan2(p[0], p[2] + 0.008);

/**
 * Colonnes 9 à 13 : de l'azimut du devant de l'oreille jusqu'à la nuque, à la hauteur de la colonne 7 près de
 * l'oreille, glissant vers `nape` (hauteur de la rangée sur la nuque) en allant vers l'arrière.
 */
function backColumns(c7: V3, c: Closure, nape = c7[1]): V3[] {
  const a0 = azimuth(c7);
  return [1, 2, 3, 4, 5].map((k) => {
    const t = k / 5;
    return backAt(c7[1] + (nape - c7[1]) * Math.sqrt(t), a0 + (Math.PI - a0) * t, c);
  });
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

export const lerpMm = (a: Mm, b: Mm, t: number): Mm => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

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
  // Plancher : jamais à moins de 40 mm de l'axe, mais toujours 5 mm en dedans de la mâchoire (une mâchoire plus fine
  // le passait sinon, et le point faisait une bosse sur le cou).
  const floor = Math.min(RAMUS.floor, c7[0] - 0.005);
  return [Math.max(floor, plain[0] + (step[0] - plain[0]) * u), c7[1], plain[2] + (step[2] - plain[2]) * u];
}

/** Hauteur sous laquelle l'arrière du crâne reste en dedans de la colonne derrière la mâchoire. */
const BASE_Y = -0.065;

/** Profondeur dans le cou où rentre la fermeture : presque la largeur de la fusion à la nuque, qui ne la gonfle plus. */
const TUCK_DEPTH = 0.018;

/**
 * La cage d'une tête dont la fermeture, sous le crâne, est rentrée dans le cou d'une pose (`neck` : distance au cou
 * dans le repère de la tête) jusqu'à `TUCK_DEPTH`. Une seule fermeture ne tient pas dans les deux cous à la fois
 * (cycliste penché, coureur droit) : débordant du cou du coureur, elle y faisait une bosse. Le reste de la cage ne
 * bouge pas : rentré lui aussi, il pliait la tête là où elle sort du cou (Tom : « le cou est toujours plein de plis »).
 */
export function tuckCage(half: V3[][], neck: (x: number, y: number, z: number) => number): V3[][] {
  // Vers un point de la fermeture sur le plan de symétrie, juste en dedans de son devant ou de son derrière, le plus
  // profond dans le cou : l'anneau, convexe, reste étoilé autour de lui (sans repli), et la profondeur visée y est
  // atteinte. Vers le centre de l'anneau, trop peu enfoncé chez la femme, il s'écrasait en un point.
  const ring = half[0]!;
  const front = ring[0]!;
  const back = ring[ring.length - 1]!;
  const inner = (q: V3, o: V3): number => q[2] + (o[2] - q[2]) * 0.1;
  const zc = -neck(...front) >= -neck(...back) ? inner(front, back) : inner(back, front);
  return half.map((row, r) =>
    r >= NECK_ROWS.length
      ? row
      : row.map((p): V3 => {
          if (-neck(...p) >= TUCK_DEPTH) return p;
          const at = (t: number): V3 => [p[0] * t, p[1], zc + (p[2] - zc) * t];
          let lo = 0;
          let hi = 1;
          for (let i = 0; i < 30; i++) {
            const m = (lo + hi) / 2;
            if (-neck(...at(m)) > TUCK_DEPTH) lo = m;
            else hi = m;
          }
          return at(lo);
        }),
  );
}

/** Les cages d'un visage : tête entière, nez et lèvres, en mètres. */
export function buildHeadCage(d: HeadDesign): { head: V3[][]; nose: V3[][]; lips: V3[][] } {
  const shorten = (p: Mm): Mm => (p[1] < d.noseBase ? [p[0], d.noseBase + (p[1] - d.noseBase) * d.lowerFace, p[2]] : p);
  const widen = (p: Mm, c: number): Mm => {
    const t = Math.min(1, Math.max(0, (40 - p[1]) / 20));
    return [p[0] * (1 + (d.widen[c]! - 1) * t), p[1], p[2]];
  };
  // Rangées du visage, avec deux rangées serrées de part et d'autre du bord de la mâchoire, sur les segments qui y
  // mènent (à 45 % du bord) : le lissage garde alors une arête nette du menton à l'angle, au lieu d'un bord roulé.
  // À l'angle (colonnes 6 et 7), les rangées s'écartent : l'angle s'arrondit au lieu de faire une arête.
  const [under, border, chin, ...rest] = d.face;
  const near = (other: Mm[]) => border!.map((p, c) => lerpMm(p, other[c]!, c >= 6 ? 0.75 : 0.45));
  const faceRows = [d.throat, under!, near(under!), border!, near(chin!), chin!, ...rest];

  const rows: V3[][] = [];
  const evenly = Array.from({ length: 14 }, (_, k) => (Math.PI * k) / 13);
  for (const y of NECK_ROWS) rows.push(evenly.map((az) => neckAt(y, az, d.closure)));
  // Sur la nuque, les rangées de la mâchoire (de la gorge au menton) s'espacent régulièrement entre le cou et la
  // rangée suivante : serrées à 2 mm sous 34 mm de vide, comme devant, la cage ajustée les croisait, et la surface
  // lissée s'y repliait en une fine bande retournée, où le signe de la distance s'inversait sur des centimètres
  // (une bosse fantôme derrière la mâchoire, des plis dans le cou ; Tom : « le cou est toujours plein de plis »).
  const sides = faceRows.map((face) => toM(shorten(widen(face[7]!, 7)))[1]);
  const jaw = 6; // gorge, dessous, ses deux rangées serrées autour du bord, menton
  const y0 = NECK_ROWS[NECK_ROWS.length - 1]!;
  const nape = (i: number) => (i < jaw ? y0 + ((sides[jaw]! - y0) * (i + 1)) / (jaw + 1) : sides[i]!);
  for (const [i, face] of faceRows.entries()) {
    const front = face.map((p, c) => toM(shorten(widen(p, c))));
    const back = backColumns(front[7]!, d.closure ?? NECK, nape(i));
    const ramus = behindRamus(front[7]!, back[0]!);
    // Sous l'oreille (bas de la tête), l'arrière du crâne ne déborde pas de la colonne derrière la mâchoire : sur une
    // mâchoire plus fine que le crâne (la femme), sa base sortait du cou en bosse derrière l'angle.
    if (ramus[1] < BASE_Y) for (const q of back) q[0] = Math.min(q[0], ramus[0] - 0.001);
    rows.push([...front, ramus, ...back]);
  }
  // Haut du crâne : mêmes azimuts que le front, pour que les colonnes ne se tordent pas.
  const top = rows[rows.length - 1]!.map(azimuth);
  for (const y of SKULL_ROWS) rows.push(top.map((az) => skullAt(y, az)!));
  // Côté du visage, du pli du menton à la pommette (la rangée du menton reste fixe, et l'arête de la mâchoire sous
  // elle ; le crâne, où s'ajustent casque et casquette, aussi) : quatre passes, assez pour effacer les ondulations
  // des points posés à la main, qui faisaient des plis horizontaux de la bouche à l'oreille.
  const fold = NECK_ROWS.length + 6; // gorge, dessous, bord de la mâchoire (et ses deux rangées serrées), menton
  relax(rows, 5, 4, fold, fold + 6); // jusqu'à la pommette
  return {
    head: rows,
    nose: d.nose.map((row) => row.map(toM)),
    lips: d.lips.map((row) => row.map((p) => toM(shorten(p)))),
  };
}

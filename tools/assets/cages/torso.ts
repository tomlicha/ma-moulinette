/**
 * Cage du buste, du bas du bassin à la base du cou, épaules jusqu'à l'acromion. Demi-grille dans le repère du tronc :
 * `[côté, s, avant]` en mètres, `s` l'abscisse le long de l'axe du buste depuis le bas du bassin (comme `torsoTube`),
 * côté ≥ 0. Rangées du bas vers le haut, colonnes de l'avant (milieu du ventre) au dos (colonne vertébrale) : la
 * forme de `gridCage`, qui en fait des anneaux fermés en bas et en haut. Les points sont donnés **sur** la surface
 * voulue (`fitCage` les rejoint).
 */
import type { V3 } from '../cage.ts';

/** Colonnes de la demi-grille, de l'avant (0) au dos (π), à pas égal. */
export const TORSO_COLUMNS = 9;

/** Une rangée : une section ovale, retouchée colonne par colonne. */
export interface TorsoRow {
  /** Abscisse le long du buste (m). */
  s: number;
  /** Demi-largeur, demi-épaisseurs vers le ventre et vers le dos (m). */
  w: number;
  front: number;
  back: number;
  /** Carré de la section (2 : ellipse ; plus : plus carrée). 2,5 par défaut, comme le tube d'origine. */
  n?: number;
  /** Décalage de `s` par colonne (la pente des trapèzes, une épaule plus basse que le cou), en m. */
  ds?: number[];
  /** Bosse ou creux par colonne, le long de la normale de la section (pectoraux, omoplates, sillon du dos), en m. */
  dr?: number[];
}

/** Point de la colonne `c` sur une section ovale de demi-axes `w`, `front`, `back`. */
function sectionPoint(row: TorsoRow, c: number): V3 {
  const th = (c * Math.PI) / (TORSO_COLUMNS - 1);
  const e = 2 / (row.n ?? 2.5);
  const u = Math.sin(th);
  const v = Math.cos(th);
  const x = row.w * Math.abs(u) ** e;
  const z = (v >= 0 ? row.front : -row.back) * Math.abs(v) ** e;
  const dr = row.dr?.[c] ?? 0;
  // Normale de la section, approchée par la direction du centre : assez juste pour une retouche de quelques mm.
  const l = Math.hypot(x, z) || 1;
  return [x + (dr * x) / l, row.s + (row.ds?.[c] ?? 0), z + (dr * z) / l];
}

/** Demi-grille du buste d'après ses rangées. */
export function buildTorsoCage(rows: TorsoRow[]): V3[][] {
  return rows.map((row) => Array.from({ length: TORSO_COLUMNS }, (_, c) => sectionPoint(row, c)));
}

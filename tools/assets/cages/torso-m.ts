/**
 * Buste de l'homme : bassin et taille aux cotes du tube d'origine (les jambes s'y raccordent de même), cage
 * thoracique en V jusqu'aux aisselles, clavicules, trapèzes en pente jusqu'à l'acromion, base du cou. Abscisses `s`
 * le long du buste depuis le bas du bassin : hanches à 0,12, lombaires à 0,23, thorax à 0,43, base du cou à 0,65 ;
 * épaules (tête de l'humérus) à 0,588 et 0,17 m de côté.
 */
import type { V3 } from '../cage.ts';
import { buildTorsoCage, type TorsoRow } from './torso.ts';

/** Colonnes : avant, 22,5°, 45°, 67,5°, côté, 112,5°, 135°, 157,5°, dos. */
const ROWS: TorsoRow[] = [
  // Sous la taille, le dos reste en retrait : les fesses viennent du bassin (`pelvisMass`), pas de la cage.
  { s: 0.03, w: 0.1, front: 0.074, back: 0.046 }, // dans le bassin
  { s: 0.08, w: 0.126, front: 0.087, back: 0.056 },
  { s: 0.14, w: 0.134, front: 0.092, back: 0.068 }, // crêtes iliaques
  { s: 0.22, w: 0.126, front: 0.085, back: 0.083 }, // taille
  { s: 0.3, w: 0.131, front: 0.087, back: 0.086, dr: [0, 0, 0, 0, 0, 0, 0, 0, -0.003] },
  { s: 0.38, w: 0.146, front: 0.093, back: 0.091, dr: [0, -0.002, -0.002, 0, 0, 0, 0.002, 0, -0.004] }, // côtes basses, sous le bord des pectoraux
  // Pectoraux de part et d'autre du sternum, omoplates, sillon de la colonne.
  { s: 0.46, w: 0.16, front: 0.104, back: 0.098, dr: [0.001, 0.008, 0.007, 0.001, 0, 0, 0.005, 0.004, -0.004] },
  { s: 0.53, w: 0.163, front: 0.1, back: 0.1, dr: [0.001, 0.006, 0.007, 0.002, 0, 0, 0.006, 0.004, -0.003] }, // aisselles
  { s: 0.58, w: 0.165, front: 0.08, back: 0.09, n: 2.7 }, // clavicules
  // Acromion : le bout de l'épaule, un peu au-dessus de la tête de l'humérus ; devant, le creux sous la gorge.
  { s: 0.612, w: 0.166, front: 0.064, back: 0.08, n: 2.6, ds: [-0.008, -0.007, -0.004, -0.002, 0, 0.002, 0.004, 0.006, 0.008] },
  { s: 0.648, w: 0.112, front: 0.055, back: 0.072, n: 2.3, ds: [-0.014, -0.012, -0.008, -0.004, -0.004, 0.006, 0.012, 0.016, 0.018] }, // trapèzes, en pente vers l'épaule
  // Base du cou : basse sous la gorge, haute vers la nuque où les trapèzes montent le long du cou.
  { s: 0.664, w: 0.062, front: 0.052, back: 0.06, n: 2, ds: [-0.022, -0.018, -0.008, 0.006, 0.018, 0.024, 0.028, 0.03, 0.03] },
];

/**
 * Épaisseur du tronc : la cage thoracique et le dos un peu plus profonds que les cotes ci-dessus, et un peu plus
 * larges sous les épaules. Le bassin (où se raccordent les jambes), l'acromion et la base du cou ne bougent pas.
 */
const DEPTH = 1.28;
const WIDTH = 1.08;
const ramp = (s: number, a: number, b: number) => Math.min(1, Math.max(0, (s - a) / (b - a)));
const thick = (r: TorsoRow): TorsoRow => {
  const d = 1 + (DEPTH - 1) * ramp(r.s, 0.14, 0.3) * (1 - ramp(r.s, 0.585, 0.675));
  const w = 1 + (WIDTH - 1) * ramp(r.s, 0.14, 0.3) * (1 - ramp(r.s, 0.53, 0.612));
  return { ...r, w: r.w * w, front: r.front * d, back: r.back * d };
};

export const TORSO_M: V3[][] = buildTorsoCage(ROWS.map(thick));

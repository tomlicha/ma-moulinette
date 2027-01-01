/**
 * Buste de l'homme : bassin et taille aux cotes du tube d'origine (les jambes s'y raccordent de même), cage
 * thoracique en V jusqu'aux aisselles, clavicules, trapèzes en pente jusqu'à l'acromion, base du cou. Abscisses `s`
 * le long du buste depuis le bas du bassin : hanches à 0,12, lombaires à 0,23, thorax à 0,43, base du cou à 0,65 ;
 * épaules (tête de l'humérus) à 0,588 et 0,17 m de côté. Poitrine d'environ 34 cm de large pour 1,75 m ; de profil,
 * elle est à peine plus profonde que la taille (environ 23,5 cm contre 20,5) : les omoplates, puis le creux des reins.
 */
import type { V3 } from '../cage.ts';
import { buildTorsoCage, type TorsoRow } from './torso.ts';

/** Colonnes : avant, 22,5°, 45°, 67,5°, côté, 112,5°, 135°, 157,5°, dos. */
const ROWS: TorsoRow[] = [
  // Sous la taille, le dos reste en retrait : les fesses viennent du bassin (`pelvisMass`), pas de la cage.
  { s: 0.03, w: 0.1097, front: 0.0798, back: 0.0494 }, // dans le bassin
  { s: 0.08, w: 0.1399, front: 0.0954, back: 0.061 },
  { s: 0.14, w: 0.1498, front: 0.1017, back: 0.0749 }, // crêtes iliaques
  { s: 0.22, w: 0.1412, front: 0.1037, back: 0.094 }, // taille
  { s: 0.3, w: 0.1466, front: 0.1118, back: 0.1026, dr: [0, 0, 0, 0, 0, 0, 0, 0, -0.003] }, // creux des reins
  { s: 0.38, w: 0.1616, front: 0.1134, back: 0.1118, dr: [0, -0.001, -0.001, 0, 0, 0, 0.002, 0, -0.004] }, // côtes basses, sous le bord des pectoraux
  // Pectoraux secs, à peine en avant du sternum ; omoplates, sillon de la colonne.
  { s: 0.46, w: 0.1691, front: 0.115, back: 0.121, dr: [0.001, 0.004, 0.004, 0.001, 0, 0, 0.005, 0.004, -0.004] },
  { s: 0.53, w: 0.1669, front: 0.1118, back: 0.1242, dr: [0.001, 0.003, 0.004, 0.002, 0, 0, 0.005, 0.004, -0.003] }, // aisselles
  { s: 0.578, w: 0.156, front: 0.0984, back: 0.1134, n: 2.4 }, // clavicules
  // Acromion : le bout de l'épaule, un peu au-dessus de la tête de l'humérus ; devant, le creux sous la gorge.
  { s: 0.604, w: 0.147, front: 0.0766, back: 0.0955, n: 2.2, ds: [-0.008, -0.007, -0.002, 0.004, 0.009, 0.01, 0.01, 0.009, 0.008] },
  // Trapèzes : en pente douce vers l'épaule (environ 25°), en creux jusqu'au flanc du cou, où ils remontent vers la nuque.
  { s: 0.63, w: 0.0987, front: 0.063, back: 0.0819, n: 2.3, ds: [-0.026, -0.022, -0.012, 0.002, 0.009, 0.011, 0.012, 0.013, 0.015] },
  // Base du cou : basse sous la gorge, haute vers la nuque où les trapèzes montent le long du cou.
  { s: 0.66, w: 0.0672, front: 0.0536, back: 0.0624, n: 2, ds: [-0.046, -0.04, -0.028, -0.014, -0.006, -0.002, 0.002, 0.006, 0.008] },
];

export const TORSO_M: V3[][] = buildTorsoCage(ROWS);

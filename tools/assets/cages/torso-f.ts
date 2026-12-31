/**
 * Buste de la femme : même bassin que l'homme (les jambes s'y raccordent de même), taille marquée sans étranglement,
 * une seule masse de poitrine sous le maillot (pas deux bosses) dont le dessous rejoint la cage thoracique en pente
 * douce, épaules plus étroites et plus tombantes, base du cou plus fine (cou à 0,82 de celui de l'homme). Mêmes
 * abscisses `s` que `torso-m.ts`.
 */
import type { V3 } from '../cage.ts';
import { buildTorsoCage, type TorsoRow } from './torso.ts';

/** Colonnes : avant, 22,5°, 45°, 67,5°, côté, 112,5°, 135°, 157,5°, dos. */
const ROWS: TorsoRow[] = [
  { s: 0.03, w: 0.1, front: 0.074, back: 0.046 }, // dans le bassin, comme l'homme
  { s: 0.08, w: 0.126, front: 0.087, back: 0.056 },
  { s: 0.14, w: 0.134, front: 0.092, back: 0.068 }, // crêtes iliaques
  { s: 0.22, w: 0.118, front: 0.088, back: 0.086 }, // taille
  { s: 0.3, w: 0.12, front: 0.09, back: 0.088, dr: [0, 0, 0, 0, 0, 0, 0, 0, -0.003] },
  // Sous la poitrine : la cage thoracique, d'où la poitrine part en pente douce.
  { s: 0.37, w: 0.13, front: 0.097, back: 0.093, dr: [0, 0, 0, 0, 0, 0, 0.002, 0, -0.004] },
  // Poitrine : une masse large devant, pleine jusqu'au milieu (pas de sillon), qui s'efface vers les aisselles.
  { s: 0.425, w: 0.138, front: 0.128, back: 0.098, dr: [0.002, 0.006, 0.004, 0, 0, 0, 0.004, 0.003, -0.004] },
  { s: 0.475, w: 0.142, front: 0.13, back: 0.1, dr: [0.001, 0.005, 0.004, 0, 0, 0, 0.005, 0.004, -0.004] },
  { s: 0.53, w: 0.133, front: 0.106, back: 0.1, dr: [0, 0.002, 0.003, 0.001, 0, 0, 0.005, 0.004, -0.003] }, // aisselles
  { s: 0.578, w: 0.135, front: 0.078, back: 0.088, n: 2.3 }, // clavicules
  // Acromion, plus bas et moins large que chez l'homme : l'épaule tombe davantage.
  { s: 0.604, w: 0.132, front: 0.06, back: 0.075, n: 2.1, ds: [-0.008, -0.007, -0.002, 0.004, 0.009, 0.008, 0.008, 0.008, 0.008] },
  { s: 0.628, w: 0.08, front: 0.048, back: 0.064, n: 2.2, ds: [-0.024, -0.02, -0.012, -0.004, 0.002, 0.004, 0.006, 0.009, 0.011] }, // trapèzes, en pente
  { s: 0.656, w: 0.058, front: 0.044, back: 0.048, n: 2, ds: [-0.042, -0.036, -0.024, -0.012, -0.006, -0.002, 0.002, 0.005, 0.006] }, // base du cou, montant vers la nuque
];

export const TORSO_F: V3[][] = buildTorsoCage(ROWS);

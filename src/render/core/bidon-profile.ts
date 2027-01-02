/**
 * La silhouette d'un bidon de vélo de 600 ml, d'après de vrais produits : `[distance au fond, rayon]`, en m, du fond à la
 * tétine. Les vélos (`tools/assets/bottle.ts`) et les bidons posés dans les décors la partagent.
 */
export type BidonProfile = readonly (readonly [number, number])[];

/** Le corps : fond arrondi, gorge de préhension (de 0,124 à 0,140) où se loge le porte-bidon, épaule courte. */
const BODY: BidonProfile = [
  [0, 0.029], [0.004, 0.035], [0.012, 0.037], [0.112, 0.037], [0.124, 0.0334], [0.14, 0.0334], [0.152, 0.037], [0.17, 0.0366], [0.184, 0.0282],
];
/** Le bouchon vissé, plus étroit que le corps, puis la tétine : son col, le capuchon à tirer et son bourrelet. */
const CAP: BidonProfile = [
  [0.1845, 0.0312], [0.199, 0.0312], [0.208, 0.018], [0.2085, 0.0112], [0.216, 0.0108], [0.2165, 0.0082], [0.224, 0.0082], [0.225, 0.0096], [0.23, 0.0055],
];

export const BIDON_PROFILE: BidonProfile = [...BODY, ...CAP];
export const BIDON_BODY = BODY;
export const BIDON_CAP = CAP;
/** La même silhouette en peu de facettes, pour les bidons posés dans les décors (garage, atelier au bord de la route). */
export const BIDON_DECOR_BODY: BidonProfile = [[0, 0.03], [0.011, 0.037], [0.112, 0.037], [0.126, 0.033], [0.138, 0.033], [0.152, 0.037], [0.184, 0.029]];
export const BIDON_DECOR_CAP: BidonProfile = [[0.1845, 0.031], [0.199, 0.031], [0.21, 0.012], [0.23, 0.009]];

export const BIDON_RADIUS = 0.037;
export const BIDON_LENGTH = 0.23;

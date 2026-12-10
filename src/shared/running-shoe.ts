/**
 * Les cotes de la chaussure de running (silhouette d'une chaussure d'entraînement, sans marque), en un seul endroit : le
 * générateur en tire le modèle 3D (le coureur à pied et la paire du paillasson), le vestiaire son dessin de profil.
 * Repère : `t` va du talon (0) à la pointe (1) ; les hauteurs et demi-largeurs sont en m, semelle posée à 0.
 *
 * N'importe rien : le script de génération (Node) l'importe tel quel.
 */

export const SHOE_LENGTH = 0.33;
/** Épaisseur de la semelle d'usure. */
export const OUTSOLE = 0.01;
/** L'ouverture où entre le pied, entre ces deux `t`. */
export const SHOE_OPENING = [0.07, 0.38] as const;
/** Notre bande de flanc, de `t` à `t`. */
export const SHOE_STRIPE = [0.14, 0.72] as const;

type Profile = (t: number) => number;

/** Courbe par points, à mi-chemin entre la ligne brisée et la courbe lissée. */
function keys(list: readonly (readonly [number, number])[]): Profile {
  return (t) => {
    let i = 1;
    while (i < list.length - 1 && t > list[i]![0]) i++;
    const [a, va] = list[i - 1]!;
    const [b, vb] = list[i]!;
    const k = Math.min(1, Math.max(0, (t - a) / (b - a)));
    return va + (vb - va) * (k + k * k * (3 - 2 * k)) * 0.5;
  };
}

/** Dessous de la semelle : biseau au talon, pointe relevée. */
export const shoeBottom = keys([[0, 0.016], [0.07, 0.003], [0.15, 0], [0.62, 0], [0.8, 0.006], [0.92, 0.019], [1, 0.034]]);
/** Haut de la mousse : épaisse au talon, fine à l'avant. */
export const shoeFoam = keys([[0, 0.064], [0.15, 0.062], [0.4, 0.05], [0.65, 0.039], [0.85, 0.042], [1, 0.047]]);
/** Haut de la tige : languette de talon, col, cou-de-pied, bout. */
export const shoeTop = keys([[0, 0.128], [0.05, 0.152], [0.14, 0.138], [0.3, 0.126], [0.42, 0.14], [0.55, 0.112], [0.7, 0.085], [0.85, 0.073], [0.95, 0.068], [1, 0.058]]);
/** Demi-largeur au haut de la mousse. */
export const shoeWidth = keys([[0, 0.032], [0.07, 0.05], [0.25, 0.05], [0.45, 0.047], [0.66, 0.059], [0.83, 0.057], [0.93, 0.049], [1, 0.032]]);
/** Bords bas et haut de la bande, en part de la tige (0 : haut de la mousse, 1 : haut). */
export const stripeLow = keys([[0.14, 0.38], [0.45, 0.05], [0.72, 0.04]]);
export const stripeHigh = keys([[0.14, 0.56], [0.45, 0.34], [0.72, 0.09]]);

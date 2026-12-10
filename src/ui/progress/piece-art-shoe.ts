import { SHOE_LENGTH, SHOE_OPENING, SHOE_STRIPE, shoeBottom, shoeFoam, shoeTop, OUTSOLE, stripeHigh, stripeLow } from '../../shared/running-shoe';

/**
 * La chaussure de profil, en SVG, tirée des mêmes cotes que le modèle 3D (shared/running-shoe.ts) : tige à la couleur de
 * la pièce, mousse blanche, semelle et bande sombres.
 */

const DARK = '#14202e';
const FOAM = '#f4f4f0';
const SCALE = 42 / SHOE_LENGTH;
const POINTS = 20;

const xy = (t: number, h: number) => `${(3 + t * SHOE_LENGTH * SCALE).toFixed(1)} ${(36 - h * SCALE).toFixed(1)}`;

/** La surface entre deux profils, de `a` à `b`. */
function band(low: (t: number) => number, high: (t: number) => number, a = 0, b = 1): string {
  const ts = Array.from({ length: POINTS + 1 }, (_, i) => a + ((b - a) * i) / POINTS);
  return `M${[...ts.map((t) => xy(t, high(t))), ...ts.reverse().map((t) => xy(t, low(t)))].join(' L')} Z`;
}

export function shoeShape(colour: string): string {
  const rubber = (t: number) => shoeBottom(t) + OUTSOLE;
  const upperAt = (t: number, k: number) => shoeFoam(t) + (shoeTop(t) - shoeFoam(t)) * k;
  return [
    `<path d="${band(shoeFoam, shoeTop)}" fill="${colour}"/>`,
    `<path d="${band((t) => upperAt(t, stripeLow(t)), (t) => upperAt(t, stripeHigh(t)), ...SHOE_STRIPE)}" fill="${DARK}" stroke="none"/>`,
    `<path d="${band((t) => shoeTop(t) - 0.012, shoeTop, ...SHOE_OPENING)}" fill="${DARK}" stroke="none"/>`,
    `<path d="${band(rubber, shoeFoam)}" fill="${FOAM}"/>`,
    `<path d="${band(shoeBottom, rubber)}" fill="${DARK}"/>`,
  ].join('');
}

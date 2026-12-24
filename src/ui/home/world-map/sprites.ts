import { n } from './svg';

/**
 * Ce qui est debout sur la carte des parcours (arbres, montagnes, maisons, tours, moulin…), dessiné autour de son pied
 * en (0, 0). `snow` : la neige de la saison d'hiver.
 */

const shadow = (rx: number, ry = rx * 0.32, dx = rx * 0.25) => `<ellipse cx="${n(dx)}" cy="0" rx="${n(rx)}" ry="${n(ry)}" fill="#1F3312" opacity=".22"/>`;

export type Tint = readonly [light: string, dark: string];

export const AUTUMN: readonly Tint[] = [['#F76707', '#D9480F'], ['#FAB005', '#E67700'], ['#E03131', '#B02525'], ['#FD7E14', '#D9630C']];
export const CONIFER: Tint = ['#3F8552', '#2C6640'];
export const BROADLEAF: Tint = ['#5FA35F', '#417F47'];

export function pine([c1, c2]: Tint, snow = false): string {
  const cap = snow ? '<path d="M0 -20 L4.6 -13 L-4.6 -13Z M0 -13 L4 -8.4 L-4 -8.4Z" fill="#fff"/>' : '';
  return `${shadow(9)}<rect x="-1.5" y="-4" width="3" height="5" fill="#6B4A2B"/><path d="M0 -20 L8 -8 L-8 -8Z M0 -13 L10 -2 L-10 -2Z" fill="${c1}"/><path d="M0 -20 L8 -8 L0 -8Z M0 -13 L10 -2 L0 -2Z" fill="${c2}"/>${cap}`;
}

/** Sous la neige, un feuillu est nu : son tronc, ses branches et ce qui s'y est posé. */
const BARE =
  '<path d="M0 1 V-14 M0 -5 L-6 -12 M0 -7 L6 -13 M0 -11 L-4 -18 M0 -11 L4 -18" stroke="#8A6B58" stroke-width="1.8" stroke-linecap="round" fill="none"/>' +
  '<path d="M-7 -13 L-4 -11 M4 -12 L7 -14 M-5 -18.6 L-2.6 -17 M2.6 -17 L5 -18.6" stroke="#fff" stroke-width="2.4" stroke-linecap="round"/>';

export function leaf([c1, c2]: Tint, snow = false): string {
  if (snow) return `${shadow(7)}${BARE}`;
  return `${shadow(9)}<rect x="-1.5" y="-7" width="3" height="8" fill="#7A5232"/><circle cy="-12" r="8.5" fill="${c2}"/><circle cx="-1.8" cy="-14" r="6.6" fill="${c1}"/>`;
}

export function mountain(w: number, h: number, light: string, dark: string, peak = true): string {
  const cap = peak
    ? `<path d="M0 ${-h} L${-w * 0.12} ${-h * 0.73} L${-w * 0.05} ${-h * 0.76} L${-w * 0.01} ${-h * 0.66} L${w * 0.05} ${-h * 0.75} L${w * 0.13} ${-h * 0.73}Z" fill="#fff"/>`
    : '';
  return (
    `${shadow(w * 0.56, w * 0.09, w * 0.08)}<path d="M${-w / 2} 0 L${-w * 0.2} ${-h * 0.62} L${-w * 0.11} ${-h * 0.55} L0 ${-h} L${w * 0.17} ${-h * 0.66} L${w * 0.24} ${-h * 0.7} L${w / 2} 0Z" fill="${light}"/>` +
    `<path d="M0 ${-h} L${w * 0.17} ${-h * 0.66} L${w * 0.24} ${-h * 0.7} L${w / 2} 0 L${w * 0.1} 0 L${w * 0.06} ${-h * 0.42} Z" fill="${dark}"/>${cap}`
  );
}

export function house(wall: string, roof: string, snow = false): string {
  const cap = snow ? '<path d="M-7 -14.2 L0 -19.4 L7 -14.2 Z" fill="#fff"/>' : '';
  return `${shadow(13, 4, 4)}<rect x="-9" y="-10" width="18" height="10" fill="${wall}"/><path d="M-12 -10 L0 -19 L12 -10Z" fill="${roof}"/>${cap}<rect x="-2" y="-6" width="4" height="6" fill="#6B4A2B"/>`;
}

export function tower(h: number, body: string, side: string, snow = false): string {
  const windows = Array.from({ length: Math.floor((h - 6) / 8) }, (_, i) => `<rect x="-6" y="${-h + 5 + i * 8}" width="7" height="3" fill="#FFF3BF" opacity=".9"/>`).join('');
  const cap = snow ? `<rect x="-10" y="${-h - 2.5}" width="21" height="4" rx="2" fill="#fff"/>` : '';
  return `${shadow(14, 4.5, 6)}<rect x="-9" y="${-h}" width="12" height="${h}" fill="${body}"/><rect x="3" y="${-h}" width="7" height="${h}" fill="${side}"/>${windows}${cap}`;
}

/** Le mont Royal et sa croix. */
export function royal(snow = false): string {
  const [light, dark] = snow ? ['#DCE8EF', '#C3D6E2'] : ['#6FA35E', '#5B8C4E'];
  // Sous la neige, quelques sapins sur ses pentes : sans eux le mont ressemble à une coupole.
  const trees = snow ? [[-28, -6], [-12, -16], [20, -10]].map(([x, y]) => `<g transform="translate(${x} ${y}) scale(.6)">${pine(CONIFER, true)}</g>`).join('') : '';
  return `${shadow(46, 10, 6)}<path d="M-48 0 C-30 -44 24 -48 48 0Z" fill="${light}"/><path d="M4 -34 C24 -30 38 -16 48 0 L12 0Z" fill="${dark}"/><path d="M0 -50 V-30 M-7 -44 H7" stroke="${snow ? '#5B6470' : '#fff'}" stroke-width="3.5" stroke-linecap="round"/>${trees}`;
}

export const windmill =
  `${shadow(16, 5, 6)}<path d="M-11 0 L-7 -30 L7 -30 L11 0Z" fill="#F8EFDA" stroke="#8A6B45" stroke-width="2"/><rect x="-3" y="-9" width="6" height="9" fill="#8A6B45"/><path d="M-9 -30 L0 -41 L9 -30Z" fill="#B83A1B"/>` +
  '<g><animateTransform attributeName="transform" type="rotate" from="0 0 -31" to="360 0 -31" dur="9s" repeatCount="indefinite"/><path d="M-20 -51 L20 -11 M20 -51 L-20 -11" stroke="#6B4A2B" stroke-width="2"/>' +
  '<path d="M-20 -51 L-13 -52 L-3 -36 L-7 -33Z M20 -51 L21 -44 L5 -34 L2 -38Z M20 -11 L13 -10 L3 -26 L7 -29Z M-20 -11 L-21 -18 L-5 -28 L-2 -24Z" fill="#FFF4DC" stroke="#6B4A2B" stroke-width="1"/></g><circle cy="-31" r="3" fill="#6B4A2B"/>';

export const sailboat =
  '<g><animateTransform attributeName="transform" type="translate" values="0 0;0 3;0 0" dur="4s" repeatCount="indefinite"/><path d="M0 -26 L0 0 L-15 0Z" fill="#fff"/><path d="M3 -19 L14 0 L3 0Z" fill="#FFD43B"/><path d="M-18 4 L18 4 L11 11 L-11 11Z" fill="#B83A1B"/></g>';

export const balloon =
  '<g><animateTransform attributeName="transform" type="translate" values="0 0;0 -9;0 0" dur="6s" repeatCount="indefinite"/><ellipse cy="-46" rx="20" ry="24" fill="#E8590C"/><ellipse cy="-46" rx="9" ry="24" fill="#FFD43B"/><path d="M-11 -25 L-6 -11 M11 -25 L6 -11" stroke="#6B4A2B" stroke-width="1.5"/><rect x="-7" y="-11" width="14" height="10" rx="2" fill="#8A6B45"/></g>';

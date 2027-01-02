import { sockAccent } from '../../domain/progress/wardrobe/sock-colours';
import { hex, shade } from './climb-color';

/**
 * La chaussette telle qu'une marque de vélo la montre en boutique : seule, de profil sur un pied fantôme, la pointe à
 * droite et un peu plus bas que la cheville, la jambe haute et fine, le revers plat. Le contour est relevé sur des photos
 * de produits (repère de 1200 × 1536, ramené aux 48 unités des autres dessins) ; le motif est le nôtre.
 */

export type SockDesign = 'wordmark' | 'band' | 'aero';

/** Comme chez une marque, chaque modèle a son motif : le nom sur la jambe pour les unies, un bandeau ou le pied aéro pour les autres. */
const DESIGNS: Readonly<Record<string, SockDesign>> = { 'chaussettes-erable': 'band', 'chaussettes-edelweiss': 'band', 'chaussettes-vertes': 'aero' };

export const sockDesign = (pieceId?: string): SockDesign => DESIGNS[pieceId ?? ''] ?? 'wordmark';

const OUTLINE =
  'M75 88C85 72 200 68 320 70C450 74 560 96 598 122C592 170 580 200 570 232C540 360 505 520 478 650C466 712 468 760 486 815C505 875 550 925 610 980C700 1065 790 1150 880 1215C945 1262 1010 1276 1065 1290C1140 1310 1188 1345 1186 1380C1184 1418 1140 1432 1080 1445C980 1464 820 1470 720 1468C650 1466 610 1455 560 1420C495 1370 440 1325 370 1295C280 1260 170 1232 95 1208C40 1188 14 1145 15 1098C17 1040 45 975 70 900C95 825 100 760 101 650C102 450 92 250 75 88Z';

/** Le bas du revers. */
const CUFF = 'M83 190C200 178 430 188 579 214';
const CUFF_AREA = `M0 0H700V214H579C430 188 200 178 83 190H0Z`;
const HEEL = 'M0 955L48 968C150 1000 215 1080 205 1160C200 1200 180 1225 150 1240L0 1270Z';
const TOE = 'M1058 1270C1025 1325 1025 1395 1056 1470H1220V1270Z';
/** Le maintien de la voûte : des côtes en biais, du cou-de-pied à la semelle. */
const ARCH = [0, 1, 2, 3, 4, 5].map((i) => `M${650 + i * 36} ${1000 + i * 34}Q${600 + i * 36} ${1230 + i * 14} ${455 + i * 38} ${1390 + i * 18}`).join('');

/** Les dégradés d'une page entière partagent un espace de noms : chaque dessin a les siens. */
let seq = 0;

/** Notre marque : deux cols, comme un M. */
const emblem = (ink: string): string => `<path d="M176 470L262 360L306 416L352 340L448 470" fill="none" stroke="${ink}" stroke-width="30" stroke-linecap="round" stroke-linejoin="round"/>`;

/** Les nervures du modèle aéro : du revers à la cheville, dans l'axe de la jambe. */
const FINS = [1, 2, 3, 4, 5, 6].map((i) => `M${83 + i * 71} 205L${101 + i * 54} 860`).join('');

const word = (x: number, y: number, turn: number, size: number, length: number, ink: string): string =>
  `<text transform="translate(${x} ${y}) rotate(${turn})" font-family="system-ui, -apple-system, Segoe UI, Roboto, Arial, sans-serif" font-size="${size}" font-weight="800" textLength="${length}" lengthAdjust="spacingAndGlyphs" fill="${ink}" stroke="none">MOULINETTE</text>`;

/** La chaussette de couleur `colour` ; `fill` la remplace pour la maille (le reflet d'un métal). */
export function sockArt(colour: string, design: SockDesign = 'wordmark', fill: string = colour): string {
  const id = `sk${++seq}`;
  const ink = hex(sockAccent(parseInt(colour.slice(1), 16)));
  const deep = shade(colour, -0.45);
  const motif = {
    // Le nom à la verticale sur la jambe, le talon et la pointe qui tranchent.
    wordmark: () => `<path d="${HEEL}${TOE}" fill="${ink}"/>${word(284, 280, 94, 138, 550, ink)}`,
    // Un large bandeau et la roue à trois bâtons.
    band: () => `<path d="M0 282C200 270 420 280 620 300V566C420 546 200 536 0 548Z" fill="${ink}"/>${emblem(colour)}<path d="${HEEL}${TOE}" fill="${ink}"/>`,
    // La jambe lisse à fines nervures, le pied plus profond.
    aero: () =>
      `<path d="M0 880C150 850 350 830 520 850L1220 1200V1536H0Z" fill="${deep}"/><path d="${FINS}" fill="none" stroke="#000" stroke-opacity=".16" stroke-width="9"/><path d="${CUFF_AREA}" fill="${deep}"/>${word(112, 165, 1.5, 84, 440, '#f4f4f0')}`,
  }[design];
  return [
    `<defs><clipPath id="${id}c"><path d="${OUTLINE}"/></clipPath>`,
    `<linearGradient id="${id}l" gradientUnits="userSpaceOnUse" x1="60" y1="0" x2="1200" y2="60"><stop offset="0" stop-color="#000" stop-opacity=".2"/><stop offset=".18" stop-color="#fff" stop-opacity=".16"/><stop offset=".34" stop-color="#fff" stop-opacity="0"/><stop offset=".47" stop-color="#000" stop-opacity=".14"/><stop offset="1" stop-color="#000" stop-opacity=".14"/></linearGradient>`,
    // La lumière du pied vient du dessus : en travers de son axe, et non de celui de la jambe.
    `<linearGradient id="${id}f" gradientUnits="userSpaceOnUse" x1="760" y1="1090" x2="655" y2="1430"><stop offset="0" stop-color="#fff" stop-opacity=".14"/><stop offset=".45" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".25"/></linearGradient>`,
    // Chaque lumière à sa partie, fondues à la cheville.
    ...(['l', 'f'] as const).map(
      (part) =>
        `<linearGradient id="${id}${part}g" gradientUnits="userSpaceOnUse" x1="0" y1="780" x2="0" y2="1120"><stop offset="0" stop-color="#fff" stop-opacity="${part === 'l' ? 1 : 0}"/><stop offset="1" stop-color="#fff" stop-opacity="${part === 'l' ? 0 : 1}"/></linearGradient><mask id="${id}${part}m" maskUnits="userSpaceOnUse" x="0" y="0" width="1220" height="1536"><path d="M0 0H1220V1536H0Z" fill="url(#${id}${part}g)"/></mask>`,
    ),
    `<pattern id="${id}k" width="34" height="34" patternUnits="userSpaceOnUse" patternTransform="rotate(4)"><path d="M8 0V34" stroke="#000" stroke-opacity=".09" stroke-width="10"/><path d="M22 0V34" stroke="#fff" stroke-opacity=".07" stroke-width="8"/></pattern></defs>`,
    `<g transform="translate(5.66 .48) scale(.0305)" stroke="none">`,
    `<path d="${OUTLINE}" fill="${fill}"/>`,
    `<g clip-path="url(#${id}c)">`,
    `<path d="M0 0H700V870C450 840 250 860 0 900Z" fill="url(#${id}k)"/><path d="M0 900C250 860 450 840 700 870" fill="none" stroke="#000" stroke-opacity=".1" stroke-width="10"/>`,
    motif(),
    // Le revers, le maintien de la voûte, la couture du talon et de la pointe.
    `<path d="${CUFF}" fill="none" stroke="#000" stroke-opacity=".3" stroke-width="13"/>`,
    `<path d="${ARCH}" fill="none" stroke="#000" stroke-opacity=".14" stroke-width="14"/>`,
    `<path d="M48 968C150 1000 215 1080 205 1160C200 1200 180 1225 150 1240M1058 1290C1025 1335 1025 1395 1056 1460" fill="none" stroke="#000" stroke-opacity=".25" stroke-width="9"/>`,
    // Le volume : la lumière en travers de la jambe et du pied, le bord qui s'assombrit.
    ...(['l', 'f'] as const).map((part) => `<path d="M0 0H1220V1536H0Z" fill="url(#${id}${part})" mask="url(#${id}${part}m)"/>`),
    `<path d="${OUTLINE}" fill="none" stroke="#000" stroke-opacity=".09" stroke-width="84"/><path d="${OUTLINE}" fill="none" stroke="#000" stroke-opacity=".09" stroke-width="40"/></g>`,
    `<path d="${OUTLINE}" fill="none" stroke="${shade(colour, -0.55)}" stroke-width="11" stroke-linejoin="round"/></g>`,
  ].join('');
}

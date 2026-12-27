import type { Glasses } from '../../domain/progress/wardrobe/glasses';
import type { Piece, Slot } from '../../domain/progress/wardrobe/pieces';
import { hex } from './climb-color';
import { shoeShape } from './piece-art-shoe';

/** Le dessin d'une pièce du vestiaire, à sa couleur. Dessin issu de nos seules données. */

/** Les lunettes, dessinées selon leur modèle ; « Sans lunettes » montre un écran barré. */
export const GLASSES_ART: Record<Glasses, string> = {
  shield: '<path d="M4 16 L44 16 L43 27 Q37 34 28 28 L24 24 L20 28 Q11 34 5 27 Z"/>',
  half: '<path d="M5 18 L21 18 Q21 31 13 31 Q5 31 5 18 Z M27 18 L43 18 Q43 31 35 31 Q27 31 27 18 Z"/><path d="M3 17 L45 17" fill="none" stroke-width="3"/>',
  round: '<circle cx="14" cy="25" r="8"/><circle cx="34" cy="25" r="8"/><path d="M22 24 Q24 20 26 24 M6 23 L2 21 M42 23 L46 21" fill="none"/>',
  none: '<path d="M4 16 L44 16 L43 27 Q37 34 28 28 L24 24 L20 28 Q11 34 5 27 Z" fill="none" stroke-dasharray="3 2"/><path d="M9 41 L39 7" fill="none" stroke-width="3"/>',
};

/** Le dessin d'un modèle de lunettes, seul (pastille du vestiaire). */
export function glassesArt(model: Glasses): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" fill="#5a6472" stroke="#14171a" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">${GLASSES_ART[model]}</svg>`;
}

/** Les longues ouvertures en amande du casque grimpeur, sur le même profil que le casque. */
export const CLIMB_WINDOWS = '<path d="M11 19 Q20 11.5 34 14 Q22 14.5 11 19 Z M8 26 Q18 15.5 37 19.5 Q22 19.5 8 26 Z M13 28.5 Q18 22.5 26 25.5 Q20 29.5 13 28.5 Z M28 27 Q32 22.5 40 25.5 Q35 27 28 27 Z M38 15.5 Q42 18 42.5 22.5 Q39.5 20 38 15.5 Z"/>';

/** La longue fente, la prise basse et la sortie arrière du casque caréné, sur le même profil que le casque. */
export const FAIRING_WINDOWS = '<path d="M30 17 Q38 18 42 25.5 Q34.5 23 30 17 Z M29 28.5 Q35 25.5 42 27 Q36 29.5 29 28.5 Z M7.5 23.5 L11.5 21.5 L11 28 L7.5 29 Z"/>';

const SHAPE: Record<Exclude<Slot, 'shoe' | 'glasses'>, string> = {
  jersey: '<path d="M14 8 L22 5 Q24 10 26 5 L34 8 L43 17 L37 24 L33 21 L33 43 L15 43 L15 21 L11 24 L5 17 Z"/>',
  shorts: '<path d="M13 8 L35 8 L40 40 L28 41 L24 22 L20 41 L8 40 Z"/>',
  helmet: '<path d="M5 31 Q6 11 27 11 Q43 13 44 28 L37 28 L34 34 L28 29 L10 34 Z"/>',
  // L'emplacement du modèle : le casque et ses ouvertures en lame.
  helmetmodel: '<path d="M5 31 Q6 11 27 11 Q43 13 44 28 L37 28 L34 34 L28 29 L10 34 Z"/><path d="M13 22 L21 17 M24 18 L33 19 M35 21 L39 25" fill="none"/>',
  lens: '<path d="M4 18 L44 18 L42 29 Q35 36 27 28 L24 24 L21 28 Q13 36 6 29 Z"/>',
  sock: '<path d="M18 5 L32 5 L31 27 L19 40 Q10 45 7 38 Q6 33 12 30 L19 24 Z"/>',
  glove: '<path d="M14 44 L14 28 L7 21 Q8 16 13 18 L17 22 L17 8 Q20 4 23 8 L23 19 L24 6 Q27 3 30 6 L30 19 L31 9 Q34 6 37 9 L36 30 L33 44 Z"/>',
  frame: '<path d="M10 33 L18 14 L36 14 L25 33 Z M36 14 L40 33 M18 14 L16 8 M36 14 L34 7 L41 8" fill="none" stroke-width="4.5"/>',
  tape: '<path d="M8 14 L28 14 Q42 16 40 28 Q38 40 24 38" fill="none" stroke-width="8"/>',
  saddle: '<path d="M4 20 Q14 15 24 19 L45 22 Q44 27 32 27 L22 30 Q8 32 4 20 Z"/>',
  tyre: '<circle cx="24" cy="24" r="17" fill="none" stroke-width="7"/>',
  // Un vélo de contre-la-montre : cadre profilé, prolongateurs devant.
  bike: '<path d="M11 33 m-8 0 a8 8 0 1 0 16 0 a8 8 0 1 0 -16 0 M37 33 m-8 0 a8 8 0 1 0 16 0 a8 8 0 1 0 -16 0 M11 33 L17 19 L32 18 L23 33 Z M32 18 L37 33 M17 19 L16 14 L21 14 M32 18 L32 13 L44 9" fill="none" stroke-width="2.6"/>',
  frontwheel: '<circle cx="24" cy="24" r="19"/><circle cx="24" cy="24" r="14" fill="#f8f3eb" stroke="none"/><path d="M24 24 L24 9 M24 24 L11 31.5 M24 24 L37 31.5" fill="none" stroke="#14171a" stroke-width="5"/><circle cx="24" cy="24" r="3" fill="#14171a"/>',
  wheel: '<circle cx="24" cy="24" r="19"/><circle cx="24" cy="24" r="3" fill="#14171a"/><path d="M24 8 A16 16 0 0 1 40 24 M24 40 A16 16 0 0 1 8 24" fill="none" stroke="#14171a" stroke-width="3"/>',
  frontbottle: '<path d="M9 20 Q9 17 12 17 L31 17 L35 20 L39 20 L39 28 L35 28 L31 31 L12 31 Q9 31 9 28 Z M16 31 L18 40 M28 31 L26 40"/><path d="M19 17 L19 31" fill="none"/>',
  rearbottle: '<path d="M13 34 Q10 31 13 28 L27 14 L33 14 L36 11 L40 15 L37 18 L37 24 L23 38 Q20 41 17 38 Z"/><path d="M20 21 L30 31 M26 36 L30 43" fill="none"/>',
};

/** Les pièces dessinées au trait : le trait prend leur couleur, pas un contour sombre. */
const STROKED: readonly Slot[] = ['bike', 'frame', 'tape', 'tyre'];

/**
 * La couleur d'une pièce ; une paire de lunettes n'en a pas à elle (le verre est l'emplacement « Verres ») : crème. Le
 * vélo et ses options n'en ont pas non plus : le turquoise de la maison.
 */
export function pieceColour(piece: Piece): string {
  const paint = Object.values(piece.paint)[0];
  return paint ? hex(paint.color) : piece.slot === 'glasses' ? '#f1e6d2' : '#5be3c9';
}

function shapeOf(piece: Piece, colour: string): string {
  if (piece.slot === 'shoe') return shoeShape(colour);
  if (piece.slot === 'glasses') return GLASSES_ART[piece.shape?.glasses ?? 'shield'];
  if (piece.shape?.helmetModel === 'climb') return `${SHAPE.helmet}<g fill="#14171a" stroke="none">${CLIMB_WINDOWS}</g>`;
  // Le caréné : sa bande claire sur le dessus en plus.
  if (piece.shape?.helmetModel === 'fairing') return `${SHAPE.helmet}<path d="M11 16.5 Q18 11 27 11 Q36 12 40.5 18 Q32 14.5 24 14.5 Q17 14.5 11 16.5 Z" fill="#f4f4f0" stroke="none"/><g fill="#14171a" stroke="none">${FAIRING_WINDOWS}</g>`;
  return SHAPE[piece.slot];
}

const svg = (slot: Slot, colour: string, body: string) => {
  const edge = STROKED.includes(slot) ? colour : '#14171a';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" fill="${colour}" stroke="${edge}" stroke-width="${slot === 'shoe' ? 0.8 : 1.5}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${body}</svg>`;
};

export function pieceArt(piece: Piece): string {
  const colour = pieceColour(piece);
  return svg(piece.slot, colour, shapeOf(piece, colour));
}

/** La forme d'un emplacement sans pièce, à la couleur donnée (l'origine d'une pastille), lisible seule en image. */
export function slotArt(slot: Exclude<Slot, 'shoe' | 'glasses'>, colour: string): string {
  return svg(slot, colour, SHAPE[slot]);
}

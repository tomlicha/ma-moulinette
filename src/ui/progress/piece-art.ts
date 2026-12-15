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

const SHAPE: Record<Exclude<Slot, 'shoe' | 'glasses'>, string> = {
  jersey: '<path d="M14 8 L22 5 Q24 10 26 5 L34 8 L43 17 L37 24 L33 21 L33 43 L15 43 L15 21 L11 24 L5 17 Z"/>',
  shorts: '<path d="M13 8 L35 8 L40 40 L28 41 L24 22 L20 41 L8 40 Z"/>',
  helmet: '<path d="M5 31 Q6 11 27 11 Q43 13 44 28 L37 28 L34 34 L28 29 L10 34 Z"/>',
  lens: '<path d="M4 18 L44 18 L42 29 Q35 36 27 28 L24 24 L21 28 Q13 36 6 29 Z"/>',
  sock: '<path d="M18 5 L32 5 L31 27 L19 40 Q10 45 7 38 Q6 33 12 30 L19 24 Z"/>',
  glove: '<path d="M14 44 L14 28 L7 21 Q8 16 13 18 L17 22 L17 8 Q20 4 23 8 L23 19 L24 6 Q27 3 30 6 L30 19 L31 9 Q34 6 37 9 L36 30 L33 44 Z"/>',
  frame: '<path d="M10 33 L18 14 L36 14 L25 33 Z M36 14 L40 33 M18 14 L16 8 M36 14 L34 7 L41 8" fill="none" stroke-width="4.5"/>',
  tape: '<path d="M8 14 L28 14 Q42 16 40 28 Q38 40 24 38" fill="none" stroke-width="8"/>',
  saddle: '<path d="M4 20 Q14 15 24 19 L45 22 Q44 27 32 27 L22 30 Q8 32 4 20 Z"/>',
  tyre: '<circle cx="24" cy="24" r="17" fill="none" stroke-width="7"/>',
};

/** Les pièces dessinées au trait : le trait prend leur couleur, pas un contour sombre. */
const STROKED: readonly Slot[] = ['frame', 'tape', 'tyre'];

/** La couleur d'une pièce ; une paire de lunettes n'en a pas à elle (le verre est l'emplacement « Verres ») : crème. */
export function pieceColour(piece: Piece): string {
  const paint = Object.values(piece.paint)[0];
  return paint ? hex(paint.color) : '#f1e6d2';
}

function shapeOf(piece: Piece, colour: string): string {
  if (piece.slot === 'shoe') return shoeShape(colour);
  if (piece.slot === 'glasses') return GLASSES_ART[piece.shape?.glasses ?? 'shield'];
  return SHAPE[piece.slot];
}

export function pieceArt(piece: Piece): string {
  const colour = pieceColour(piece);
  const edge = STROKED.includes(piece.slot) ? colour : '#14171a';
  return `<svg viewBox="0 0 48 48" fill="${colour}" stroke="${edge}" stroke-width="${piece.slot === 'shoe' ? 0.8 : 1.5}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${shapeOf(piece, colour)}</svg>`;
}

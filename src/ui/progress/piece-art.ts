import type { Glasses } from '../../domain/progress/wardrobe/glasses';
import type { Piece, Slot } from '../../domain/progress/wardrobe/pieces';
import { sockColours } from '../../domain/progress/wardrobe/sock-colours';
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

/**
 * Les casques à visière, de profil : la coque, la visière, le liseré à la seconde couleur, les parties noires (`cover`)
 * et les aérations au trait.
 */
export const VISOR_ART = {
  // Le chrono : une goutte, sa queue vers l'arrière, et la grande visière devant.
  chrono: {
    shell: 'M3 30 Q9 17 27 11 Q43 9 44 24 Q31 22 17 33 Q10 33 3 30 Z',
    visor: 'M44 24 L43.5 34 L17 33 Q31 22 44 24 Z',
    stripe: 'M9 23 Q18 13 32 11 L33 13 Q20 16 9 23 Z',
    cover: '',
    vents: 'M24 18 L33 16',
  },
  // Le grand écran : un dôme rond, une queue courte, l'écran droit et le cache-oreille noir.
  screen: {
    shell: 'M4 32 Q7 13 27 10 Q42 11 44 23 Q34 23 28 27 L19 33 Q11 32 4 32 Z',
    visor: 'M44 23 L40 35 Q39 37 36 37 L26 36 Q28 30 30 26 Q36 23 44 23 Z',
    stripe: 'M8 24 Q14 13 28 12 L30 14 Q17 16 8 24 Z',
    cover: 'M31 25.5 Q28 30 26.5 36 L17 34.5 Q24 28 31 25.5 Z M4 32 Q5 25 8 21 Q10 26 9.5 32 Z',
    vents: 'M34 14 L39 17.5',
  },
};

/** Le cuir noir du casque à boudins ; ses autres cuirs ont leur peinture. */
export const LEATHER_COLOUR = '#2c292a';

/** Le casque à boudins, de profil : trois bandes rembourrées sur un bandeau, chacune avec sa piqûre claire. */
export function leatherArt(colour: string): string {
  const bands = ['M6.5 31 Q11 9.5 28 10.5 Q40 12.5 43 25', 'M10 31 Q15 17 28 17 Q37 18 41 26', 'M15 31 Q20 23.5 28 23.5 Q34 24 37 27'];
  const strap = (d: string) =>
    `<path d="${d}" fill="none" stroke="#14171a" stroke-width="5.8"/><path d="${d}" fill="none" stroke="${colour}" stroke-width="4"/><path d="${d}" fill="none" stroke="#cfcac0" stroke-width=".7" stroke-dasharray="1.6 1.4"/>`;
  return `${bands.map(strap).join('')}${strap('M6 32.5 Q24 28.5 43.5 26')}`;
}

/** La coque des années 80-90, de profil : ronde, ses aplats fluo et ses trous ovales. */
export function retroArt(colour: string): string {
  return `<path d="M5 31Q4 9 26 8Q44 9 44 27Q27 26 16 32Q9 37 5 31Z" fill="${colour}"/><path d="M6 25L18 18L20 22L27 16L43 22V26Q27 26 16 32L8 33Z" fill="#ff3d8b" stroke="none"/><path d="M7 29L18 23L23 26L16 32L8 33Z" fill="#ffd23a" stroke="none"/><path d="M11 19l3-4M19 13l5-2M31 12l5 3M25 23l5-1M36 21l4 1" stroke="#14171a" stroke-width="3.2"/>`;
}

/** Le chrono de 1989, de profil : la goutte à queue pointue, sa bande et ses deux fentes. */
export function pursuitArt(colour: string, band: string): string {
  return `<path d="M3 26L17 17Q27 9 37 12Q45 16 45 28Q37 28 31 31Q26 28 22 31L18 34Q12 28 3 26Z" fill="${colour}"/><path d="M3 26Q22 17 45 24" fill="none" stroke="${band}" stroke-width="4"/><path d="M32 15l4 3M38 15l3 4" stroke="#14171a" stroke-width="2"/>`;
}

// La Classique : cadre à tube horizontal, roues fines et cintre recourbé.
const CLASSIC_BIKE = '<path d="M10 33 m-9 0 a9 9 0 1 0 18 0 a9 9 0 1 0 -18 0 M38 33 m-9 0 a9 9 0 1 0 18 0 a9 9 0 1 0 -18 0 M10 33 L22 33 L18 17 L34 17 L22 33 M10 33 L18 17 M34 17 L38 33 M18 17 L17 13 M14 12.5 L21 12.5 M34 17 L33.5 13 L38 13 Q43 13.5 41.5 17.5 Q40.5 20.5 37.5 19" fill="none" stroke-width="2"/>';

/** La chaussette de profil, aux mêmes proportions que sa photo (render/riders/generic-sock.ts). */
const SOCK = 'M9 3.4 L24.4 4.8 Q22.5 13 21 17.4 Q20 21 20.8 23.8 Q23 28.5 28.7 33.7 Q34 38.4 39 40.7 Q43.5 42.4 42.9 43.6 Q41.5 45.2 36 45.3 Q27 45.4 24 44 Q19 41.5 14 38.3 Q9 35.7 6.6 35 Q4.6 33.6 5.2 31.5 Q7.5 27 8 23 Q9 17 8.8 11 Z';

/** La chaussette : la maille `colour`, le liseré du bord, le talon et la pointe d'un ton qui tranche. */
export function sockArt(colour: string): string {
  const { accent, shade } = sockColours(parseInt(colour.slice(1), 16));
  return [
    `<path d="${SOCK}" fill="${colour}"/>`,
    `<g fill="${hex(accent)}" stroke="none"><path d="M9 3.4 L24.4 4.8 L24 7.2 L9 5.9 Z"/>`,
    '<path d="M5.6 29.6 Q12 30 14.6 34 Q15.5 36.5 13 37.8 Q9 35.7 6.6 35 Q4.6 33.6 5.2 31.5 Z M38 40.2 Q43.5 42.4 42.9 43.6 Q41.5 45.2 36.5 45.3 Q35.8 42.5 38 40.2 Z"/></g>',
    `<g fill="none" stroke="${hex(shade)}" stroke-width="1"><path d="M9.2 8 L23.8 9.3 M13 8.5 L12.5 25 M17 9 L16.5 24 M8 28 Q15 27.5 21.5 25"/><path d="M22.5 41.5 Q26 38 29.5 34.8 M27 44 Q30 40.5 33.8 37.8"/></g>`,
    `<path d="${SOCK}" fill="none"/>`,
  ].join('');
}

const SHAPE: Record<Exclude<Slot, 'shoe' | 'glasses' | 'sock'>, string> = {
  jersey: '<path d="M14 8 L22 5 Q24 10 26 5 L34 8 L43 17 L37 24 L33 21 L33 43 L15 43 L15 21 L11 24 L5 17 Z"/>',
  shorts: '<path d="M13 8 L35 8 L40 40 L28 41 L24 22 L20 41 L8 40 Z"/>',
  helmet: '<path d="M5 31 Q6 11 27 11 Q43 13 44 28 L37 28 L34 34 L28 29 L10 34 Z"/>',
  // L'emplacement du modèle : le casque et ses ouvertures en lame.
  helmetmodel: '<path d="M5 31 Q6 11 27 11 Q43 13 44 28 L37 28 L34 34 L28 29 L10 34 Z"/><path d="M13 22 L21 17 M24 18 L33 19 M35 21 L39 25" fill="none"/>',
  leather: leatherArt('#2c292a'),
  lens: '<path d="M4 18 L44 18 L42 29 Q35 36 27 28 L24 24 L21 28 Q13 36 6 29 Z"/>',
  glove: '<path d="M14 44 L14 28 L7 21 Q8 16 13 18 L17 22 L17 8 Q20 4 23 8 L23 19 L24 6 Q27 3 30 6 L30 19 L31 9 Q34 6 37 9 L36 30 L33 44 Z"/>',
  frame: '<path d="M10 33 L18 14 L36 14 L25 33 Z M36 14 L40 33 M18 14 L16 8 M36 14 L34 7 L41 8" fill="none" stroke-width="4.5"/>',
  tape: '<path d="M8 14 L28 14 Q42 16 40 28 Q38 40 24 38" fill="none" stroke-width="8"/>',
  saddle: '<path d="M4 20 Q14 15 24 19 L45 22 Q44 27 32 27 L22 30 Q8 32 4 20 Z"/>',
  tyre: '<circle cx="24" cy="24" r="17" fill="none" stroke-width="7"/>',
  // Un vélo de contre-la-montre : cadre profilé, prolongateurs devant.
  bike: '<path d="M11 33 m-8 0 a8 8 0 1 0 16 0 a8 8 0 1 0 -16 0 M37 33 m-8 0 a8 8 0 1 0 16 0 a8 8 0 1 0 -16 0 M11 33 L17 19 L32 18 L23 33 Z M32 18 L37 33 M17 19 L16 14 L21 14 M32 18 L32 13 L44 9" fill="none" stroke-width="2.6"/>',
  // Des roues à jantes hautes : le carbone ne prend pas la couleur de la tenue.
  wheels: '<circle cx="24" cy="24" r="18" fill="none" stroke="#14171a" stroke-width="3.5"/><circle cx="24" cy="24" r="13" fill="none" stroke="#22262d" stroke-width="7"/><path d="M24 11 A13 13 0 0 1 37 24" fill="none" stroke="#f4f4f0" stroke-width="2.4"/><path d="M24 14.5 L24 33.5 M15.8 19.3 L32.2 28.7 M15.8 28.7 L32.2 19.3" fill="none" stroke="#14171a" stroke-width="1.2"/><circle cx="24" cy="24" r="3" fill="#14171a"/>',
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
  if (piece.shape?.bike === 'classic') return CLASSIC_BIKE;
  const model = piece.shape?.helmetModel;
  if (model === 'chrono' || model === 'screen') {
    const art = VISOR_ART[model];
    return `<path d="${art.shell}"/><path d="${art.visor}" fill="#14171a" fill-opacity=".55"/><path d="${art.cover}" fill="#14171a" stroke="none"/>`;
  }
  if (piece.slot === 'sock') return sockArt(colour);
  if (piece.slot === 'leather') return leatherArt(colour);
  if (model === 'leather') return leatherArt(LEATHER_COLOUR);
  if (model === 'retro') return retroArt(colour);
  if (model === 'tt89') return pursuitArt(colour, '#f4f4f0');
  if (piece.shape?.helmetModel === 'climb') return `${SHAPE.helmet}<g fill="#14171a" stroke="none">${CLIMB_WINDOWS}</g>`;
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
  return svg(slot, colour, slot === 'sock' ? sockArt(colour) : SHAPE[slot]);
}

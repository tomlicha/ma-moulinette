/**
 * La vitrine des défis du garage (docs/superpowers/specs/2026-12-15-vestiaire-garage-design.md) : une place par défi,
 * dans l'ordre du catalogue. Un défi réussi y pose sa coupe dorée (légendaire), argentée (rare) ou sa médaille
 * (ordinaire) ; un défi caché, une forme voilée. Elle brille d'autant plus qu'elle est remplie. Sans écran : se teste seul.
 */

import { tr, trn } from '../../shared/i18n/tr';
import type { ChallengeState } from '../progress/challenges/challenges';
import { OBJECTS, type Box } from './layout';

export type PlaceKind = 'gold' | 'silver' | 'medal' | 'hidden';

export interface ShowcasePlace {
  id: string;
  kind: PlaceKind;
}

export interface Showcase {
  places: ShowcasePlace[];
  /** Défis réussis, et défis en tout. */
  done: number;
  total: number;
  /** Part de la vitrine remplie, de 0 à 1 : sa lumière. */
  glow: number;
}

const KIND: Record<ChallengeState['challenge']['rarity'], PlaceKind> = { legendary: 'gold', rare: 'silver', common: 'medal' };

export function showcaseOf(states: readonly ChallengeState[]): Showcase {
  const places = states.map((s) => ({ id: s.challenge.id, kind: s.done ? KIND[s.challenge.rarity] : ('hidden' as const) }));
  const done = states.filter((s) => s.done).length;
  return { places, done, total: states.length, glow: states.length ? done / states.length : 0 };
}

/** Le libellé du bouton posé sur la vitrine. */
export function showcaseLabel(s: Showcase): string {
  if (!s.total) return tr('La vitrine : tes défis');
  return trn(s.done, 'La vitrine : {n} défi sur {total}', 'La vitrine : {n} défis sur {total}', { total: s.total });
}

/** Places par rangée. */
export const SHOWCASE_COLS = 11;
/** Épaisseur de la caisse (bois), en m : les places sont à l'intérieur. */
export const SHOWCASE_FRAME = 0.035;

const rowsOf = (total: number) => Math.max(1, Math.ceil(total / SHOWCASE_COLS));

/** La boîte de chaque place dans la vitrine : rangée 0 en haut, de gauche à droite. */
export function placeBoxes(total: number): Box[] {
  const { min, max } = OBJECTS.showcase;
  const t = SHOWCASE_FRAME;
  const colW = (max[0] - min[0] - 2 * t) / SHOWCASE_COLS;
  const rows = rowsOf(total);
  const rowH = (max[1] - min[1] - 2 * t) / rows;
  const gap = 0.004;
  return Array.from({ length: total }, (_, i) => {
    const row = Math.floor(i / SHOWCASE_COLS);
    const col = i % SHOWCASE_COLS;
    const x0 = min[0] + t + col * colW;
    const y0 = max[1] - t - (row + 1) * rowH;
    return { min: [x0 + gap, y0 + 0.01, min[2] + 0.03], max: [x0 + colW - gap, y0 + rowH - 0.01, max[2] - 0.02] };
  });
}

/** La place où mène une flèche du clavier depuis `index` ; elle ne sort pas de la vitrine. */
export function stepPlace(index: number, key: 'ArrowLeft' | 'ArrowRight' | 'ArrowUp' | 'ArrowDown', total: number): number {
  const to = { ArrowLeft: index - 1, ArrowRight: index + 1, ArrowUp: index - SHOWCASE_COLS, ArrowDown: index + SHOWCASE_COLS }[key];
  return to >= 0 && to < total ? to : index;
}

/**
 * Les places vues de face, pour leurs boutons à l'écran : chaque place aplatie à la profondeur de son objet. Sa boîte
 * entière, projetée de biais (la caméra est à droite de la vitrine), s'élargirait sur la place voisine.
 */
export function placeFaces(total: number): Box[] {
  return placeBoxes(total).map(({ min, max }) => {
    const z = (min[2] + max[2]) / 2;
    return { min: [min[0], min[1], z], max: [max[0], max[1], z] };
  });
}

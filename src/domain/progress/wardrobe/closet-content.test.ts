import { describe, expect, it } from 'vitest';
import { PIECES } from './pieces';
import { CLOSET_PER_PAGE, pageCount, slotPieces } from './closet-content';

const jerseys = PIECES.filter((p) => p.slot === 'jersey');

describe('les pièces d’un emplacement, par pages', () => {
  it('l’origine d’abord, puis les pièces qu’on possède pour cet emplacement', () => {
    const owned = [jerseys[0]!, PIECES.find((p) => p.slot === 'helmet')!, jerseys[1]!];
    expect(slotPieces(owned, 'jersey')).toEqual([undefined, jerseys[0], jerseys[1]]);
  });

  it('six par page', () => {
    expect(CLOSET_PER_PAGE).toBe(6);
    expect(pageCount([], 'jersey')).toBe(1);
    expect(pageCount(jerseys.slice(0, 5), 'jersey')).toBe(1);
    expect(pageCount(jerseys.slice(0, 6), 'jersey')).toBe(2);
  });
});

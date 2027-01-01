import { describe, expect, it } from 'vitest';
import { PIECES, SHOP_PIECES } from './pieces';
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

describe('la boutique dans un emplacement', () => {
  it('après les pièces possédées, les pièces à vendre de cet emplacement', () => {
    const [classic] = SHOP_PIECES;
    const tri = PIECES.find((p) => p.id === 'velo-triathlon')!;
    expect(slotPieces([tri], 'bike', undefined, SHOP_PIECES)).toEqual([undefined, tri, classic]);
    expect(pageCount([], 'bike', undefined, SHOP_PIECES)).toBe(1);
  });
});

import { describe, expect, it } from 'vitest';
import { PIECES, pieceById, SHOP_PIECES } from './pieces';
import { CLOSET_PER_PAGE, pageCount, slotCells, slotPieces, type SlotCell } from './closet-content';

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

describe('les casques de chrono réunis en un groupe', () => {
  const ids = (cells: SlotCell[]) => cells.map((c) => (c.kind === 'piece' ? (c.piece?.id ?? 'origine') : c.kind));
  const helmets = PIECES.filter((p) => p.slot === 'helmetmodel');

  it('fermé : les chronos tiennent en une case, à la place du premier', () => {
    const cells = slotCells(helmets, 'helmetmodel', false);
    expect(ids(cells)).toEqual(['origine', 'casque-grimpeur', 'group', 'casque-boudins', 'casque-80']);
    expect(cells.flatMap((c) => (c.kind === 'group' ? c.members.map((p) => p.id) : []))).toEqual(['casque-chrono', 'casque-ecran', 'casque-1989']);
    expect(pageCount(helmets, 'helmetmodel')).toBe(1);
  });

  it('ouvert : le retour puis les trois chronos', () => {
    expect(ids(slotCells(helmets, 'helmetmodel', true))).toEqual(['back', 'casque-chrono', 'casque-ecran', 'casque-1989']);
  });

  it('un autre emplacement ignore le groupe', () => {
    expect(ids(slotCells(helmets, 'jersey', true))).toEqual(['origine']);
  });

  it('les noms disent que ce sont des chronos', () => {
    expect(['casque-chrono', 'casque-ecran', 'casque-1989'].map((id) => pieceById(id)!.name)).toEqual(['Chrono goutte d’eau', 'Chrono grand écran', 'Chrono 1989']);
  });
});

import { describe, expect, it } from 'vitest';
import { PIECES, SLOTS } from './pieces';
import { choose, EMPTY_WARDROBE, offerAt, ownedPieces, paintsOf, pendingLevels, wear } from './wardrobe';

describe('catalogue des pièces', () => {
  it('a des identifiants uniques et des emplacements connus', () => {
    expect(new Set(PIECES.map((p) => p.id)).size).toBe(PIECES.length);
    expect(PIECES.every((p) => SLOTS.includes(p.slot))).toBe(true);
  });

  it('propose encore trois pièces à chaque niveau jusqu’au cinquantième', () => {
    let w = EMPTY_WARDROBE;
    for (const n of pendingLevels(EMPTY_WARDROBE, 50)) {
      const offer = offerAt(w, n);
      expect(offer, `niveau ${n}`).toHaveLength(3);
      expect(offer.every((p) => p.from === (n % 5 === 0 ? 'milestone' : 'level'))).toBe(true);
      w = choose(w, n, 50, offer[2]!.id);
    }
  });
});

describe('choisir et porter', () => {
  it('n’a rien à choisir au niveau 1, puis un choix par niveau', () => {
    expect(pendingLevels(EMPTY_WARDROBE, 1)).toEqual([]);
    expect(pendingLevels(EMPTY_WARDROBE, 4)).toEqual([2, 3, 4]);
  });

  it('porte la pièce prise et repropose les deux autres', () => {
    const first = offerAt(EMPTY_WARDROBE, 2);
    const w = choose(EMPTY_WARDROBE, 2, 3, first[1]!.id);
    expect(w.outfit[first[1]!.slot]).toBe(first[1]!.id);
    expect(offerAt(w, 3).map((p) => p.id)).toEqual(expect.arrayContaining([first[0]!.id, first[2]!.id]));
  });

  it('refuse un niveau pas atteint ou déjà choisi, et une pièce non proposée', () => {
    const id = offerAt(EMPTY_WARDROBE, 2)[0]!.id;
    expect(choose(EMPTY_WARDROBE, 2, 1, id)).toBe(EMPTY_WARDROBE);
    expect(choose(EMPTY_WARDROBE, 2, 2, 'cadre-or')).toBe(EMPTY_WARDROBE);
    const w = choose(EMPTY_WARDROBE, 2, 2, id);
    expect(choose(w, 2, 2, offerAt(w, 2)[0]!.id)).toBe(w);
  });

  it('ne porte que ce qu’on possède, à son emplacement', () => {
    expect(wear(EMPTY_WARDROBE, [], 'frame', 'cadre-or')).toBe(EMPTY_WARDROBE);
    expect(wear(EMPTY_WARDROBE, ['cadre-or'], 'helmet', 'cadre-or')).toBe(EMPTY_WARDROBE);
    const w = wear(EMPTY_WARDROBE, ['cadre-or'], 'frame', 'cadre-or');
    expect(w.outfit.frame).toBe('cadre-or');
    expect(wear(w, [], 'frame', undefined).outfit.frame).toBeUndefined();
    expect(ownedPieces(w, ['cadre-or']).filter((p) => p.slot === 'frame').map((p) => p.id)).toEqual(['cadre-or']);
  });

  it('donne d’office une paire de gants gris, jamais proposée à un niveau', () => {
    expect(ownedPieces(EMPTY_WARDROBE, []).map((p) => p.id)).toEqual(['gants-gris']);
    for (let n = 2; n <= 60; n++) expect(offerAt(EMPTY_WARDROBE, n).map((p) => p.id)).not.toContain('gants-gris');
    const w = wear(EMPTY_WARDROBE, [], 'glove', 'gants-gris');
    expect(w.outfit.glove).toBe('gants-gris');
    expect(paintsOf(w.outfit).glove?.color).toBe(0xd4d7dc);
  });

  it('peint la tenue, un cuissard passant sur celui d’une tenue complète', () => {
    const paints = paintsOf({ jersey: 'tenue-brique', shorts: 'shorts-sable' });
    expect(paints.jersey?.color).toBe(0xb5523b);
    expect(paints.shorts?.color).toBe(0xd9b88a);
    expect(paintsOf({})).toEqual({});
    expect(paintsOf({ frame: 'disparue' })).toEqual({});
  });
});

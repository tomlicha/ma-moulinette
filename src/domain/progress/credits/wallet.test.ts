import { describe, expect, it } from 'vitest';
import { PIECES, SHOP_PIECES } from '../wardrobe/pieces';
import { checkWardrobe, EMPTY_WARDROBE, mergeWardrobes } from '../wardrobe/saved';
import { offerAt, ownedPieces, wear } from '../wardrobe/wardrobe';
import { balanceOf, buy, pressBuy } from './wallet';

const w = EMPTY_WARDROBE;

describe('la boutique', () => {
  it('vend La Classique 1500 gouttes et les roues carbone 800, hors des niveaux', () => {
    expect(SHOP_PIECES.map((p) => [p.id, p.slot, p.price])).toEqual([
      ['velo-classique', 'bike', 1500],
      ['roues-carbone', 'wheels', 800],
    ]);
    expect(PIECES).toEqual(expect.arrayContaining([...SHOP_PIECES]));
    for (let n = 2; n <= 50; n++) expect(offerAt(w, n).some((p) => p.from === 'shop')).toBe(false);
  });

  it('achète avec assez de gouttes, garde le prix payé et porte la pièce', () => {
    expect(buy(w, 'roues-carbone', 799)).toBe(w);
    const once = buy(w, 'roues-carbone', 1000);
    expect(once.bought).toEqual({ 'roues-carbone': 800 });
    expect(once.outfit.wheels).toBe('roues-carbone');
    expect(buy(once, 'roues-carbone', 5000)).toBe(once); // une seule fois
    expect(balanceOf(1000, once.bought)).toBe(200);
  });

  it('n’achète que ce qui est à vendre, et ne laisse porter que ce qui est acheté', () => {
    expect(buy(w, 'gants-gris', 5000)).toBe(w);
    expect(buy(w, 'piece-inconnue', 5000)).toBe(w);
    expect(wear(w, [], 'bike', 'velo-classique', 'bike')).toBe(w);
    const bought = buy(w, 'velo-classique', 1500);
    expect(ownedPieces(bought, []).map((p) => p.id)).toContain('velo-classique');
    expect(ownedPieces(w, []).map((p) => p.id)).not.toContain('velo-classique');
  });

  it('deux appareils qui achètent hors ligne gardent les deux achats, et le solde ne descend pas sous zéro', () => {
    const once = buy(w, 'roues-carbone', 1000);
    const two = mergeWardrobes({ ...w, bought: { 'velo-classique': 1500 } }, once);
    expect(two.bought).toEqual({ 'velo-classique': 1500, 'roues-carbone': 800 });
    expect(balanceOf(1600, two.bought)).toBe(0);
  });

  it('garde un achat qu’il ne connaît pas, et le compte', () => {
    const later = checkWardrobe({ choices: {}, outfit: {}, bought: { 'piece-de-demain': 10 } });
    expect(later?.bought).toEqual({ 'piece-de-demain': 10 });
    expect(balanceOf(100, later!.bought)).toBe(90);
  });

  it('refuse des achats mal formés', () => {
    const bad = [{ a: -1 }, { a: 1.5 }, { a: 1_000_001 }, { a: '10' }, { 'A B': 10 }, [10], Object.fromEntries(Array.from({ length: 65 }, (_, i) => [`p-${i}`, 1]))];
    for (const bought of bad) expect(checkWardrobe({ choices: {}, outfit: {}, bought }), JSON.stringify(bought).slice(0, 40)).toBeUndefined();
  });
});

describe('« Acheter » en deux touchers', () => {
  it('le premier arme, le deuxième achète', () => {
    expect(pressBuy(false, 800, 800)).toEqual({ armed: true, buy: false });
    expect(pressBuy(true, 800, 800)).toEqual({ armed: false, buy: true });
  });
  it('sans assez de gouttes, ni l’un ni l’autre, même armé', () => {
    expect(pressBuy(false, 800, 799)).toEqual({ armed: false, buy: false });
    expect(pressBuy(true, 800, 799)).toEqual({ armed: false, buy: false });
  });
});

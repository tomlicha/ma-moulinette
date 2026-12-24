import { describe, expect, it } from 'vitest';
import { PIECES, SLOTS } from './pieces';
import { checkWardrobe, EMPTY_WARDROBE, figureOf, mergeWardrobes, withFigure } from './saved';

describe('vestiaire gardé', () => {
  it('lit un vestiaire d’avant la tenue de course, sans clé runOutfit', () => {
    const w = checkWardrobe({ choices: { 2: 'jersey-corail' }, outfit: { jersey: 'jersey-corail' } });
    expect(w).toEqual({ choices: { 2: 'jersey-corail' }, outfit: { jersey: 'jersey-corail' } });
    expect(w).not.toHaveProperty('runOutfit');
  });

  it('lit la tenue de course et refuse une tenue mal formée', () => {
    expect(checkWardrobe({ choices: {}, outfit: {}, runOutfit: { shoe: 'shoe-ocre' } })?.runOutfit).toEqual({ shoe: 'shoe-ocre' });
    expect(checkWardrobe({ choices: {}, outfit: {}, runOutfit: [] })).toBeUndefined();
    expect(checkWardrobe({ choices: {}, outfit: {}, runOutfit: { shoe: 'Pas Un Id' } })).toBeUndefined();
  });

  it('fusionne : la tenue de course du gagnant, sinon celle de l’autre, jamais une clé vide', () => {
    const mine = { choices: {}, outfit: {}, runOutfit: { sock: 'sock-soleil' } };
    const theirs = { choices: {}, outfit: {} };
    expect(mergeWardrobes(theirs, mine).runOutfit).toEqual({ sock: 'sock-soleil' });
    expect(mergeWardrobes({ ...theirs, runOutfit: { sock: 'sock-prairie' } }, mine).runOutfit).toEqual({ sock: 'sock-prairie' });
    expect(mergeWardrobes(theirs, theirs)).not.toHaveProperty('runOutfit');
  });
});

describe('catalogue et forme gardée', () => {
  it('relit une tenue avec chaque emplacement et chaque pièce : un nom refusé viderait tout le vestiaire', () => {
    for (const piece of PIECES) {
      const wardrobe = { choices: { 5: piece.id }, outfit: { [piece.slot]: piece.id } };
      expect(checkWardrobe(wardrobe), `${piece.slot} : ${piece.id}`).toEqual(wardrobe);
    }
    const all = { choices: {}, outfit: Object.fromEntries(SLOTS.map((slot) => [slot, 'origine'])) };
    expect(checkWardrobe(all)).toEqual(all);
  });
});

describe('personnage', () => {
  it('garde le personnage choisi, et refuse un personnage inconnu', () => {
    expect(checkWardrobe({ choices: {}, outfit: {}, figure: 'f' })?.figure).toBe('f');
    expect(checkWardrobe({ choices: {}, outfit: {}, figure: 'm' })?.figure).toBe('m');
    expect(checkWardrobe({ choices: {}, outfit: {}, figure: 'x' })).toBeUndefined();
    expect(checkWardrobe({ choices: {}, outfit: {} })).not.toHaveProperty('figure');
  });

  it('fusionne : le choix du gagnant, sinon celui de l’autre (appareil d’avant le personnage)', () => {
    expect(mergeWardrobes({ choices: {}, outfit: {}, figure: 'm' }, { choices: {}, outfit: {}, figure: 'f' }).figure).toBe('m');
    expect(mergeWardrobes({ choices: {}, outfit: {} }, { choices: {}, outfit: {}, figure: 'f' }).figure).toBe('f');
    expect(mergeWardrobes({ choices: {}, outfit: {} }, { choices: {}, outfit: {} })).not.toHaveProperty('figure');
  });

  it('dessine le cycliste d’origine tant que rien n’est choisi', () => {
    expect(figureOf(EMPTY_WARDROBE)).toBe('m');
    expect(figureOf({ ...EMPTY_WARDROBE, figure: 'f' })).toBe('f');
  });

  it('change de personnage sans toucher au reste', () => {
    const w = { choices: { 2: 'jersey-corail' }, outfit: { jersey: 'jersey-corail' } };
    expect(withFigure(w, 'f')).toEqual({ ...w, figure: 'f' });
  });
});

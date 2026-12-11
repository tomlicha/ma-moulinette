import { describe, expect, it } from 'vitest';
import { checkWardrobe, mergeWardrobes } from './saved';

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

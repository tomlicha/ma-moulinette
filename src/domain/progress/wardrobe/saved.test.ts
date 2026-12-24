import { describe, expect, it } from 'vitest';
import { PIECES, SLOTS } from './pieces';
import { checkLook, checkWardrobe, DEFAULT_LOOK, EMPTY_WARDROBE, figureOf, lookOf, MAX_LOOK_SLOTS, mergeWardrobes, withFigure } from './saved';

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

describe('catalogue et allure annoncée', () => {
  it('une tenue pleine, les plus longs noms du catalogue, passe : refusée, les autres ne verraient rien', () => {
    const longest = (slot: string) => PIECES.filter((p) => p.slot === slot).map((p) => p.id).sort((a, b) => b.length - a.length)[0]!;
    const full = { sport: 'bike', outfit: Object.fromEntries(SLOTS.map((slot) => [slot, longest(slot)])) };
    expect(checkLook(full)).toEqual(full);
    for (const piece of PIECES) expect(checkLook({ sport: 'bike', outfit: { [piece.slot]: piece.id } }), piece.id).toBeDefined();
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

describe('allure annoncée à la salle', () => {
  const slots = (n: number) => Object.fromEntries(Array.from({ length: n }, (_, i) => [`s${i}`, `p${i}`]));

  it('lit une allure bien formée, sans rien garder d’autre', () => {
    expect(checkLook({ type: 'look', sport: 'run', outfit: { shoe: 'shoe-ocre' } })).toEqual({ sport: 'run', outfit: { shoe: 'shoe-ocre' } });
    expect(checkLook(DEFAULT_LOOK)).toEqual({ sport: 'bike', outfit: {} });
  });

  it('refuse un sport inconnu, 25 emplacements, un id hors [a-z0-9-]{1,32}', () => {
    expect(MAX_LOOK_SLOTS).toBe(24);
    expect(checkLook({ sport: 'bike', outfit: slots(24) })).toBeDefined();
    expect(checkLook({ sport: 'bike', outfit: slots(25) })).toBeUndefined();
    expect(checkLook({ sport: 'ski', outfit: {} })).toBeUndefined();
    expect(checkLook({ outfit: {} })).toBeUndefined();
    expect(checkLook({ sport: 'bike' })).toBeUndefined();
    expect(checkLook({ sport: 'bike', outfit: [] })).toBeUndefined();
    expect(checkLook({ sport: 'bike', outfit: { jersey: 'Pas Un Id' } })).toBeUndefined();
    expect(checkLook({ sport: 'bike', outfit: { jersey: 'x'.repeat(33) } })).toBeUndefined();
    expect(checkLook({ sport: 'bike', outfit: { ['x'.repeat(33)]: 'a' } })).toBeUndefined();
    expect(checkLook(null)).toBeUndefined();
  });

  it('garde une pièce inconnue mais bien formée', () => {
    expect(checkLook({ sport: 'bike', outfit: { jersey: 'jersey-de-demain' } })?.outfit).toEqual({ jersey: 'jersey-de-demain' });
  });

  it('prend la tenue du sport : celle du vélo à vélo, celle de course à pied', () => {
    const w = { choices: {}, outfit: { jersey: 'jersey-corail' }, runOutfit: { shoe: 'shoe-ocre' } };
    expect(lookOf(w, 'bike')).toEqual({ sport: 'bike', outfit: { jersey: 'jersey-corail' } });
    expect(lookOf(w, 'run')).toEqual({ sport: 'run', outfit: { shoe: 'shoe-ocre' } });
  });

  it('lookOf à pied sans tenue de course : les couleurs d’origine, pas la tenue du vélo', () => {
    expect(lookOf({ choices: {}, outfit: { jersey: 'jersey-corail' } }, 'run')).toEqual({ sport: 'run', outfit: {} });
  });
});

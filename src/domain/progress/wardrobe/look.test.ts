import { SLOTS } from './pieces';
import { describe, expect, it } from 'vitest';
import { checkLook, isParked, myLook } from './look';
import type { Wardrobe } from './saved';

describe('checkLook', () => {
  const ok = { sport: 'bike', outfit: { jersey: 'jersey-corail' }, activity: 'free' };

  it('garde une allure bien formée, pièce inconnue comprise', () => {
    expect(checkLook(ok)).toEqual(ok);
    expect(checkLook({ ...ok, outfit: { jersey: 'jersey-de-demain' } })).toBeDefined();
  });

  it.each([
    ['sport inconnu', { ...ok, sport: 'swim' }],
    ['activité inconnue', { ...ok, activity: 'sleep' }],
    ['trop d’emplacements', { ...ok, outfit: Object.fromEntries(Array.from({ length: 33 }, (_, i) => [`s${i}`, 'a'])) }],
    ['emplacement trop long', { ...ok, outfit: { ['a'.repeat(17)]: 'a' } }],
    ['pièce hors format', { ...ok, outfit: { jersey: 'Maillot <b>' } }],
    ['pièce trop longue', { ...ok, outfit: { jersey: 'a'.repeat(49) } }],
    ['sans tenue', { sport: 'bike', activity: 'free' }],
  ])('refuse : %s', (_, raw) => expect(checkLook(raw)).toBeUndefined());
});

describe('myLook', () => {
  const wardrobe: Wardrobe = { choices: {}, outfit: { jersey: 'jersey-corail' } };

  it('prend la tenue du sport, vide à pied sans tenue de course', () => {
    expect(myLook(wardrobe, 'bike', 'free')).toEqual({ sport: 'bike', outfit: { jersey: 'jersey-corail' }, activity: 'free' });
    expect(myLook(wardrobe, 'run', 'run')).toEqual({ sport: 'run', outfit: {}, activity: 'run' });
  });
});

describe('isParked', () => {
  it('seulement hors activité et immobile (un coureur sans allure annoncée qui roule n’est pas garé)', () => {
    expect(isParked({ activity: 'idle', riding: false })).toBe(true);
    expect(isParked({ activity: 'idle', riding: true })).toBe(false);
    expect(isParked({ activity: 'free', riding: false })).toBe(false);
  });
});

describe('les emplacements', () => {
  it('une tenue qui remplit tous les emplacements du vestiaire passe', () => {
    const outfit = Object.fromEntries(SLOTS.map((s) => [s, 'piece']));
    expect(checkLook({ sport: 'bike', outfit, activity: 'free' })?.outfit).toEqual(outfit);
  });
});

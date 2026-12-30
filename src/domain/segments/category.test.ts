import { describe, expect, it } from 'vitest';
import { SEGMENTS } from './catalog';
import { climbCategory } from './category';

const of = (id: string) => climbCategory(SEGMENTS.find((s) => s.id === id)!);

describe('la catégorie d’une montée, à la façon du Tour', () => {
  it('suit la longueur et la pente : de 4 à hors catégorie', () => {
    expect([of('mur'), of('col'), of('alpe-dhuez-21')]).toEqual(['4', '2', 'HC']);
  });

  it('toute montée du jeu en a une, un sprint n’en a pas', () => {
    for (const s of SEGMENTS) {
      if (s.kind === 'climb') expect(climbCategory(s), s.id).toBeDefined();
      else expect(climbCategory(s), s.id).toBeUndefined();
    }
  });
});

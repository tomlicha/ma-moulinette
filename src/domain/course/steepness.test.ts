import { describe, expect, it } from 'vitest';
import { steepness } from './steepness';

describe('difficulté d’une côte', () => {
  it('change de couleur à 5, 7 et 9 %', () => {
    expect([4.4, 5, 6.4, 7, 8.4, 9].map((g) => steepness(g).tone)).toEqual(['gentle', 'steady', 'steady', 'steep', 'steep', 'wall']);
  });

  it('ajoute un chevron à 5 % puis à 8 %', () => {
    expect([4, 5, 7, 8, 12].map((g) => steepness(g).chevrons)).toEqual([1, 2, 2, 3, 3]);
  });

  it('juge la pente arrondie, celle qui est écrite', () => {
    expect(steepness(6.6)).toEqual(steepness(7));
  });

  it('juge pareil une côte décrite dans le sens de sa descente', () => {
    expect(steepness(-8.2)).toEqual(steepness(8.2));
  });
});

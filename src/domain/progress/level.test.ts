import { describe, expect, it } from 'vitest';
import { levelAt, levelStart } from './level';

describe('niveaux', () => {
  it('suit la courbe validée', () => {
    expect([2, 5, 10, 20, 30, 50].map(levelStart)).toEqual([100, 580, 1980, 7030, 15_080, 40_180]);
  });

  it('place les points dans leur niveau, seuil compris', () => {
    expect(levelAt(0)).toEqual({ level: 1, into: 0, span: 100 });
    expect(levelAt(99).level).toBe(1);
    expect(levelAt(100)).toEqual({ level: 2, into: 0, span: 130 });
    expect(levelAt(445)).toEqual({ level: 4, into: 55, span: 190 });
  });
});

import { describe, expect, it } from 'vitest';
import type { ChallengeState } from '../progress/challenges/challenges';
import { shelfLabel, shelfOf } from './trophies';

const state = (rarity: 'common' | 'rare' | 'legendary', done = true) => ({ challenge: { rarity }, done }) as ChallengeState;
const many = (n: number, r: Parameters<typeof state>[0]) => Array.from({ length: n }, () => state(r));

describe('l’étagère à trophées', () => {
  it('au plus 3 coupes, les dorées d’abord, et 5 médailles', () => {
    expect(shelfOf([...many(2, 'legendary'), ...many(4, 'rare'), ...many(7, 'common'), state('rare', false)])).toEqual({ gold: 2, silver: 1, medals: 5, done: 13, total: 14 });
    expect(shelfOf(many(4, 'legendary'))).toMatchObject({ gold: 3, silver: 0 });
  });

  it('dit le compte, et rien tant qu’on ne sait pas', () => {
    expect(shelfLabel(shelfOf([]))).toBe('L’étagère à trophées : tes défis');
    expect(shelfLabel({ gold: 0, silver: 0, medals: 1, done: 1, total: 22 })).toBe('L’étagère à trophées : 1 défi sur 22');
    expect(shelfLabel({ gold: 0, silver: 1, medals: 3, done: 4, total: 22 })).toBe('L’étagère à trophées : 4 défis sur 22');
  });
});

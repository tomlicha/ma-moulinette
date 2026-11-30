import { describe, expect, it } from 'vitest';
import { isChristmasSeason } from './christmas';

describe('saison de Noël', () => {
  it('court du 25 novembre au 6 janvier compris', () => {
    for (const [y, m, d] of [[2026, 11, 25], [2026, 11, 29], [2026, 12, 25], [2027, 1, 1], [2027, 1, 6]] as const)
      expect(isChristmasSeason(new Date(y, m - 1, d, 12))).toBe(true);
    for (const [y, m, d] of [[2026, 11, 24], [2027, 1, 7], [2027, 6, 21], [2026, 10, 31]] as const)
      expect(isChristmasSeason(new Date(y, m - 1, d, 12))).toBe(false);
  });
});

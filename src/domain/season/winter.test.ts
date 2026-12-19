import { describe, expect, it } from 'vitest';
import { isWinterSeason, winterOn } from './winter';

describe("saison d'hiver", () => {
  it('court du 1er décembre au dernier jour de février compris', () => {
    for (const [y, m, d] of [[2026, 12, 1], [2026, 12, 18], [2027, 1, 15], [2027, 2, 28], [2028, 2, 29]] as const)
      expect(isWinterSeason(new Date(y, m - 1, d, 12))).toBe(true);
    for (const [y, m, d] of [[2026, 11, 30], [2027, 3, 1], [2027, 7, 14], [2026, 10, 31]] as const)
      expect(isWinterSeason(new Date(y, m - 1, d, 12))).toBe(false);
  });

  it('finit le 1er mars à minuit', () => {
    expect(isWinterSeason(new Date(2027, 1, 28, 23, 59, 59))).toBe(true);
    expect(isWinterSeason(new Date(2027, 2, 1, 0, 0, 0))).toBe(false);
  });

  it('se force ou se coupe par le paramètre de développement, sinon suit la date', () => {
    expect(winterOn(new Date(2027, 6, 14), '1')).toBe(true);
    expect(winterOn(new Date(2026, 11, 18), '0')).toBe(false);
    expect(winterOn(new Date(2026, 11, 18), null)).toBe(true);
    expect(winterOn(new Date(2027, 6, 14), undefined)).toBe(false);
    expect(winterOn(new Date(2027, 6, 14), 'oui')).toBe(false);
    expect(winterOn(new Date(2026, 11, 18), 'oui')).toBe(true);
  });
});

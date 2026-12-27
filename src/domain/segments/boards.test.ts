import { describe, expect, it } from 'vitest';
import { DAY_MS, rankOf, rankRecords, type SegmentRecord } from './boards';

const NOW = 2_000_000_000_000;
const rec = (userId: string, durationMs: number, atMs = NOW - 1000): SegmentRecord => ({ userId, name: userId.toUpperCase(), durationMs, atMs });

describe('classements', () => {
  it('un seul rang par coureur, à égalité le premier arrivé', () => {
    const records = [rec('a', 60_000), rec('b', 55_000, NOW - 10), rec('a', 50_000), rec('c', 55_000, NOW - 20)];
    expect(rankRecords(records, 0, 10).map((r) => [r.userId, r.durationMs])).toEqual([['a', 50_000], ['c', 55_000], ['b', 55_000]]);
    expect(rankRecords(records, 0, 2)).toHaveLength(2);
  });

  it('la fenêtre du jour glisse sur 24 h', () => {
    const records = [rec('a', 40_000, NOW - DAY_MS), rec('b', 60_000, NOW - DAY_MS + 1)];
    expect(rankRecords(records, NOW - DAY_MS, 10).map((r) => r.userId)).toEqual(['b']);
  });

  it('le rang d’un temps compte chaque autre coureur une fois ; à égalité, l’ancien reste devant', () => {
    const records = [rec('a', 50_000), rec('a', 51_000), rec('b', 55_000), rec('me', 40_000)];
    expect(rankOf(records, 'me', 55_000)).toBe(3);
    expect(rankOf(records, 'me', 45_000)).toBe(1);
    expect(rankOf([], 'me', 45_000)).toBe(1);
  });

  it('à égalité, un temps déjà classé garde sa place devant les arrivés après lui', () => {
    expect(rankOf([rec('me', 55_000, NOW - 500), rec('b', 55_000, NOW - 100)], 'me', 55_000)).toBe(1);
    expect(rankOf([rec('me', 55_000, NOW - 100), rec('b', 55_000, NOW - 500)], 'me', 55_000)).toBe(2);
  });
});

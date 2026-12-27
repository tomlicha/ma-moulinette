import { describe, expect, it } from 'vitest';
import { segmentEligible } from './eligibility';

const alone = { paced: false, groupRunning: false, following: false, freeWheel: false };

describe('quand un segment se chronomètre', () => {
  it('seul, à sa propre puissance, sur la vraie pente', () => {
    expect(segmentEligible(alone)).toBe(true);
  });

  it.each([
    ['en séance de groupe, au rythme imposé', { paced: true }],
    ['en balade, où la puissance est aidée', { groupRunning: true }],
    ['en suivant un coureur', { following: true }],
    ['en roue libre de séance, où la montée devient plate', { freeWheel: true }],
  ])('jamais %s', (_, help) => {
    expect(segmentEligible({ ...alone, ...help })).toBe(false);
  });
});

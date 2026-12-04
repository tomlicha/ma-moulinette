import { describe, expect, it } from 'vitest';
import type { ChallengeState } from '../domain/progress/challenges/challenges';
import { ChallengeWatch } from './challenge-watch';

const state = (id: string, rideId?: string, atEnd = false) =>
  ({ challenge: { id, atEnd }, ...(rideId ? { unlockedBy: { rideId, day: '2026-12-04' } } : {}) }) as unknown as ChallengeState;
const ids = (states: ChallengeState[]) => states.map((s) => s.challenge.id);

describe('ChallengeWatch', () => {
  it('annonce les seuls défis réussis par la sortie en cours', () => {
    const watch = new ChallengeWatch();
    expect(ids(watch.fresh([state('mont-royal', 'b'), state('aube', 'a'), state('everest')], 'b'))).toEqual(['mont-royal']);
  });

  it('ne les annonce qu’une fois, écriture après écriture', () => {
    const watch = new ChallengeWatch();
    watch.fresh([state('mont-royal', 'b')], 'b');
    expect(ids(watch.fresh([state('mont-royal', 'b'), state('plein-vent', 'b')], 'b'))).toEqual(['plein-vent']);
  });

  it('laisse à la fin de sortie les défis jugés sur la sortie finie', () => {
    expect(new ChallengeWatch().fresh([state('pi', 'b', true)], 'b')).toEqual([]);
  });
});

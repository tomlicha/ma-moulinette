import { challengeStates, type ChallengeState } from './challenges/challenges';
import { CHALLENGE_POINTS, type Challenge } from './challenges/model';
import type { CourseLoop } from './course-loops';
import type { RideEntry } from './ride-entry';
import { scoreRides, type ScoredRide } from './score';

/** La progression entière, tirée du carnet : les sorties et leurs points, ceux des défis compris, et où en est chaque défi. */
export interface Progression {
  scored: ScoredRide[];
  challenges: ChallengeState[];
}

/** `list` : les défis du catalogue, ou ceux d'un essai. */
export function progressionOf(rides: readonly RideEntry[], loops: readonly CourseLoop[], list?: readonly Challenge[]): Progression {
  const base = scoreRides(rides, loops);
  const challenges = challengeStates(base, { loops }, list);
  let bonus = 0;
  const scored = base.map((s) => {
    const gains = challenges
      .filter((c) => c.unlockedBy?.rideId === s.ride.id)
      .map((c) => ({ kind: 'challenge' as const, points: CHALLENGE_POINTS[c.challenge.rarity], challengeId: c.challenge.id }));
    const extra = gains.reduce((sum, g) => sum + g.points, 0);
    const totalBefore = s.totalBefore + bonus;
    bonus += extra;
    return { ...s, gains: [...s.gains, ...gains], points: s.points + extra, totalBefore, total: s.total + bonus };
  });
  return { scored, challenges };
}

/** Les pièces gagnées par les défis réussis. */
export const rewardsOf = (challenges: readonly ChallengeState[]): string[] => challenges.filter((c) => c.done).map((c) => c.challenge.reward);

/** Les défis réussis par les sorties qui recouvrent la période d'un récapitulatif, dans l'ordre où ils l'ont été. */
export function unlockedBetween({ scored, challenges }: Progression, fromMs: number, toMs: number): ChallengeState[] {
  const mine = scored.filter((s) => s.ride.startMs <= toMs && s.ride.endMs >= fromMs).map((s) => s.ride.id);
  return challenges.filter((c) => c.unlockedBy && mine.includes(c.unlockedBy.rideId)).sort((a, b) => mine.indexOf(a.unlockedBy!.rideId) - mine.indexOf(b.unlockedBy!.rideId));
}

import type { ScoredRide } from '../score';
import type { Challenge, ChallengeContext, ChallengeDef, ChallengeFamily } from './model';

/** Les défis cachés et où en est le cycliste (docs/design/defis.md). Comme les points, rien n'est gardé : tout se recalcule à partir du carnet. */

const files = import.meta.glob<ChallengeDef>('./catalog/*.ts', { eager: true, import: 'default' });
const FAMILIES: ChallengeFamily[] = ['mountain', 'place', 'style', 'calendar', 'training'];

export const CHALLENGES: readonly Challenge[] = Object.entries(files)
  .map(([path, def]) => ({ id: path.slice('./catalog/'.length, -'.ts'.length), ...def }))
  .sort((a, b) => FAMILIES.indexOf(a.family) - FAMILIES.indexOf(b.family) || a.order - b.order);

export interface ChallengeState {
  challenge: Challenge;
  /** Avancement, plafonné à la cible. */
  value: number;
  done: boolean;
  /** L'indice se montre à mi-chemin d'un cumul, tant que le défi n'est pas réussi. */
  hinted: boolean;
  /** La sortie qui l'a réussi. */
  unlockedBy?: { rideId: string; day: string };
}

/** `scored` : les sorties qui comptent, de la plus ancienne à la plus récente (`scoreRides`). */
export function challengeStates(scored: readonly ScoredRide[], context: ChallengeContext, challenges: readonly Challenge[] = CHALLENGES): ChallengeState[] {
  return challenges.map((challenge) => {
    const count = challenge.counter(context);
    let value = 0;
    let unlockedBy: ChallengeState['unlockedBy'];
    for (const s of scored) {
      value = count(s);
      if (value >= challenge.target) {
        unlockedBy = { rideId: s.ride.id, day: s.ride.day };
        break;
      }
    }
    const done = unlockedBy !== undefined;
    return {
      challenge,
      value: Math.min(value, challenge.target),
      done,
      hinted: !done && challenge.hint !== undefined && value * 2 >= challenge.target,
      ...(unlockedBy ? { unlockedBy } : {}),
    };
  });
}

import type { ChallengeState } from '../domain/progress/challenges/challenges';

/** Ce que la sortie en cours vient de réussir, à annoncer en route : chaque défi une seule fois (docs/design/defis.md). */
export class ChallengeWatch {
  private readonly told = new Set<string>();

  /** `rideId` : la sortie en cours, telle qu'elle vient d'être écrite au carnet. */
  fresh(states: readonly ChallengeState[], rideId: string): ChallengeState[] {
    const news = states.filter((s) => s.unlockedBy?.rideId === rideId && !s.challenge.atEnd && !this.told.has(s.challenge.id));
    for (const s of news) this.told.add(s.challenge.id);
    return news;
  }
}

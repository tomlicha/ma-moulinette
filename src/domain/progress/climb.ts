import type { ChallengeState } from './challenges/challenges';
import type { Level } from './level';
import { MILESTONE_EVERY } from './wardrobe/wardrobe';

/**
 * La montée (docs/design/progression.md) : ce que l'écran Progression place le long de sa route. Le niveau atteint, le
 * suivant, le sommet (prochaine pièce rare), les niveaux entre les deux, et l'étape qui fait le décor.
 */

export type Stage = 'plain' | 'cols' | 'clouds';

/** Niveaux auxquels le décor change. */
export const STAGE_FROM: Record<Stage, number> = { plain: 1, cols: 10, clouds: 30 };
export const STAGES: readonly Stage[] = ['plain', 'cols', 'clouds'];

export function stageOf(level: number): Stage {
  return level >= STAGE_FROM.clouds ? 'clouds' : level >= STAGE_FROM.cols ? 'cols' : 'plain';
}

export interface Climb {
  level: number;
  next: number;
  /** Le premier niveau à pièce rare après le suivant. */
  summit: number;
  /** Les niveaux entre le suivant et le sommet. */
  between: number[];
  /** Part du niveau déjà faite, de 0 à 1. */
  share: number;
  stage: Stage;
}

export function climbOf(level: Level): Climb {
  const next = level.level + 1;
  const summit = (Math.floor(next / MILESTONE_EVERY) + 1) * MILESTONE_EVERY;
  return {
    level: level.level,
    next,
    summit,
    between: Array.from({ length: summit - next - 1 }, (_, i) => next + 1 + i),
    share: Math.max(0, Math.min(1, level.into / level.span)),
    stage: stageOf(level.level),
  };
}

/** Le défi caché dont la montgolfière porte l'énigme : un cumul déjà à mi-chemin d'abord, sinon un autre à chaque niveau. */
export function teasedChallenge(states: readonly ChallengeState[], level: number): ChallengeState | undefined {
  const hidden = states.filter((s) => !s.done);
  return hidden.find((s) => s.hinted) ?? hidden[level % Math.max(1, hidden.length)];
}

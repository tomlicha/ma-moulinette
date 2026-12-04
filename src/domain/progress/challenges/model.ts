import type { CourseLoop } from '../course-loops';
import type { ScoredRide } from '../score';

/** Ce qu'est un défi caché (docs/design/defis.md). Chaque défi est un fichier de `catalog/`, nommé d'après son id. */

export type ChallengeFamily = 'mountain' | 'place' | 'style' | 'calendar' | 'training';
export type ChallengeRarity = 'common' | 'rare' | 'legendary';

export const CHALLENGE_POINTS: Record<ChallengeRarity, number> = { common: 50, rare: 150, legendary: 500 };

export interface ChallengeContext {
  loops: readonly CourseLoop[];
}

/** Reçoit les sorties qui comptent, une à une et dans l'ordre, et rend après chacune où en est le défi. */
export type ChallengeCounter = (ride: ScoredRide) => number;

export interface ChallengeDef {
  title: string;
  family: ChallengeFamily;
  rarity: ChallengeRarity;
  /** Rang dans sa famille. */
  order: number;
  /** L'énigme montrée tant que le défi est caché : elle ne donne pas la réponse. */
  riddle: string;
  /** Pour un cumul : ce qu'on dit de plus à mi-chemin. */
  hint?: string;
  /** La condition en clair, montrée une fois le défi réussi. */
  condition: string;
  target: number;
  /** La condition juge la sortie finie (sa distance à l'arrêt) : rien n'est annoncé en route. */
  atEnd?: boolean;
  /** La pièce du vestiaire qu'il donne. */
  reward: string;
  counter: (context: ChallengeContext) => ChallengeCounter;
}

export interface Challenge extends ChallengeDef {
  id: string;
}

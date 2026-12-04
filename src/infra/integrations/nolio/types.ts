/** Types de l'API v2 de Nolio (https://www.nolio.io/api/v2/docs/). Les charges utiles restent lâches : on ne lit que ce dont
 * on a besoin, et un champ absent n'est jamais une erreur.
 */
export type NolioRecord = Record<string, unknown>;

/** Jetons OAuth d'un cycliste : l'accès dure 24 h, le rafraîchissement le remplace. */
export interface NolioTokens {
  accessToken: string;
  refreshToken: string;
  /** Expiration du jeton d'accès, en ms depuis 1970. */
  expiresAt: number;
}

export interface NolioSport { id: string; name: string; slug: string }

export interface NolioSourceMetadata {
  provider: 'nolio';
  workoutKey?: string;
  scheduledAt?: string;
}

export interface MappedNolioWorkout {
  workout: import('../../../domain/workout/model.ts').Workout;
  source: NolioSourceMetadata;
}

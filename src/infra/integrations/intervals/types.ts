/** Types de l'API d'intervals.icu (https://intervals.icu/api/v1), lue avec la clé d'API personnelle du cycliste.
 * Les charges utiles restent lâches : on ne lit que ce dont on a besoin, et un champ absent n'est jamais une erreur.
 */
export type IntervalsRecord = Record<string, unknown>;

export interface IntervalsAthlete { id: string; name?: string }

export interface IntervalsClientOptions {
  /** Clé d'API personnelle (Paramètres → Développeur dans intervals.icu). */
  apiKey: string;
  /** Injectable pour les tests et la compatibilité Cloudflare Workers. */
  fetch?: typeof fetch;
  baseUrl?: string;
}

export interface IntervalsSourceMetadata {
  provider: 'intervals';
  workoutKey?: string;
  scheduledAt?: string;
}

export interface MappedIntervalsWorkout {
  workout: import('../../../domain/workout/model.ts').Workout;
  source: IntervalsSourceMetadata;
}

export interface IntervalsUploadResult {
  /** Une activité a été créée (201). Sinon (200) le fichier existait déjà : intervals.icu écarte les doublons. */
  created: boolean;
  activityId?: string;
}

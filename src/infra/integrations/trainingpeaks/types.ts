/** Types de l'API web non documentée de TrainingPeaks (celle que son application utilise).
 * Les charges utiles restent volontairement lâches : TrainingPeaks ne publie aucun schéma stable.
 * Tout ici repose sur des recoupements communautaires, à valider sur de vraies réponses (docs/integrations/trainingpeaks.md).
 */
export type TrainingPeaksRecord = Record<string, unknown>;

export interface TrainingPeaksDateRange {
  /** Date calendaire incluse, AAAA-MM-JJ. */
  startDate: string;
  /** Date calendaire incluse, AAAA-MM-JJ. */
  endDate: string;
}

export interface TrainingPeaksSession {
  /** Jeton Bearer de courte durée, échangé contre le cookie de session. */
  token: string;
  athleteId: string;
}

export interface TrainingPeaksClientOptions {
  /** Valeur du cookie de session `Production_tpAuth`, obtenue par `loginTrainingPeaks`. Jamais le mot de passe. */
  authCookie: string;
  /** Injectable pour les tests et la compatibilité Cloudflare Workers. */
  fetch?: typeof fetch;
  baseUrl?: string;
}

/** Une sortie terminée à déposer chez TrainingPeaks. */
export interface TrainingPeaksActivityUpload {
  /** Fichier FIT, en base64 (c'est ainsi que leur application web l'envoie). */
  data: string;
  fileName: string;
  /** Jour de la séance, AAAA-MM-JJ. */
  workoutDay: string;
  /** Séance planifiée sur laquelle poser le fichier ; sans elle, TrainingPeaks crée une séance ce jour-là. */
  workoutId?: string;
}

export interface TrainingPeaksSourceMetadata {
  provider: 'trainingpeaks';
  workoutKey?: string;
  scheduledAt?: string;
}

export interface MappedTrainingPeaksWorkout {
  workout: import('../../../domain/workout/model.ts').Workout;
  source: TrainingPeaksSourceMetadata;
}

export interface TrainingPeaksMapperOptions {
  /** Nombre maximal de répétitions dépliées pour un même groupe. */
  maxRepeatCount?: number;
  /** Nombre maximal d'étapes produites par une séance. */
  maxSteps?: number;
}

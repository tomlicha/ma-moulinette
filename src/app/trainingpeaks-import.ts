import { importProviderWorkouts, type ImportResult, type ProviderProfile } from './provider-import';

const TRAINING_PEAKS: ProviderProfile = { provider: 'trainingpeaks', idPrefix: 'tp', label: 'TrainingPeaks' };

/** Import des séances TrainingPeaks : l'orchestration commune est dans provider-import.ts. */
export function importTrainingPeaksWorkouts(options: Omit<Parameters<typeof importProviderWorkouts>[0], 'profile'>): ImportResult {
  return importProviderWorkouts({ ...options, profile: TRAINING_PEAKS });
}

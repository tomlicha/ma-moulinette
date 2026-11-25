import { importProviderWorkouts, type ImportResult, type ImportedWorkout, type ProviderProfile } from './provider-import';

export type { ImportResult, ImportedWorkout };

const FINAL_SURGE: ProviderProfile = { provider: 'final-surge', idPrefix: 'fs', label: 'Final Surge' };

/** Import des séances Final Surge : l'orchestration commune est dans provider-import.ts. */
export function importFinalSurgeWorkouts(options: Omit<Parameters<typeof importProviderWorkouts>[0], 'profile'>): ImportResult {
  return importProviderWorkouts({ ...options, profile: FINAL_SURGE });
}

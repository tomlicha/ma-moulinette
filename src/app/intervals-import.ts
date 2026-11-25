import { importProviderWorkouts, type ImportResult, type ProviderProfile } from './provider-import';

const INTERVALS: ProviderProfile = { provider: 'intervals', idPrefix: 'icu', label: 'intervals.icu' };

/** Import des séances intervals.icu : l'orchestration commune est dans provider-import.ts. */
export function importIntervalsWorkouts(options: Omit<Parameters<typeof importProviderWorkouts>[0], 'profile'>): ImportResult {
  return importProviderWorkouts({ ...options, profile: INTERVALS });
}

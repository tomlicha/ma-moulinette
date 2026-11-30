import { importProviderWorkouts, type ImportResult, type ProviderProfile } from './provider-import';

const NOLIO: ProviderProfile = { provider: 'nolio', idPrefix: 'nolio', label: 'Nolio' };

/** Import des séances Nolio : l'orchestration commune est dans provider-import.ts. */
export function importNolioWorkouts(options: Omit<Parameters<typeof importProviderWorkouts>[0], 'profile'>): ImportResult {
  return importProviderWorkouts({ ...options, profile: NOLIO });
}

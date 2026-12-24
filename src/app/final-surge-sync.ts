import type { MappedFinalSurgeWorkout } from '../infra/integrations/final-surge/types';
import { synchronizeProvider, type ProviderImportSummary, type ProviderSyncResult } from './provider-sync';

export type FinalSurgeImportSummary = ProviderImportSummary;
export type FinalSurgeSyncResult = ProviderSyncResult;

/** Synchronisation idempotente des séances planifiées des 14 prochains jours. */
export const synchronizeFinalSurge = (options: {
  fetchWorkouts: (startDate: string, endDate: string) => Promise<{ workouts: MappedFinalSurgeWorkout[]; errors: string[] }>;
  importWorkouts: (workouts: MappedFinalSurgeWorkout[]) => FinalSurgeImportSummary | Promise<FinalSurgeImportSummary>;
  now?: Date;
}): Promise<FinalSurgeSyncResult> => synchronizeProvider(options);

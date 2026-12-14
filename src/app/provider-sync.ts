export interface ProviderImportSummary {
  created: number;
  updated: number;
  unchanged: number;
  skipped: number;
}
export interface ProviderSyncResult extends ProviderImportSummary {
  errors: string[];
  startDate: string;
  endDate: string;
}

function dateOnly(date: Date): string {
  return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-');
}

/** Fenêtre glissante de 14 jours calendaires : aujourd'hui inclus, jusqu'à J+13 inclus. */
export function providerSyncWindow(now = new Date()): { startDate: string; endDate: string } {
  const startDate = dateOnly(now);
  const end = new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate() + 13));
  return { startDate, endDate: end.toISOString().slice(0, 10) };
}

/** Synchronisation idempotente des séances planifiées des 14 prochains jours, quel que soit le fournisseur. */
export async function synchronizeProvider<T>(options: {
  fetchWorkouts: (startDate: string, endDate: string) => Promise<{ workouts: T[]; errors: string[] }>;
  importWorkouts: (workouts: T[]) => ProviderImportSummary | Promise<ProviderImportSummary>;
  now?: Date;
}): Promise<ProviderSyncResult> {
  const { startDate, endDate } = providerSyncWindow(options.now);
  const fetched = await options.fetchWorkouts(startDate, endDate);
  const imported = await options.importWorkouts(fetched.workouts);
  return { ...imported, errors: fetched.errors, startDate, endDate };
}

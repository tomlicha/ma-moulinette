import type { WorkoutLibrary, WorkoutSource } from '../domain/workout/library';

/**
 * Efface de la bibliothèque les séances importées d'un fournisseur, et renvoie leur nombre. Nolio exige que ses données
 * soient supprimées quand le cycliste retire l'accès (conditions de leur API, article 7.2) ; la suppression suit le compte.
 */
export function purgeProviderWorkouts(library: Pick<WorkoutLibrary, 'list' | 'remove'>, provider: WorkoutSource['provider']): number {
  const imported = library.list().filter((w) => w.source?.provider === provider);
  for (const w of imported) library.remove(w.id);
  return imported.length;
}

/**
 * Effacement, côté serveur, des séances qu'un fournisseur a fait entrer dans un compte : Nolio l'exige quand le cycliste
 * retire l'accès chez eux, même s'il n'ouvre plus l'application. Chaque séance laisse une trace de suppression, que ses
 * appareils reçoivent à la synchronisation suivante.
 */
import type { WorkoutSource } from '../domain/workout/library.ts';
import type { SyncRow, SyncStore } from './sync.ts';

const PAGE = 200;

export async function eraseImportedWorkouts(
  store: Pick<SyncStore, 'changes' | 'put'>, userId: string, provider: WorkoutSource['provider'], now: number,
): Promise<number> {
  // Tout lire avant d'écrire : chaque suppression prend une nouvelle révision.
  const found: SyncRow[] = [];
  for (let since = 0; ;) {
    const page = await store.changes(userId, since, PAGE);
    if (!page.length) break;
    since = page.at(-1)!.rev;
    found.push(...page.filter((r) => r.kind === 'workout' && (r.body as { source?: WorkoutSource } | null)?.source?.provider === provider));
  }
  // La suppression doit l'emporter même sur une séance datée par un appareil dont l'horloge avance.
  for (const r of found) await store.put(userId, { kind: r.kind, id: r.id, body: null, updatedAt: Math.max(now, r.updatedAt + 1) });
  return found.length;
}

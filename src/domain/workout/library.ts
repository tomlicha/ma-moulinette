import type { KeyValueStore } from '../../shared/util/key-value-store';
import type { ChangeJournal } from './change-journal';
import type { EditorBlock } from './blocks';
import type { Sport } from './model';
import type { PlanProgress } from './schedule';
import { newId as randomId } from '../../shared/util/uuid';

/** Fournisseurs dont on importe les séances planifiées. */
export const WORKOUT_PROVIDERS = ['final-surge', 'trainingpeaks', 'intervals', 'nolio'] as const;

export interface WorkoutSource {
  provider: (typeof WORKOUT_PROVIDERS)[number];
  externalId: string;
  scheduledAt?: string;
}

export interface SavedWorkout {
  id: string;
  name: string;
  description?: string;
  blocks: EditorBlock[];
  /** Absent : vélo. */
  sport?: Sport;
  /** Identité de la séance chez son fournisseur, pour mettre à jour l'import au lieu de le dupliquer. */
  source?: WorkoutSource;
  /** Séance planifiée : faite, interrompue ou remise à faire (schedule.ts). */
  progress?: PlanProgress;
  updatedAt: number;
}

const KEY = 'mamoulinette.workouts';

/** Contenu d'une séance tel qu'il est synchronisé avec le compte (src/infra/sync/protocol.ts). */
export const workoutBody = (w: SavedWorkout) => ({
  name: w.name,
  description: w.description,
  blocks: w.blocks,
  ...(w.sport === 'run' ? { sport: w.sport } : {}),
  ...(w.source ? { source: w.source } : {}),
  ...(w.progress ? { progress: w.progress } : {}),
});

/**
 * Séances créées dans l'éditeur, gardées dans le navigateur de l'utilisateur. Chaque modification est notée dans le
 * journal de synchronisation : avec un compte, elles suivent le coureur d'un appareil à l'autre (src/infra/sync/).
 */
export class WorkoutLibrary {
  constructor(
    private readonly store: KeyValueStore,
    private readonly newId: () => string = randomId,
    private readonly journal?: ChangeJournal,
  ) {}

  list(): SavedWorkout[] {
    try {
      const raw = JSON.parse(this.store.getItem(KEY) ?? '[]') as unknown;
      if (!Array.isArray(raw)) return [];
      return (raw as SavedWorkout[])
        .filter((w) => w && typeof w.id === 'string' && typeof w.name === 'string' && Array.isArray(w.blocks))
        .sort((a, b) => b.updatedAt - a.updatedAt);
    } catch {
      return [];
    }
  }

  get(id: string): SavedWorkout | undefined {
    return this.list().find((w) => w.id === id);
  }

  /** Crée la séance si elle n'a pas d'identifiant, sinon la remplace. Renvoie la version enregistrée. */
  save(w: Omit<SavedWorkout, 'id' | 'updatedAt'> & { id?: string }, now = Date.now()): SavedWorkout {
    const saved: SavedWorkout = { ...w, id: w.id ?? this.newId(), updatedAt: now };
    this.write([saved, ...this.list().filter((x) => x.id !== saved.id)]);
    this.journal?.record('workout', saved.id, workoutBody(saved), saved.updatedAt);
    return saved;
  }

  /** Note où en est une séance planifiée, sans toucher à son contenu ; sans effet si elle n'existe plus. */
  setProgress(id: string, progress: PlanProgress | undefined, now = Date.now()) {
    const w = this.get(id);
    if (w) this.save({ ...w, progress }, now);
  }

  remove(id: string, now = Date.now()) {
    this.write(this.list().filter((w) => w.id !== id));
    this.journal?.record('workout', id, null, now);
  }

  /** Séances venues du compte (remplacées ou ajoutées) et supprimées ailleurs ; rien n'est noté dans le journal. */
  merge(put: SavedWorkout[], drop: string[]) {
    const gone = new Set([...drop, ...put.map((w) => w.id)]);
    this.write([...put, ...this.list().filter((w) => !gone.has(w.id))]);
  }

  /** Efface toutes les séances, sans rien noter (changement de compte). */
  clear() {
    this.write([]);
  }

  private write(list: SavedWorkout[]) {
    this.store.setItem(KEY, JSON.stringify(list)); // une erreur de quota remonte : l'éditeur doit dire que l'enregistrement a échoué
  }
}

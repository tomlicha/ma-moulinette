import type { WorkoutLibrary } from '../domain/workout/library';
import { plannedDay } from '../domain/workout/schedule';
import { TypedEmitter } from '../shared/util/typed-emitter';

/**
 * Où en est le rangement de la séance planifiée qu'on vient de rouler : `archived` (rangée, on peut annuler), `offer`
 * (arrêtée avant la fin, on peut l'archiver quand même), `none` (rien à proposer).
 */
export type ArchiveState = { kind: 'none' | 'offer' | 'archived' };

/** En dessous de ce temps de séance, un arrêt ne compte pas comme une séance entamée. */
export const STARTED_S = 60;

export interface PlanProgressDeps {
  library: Pick<WorkoutLibrary, 'get' | 'setProgress'>;
  /** Le jour d'aujourd'hui, « AAAA-MM-JJ ». */
  today(): string;
  log(message: string): void;
  /** La séance a changé de liste (à faire ou archive) : les listes sont à refaire. */
  changed(id: string, archived: boolean): void;
}

/**
 * Suit la séance planifiée qu'on roule : menée au bout, elle passe dans l'archive ; arrêtée avant la fin, elle reste à
 * faire, avec le temps atteint. Une seule responsabilité : noter ce suivi. Il ne dessine rien : il publie `state`.
 */
export class PlanProgressTracker extends TypedEmitter<{ state: [state: ArchiveState] }> {
  private id?: string;
  private elapsedS = 0;
  private current: ArchiveState = { kind: 'none' };

  constructor(private readonly deps: PlanProgressDeps) {
    super();
  }

  get state(): ArchiveState {
    return this.current;
  }

  /** Une séance démarre : on la suit si c'est une séance planifiée de la bibliothèque (`id`). */
  track(id: string | undefined): void {
    const w = id ? this.deps.library.get(id) : undefined;
    this.id = w && plannedDay(w) ? w.id : undefined;
    this.elapsedS = 0;
    this.set({ kind: 'none' });
  }

  /** Le temps de séance atteint, à chaque pas. */
  progress(elapsedS: number): void {
    this.elapsedS = elapsedS;
  }

  /** La séance s'arrête, menée au bout (`completed`) ou non. */
  finish(completed: boolean): void {
    const id = this.id;
    const w = id ? this.deps.library.get(id) : undefined;
    if (!id || !w) return;
    if (completed) return this.archive(id);
    if (w.progress?.doneOn || this.elapsedS < STARTED_S) return;
    this.deps.library.setProgress(id, { ...w.progress, stoppedAtS: Math.round(this.elapsedS) });
    this.set({ kind: 'offer' });
    this.deps.changed(id, false);
  }

  /** Le geste du récapitulatif : « Annuler » le rangement, ou « Archiver quand même ». */
  toggle(): void {
    const id = this.id;
    if (!id || !this.deps.library.get(id)) return;
    if (this.current.kind === 'offer') return this.archive(id);
    if (this.current.kind !== 'archived') return;
    this.deps.library.setProgress(id, { restoredOn: this.deps.today() });
    this.deps.log('séance remise à faire');
    this.set({ kind: 'offer' });
    this.deps.changed(id, false);
  }

  private archive(id: string): void {
    this.deps.library.setProgress(id, { doneOn: this.deps.today() });
    this.deps.log('séance faite, rangée dans l’archive');
    this.set({ kind: 'archived' });
    this.deps.changed(id, true);
  }

  private set(state: ArchiveState): void {
    this.current = state;
    this.emit('state', state);
  }
}

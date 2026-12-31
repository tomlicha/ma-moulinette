import type { EventVisibility } from '../shared/protocol/events';

/** Les choix de « Proposer une sortie », tels qu'on les saisit. */
export interface PlanDraft {
  /** « AAAA-MM-JJ », ou un raccourci (« in:5 ») : l'heure ne compte alors pas. */
  date: string;
  /** « HH:MM ». */
  time: string;
  workoutValue: string;
  courseId: string;
  visibility: EventVisibility;
}

export interface WallPlanState {
  /** Présent : on propose. */
  draft?: PlanDraft | undefined;
  /** Pourquoi la sortie n'a pas été prise. */
  error?: string | undefined;
  sending: boolean;
}

/** L'état de « Proposer une sortie » au mur : les choix en cours et leur envoi. Sans DOM. */
export class WallPlan {
  private draft: PlanDraft | undefined;
  private error: string | undefined;
  private sending = false;
  /** Change à chaque ouverture : la réponse d'un formulaire quitté ne touche pas le suivant. */
  private round = 0;
  private readonly listeners: (() => void)[] = [];

  /** `submit` rend le refus en mots ; rien : la sortie est prise. */
  constructor(private readonly submit: (draft: PlanDraft) => Promise<string | undefined>) {}

  get state(): WallPlanState {
    return { ...(this.draft && { draft: this.draft }), ...(this.error !== undefined && { error: this.error }), sending: this.sending };
  }

  onChange(cb: () => void): void {
    this.listeners.push(cb);
  }

  open(draft: PlanDraft): void {
    this.reset(draft);
  }

  set(patch: Partial<PlanDraft>): void {
    if (!this.draft) return;
    this.draft = { ...this.draft, ...patch };
    this.error = undefined;
    this.emit();
  }

  close(): void {
    if (this.draft) this.reset(undefined);
  }

  /** Vrai quand le formulaire s'est refermé sur une sortie prise. */
  async send(): Promise<boolean> {
    if (!this.draft || this.sending) return false;
    const round = this.round;
    this.sending = true;
    this.error = undefined;
    this.emit();
    const error = await this.submit(this.draft);
    if (round !== this.round) return false;
    this.sending = false;
    if (error === undefined) this.draft = undefined;
    else this.error = error;
    this.emit();
    return error === undefined;
  }

  private reset(draft: PlanDraft | undefined): void {
    this.round++;
    this.draft = draft;
    this.error = undefined;
    this.sending = false;
    this.emit();
  }

  private emit(): void {
    for (const cb of this.listeners) cb();
  }
}

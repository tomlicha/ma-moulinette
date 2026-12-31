import { tr } from '../shared/i18n/tr';
import { baladeFromValue } from '../domain/group/balade';
import type { GroupRef } from '../domain/group/group-pace';
import type { Workout } from '../domain/workout/model';
import type { GroupSummary } from '../infra/net/group-protocol';

export interface GroupEntryDeps {
  canErg(): boolean;
  /** Dit pourquoi on n'entre pas ; vide : efface. */
  notice(text: string): void;
  /** La séance d'une valeur de la liste « Séance ». */
  resolve(value: string): Workout | undefined;
  groups: {
    readonly online: { groups: readonly GroupSummary[] };
    join(id: string): void;
    create(workout: Workout, courseId: string, startInS: number, ref: GroupRef): void;
  };
  /** Ma FTP et ma masse du moment. */
  ref(): GroupRef;
}

/** Créer ou rejoindre un groupe : une séance pilote le trainer, sans ERG on n'y entre pas ; une balade, si. */
export class GroupEntry {
  /** Les balades auxquelles un ami m'a invité : la liste en ligne ne les montre pas forcément encore. */
  private readonly invitedBalades = new Set<string>();

  constructor(private readonly deps: GroupEntryDeps) {}

  create(startInS: number, value: string, courseId: string): void {
    const workout = baladeFromValue(value) ?? this.deps.resolve(value);
    // Le groupe prend l'allure de son créateur : sa FTP et sa masse du moment fixent la vitesse de tous.
    if (workout && this.ready(workout.freeRide)) this.deps.groups.create(workout, courseId, startInS, this.deps.ref());
  }

  join(id: string): void {
    const freeRide = this.invitedBalades.has(id) || this.deps.groups.online.groups.find((g) => g.id === id)?.freeRide;
    if (this.ready(freeRide)) this.deps.groups.join(id);
  }

  invited(invite: { id: string; freeRide?: true }): void {
    if (invite.freeRide) this.invitedBalades.add(invite.id);
  }

  private ready(freeRide: boolean | undefined): boolean {
    const ok = freeRide === true || this.deps.canErg();
    this.deps.notice(ok ? '' : tr('Une séance de groupe pilote ton trainer en ERG : il doit savoir le faire.'));
    return ok;
  }
}

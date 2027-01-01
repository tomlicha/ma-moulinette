/** Programmer une sortie : la même règle pour le formulaire du panneau et pour « Proposer » au mur. */
import { tr } from '../shared/i18n/tr';
import type { InviteFlow } from '../app/invite-flow';
import type { PlanDraft } from '../app/wall-plan';
import { baladeFromValue } from '../domain/group/balade';
import { soonStart } from '../domain/group/plan-days';
import type { Workout } from '../domain/workout/model';
import type { EventsFailure } from '../infra/net/events';
import type { GroupEvent } from '../infra/net/events-protocol';
import { failureText, parseStart, startError } from '../ui/calendar/calendar-model';

export interface PlanRideDeps {
  invites: Pick<InviteFlow, 'create'>;
  book: { readonly events: readonly GroupEvent[] };
  /** La séance d'une valeur de la liste « Séance » (hors balades). */
  workout(value: string): Workout | undefined;
  rider(): { ftpW: number; massKg: number };
  now(): number;
}

/** `id` : la sortie prise ; `missed` : elle l'est, mais pas l'invitation. */
export type PlanRideResult = { ok: true; id?: string; missed?: EventsFailure } | { ok: false; error: string };

export async function planRide(deps: PlanRideDeps, form: PlanDraft): Promise<PlanRideResult> {
  // Une seule lecture de l'heure : « Dans 5 min » compté puis vérifié à deux instants serait refusé.
  const now = deps.now();
  const startAt = soonStart(form.date, now) ?? parseStart(form.date, form.time);
  const error = startError(startAt, now);
  if (error) return { ok: false, error };
  const workout = baladeFromValue(form.workoutValue) ?? deps.workout(form.workoutValue);
  if (!workout) return { ok: false, error: tr('Choisis une séance.') };
  const before = new Set(deps.book.events.map((e) => e.id));
  // Programmé depuis « Inviter » : la personne y est invitée dans la foulée.
  const result = await deps.invites.create({
    // Les bornes du serveur (domain/workout/wire.ts) : un nom ou une description trop longs ne refusent pas la sortie.
    workout: { ...workout, name: workout.name.slice(0, 80), ...(workout.description && { description: workout.description.slice(0, 400) }) },
    courseId: form.courseId,
    startAt: startAt!,
    visibility: form.visibility,
    // Comme un groupe créé sur le moment : le groupe roulera à l'allure de son créateur.
    ...deps.rider(),
  });
  if (!result.ok) return { ok: false, error: failureText(result.reason) };
  const id = deps.book.events.find((e) => e.mine && !before.has(e.id))?.id;
  return { ok: true, ...(id !== undefined && { id }), ...(!result.invited.ok && { missed: result.invited.reason }) };
}

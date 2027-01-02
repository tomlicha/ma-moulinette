/** « Proposer » et « Inviter » au mur : leurs états, leurs deux barres et l'affiche qui se dessine (ride-wall.ts s'en sert). */
import { tr } from '../shared/i18n/tr';
import type { EventsBook } from '../app/events-book';
import { inviteState, type Guest, type InviteFlow } from '../app/invite-flow';
import { WallInvite } from '../app/wall-invite';
import { WallPlan, type PlanDraft } from '../app/wall-plan';
import { invitable } from '../domain/group/calendar';
import { planDays, SOON_VALUES } from '../domain/group/plan-days';
import type { Workout } from '../domain/workout/model';
import type { GroupEvent } from '../infra/net/events-protocol';
import type { FriendsResult } from '../infra/net/friends';
import type { WallPoster } from '../render/garage/ride-poster';
import { inviteMissedText, planHint, shortDay, timeText } from '../ui/calendar/calendar-model';
import type { PlanForm } from '../ui/calendar/calendar-panel';
import { InviteBarView } from '../ui/calendar/invite-bar-view';
import { PlanBarView } from '../ui/calendar/plan-bar-view';
import { dayOptions, friendRows, inviteNote, previewTexts } from '../ui/calendar/plan-model';
import { guestBar, type BarContent } from '../ui/calendar/wall-model';
import type { PlanRideResult } from './plan-ride';

export interface WallFormsHost {
  book: EventsBook;
  /** Les invitations du mur (le panneau a les siennes). */
  invites: InviteFlow;
  friends(): Promise<FriendsResult>;
  /** Ce que propose le formulaire : les séances, les parcours, le choix de l'accueil. */
  planForm(): PlanForm;
  workout(value: string): Workout | undefined;
  plan(draft: PlanDraft): Promise<PlanRideResult>;
}

interface WallFormsEvents {
  changed(): void;
  /** Une sortie vient d'être prise : elle devient la choisie, avec ce qu'on a à en dire. */
  planned(id: string | undefined, said: string | undefined): void;
  /** « Retour » : d'une barre à celle d'avant. */
  back(): void;
}

export type WallMode = 'rides' | 'plan' | 'friends' | 'guest';

export function composeWallForms(root: HTMLElement, host: WallFormsHost, on: WallFormsEvents) {
  const [planHost, inviteHost] = [document.createElement('div'), document.createElement('div')];
  root.append(planHost, inviteHost);
  let form: PlanForm | undefined;
  let taken: { id: string | undefined; said: string | undefined } | undefined;

  const plan = new WallPlan(async (draft) => {
    const guest = host.invites.guest;
    const result = await host.plan(draft);
    if (!result.ok) return result.error;
    const invited = guest && tr('Invitation envoyée à {name}.', { name: guest.name });
    taken = { id: result.id, said: result.missed ? inviteMissedText(result.missed) : invited };
    return undefined;
  });
  const invite = new WallInvite({ invites: host.invites, book: host.book, friends: () => host.friends(), now: () => Date.now() });

  const planBar = new PlanBarView(planHost, {
    set: (patch) => plan.set(patch),
    send: () =>
      void plan.send().then((done) => {
        if (!done || !taken) return;
        invite.close();
        on.planned(taken.id, taken.said);
      }),
    back: () => on.back(),
  });
  const inviteBar = new InviteBarView(inviteHost, { send: (id) => void invite.send(id), back: () => on.back() });
  plan.onChange(() => on.changed());
  invite.onChange(() => on.changed());

  const mode = (): WallMode => {
    if (plan.state.draft) return 'plan';
    const s = invite.state.mode;
    return s === 'ride' ? 'friends' : s === 'guest' ? 'guest' : 'rides';
  };

  const workoutName = (value: string) => host.workout(value)?.name ?? '';

  /** La valeur voulue si la liste l'a, sinon la première. */
  const among = (values: string[], wanted: string) => (values.includes(wanted) ? wanted : (values[0] ?? ''));

  return {
    mode,

    propose(): void {
      form = host.planForm();
      plan.open({
        date: form.date,
        time: form.time,
        workoutValue: among(form.workouts.map((w) => w.value), form.workoutValue),
        courseId: among(form.courses.map((c) => c.id), form.courseId),
        visibility: 'all',
      });
      planBar.focus();
    },

    inviteTo(eventId: string): void {
      void invite.openRide(eventId);
      inviteBar.focus();
    },

    /** Un ami vu à la porte : rend la sortie à choisir d'abord, si la choisie n'en est pas une où je peux inviter. */
    inviteGuest(guest: Guest, selected: string | undefined): string | undefined {
      invite.openGuest(guest);
      const choices = host.invites.choices(Date.now());
      if (choices.some((c) => c.event.id === selected)) return undefined;
      return (choices.find((c) => c.state === 'ask') ?? choices[0])?.event.id;
    },

    sendGuest(eventId: string): void {
      void invite.sendGuest(eventId);
    },

    /** La barre des sorties quand on invite un ami de la porte ; sinon `undefined`. */
    guestContent(selected: GroupEvent | undefined, now: number): BarContent | undefined {
      const s = invite.state;
      if (s.mode !== 'guest') return undefined;
      const can = selected && invitable(host.book.events, now).some((e) => e.id === selected.id);
      const content = guestBar(s.guest.name, selected, can ? inviteState(selected, s.guest.uid) : undefined, { now, sending: !!selected && s.sending.includes(selected.id) });
      return s.failure && s.failure.eventId === selected?.id ? { ...content, note: inviteNote('ok', 1, s.failure.reason)! } : content;
    },

    /** Les deux barres à soi : celle de « Proposer », celle des amis. */
    render(): void {
      const now = Date.now();
      const p = plan.state;
      const current = mode();
      planBar.render(
        current === 'plan' && p.draft && form
          ? {
              draft: p.draft,
              days: dayOptions(planDays(now), now),
              workouts: form.workouts,
              courses: form.courses,
              hint: planHint(p.draft.workoutValue, SOON_VALUES.includes(p.draft.date)),
              soon: SOON_VALUES.includes(p.draft.date),
              error: p.error,
              sending: p.sending,
            }
          : undefined,
      );
      const s = invite.state;
      const event = current === 'friends' && s.mode === 'ride' ? host.book.events.find((e) => e.id === s.eventId) : undefined;
      inviteBar.render(
        event && s.mode === 'ride'
          ? {
              title: tr('Inviter'),
              sub: `${event.workout.name} · ${shortDay(event.startAt, now)} · ${timeText(event.startAt)}`,
              rows: friendRows(s.rows),
              note: inviteNote(s.status, s.rows.length, s.failure),
            }
          : undefined,
      );
    },

    /** L'affiche qui se dessine à la place de « Proposer ». */
    preview(art: (courseId: string, workout: Workout) => Extract<WallPoster, { kind: 'ride' }>['art']): { label: string; poster: WallPoster } | undefined {
      const draft = plan.state.draft;
      const workout = draft && host.workout(draft.workoutValue);
      if (!draft || !workout) return undefined;
      const texts = previewTexts(draft, workoutName(draft.workoutValue), Date.now());
      return { label: tr('Aperçu de ton affiche : {title}, {when}', { title: texts.title, when: texts.when }), poster: { kind: 'ride', courseId: draft.courseId, art: art(draft.courseId, workout), ...texts } };
    },

    /** « Retour » ou Échap : vrai s'il y avait une barre à quitter. */
    back(): boolean {
      if (plan.state.draft) {
        plan.close();
        return true;
      }
      if (invite.state.mode === 'closed') return false;
      invite.close();
      return true;
    },

    /** Une autre affiche : on quitte le formulaire et la rangée des amis, pas le choix pour un invité. */
    leave(): void {
      plan.close();
      if (invite.state.mode === 'ride') invite.close();
    },

    reset(): void {
      plan.close();
      invite.close();
    },
  };
}

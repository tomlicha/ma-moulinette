import { locale, tr, trn } from '../../shared/i18n/tr';
import { baladeFromValue } from '../../domain/group/balade';
import { localDay } from '../../domain/workout/plan-return';
import { weekDate } from '../../domain/workout/today-choice';
import type { InviteChoice, InviteState } from '../../app/invite-flow';
import type { EventsFailure } from '../../infra/net/events';
import type { GroupEvent } from '../../infra/net/events-protocol';
import { MAX_AHEAD_MS, MAX_INVITED, MAX_REGISTERED, MAX_UPCOMING, MIN_AHEAD_MS, roomWindow } from '../../shared/protocol/events';

export { eventActions, type EventAction } from '../../domain/group/ride-actions';

/** Les mots et les choix du calendrier (docs/superpowers/specs/2026-12-23-calendrier-design.md), sans DOM. */

const pad = (n: number) => String(n).padStart(2, '0');
const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
/** Le jour « AAAA-MM-JJ » à midi : le changement d'heure ne le fait pas glisser. */
const noonOf = (day: string) => new Date(`${day}T12:00:00`);

const tomorrowOf = (today: string): string => {
  const tomorrow = noonOf(today);
  tomorrow.setDate(tomorrow.getDate() + 1);
  return localDay(tomorrow.getTime());
};

export function dayLabel(day: string, today: string): string {
  if (day === today) return tr('Aujourd’hui');
  if (day === tomorrowOf(today)) return tr('Demain');
  return capital(noonOf(day).toLocaleDateString(locale(), { weekday: 'long', day: 'numeric', month: 'long' }));
}

export function timeText(ms: number): string {
  const d = new Date(ms);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export const ridersText = (riders: readonly string[]): string => trn(riders.length, '{n} inscrit', '{n} inscrits');

/** Le rendez-vous où l'on est inscrit et dont la salle est ouverte, pour l'accueil. */
export function roomOpen(events: readonly GroupEvent[], now: number): { id: string; text: string } | undefined {
  const e = events.find((x) => x.joined && !x.cancelled && roomWindow(x, now) === 'open');
  return e && { id: e.id, text: tr('Salle ouverte · {startAt}', { startAt: timeText(e.startAt) }) };
}

/** Ce que l'enseigne de la porte écrit ; `open` : sa salle est ouverte, la toucher y entre. */
export interface DoorSign {
  id: string;
  open: boolean;
  /** « Demain », « Sam. 26 », ou « Ouverte ». */
  when: string;
  time: string;
  /** La séance. */
  name: string;
  /** Les initiales des inscrits, les premiers. */
  riders: string[];
  /** Qui m'invite, tant que je n'ai pas répondu. */
  from?: string;
  /** L'enseigne lue d'une traite (son nom accessible). */
  label: string;
}

/** Initiales montrées sur l'enseigne ; au-delà, « +2 ». */
const SIGN_RIDERS = 4;

export const initials = (name: string): string =>
  name.trim().split(/\s+/).slice(0, 2).map((word) => Array.from(word)[0] ?? '').join('').toUpperCase() || '?';

/** Les initiales des premiers inscrits, puis « +2 ». */
export function riderInitials(riders: readonly string[]): string[] {
  const shown = riders.slice(0, SIGN_RIDERS).map(initials);
  if (riders.length > SIGN_RIDERS) shown.push(`+${riders.length - SIGN_RIDERS}`);
  return shown;
}

/** « Aujourd’hui », « Demain », puis la date courte (« Sam. 26 ») : l'enseigne et les affiches sont étroites. */
export function shortDay(startAt: number, now: number): string {
  const day = localDay(startAt);
  const today = localDay(now);
  return day === today || day === tomorrowOf(today) ? dayLabel(day, today) : capital(weekDate(day));
}

export function signContent(e: GroupEvent, open: boolean, now: number): DoorSign {
  const riders = riderInitials(e.riders);
  const from = e.joined ? undefined : e.invitedBy;
  const sign = { id: e.id, open, when: open ? tr('Ouverte') : shortDay(e.startAt, now), time: timeText(e.startAt), name: e.workout.name, riders, ...(from !== undefined && { from }) };
  return { ...sign, label: signLabel(sign) };
}

const signLabel = (s: Omit<DoorSign, 'label'>): string =>
  s.open ? tr('Salle ouverte · Rejoindre : {name}', { name: s.name }) : `${s.from === undefined ? '' : tr('{from} t’invite · ', { from: s.from })}${s.when} · ${s.time} ${s.name}`;

/** La date et l'heure saisies, dans le fuseau du coureur ; `undefined` si l'une manque. */
export function parseStart(date: string, time: string): number | undefined {
  if (!date || !time) return undefined;
  const ms = new Date(`${date}T${time}`).getTime();
  return Number.isFinite(ms) ? ms : undefined;
}

export function startError(startAt: number | undefined, now: number): string | undefined {
  if (startAt === undefined) return tr('Choisis une date et une heure.');
  if (startAt < now + MIN_AHEAD_MS) return tr('Choisis une heure au moins {minutes} minutes à l’avance.', { minutes: MIN_AHEAD_MS / 60_000 });
  if (startAt > now + MAX_AHEAD_MS) return tr('Pas plus de 60 jours à l’avance.');
  return undefined;
}

/** Ce que le formulaire propose : dans une heure environ, au quart d'heure. */
export function defaultStart(now: number): { date: string; time: string } {
  const quarter = 15 * 60_000;
  const ms = Math.ceil((now + 3600_000) / quarter) * quarter;
  return { date: localDay(ms), time: timeText(ms) };
}

export function failureText(reason: EventsFailure): string {
  switch (reason) {
    case 'signed-out':
      return tr('Connecte-toi avec Strava pour les séances de groupe.');
    case 'name':
      return tr('Choisis d’abord le nom que les autres verront.');
    case 'too_many':
      return tr('Tu as déjà {MAX_UPCOMING} rendez-vous à venir.', { MAX_UPCOMING });
    case 'full':
      return tr('C’est complet : {MAX_REGISTERED} inscrits.', { MAX_REGISTERED });
    case 'cancelled':
      return tr('Ce rendez-vous est annulé.');
    case 'over':
      return tr('Ce rendez-vous est terminé.');
    case 'started':
      return tr('Il a déjà commencé.');
    case 'unknown_event':
      return tr('Ce rendez-vous n’existe plus.');
    case 'invalid_event':
      return tr('Ce rendez-vous n’a pas pu être programmé : vérifie l’heure et la séance.');
    case 'creator':
      return tr('C’est ton rendez-vous : annule-le plutôt.');
    case 'not_allowed':
      return tr('Tu ne peux pas inviter à ce rendez-vous.');
    case 'not_friend':
      return tr('Tu ne peux inviter que tes amis.');
    case 'invites_full':
      return tr('Tu as déjà envoyé {MAX_INVITED} invitations pour ce rendez-vous.', { MAX_INVITED });
    default:
      return tr('Impossible de joindre le serveur : réessaie dans un instant.');
  }
}

/** Une ligne de l'écran « Inviter » : un rendez-vous, et ce qu'on peut y faire pour la personne choisie. */
export interface InviteRow {
  id: string;
  /** « Demain · 18:30 ». */
  when: string;
  name: string;
  course: string;
  label: string;
  disabled: boolean;
  aria: string;
}

const INVITE_LABEL: Record<InviteState, string> = { ask: tr('Inviter'), asked: tr('✓ Invitation envoyée'), going: tr('✓ Y sera déjà'), full: tr('Complet') };

export function inviteRows(choices: readonly InviteChoice[], guest: string, today: string, courseName: (id: string) => string): InviteRow[] {
  return choices.map(({ event: e, state }) => {
    const when = `${dayLabel(localDay(e.startAt), today)} · ${timeText(e.startAt)}`;
    const label = INVITE_LABEL[state];
    const what = `${e.workout.name}, ${when}`;
    return { id: e.id, when, name: e.workout.name, course: courseName(e.courseId), label, disabled: state !== 'ask', aria: state === 'ask' ? tr('Inviter {guest} : {what}', { guest, what }) : tr('{label} : {what}', { label: label.replace('✓ ', ''), what }) };
  });
}

/** Le rendez-vous programmé depuis « Inviter » est pris, mais l'invitation a été refusée. */
export const inviteMissedText = (reason: EventsFailure): string => tr('Rendez-vous programmé, mais pas l’invitation : {reason}', { reason: failureText(reason) });

/**
 * Les écrans du panneau : les amis (par la porte), « Inviter », les rendez-vous, la programmation. Chacun a son titre ;
 * « Retour » remonte d'un cran.
 */
export function panelScreen(at: { friends: boolean; listing: boolean; planning: boolean; inviting?: string | undefined }): { screen: 'friends' | 'invite' | 'list' | 'form'; title: string; back: boolean } {
  if (at.planning) return { screen: 'form', title: tr('Programmer une séance'), back: true };
  if (at.inviting !== undefined) return { screen: 'invite', title: tr('Inviter {inviting}', { inviting: at.inviting }), back: true };
  if (!at.friends) return { screen: 'list', title: tr('À venir'), back: false };
  if (at.listing) return { screen: 'list', title: tr('Rendez-vous'), back: true };
  return { screen: 'friends', title: tr('Avec les amis'), back: false };
}

/** L'aide du formulaire : comment on roulera, d'après la « séance » choisie. `soon` : sa salle n'attend pas. */
export const planHint = (workoutValue: string, soon = false): string => {
  const room = soon ? tr('La salle ouvre tout de suite.') : tr('La salle ouvre 10 minutes avant.');
  return `${room} ${baladeFromValue(workoutValue) ? tr('Chacun roule avec ses watts ; ceux de derrière sont aidés.') : tr('Le groupe roule à ton allure (ta FTP et ton poids d’aujourd’hui).')}`;
};

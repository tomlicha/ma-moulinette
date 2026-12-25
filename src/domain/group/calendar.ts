import { roomWindow, type EventVisibility } from '../../shared/protocol/events';
import { localDay } from '../workout/plan-return';

/** Une séance prévue du coureur, telle que le calendrier la montre : sans heure, à son jour (« AAAA-MM-JJ »). */
export interface PlannedSession {
  id: string;
  day: string;
  name: string;
  sport: 'ride' | 'run';
  done: boolean;
}

/** Ce que le calendrier a besoin de savoir d'un rendez-vous. */
export interface Dated {
  startAt: number;
  durationS: number;
  joined: boolean;
  cancelled: boolean;
}

export interface CalendarDay<E> {
  day: string;
  sessions: PlannedSession[];
  events: E[];
}

const notOver = (e: Dated, now: number) => e.startAt + e.durationS * 1000 >= now;

/**
 * Le calendrier, jour par jour (jour local du coureur), à partir d'aujourd'hui : mes séances prévues en tête du jour, puis les
 * rendez-vous par heure. Les séances en retard restent dans l'écran Séances ; un rendez-vous commencé reste tant qu'il dure.
 */
export function calendarDays<E extends Dated>(events: readonly E[], sessions: readonly PlannedSession[], now: number): CalendarDay<E>[] {
  const today = localDay(now);
  const days = new Map<string, CalendarDay<E>>();
  const at = (day: string) => {
    let d = days.get(day);
    if (!d) days.set(day, (d = { day, sessions: [], events: [] }));
    return d;
  };
  for (const s of sessions) if (s.day >= today) at(s.day).sessions.push(s);
  for (const e of [...events].sort((a, b) => a.startAt - b.startAt)) if (notOver(e, now)) at(localDay(e.startAt)).events.push(e);
  return [...days.values()].sort((a, b) => a.day.localeCompare(b.day));
}

/** Un rendez-vous où je suis inscrit, aujourd'hui et pas fini : de quoi marquer la porte du garage. */
export function joinedToday(events: readonly Dated[], now: number): boolean {
  const today = localDay(now);
  return events.some((e) => e.joined && !e.cancelled && notOver(e, now) && localDay(e.startAt) <= today);
}

/** Les rendez-vous où je peux inviter : les miens, et les publics où je suis inscrit ; le plus proche d'abord. */
export function invitable<E extends Dated & { mine: boolean; visibility: EventVisibility }>(events: readonly E[], now: number): E[] {
  return events.filter((e) => !e.cancelled && notOver(e, now) && (e.mine || (e.joined && e.visibility === 'all'))).sort((a, b) => a.startAt - b.startAt);
}

/**
 * Le rendez-vous que l'enseigne de la porte annonce, parmi ceux où je suis inscrit ou invité, ou créés par un ami : la salle
 * ouverte d'un des miens (`open`), sinon le mien du jour, sinon une invitation qui attend ma réponse, sinon le plus proche à
 * venir. Celui d'un ami déjà parti sans moi ne passe que s'il n'y a rien d'autre ; un refusé (« Non merci ») n'y passe pas.
 */
export function signEvent<E extends Dated & { friend: boolean; invitedBy?: string | undefined; declined?: boolean | undefined }>(events: readonly E[], now: number): { event: E; open: boolean } | undefined {
  const mine = events.filter((e) => !e.cancelled && notOver(e, now) && (e.joined || (!e.declined && (e.friend || e.invitedBy !== undefined)))).sort((a, b) => a.startAt - b.startAt);
  const open = mine.find((e) => e.joined && roomWindow(e, now) === 'open');
  const today = localDay(now);
  const event =
    open ??
    mine.find((e) => e.joined && localDay(e.startAt) <= today) ??
    mine.find((e) => !e.joined && e.invitedBy !== undefined && e.startAt > now) ??
    mine.find((e) => e.joined || e.startAt > now) ??
    mine[0];
  return event && { event, open: !!open };
}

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

/**
 * Ce que porte le calendrier au mur du garage : le jour de mon prochain rendez-vous (inscrit, non annulé) ou de ma prochaine
 * séance à faire, et s'il y a quelque chose aujourd'hui.
 */
export function wallSummary(events: readonly Dated[], sessions: readonly PlannedSession[], now: number): { day: string | undefined; today: boolean } {
  const today = localDay(now);
  const day = [
    ...events.filter((e) => e.joined && !e.cancelled && notOver(e, now)).map((e) => localDay(e.startAt)),
    ...sessions.filter((s) => !s.done && s.day >= today).map((s) => s.day),
  ].sort()[0];
  return { day, today: day !== undefined && day <= today };
}

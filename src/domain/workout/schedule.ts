import type { SavedWorkout } from './library';

/**
 * L'agenda des séances planifiées (docs/design/seances.md, « Séances planifiées et archive ») : une séance venue d'une
 * plateforme avec sa date prévue est à faire autour de cette date, puis passe dans l'archive, faite ou manquée. Les jours
 * sont des jours civils « AAAA-MM-JJ », à l'heure du cycliste.
 */

/** Ce que le cycliste a fait d'une séance planifiée ; suit le compte avec la séance. */
export interface PlanProgress {
  /** Jour où elle a été menée au bout (ou archivée à la main). */
  doneOn?: string;
  /** Arrêtée avant la fin : le temps de séance atteint, en s. */
  stoppedAtS?: number;
  /** « Remettre à faire » : le délai avant de la compter manquée repart de ce jour. */
  restoredOn?: string;
}

/** Les séances planifiées montrées d'avance : aujourd'hui et les jours suivants, ce nombre de jours en tout. */
export const UPCOMING_DAYS = 7;
/** Une séance non faite reste « en retard » ce nombre de jours, puis passe dans l'archive comme manquée. */
export const LATE_DAYS = 7;

export function addDays(day: string, n: number): string {
  const [y, m, d] = day.split('-').map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

/** Le jour prévu d'une séance ; `undefined` pour une séance sans date (les nôtres, un fichier importé). */
export const plannedDay = (w: Pick<SavedWorkout, 'source'>): string | undefined => w.source?.scheduledAt?.slice(0, 10);

export type ScheduleState =
  | { kind: 'undated' }
  /** `later` : au-delà des jours montrés d'avance, elle apparaîtra quand sa date approchera. */
  | { kind: 'later' | 'upcoming' | 'today' | 'late' | 'missed'; day: string }
  | { kind: 'done'; day: string | undefined; doneOn: string };

export function scheduleOf(w: Pick<SavedWorkout, 'source' | 'progress'>, today: string): ScheduleState {
  const day = plannedDay(w);
  const doneOn = w.progress?.doneOn;
  if (doneOn) return { kind: 'done', day, doneOn };
  if (!day) return { kind: 'undated' };
  if (day === today) return { kind: 'today', day };
  if (day > today) return { kind: day < addDays(today, UPCOMING_DAYS) ? 'upcoming' : 'later', day };
  const restored = w.progress?.restoredOn;
  const since = restored && restored > day ? restored : day;
  return { kind: today < addDays(since, LATE_DAYS) ? 'late' : 'missed', day };
}

/** La pastille de date d'une séance : le jour qu'elle montre, et ce qu'en dit sa couleur. */
export interface DayMark {
  day: string;
  tone: 'today' | 'next' | 'late' | 'done' | 'missed';
}

/** La même pastille sur l'écran Séances et dans la liste de l'accueil ; rien pour une séance sans date. */
export function dayMark(w: Pick<SavedWorkout, 'source' | 'progress'>, today: string): DayMark | undefined {
  const s = scheduleOf(w, today);
  if (s.kind === 'undated') return undefined;
  if (s.kind === 'done') return { day: s.doneOn, tone: 'done' };
  return { day: s.day, tone: s.kind === 'upcoming' || s.kind === 'later' ? 'next' : s.kind };
}

export const isArchived = (w: Pick<SavedWorkout, 'source' | 'progress'>, today: string): boolean => {
  const { kind } = scheduleOf(w, today);
  return kind === 'done' || kind === 'missed';
};

export interface ArchivedWorkout {
  workout: SavedWorkout;
  kind: 'done' | 'missed';
  /** Le jour sous lequel elle est rangée : celui où elle a été faite, sinon celui où elle était prévue. */
  day: string;
  plannedOn: string | undefined;
}

export interface Agenda {
  late: SavedWorkout[];
  today: SavedWorkout[];
  upcoming: SavedWorkout[];
  /** Les séances sans date, dans l'ordre de la bibliothèque. */
  undated: SavedWorkout[];
  /** La plus récente en tête. */
  archive: ArchivedWorkout[];
}

/** Range les séances de la bibliothèque ; celles prévues trop loin ne sont dans aucune liste. */
export function agenda(list: readonly SavedWorkout[], today: string): Agenda {
  const out: Agenda = { late: [], today: [], upcoming: [], undated: [], archive: [] };
  for (const workout of list) {
    const s = scheduleOf(workout, today);
    if (s.kind === 'done') out.archive.push({ workout, kind: 'done', day: s.doneOn, plannedOn: s.day });
    else if (s.kind === 'missed') out.archive.push({ workout, kind: 'missed', day: s.day, plannedOn: s.day });
    else if (s.kind !== 'later') out[s.kind].push(workout);
  }
  const byDay = (a: SavedWorkout, b: SavedWorkout) => (plannedDay(a) ?? '').localeCompare(plannedDay(b) ?? '');
  out.late.sort(byDay);
  out.today.sort(byDay);
  out.upcoming.sort(byDay);
  out.archive.sort((a, b) => b.day.localeCompare(a.day));
  return out;
}

/** Les séances proposées d'emblée, dans l'ordre : en retard, du jour, à venir, puis les séances sans date. */
export const listed = (a: Agenda): SavedWorkout[] => [...a.late, ...a.today, ...a.upcoming, ...a.undated];

/** La séance à ouvrir quand rien n'est choisi : celle du jour d'abord. */
export const firstToOpen = (a: Agenda): SavedWorkout | undefined => a.today[0] ?? a.late[0] ?? a.upcoming[0] ?? a.undated[0];

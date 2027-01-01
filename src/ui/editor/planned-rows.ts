import { tr } from '../../shared/i18n/tr';
import type { SavedWorkout, WorkoutSource } from '../../domain/workout/library';
import { addDays, plannedDay, UPCOMING_DAYS, type Agenda, type ArchivedWorkout } from '../../domain/workout/schedule';
import { dateDay, monthTitle, shortDay } from '../../domain/workout/schedule-labels';
import { dayTileElement } from '../shared/day-tile';
import { el } from './dom';

/** Ce qu'une ligne de séance planifiée montre en plus : la pastille de date et, au besoin, une ligne d'état. */
export interface RowExtra {
  tile?: HTMLElement;
  sub?: HTMLElement;
}

export type ArchiveFilter = 'all' | 'done' | 'missed';

/** Dessine une ligne de la bibliothèque (library-view.ts) : `meta` complète la durée, `extra` porte la date. */
export type PlannedRow = (w: SavedWorkout, meta: 'planned' | 'archived', extra: RowExtra) => HTMLElement;

const heading = (title: string, aside = '', cls = '') => el('h3', { className: `lib-grp ${cls}`.trim() }, el('span', { textContent: title }), el('span', { textContent: aside }));

const group = (head: HTMLElement, rows: HTMLElement[]) => [head, el('ul', { className: 'lib-list' }, ...rows)];

function stoppedLine(w: SavedWorkout): HTMLElement | undefined {
  const s = w.progress?.stoppedAtS;
  return s ? el('small', { className: 'lib-state stopped', textContent: tr('Interrompue à {n} min', { n: Math.max(1, Math.round(s / 60)) }) }) : undefined;
}

/** Les séances planifiées à faire, groupées : en retard, du jour, à venir. */
export function plannedGroups(a: Agenda, today: string, row: PlannedRow): HTMLElement[] {
  const rows = (list: SavedWorkout[], tone: 'today' | 'next' | 'late') =>
    list.map((w) => {
      const sub = stoppedLine(w);
      return row(w, 'planned', { tile: dayTileElement({ day: plannedDay(w)!, tone }), ...(sub ? { sub } : {}) });
    });
  return [
    ...(a.late.length ? group(heading(tr('En retard'), String(a.late.length), 'late'), rows(a.late, 'late')) : []),
    ...(a.today.length ? group(heading(tr('Aujourd’hui · {today}', { today: shortDay(today) }), '', 'today'), rows(a.today, 'today')) : []),
    ...(a.upcoming.length ? group(heading(tr('{UPCOMING_DAYS} prochains jours', { UPCOMING_DAYS }), tr('jusqu’au {today}', { today: dateDay(addDays(today, UPCOMING_DAYS - 1)) })), rows(a.upcoming, 'next')) : []),
  ];
}

/** L'archive, filtrée, groupée par mois, la plus récente en tête. */
export function archiveGroups(list: ArchivedWorkout[], filter: ArchiveFilter, row: PlannedRow): HTMLElement[] {
  const months = new Map<string, ArchivedWorkout[]>();
  for (const x of list) {
    if (filter !== 'all' && x.kind !== filter) continue;
    const key = x.day.slice(0, 7);
    months.set(key, [...(months.get(key) ?? []), x]);
  }
  if (!months.size) return [el('p', { className: 'note', textContent: tr('Aucune séance archivée ici.') })];
  return [...months.values()].flatMap((items) =>
    group(heading(monthTitle(items[0]!.day), String(items.length)), items.map((x) => {
      const moved = x.kind === 'done' && x.plannedOn && x.plannedOn !== x.day ? tr(' · prévue {plannedOn}', { plannedOn: shortDay(x.plannedOn) }) : '';
      const sub = el('small', { className: `lib-state ${x.kind}`, textContent: x.kind === 'done' ? tr('✓ Faite{moved}', { moved }) : tr('Manquée') });
      return row(x.workout, 'archived', { tile: dayTileElement({ day: x.day, tone: x.kind }), sub });
    })));
}

const PROVIDERS: Record<WorkoutSource['provider'], string> = { intervals: 'intervals.icu', trainingpeaks: 'TrainingPeaks', 'final-surge': 'Final Surge', nolio: 'Nolio' };

/** « intervals.icu », pour la ligne d'une séance importée. */
export const providerOf = (w: Pick<SavedWorkout, 'source'>): string => (w.source ? PROVIDERS[w.source.provider] : '');

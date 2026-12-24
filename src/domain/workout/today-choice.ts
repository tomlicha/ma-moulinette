import type { SavedWorkout } from './library';
import type { Sport } from './model';
import { agenda } from './schedule';
import { shortDay } from './schedule-labels';

/**
 * La séance choisie quand le cycliste n'a rien dit (docs/superpowers/specs/2026-12-24-garage-tableau-porte-amis-design.md) :
 * celle prévue aujourd'hui, et ce que le tableau dit de l'agenda. Un choix fait à la main l'emporte jusqu'au lendemain.
 */

/** Un choix fait à la main et son jour ; `value` vide : la sortie libre. */
export interface KeptChoice {
  day: string;
  value: string;
}

const agendaOf = (list: readonly SavedWorkout[], sport: Sport, today: string) => agenda(list.filter((w) => (w.sport ?? 'ride') === sport), today);

export function defaultChoice(
  list: readonly SavedWorkout[],
  sport: Sport,
  today: string,
  kept: KeptChoice | undefined,
  resolves: (value: string) => boolean,
): string {
  if (kept && kept.day === today && (kept.value === '' || resolves(kept.value))) return kept.value;
  const planned = agendaOf(list, sport, today).today[0];
  return planned ? `lib:${planned.id}` : '';
}

/** La séance choisie est-elle celle du jour, et laquelle vient ensuite dans les jours montrés d'avance. */
export function planNotes(
  list: readonly SavedWorkout[],
  sport: Sport,
  today: string,
  choice: string,
): { today: boolean; next: { day: string; name: string } | undefined } {
  const a = agendaOf(list, sport, today);
  const next = a.upcoming.find((w) => `lib:${w.id}` !== choice);
  return {
    today: a.today.some((w) => `lib:${w.id}` === choice),
    next: next ? { day: next.source!.scheduledAt!.slice(0, 10), name: next.name } : undefined,
  };
}

/** « mar. 29 », quand le mois va de soi. Ici plutôt qu'avec les autres dates : ce module est chargé à part. */
export const weekDate = (day: string): string => shortDay(day).split(' ', 2).join(' ');

import { tr } from '../../shared/i18n/tr';
import type { SavedWorkout } from '../../domain/workout/library';
import { scheduleOf } from '../../domain/workout/schedule';
import { longDay, shortDay } from '../../domain/workout/schedule-labels';

/** Ce que la séance ouverte dit de sa date : en entier sous le titre, en court dans le sous-titre du téléphone. */
export interface PlanBadge {
  tone: 'today' | 'next' | 'late' | 'done' | 'missed';
  long: string;
  short: string;
}

export function planBadge(w: Pick<SavedWorkout, 'source' | 'progress'>, today: string): PlanBadge | undefined {
  const s = scheduleOf(w, today);
  switch (s.kind) {
    case 'undated':
      return undefined;
    case 'today':
      return { tone: 'today', long: tr('Prévue aujourd’hui, {day}', { day: longDay(s.day) }), short: tr('Prévue aujourd’hui') };
    case 'upcoming':
    case 'later':
      return { tone: 'next', long: tr('Prévue {day}', { day: longDay(s.day) }), short: tr('Prévue {day}', { day: shortDay(s.day) }) };
    case 'late':
      return { tone: 'late', long: tr('Prévue {day} · en retard', { day: longDay(s.day) }), short: tr('En retard · {day}', { day: shortDay(s.day) }) };
    case 'missed':
      return { tone: 'missed', long: tr('Manquée : prévue {day}', { day: longDay(s.day) }), short: tr('Manquée · {day}', { day: shortDay(s.day) }) };
    case 'done': {
      const when = !s.day ? '' : s.day === s.doneOn ? tr(' · prévue le même jour') : tr(' · prévue {day}', { day: longDay(s.day) });
      return { tone: 'done', long: tr('✓ Faite {doneOn}{when}', { doneOn: longDay(s.doneOn), when }), short: tr('Faite {doneOn}', { doneOn: shortDay(s.doneOn) }) };
    }
  }
}

export function renderPlanBadge(target: HTMLElement, badge: PlanBadge | undefined): void {
  target.hidden = !badge;
  target.className = badge ? `ed-plan ${badge.tone}` : 'ed-plan';
  target.textContent = badge?.long ?? '';
}

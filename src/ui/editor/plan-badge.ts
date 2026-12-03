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
      return { tone: 'today', long: `Prévue aujourd’hui, ${longDay(s.day)}`, short: 'Prévue aujourd’hui' };
    case 'upcoming':
    case 'later':
      return { tone: 'next', long: `Prévue ${longDay(s.day)}`, short: `Prévue ${shortDay(s.day)}` };
    case 'late':
      return { tone: 'late', long: `Prévue ${longDay(s.day)} · en retard`, short: `En retard · ${shortDay(s.day)}` };
    case 'missed':
      return { tone: 'missed', long: `Manquée : prévue ${longDay(s.day)}`, short: `Manquée · ${shortDay(s.day)}` };
    case 'done': {
      const when = !s.day ? '' : s.day === s.doneOn ? ' · prévue le même jour' : ` · prévue ${longDay(s.day)}`;
      return { tone: 'done', long: `✓ Faite ${longDay(s.doneOn)}${when}`, short: `Faite ${shortDay(s.doneOn)}` };
    }
  }
}

export function renderPlanBadge(target: HTMLElement, badge: PlanBadge | undefined): void {
  target.hidden = !badge;
  target.className = badge ? `ed-plan ${badge.tone}` : 'ed-plan';
  target.textContent = badge?.long ?? '';
}

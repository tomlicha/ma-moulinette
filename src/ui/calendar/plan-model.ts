import { tr } from '../../shared/i18n/tr';
import type { InviteState } from '../../app/invite-flow';
import type { PlanDraft } from '../../app/wall-plan';
import { SOON_VALUES } from '../../domain/group/plan-days';
import type { EventsFailure } from '../../infra/net/events';
import { failureText, parseStart, shortDay, timeText } from './calendar-model';

/** Les mots de « Proposer » et d'« Inviter » au mur. Sans DOM. */

const noon = (day: string) => parseStart(day, '12:00')!;

const soonLabel = (value: string): string | undefined => (SOON_VALUES.includes(value) ? tr('Dans {n} min', { n: value.slice(3) }) : undefined);

/** « Quand » : les raccourcis d'abord, puis les jours. */
export function dayOptions(days: readonly string[], now: number): { value: string; label: string }[] {
  return [...SOON_VALUES, ...days].map((value) => ({ value, label: soonLabel(value) ?? shortDay(noon(value), now) }));
}

/** Ce que l'affiche en cours de dessin écrit sous la montagne. */
export function previewTexts(draft: Pick<PlanDraft, 'date' | 'time'>, name: string, now: number): { title: string; when: string; badge: string; cancelled: false } {
  const startAt = soonLabel(draft.date) === undefined ? parseStart(draft.date, draft.time) : undefined;
  const when = soonLabel(draft.date) ?? (startAt === undefined ? shortDay(noon(draft.date), now) : `${shortDay(startAt, now)} · ${timeText(startAt)}`);
  return { title: name, when, badge: tr('Ta sortie'), cancelled: false };
}

export const INVITE_WORD: Record<InviteState | 'sending', string> = { ask: tr('Inviter'), asked: tr('Invitation envoyée'), going: tr('Y sera déjà'), full: tr('Complet'), sending: tr('Envoi…') };

export interface FriendRow {
  id: string;
  name: string;
  label: string;
  /** Le nom accessible du bouton. */
  aria: string;
  disabled: boolean;
}

export function friendRows(rows: readonly { id: string; name: string; state: InviteState | 'sending' }[]): FriendRow[] {
  return rows.map(({ id, name, state }) => {
    const label = INVITE_WORD[state];
    return { id, name, label, aria: state === 'ask' ? tr('Inviter {name}', { name }) : tr('{label} : {value}', { label: name, value: label }), disabled: state !== 'ask' };
  });
}

/** Ce que la rangée dit à la place des amis, ou le refus d'une invitation. */
export function inviteNote(status: 'loading' | 'ok' | 'unavailable', count: number, failure?: EventsFailure): string | undefined {
  if (failure) return failureText(failure);
  if (status === 'loading') return tr('On cherche tes amis…');
  if (status === 'unavailable') return tr('Liste d’amis injoignable : réessaie dans un instant.');
  return count ? undefined : tr('Aucun ami pour l’instant : ajoute-les depuis « Rouler avec d’autres ».');
}

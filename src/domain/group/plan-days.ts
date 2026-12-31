import { MAX_AHEAD_MS, MIN_AHEAD_MS, OPEN_BEFORE_MS } from '../../shared/protocol/events';
import { localDay } from '../workout/plan-return';

/** Les jours qu'on peut proposer (« AAAA-MM-JJ ») : du premier où un départ reste possible au dernier permis. */
export function planDays(now: number): string[] {
  const last = localDay(now + MAX_AHEAD_MS);
  // À midi : le changement d'heure ne fait ni sauter ni doubler un jour.
  const day = new Date(now + MIN_AHEAD_MS);
  day.setHours(12, 0, 0, 0);
  const days: string[] = [];
  for (let at = localDay(day.getTime()); at <= last; at = localDay(day.getTime())) {
    days.push(at);
    day.setDate(day.getDate() + 1);
  }
  return days;
}

/** « Dans 5 min », « Dans 10 min » : à la place d'un jour, dans le brouillon de « Proposer ». */
export const SOON_VALUES = ['in:5', 'in:10'];

/**
 * Le départ d'un de ces raccourcis, à la minute ronde ; `undefined` si `value` est un jour. À la minute qui suit, sauf si
 * la salle n'ouvrait alors pas tout de suite : à celle d'avant.
 */
export function soonStart(value: string, now: number): number | undefined {
  if (!SOON_VALUES.includes(value)) return undefined;
  const at = Math.ceil((now + Number(value.slice(3)) * 60_000) / 60_000) * 60_000;
  return at > now + OPEN_BEFORE_MS ? at - 60_000 : at;
}

import { MAX_AHEAD_MS, MIN_AHEAD_MS } from '../../shared/protocol/events';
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

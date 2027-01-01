import { locale, tr } from '../../shared/i18n/tr';
import type { LastRideMeta } from '../../domain/progress/last-ride';

const p2 = (n: number) => String(n).padStart(2, '0');

/** « mar. 22 déc., 18:05 · 1 h 02 » : de quoi reconnaître la sortie, à l'heure de l'appareil. */
export function lastRideLabel({ startMs, timerS }: LastRideMeta): string {
  const d = new Date(startMs);
  const min = Math.round(timerS / 60);
  const duration = min < 60 ? `${min} min` : tr('{h} h {min}', { h: Math.floor(min / 60), min: p2(min % 60) });
  const part = (options: Intl.DateTimeFormatOptions) => d.toLocaleDateString(locale(), options);
  return `${part({ weekday: 'short' })} ${d.getDate()} ${part({ month: 'short' })}, ${p2(d.getHours())}:${p2(d.getMinutes())} · ${duration}`;
}

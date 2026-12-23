import type { LastRideMeta } from '../../domain/progress/last-ride';

const DAYS = ['dim.', 'lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.'];
const MONTHS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
const p2 = (n: number) => String(n).padStart(2, '0');

/** « mar. 22 déc., 18:05 · 1 h 02 » : de quoi reconnaître la sortie, à l'heure de l'appareil. */
export function lastRideLabel({ startMs, timerS }: LastRideMeta): string {
  const d = new Date(startMs);
  const min = Math.round(timerS / 60);
  const duration = min < 60 ? `${min} min` : `${Math.floor(min / 60)} h ${p2(min % 60)}`;
  return `${DAYS[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]}, ${p2(d.getHours())}:${p2(d.getMinutes())} · ${duration}`;
}

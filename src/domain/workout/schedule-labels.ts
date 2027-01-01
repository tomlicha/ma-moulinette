import { language, locale, tr } from '../../shared/i18n/tr';

/** Les jours des séances planifiées. En français, les noms sont écrits ici : le même texte sur tous les appareils ; ailleurs, ceux d'`Intl`. */
const WEEKDAYS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
const MONTHS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
const SHORT_MONTHS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];

function parts(day: string) {
  const [y, m, d] = day.split('-').map(Number) as [number, number, number];
  const at = new Date(Date.UTC(y, m - 1, d));
  const fr = language() === 'fr';
  const name = (options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(locale(), { ...options, timeZone: 'UTC' }).format(at);
  return {
    year: y,
    date: d,
    weekday: fr ? WEEKDAYS[at.getUTCDay()]! : name({ weekday: 'long' }),
    shortWeekday: fr ? WEEKDAYS[at.getUTCDay()]!.slice(0, 3) : name({ weekday: 'short' }),
    month: fr ? MONTHS[m - 1]! : name({ month: 'long' }),
    shortMonth: fr ? SHORT_MONTHS[m - 1]! : name({ month: 'short' }),
  };
}

const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
/** Le quantième : « 1er » en français. */
const dayOfMonth = (d: number) => (d === 1 && language() === 'fr' ? '1er' : String(d));

/** La pastille de date : « JEU » et « 3 ». */
export function dayTile(day: string): { weekday: string; date: string } {
  const p = parts(day);
  return { weekday: p.shortWeekday.slice(0, 3).toUpperCase(), date: String(p.date) };
}

/** « jeudi 3 décembre » */
export function longDay(day: string): string {
  const p = parts(day);
  return tr('{weekday} {day} {month}', { weekday: p.weekday, day: dayOfMonth(p.date), month: p.month });
}

/** « jeu. 3 déc. » */
export function shortDay(day: string): string {
  const p = parts(day);
  return tr('{weekday}. {day} {month}', { weekday: p.shortWeekday, day: dayOfMonth(p.date), month: p.shortMonth });
}

/** « 9 déc. » */
export function dateDay(day: string): string {
  const p = parts(day);
  return tr('{day} {month}', { day: dayOfMonth(p.date), month: p.shortMonth });
}

/** « Décembre 2026 » */
export function monthTitle(day: string): string {
  const p = parts(day);
  return `${capital(p.month)} ${p.year}`;
}

export { capital };

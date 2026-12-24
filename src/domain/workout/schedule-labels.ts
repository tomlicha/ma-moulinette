/** Les jours des séances planifiées, dits en français. Les noms sont écrits ici : le même texte sur tous les appareils. */
const WEEKDAYS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
const MONTHS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
const SHORT_MONTHS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];

function parts(day: string) {
  const [y, m, d] = day.split('-').map(Number) as [number, number, number];
  return { year: y, month: m - 1, date: d, weekday: WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]! };
}

const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const ordinal = (d: number) => (d === 1 ? '1er' : String(d));

/** La pastille de date : « JEU » et « 3 ». */
export function dayTile(day: string): { weekday: string; date: string } {
  const p = parts(day);
  return { weekday: p.weekday.slice(0, 3).toUpperCase(), date: String(p.date) };
}

/** « jeudi 3 décembre » */
export function longDay(day: string): string {
  const p = parts(day);
  return `${p.weekday} ${ordinal(p.date)} ${MONTHS[p.month]}`;
}

/** « jeu. 3 déc. » */
export function shortDay(day: string): string {
  const p = parts(day);
  return `${p.weekday.slice(0, 3)}. ${ordinal(p.date)} ${SHORT_MONTHS[p.month]}`;
}

/** « 9 déc. » */
export function dateDay(day: string): string {
  const p = parts(day);
  return `${ordinal(p.date)} ${SHORT_MONTHS[p.month]}`;
}

/** « Décembre 2026 » */
export function monthTitle(day: string): string {
  const p = parts(day);
  return `${capital(MONTHS[p.month]!)} ${p.year}`;
}

export { capital };

/** « mar. 29 », quand le mois va de soi. */
export function weekDate(day: string): string {
  const p = parts(day);
  return `${p.weekday.slice(0, 3)}. ${ordinal(p.date)}`;
}

/** Rappel posé dans l'agenda avant le départ, en minutes. */
const REMIND_MIN = 15;

export interface IcsEvent {
  id: string;
  title: string;
  location: string;
  startAt: number;
  durationS: number;
  /** L'instant de la fabrication du fichier. */
  now: number;
}

const stamp = (ms: number) => new Date(ms).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
const text = (s: string) => s.replace(/[\\;,]/g, (c) => `\\${c}`).replace(/\r?\n/g, '\\n');

/** Un rendez-vous au format d'agenda (`.ics`) : le seul rappel hors de l'application. */
export function icsOf(e: IcsEvent): string {
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Ma Moulinette//FR',
    'BEGIN:VEVENT',
    `UID:${e.id}@ma-moulinette`,
    `DTSTAMP:${stamp(e.now)}`,
    `DTSTART:${stamp(e.startAt)}`,
    `DTEND:${stamp(e.startAt + e.durationS * 1000)}`,
    `SUMMARY:${text(e.title)}`,
    `LOCATION:${text(e.location)}`,
    'BEGIN:VALARM',
    'ACTION:DISPLAY',
    `DESCRIPTION:${text(e.title)}`,
    `TRIGGER:-PT${REMIND_MIN}M`,
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
    '',
  ].join('\r\n');
}

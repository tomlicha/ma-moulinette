import type { DayMark } from '../../domain/workout/schedule';
import { dayTile, shortDay } from '../../domain/workout/schedule-labels';
import './day-tile.css';

/** Le carré de date d'une séance planifiée (« JEU » sur « 3 »), sur l'écran Séances et dans la liste de l'accueil. */
export function dayTileElement({ day, tone }: DayMark): HTMLElement {
  const t = dayTile(day);
  const weekday = document.createElement('span');
  weekday.textContent = t.weekday;
  const date = document.createElement('b');
  date.textContent = t.date;
  const box = document.createElement('span');
  box.className = `lib-day ${tone}`;
  box.setAttribute('aria-label', shortDay(day));
  box.append(weekday, date);
  return box;
}

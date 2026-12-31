import { localDay } from '../../domain/workout/plan-return';
import type { GroupEvent } from '../../infra/net/events-protocol';
import { durationText } from '../online/online-model';
import { timeText } from './calendar-model';

/** Les mots de l'image à partager d'une de mes sorties. Sans DOM. */

export interface SharePoster {
  title: string;
  when: string;
  details: { info: string; by: string };
  fileName: string;
}

export function sharePoster(e: GroupEvent, courseName: string): SharePoster {
  // La date entière, jamais « Demain » : l'image se lit plus tard, chez quelqu'un d'autre.
  const date = new Date(e.startAt).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' }).replace(/ 1 /, ' 1er ');
  return {
    title: e.workout.name,
    when: `${date.charAt(0).toUpperCase()}${date.slice(1)} · ${timeText(e.startAt)}`,
    details: { info: `${courseName} · ${durationText(e.durationS)}`, by: `Organisée par ${e.name}` },
    fileName: `ma-moulinette-${localDay(e.startAt)}.png`,
  };
}

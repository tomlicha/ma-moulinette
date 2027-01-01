/**
 * L'allure : ce que les autres voient de moi en plus de mon nom et de mon personnage. Mon sport du moment, la tenue de
 * ce sport (des identifiants de pièces, sans le catalogue : il est chargé à part) et mon activité.
 */
import { tr } from '../../../shared/i18n/tr';
import type { Wardrobe } from './saved';

export type LookSport = 'bike' | 'run';
export const ACTIVITIES = ['idle', 'free', 'workout', 'group', 'run'] as const;
export type Activity = (typeof ACTIVITIES)[number];

/** L'activité telle qu'on la lit chez les autres. */
export const ACTIVITY_LABEL: Record<Activity, string> = { idle: tr('À l’arrêt'), free: tr('Sortie libre'), workout: tr('En séance'), group: tr('En groupe'), run: tr('Course') };

export interface Look {
  sport: LookSport;
  outfit: Wardrobe['outfit'];
  activity: Activity;
}

export const DEFAULT_LOOK: Look = { sport: 'bike', outfit: {}, activity: 'idle' };

/** Bornes : la salle garde l'allure dans la pièce jointe de la connexion (2 Ko). */
export const MAX_LOOK_SLOTS = 32;
const SLOT = /^[a-z0-9-]{1,16}$/;
const PIECE = /^[a-z0-9-]{1,48}$/;

/** Une allure bien formée, ou `undefined`. Une pièce inconnue est gardée : elle n'est simplement pas dessinée. */
export function checkLook(raw: unknown): Look | undefined {
  if (typeof raw !== 'object' || raw === null) return undefined;
  const { sport, outfit, activity } = raw as Record<string, unknown>;
  if ((sport !== 'bike' && sport !== 'run') || !ACTIVITIES.includes(activity as Activity)) return undefined;
  if (typeof outfit !== 'object' || outfit === null || Array.isArray(outfit)) return undefined;
  const worn = Object.entries(outfit);
  if (worn.length > MAX_LOOK_SLOTS || !worn.every(([slot, id]) => SLOT.test(slot) && typeof id === 'string' && PIECE.test(id))) return undefined;
  // `record` (pieces.ts, `RECORD_SLOT`) : le maillot d'un record, que la salle seule donne ; une page ne le réclame pas.
  return { sport, outfit: Object.fromEntries(worn.filter(([slot]) => slot !== 'record')) as Look['outfit'], activity: activity as Activity };
}

/** Mon allure : la tenue du vélo à vélo, celle de la course à pied. */
export function myLook(wardrobe: Wardrobe, sport: LookSport, activity: Activity): Look {
  const outfit = (sport === 'run' ? wardrobe.runOutfit : wardrobe.outfit) ?? {};
  return { sport, outfit: Object.fromEntries(Object.entries(outfit).filter(([, id]) => id !== undefined)), activity };
}

/** Garé : hors activité et immobile. On le dessine au bord de la route, il n'abrite et ne gêne personne. */
export const isParked = (r: { activity: Activity; riding: boolean }): boolean => r.activity === 'idle' && !r.riding;

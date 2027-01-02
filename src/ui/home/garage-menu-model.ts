import { tr } from '../../shared/i18n/tr';
import type { GarageSpot } from './garage-spots';

/** Les entrées du menu du garage, de gauche à droite. */
export type MenuEntry = 'friends' | 'challenges' | 'records' | 'outfit' | 'me' | 'settings';

/** L'objet de la scène qui mène au même endroit ; « Amis » (la liste) et « Réglages » n'en ont pas. */
export const MENU_SPOTS: Record<Exclude<MenuEntry, 'friends' | 'settings'>, GarageSpot> = { challenges: 'showcase', records: 'records', outfit: 'wardrobe', me: 'rider' };

const NAMES: Record<MenuEntry, string> = { friends: tr('Amis'), challenges: tr('Défis'), records: tr('Records'), outfit: tr('Tenue'), me: tr('Moi'), settings: tr('Réglages') };

/** Ce qu'une entrée porte sur son icône : un nombre, ou un point ; `says` le dit aux lecteurs d'écran. */
export interface MenuSign {
  badge?: string;
  dot?: true;
  /** La couleur du signe : relié à la salle (vert) ou non (gris). */
  tone?: 'online' | 'offline';
  says?: string;
}

export interface MenuFacts {
  /** Les autres coureurs connectés ; `undefined` : je suis hors ligne. */
  online: number | undefined;
  /** Une pièce de tenue attend un choix. */
  piece: boolean;
  /** Mon niveau ; inconnu tant que le carnet n'est pas lu. */
  level: number | undefined;
  /** Des nouveautés non lues. */
  news: boolean;
}

const dot = (on: boolean, says: string): MenuSign => (on ? { dot: true, says } : {});

/** « Amis » : hors ligne, un point ; en ligne, le nombre des autres, zéro compris. */
function presence(n: number | undefined): MenuSign {
  if (n === undefined) return { dot: true, tone: 'offline', says: tr('hors ligne') };
  const who = n === 0 ? tr('personne d’autre') : n === 1 ? tr('1 connecté') : tr('{n} connectés', { n });
  return { badge: String(n), tone: 'online', says: `${tr('en ligne')}, ${who}` };
}

export function menuSigns(f: MenuFacts): Record<MenuEntry, MenuSign> {
  return {
    friends: presence(f.online),
    challenges: {},
    records: {},
    outfit: dot(f.piece, tr('une pièce à choisir')),
    me: f.level === undefined ? {} : { badge: String(f.level) },
    settings: dot(f.news, tr('des nouveautés')),
  };
}

export function menuLabel(entry: MenuEntry, sign: MenuSign): string {
  const says = entry === 'me' && sign.badge ? tr('niveau {badge}', { badge: sign.badge }) : sign.says;
  return says ? tr('{label} : {value}', { label: NAMES[entry], value: says }) : NAMES[entry];
}

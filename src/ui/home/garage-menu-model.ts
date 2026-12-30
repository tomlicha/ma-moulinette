import type { GarageSpot } from './garage-spots';

/** Les entrées du menu du garage, de gauche à droite. */
export type MenuEntry = 'friends' | 'challenges' | 'records' | 'outfit' | 'me' | 'settings';

/** L'objet de la scène qui mène au même endroit ; « Records » et « Réglages » n'en ont pas. */
export const MENU_SPOTS: Record<Exclude<MenuEntry, 'records' | 'settings'>, GarageSpot> = { friends: 'door', challenges: 'showcase', outfit: 'wardrobe', me: 'rider' };

const NAMES: Record<MenuEntry, string> = { friends: 'Amis', challenges: 'Défis', records: 'Records', outfit: 'Tenue', me: 'Moi', settings: 'Réglages' };

/** Ce qu'une entrée porte sur son icône : un nombre, ou un point ; `says` le dit aux lecteurs d'écran. */
export interface MenuSign {
  badge?: string;
  dot?: true;
  says?: string;
}

export interface MenuFacts {
  /** Mes amis en sortie en ce moment. */
  riding: number;
  /** Un rendez-vous aujourd'hui. */
  rendezvous: boolean;
  /** Une pièce de tenue attend un choix. */
  piece: boolean;
  /** Mon niveau ; inconnu tant que le carnet n'est pas lu. */
  level: number | undefined;
  /** Des nouveautés non lues. */
  news: boolean;
}

const dot = (on: boolean, says: string): MenuSign => (on ? { dot: true, says } : {});

export function menuSigns(f: MenuFacts): Record<MenuEntry, MenuSign> {
  const soon = 'un rendez-vous aujourd’hui';
  return {
    friends: f.riding ? { badge: String(f.riding), says: `${f.riding} en sortie${f.rendezvous ? `, ${soon}` : ''}` } : dot(f.rendezvous, soon),
    challenges: {},
    records: {},
    outfit: dot(f.piece, 'une pièce à choisir'),
    me: f.level === undefined ? {} : { badge: String(f.level) },
    settings: dot(f.news, 'des nouveautés'),
  };
}

export function menuLabel(entry: MenuEntry, sign: MenuSign): string {
  const says = entry === 'me' && sign.badge ? `niveau ${sign.badge}` : sign.says;
  return says ? `${NAMES[entry]} : ${says}` : NAMES[entry];
}

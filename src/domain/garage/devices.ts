/**
 * Ce que le garage montre des appareils (docs/design/accueil-garage.md). Le vélo et les chaussures sont toujours là :
 * leur pastille dit si le home trainer, ou le tapis, est réellement connecté. Sans écran ni Bluetooth : se teste seul.
 */

import type { GarageItem } from './layout';

type DeviceState = 'disconnected' | 'connecting' | 'connected' | 'error';

/**
 * Ce qui est « installé » : le home trainer et le tapis seulement connectés ; la ceinture et le capteur de foulée,
 * que le personnage porte, dès qu'on les connaît.
 */
export function installedItems(states: Record<GarageItem, DeviceState>, known: (item: GarageItem) => boolean): Record<GarageItem, boolean> {
  const live = (item: GarageItem) => states[item] === 'connected';
  return { trainer: live('trainer'), hr: live('hr') || known('hr'), treadmill: live('treadmill'), footpod: live('footpod') || known('footpod') };
}

/** Le bouton du vélo ou des chaussures, qui ouvre leur matériel : son libellé, son étiquette, et si elle reste montrée. */
export function sportObject(object: 'bike' | 'shoes', connected: boolean): { label: string; tag: string; pinned: boolean } {
  const name = object === 'bike' ? 'Le vélo' : 'Les chaussures';
  if (!connected) return { label: `${name} : à brancher`, tag: 'À brancher', pinned: true };
  return { label: `${name} : ton matériel`, tag: object === 'bike' ? 'Vélo' : 'Course', pinned: false };
}

/** Le matériel d'un sport, dans l'ordre du panneau : la ceinture cardio sert aux deux. */
export function gearOf(sport: 'bike' | 'run'): GarageItem[] {
  return sport === 'bike' ? ['trainer', 'hr'] : ['treadmill', 'footpod', 'hr'];
}

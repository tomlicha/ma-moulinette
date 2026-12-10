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

/** Le bouton du vélo ou des chaussures : son libellé, son étiquette, et si elle reste montrée. */
export function sportObject(object: 'bike' | 'shoes', connected: boolean, run: boolean): { label: string; tag: string; pinned: boolean } {
  const name = object === 'bike' ? 'Le vélo' : 'Les chaussures';
  if (!connected) return { label: `${name} : à brancher`, tag: 'À brancher', pinned: true };
  if (object === 'bike') return { label: `${name} : ${run ? 'rouler à vélo' : 'choisi pour la sortie'}`, tag: 'Vélo', pinned: false };
  return { label: `${name} : ${run ? 'choisies pour courir' : 'courir'}`, tag: 'Course', pinned: false };
}

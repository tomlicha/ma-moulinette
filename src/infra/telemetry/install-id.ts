import { newId } from '../../shared/util/uuid';

export const INSTALL_ID_KEY = 'mm.install';

/**
 * L'identifiant d'installation : tiré au hasard à la première demande et gardé dans le navigateur. Ni compte, ni nom, ni
 * adresse Bluetooth. Partagé par la fiche du trainer et les mesures de fluidité, pour les rapprocher.
 */
export function installId(storage: Pick<Storage, 'getItem' | 'setItem'> | undefined, make: () => string = newId): string {
  let id: string | null = null;
  try {
    id = storage?.getItem(INSTALL_ID_KEY) ?? null;
  } catch {
    // stockage refusé : un identifiant pour cet envoi seulement
  }
  if (id) return id;
  id = make();
  try {
    storage?.setItem(INSTALL_ID_KEY, id);
  } catch {
    // ignoré
  }
  return id;
}

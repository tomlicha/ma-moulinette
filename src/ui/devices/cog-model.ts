import type { ShiftControllersState } from '../../app/shift-controllers';

/** Où en est la manette Zwift Click, dit pour l'affiche du trainer et pour la fenêtre du Cog. */
export interface ClickSummary {
  /** `live` : elle répond ; `wait` : on la cherche ; `idle` : il n'y a rien en cours. */
  tone: 'live' | 'wait' | 'idle';
  /** La seconde ligne de l'affiche du trainer. */
  short: string;
  /** La phrase de la fenêtre. */
  detail: string;
  /** La pastille de la fenêtre. */
  pill: string;
  connectLabel: string;
}

export function clickSummary(s: ShiftControllersState, bluetooth: boolean): ClickSummary {
  const connectLabel = s.connected ? 'Ajouter la 2ᵉ manette' : s.known ? 'Reconnecter la manette' : 'Connecter un Zwift Click';
  const make = (tone: ClickSummary['tone'], short: string, pill: string, detail: string) => ({ tone, short, pill, detail, connectLabel });
  if (!bluetooth) return make('idle', 'Vitesses par les boutons de la vue', 'Sans Bluetooth', 'Ce navigateur n’a pas le Bluetooth.');
  if (s.connected) {
    const battery = s.battery === undefined ? '' : ` · pile ${s.battery} %`;
    const who = s.connected > 1 ? '2 manettes connectées' : 'Click connecté';
    return make('live', `${who}${battery}`, s.battery === undefined ? 'Connectée' : `Pile ${s.battery} %`, 'Appuie sur + ou − pour l’essayer : le bouton s’allume.');
  }
  if (s.connecting) return make('wait', 'Recherche du Click…', 'Connexion…', 'Appuie sur un bouton de la manette pour la réveiller.');
  if (s.waiting) return make('wait', 'Click à réveiller', 'En attente', 'Appuie sur un bouton de la manette : elle se reconnecte seule.');
  if (s.error) return make('idle', 'Click non connecté', 'Échec', `Manette non connectée : ${s.error}.`);
  if (s.known) return make('idle', 'Click à reconnecter', 'Non connectée', 'Réveille la manette, puis touche « Reconnecter la manette ».');
  return make('idle', 'Ajoute ta manette Click', 'Non connectée', 'Réveille la manette en appuyant sur un bouton, et ferme l’app Zwift.');
}

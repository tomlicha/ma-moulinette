import { tr } from '../../shared/i18n/tr';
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
  const connectLabel = s.connected ? tr('Ajouter la 2ᵉ manette') : s.known ? tr('Reconnecter la manette') : tr('Connecter un Zwift Click');
  const make = (tone: ClickSummary['tone'], short: string, pill: string, detail: string) => ({ tone, short, pill, detail, connectLabel });
  if (!bluetooth) return make('idle', tr('Vitesses par les boutons de la vue'), tr('Sans Bluetooth'), tr('Ce navigateur n’a pas le Bluetooth.'));
  if (s.connected) {
    const battery = s.battery === undefined ? '' : tr(' · pile {battery} %', { battery: s.battery });
    const who = s.connected > 1 ? tr('2 manettes connectées') : tr('Click connecté');
    return make('live', `${who}${battery}`, s.battery === undefined ? tr('Connectée') : tr('Pile {battery} %', { battery: s.battery }), tr('Appuie sur + ou − pour l’essayer : le bouton s’allume.'));
  }
  if (s.connecting) return make('wait', tr('Recherche du Click…'), tr('Connexion…'), tr('Appuie sur un bouton de la manette pour la réveiller.'));
  if (s.waiting) return make('wait', tr('Click à réveiller'), tr('En attente'), tr('Appuie sur un bouton de la manette : elle se reconnecte seule.'));
  if (s.error) return make('idle', tr('Click non connecté'), tr('Échec'), tr('Manette non connectée : {error}.', { error: s.error }));
  if (s.known) return make('idle', tr('Click à reconnecter'), tr('Non connectée'), tr('Réveille la manette, puis touche « Reconnecter la manette ».'));
  return make('idle', tr('Ajoute ta manette Click'), tr('Non connectée'), tr('Réveille la manette en appuyant sur un bouton, et ferme l’app Zwift.'));
}

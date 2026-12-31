import { tr } from '../../shared/i18n/tr';
import type { Zeroing } from '../../app/power-meter-link';
import type { ConnectionState } from '../../infra/sensors/types';

/** Ce que la ligne du trainer et la fenêtre disent du capteur de puissance : sa mesure, sinon où il en est. */
export function powerSummary({ state, waiting, watts }: { state: ConnectionState; waiting: boolean; watts?: number }): string {
  if (waiting) return tr('En attente');
  if (state === 'connected') return watts === undefined ? tr('Connecté') : `${Math.round(watts)} W`;
  if (state === 'connecting') return tr('Connexion…');
  return state === 'error' ? tr('Erreur de connexion') : tr('Non connecté');
}

/**
 * La ligne de l'affiche du trainer : le capteur ajouté, sinon une invite à l'ajouter. Rien sans trainer ni capteur, car
 * l'équilibre se calcule avec les deux.
 */
export function powerRow({ trainer, added, summary }: { trainer: boolean; added: boolean; summary: string }): { title: string; detail: string } | undefined {
  if (added) return { title: tr('Capteur de puissance'), detail: summary };
  return trainer ? { title: tr('Ajouter un capteur de puissance'), detail: tr('Pour l’équilibre gauche / droite') } : undefined;
}

export const ZERO_HOW = tr('Pieds hors des pédales, manivelle du capteur en bas, puis « Étalonner ».');

/** La ligne sous les boutons : où en est le zéro, sinon ce qui manque pour avoir l'équilibre. */
export function powerNote(m: { state: ConnectionState; needsSide: boolean; noBalance: boolean; canZero: boolean; zeroing: Zeroing }): string {
  if (m.state !== 'connected') return tr('Tourne les pédales pour réveiller le capteur.');
  if (m.zeroing.step === 'running') return tr('Étalonnage en cours : ne touche pas au vélo.');
  if (m.zeroing.step === 'done') return m.zeroing.offset === undefined ? tr('Capteur étalonné.') : tr('Capteur étalonné (décalage {offset}).', { offset: m.zeroing.offset });
  if (m.zeroing.step === 'failed') return tr('Étalonnage refusé : {message}.', { message: m.zeroing.message ?? '' });
  if (m.needsSide) return tr('Ton capteur n’envoie pas l’équilibre : dis ce qu’il mesure.');
  if (m.noBalance) return tr('Ce capteur ne dit pas la part de chaque jambe : pas d’équilibre à afficher.');
  return m.canZero ? ZERO_HOW : '';
}

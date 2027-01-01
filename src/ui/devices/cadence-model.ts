import { tr } from '../../shared/i18n/tr';
import type { ConnectionState } from '../../infra/sensors/types';

/** Ce que la ligne du trainer et la fenêtre disent du capteur de cadence : sa mesure, sinon où il en est. */
export function cadenceSummary({ state, waiting, rpm }: { state: ConnectionState; waiting: boolean; rpm?: number }): string {
  if (waiting) return tr('En attente');
  if (state === 'connected') return rpm === undefined ? tr('Connecté') : tr('{rpm} tr/min', { rpm: Math.round(rpm) });
  if (state === 'connecting') return tr('Connexion…');
  return state === 'error' ? tr('Erreur de connexion') : tr('Non connecté');
}

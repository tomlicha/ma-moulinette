import type { ConnectionState } from '../../infra/sensors/types';

/** Ce que la ligne du trainer et la fenêtre disent du capteur de cadence : sa mesure, sinon où il en est. */
export function cadenceSummary({ state, waiting, rpm }: { state: ConnectionState; waiting: boolean; rpm?: number }): string {
  if (waiting) return 'En attente';
  if (state === 'connected') return rpm === undefined ? 'Connecté' : `${Math.round(rpm)} tr/min`;
  if (state === 'connecting') return 'Connexion…';
  return state === 'error' ? 'Erreur de connexion' : 'Non connecté';
}

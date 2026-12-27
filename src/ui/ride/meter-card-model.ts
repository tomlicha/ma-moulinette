import type { Zeroing } from '../../app/power-meter-link';
import { ZERO_HOW } from '../devices/power-meter-model';

export interface MeterCard {
  title: string;
  text: string;
  /** La question du côté : ses trois réponses. */
  sides?: true;
  /** Le bouton du zéro. */
  go?: string;
  later?: string;
}

/** Ce que la carte du capteur de puissance demande sur la route : d'abord le côté, puis le zéro. */
export function meterCard({ asksSide, zeroing }: { asksSide: boolean; zeroing: Zeroing }): MeterCard | undefined {
  if (asksSide) return { title: 'Quelle jambe mesure ton capteur ?', text: 'Il n’envoie pas l’équilibre : dis-le pour le voir.', sides: true, later: 'Plus tard' };
  switch (zeroing.step) {
    case 'none':
      return undefined;
    case 'invite':
      return { title: 'Étalonne ton capteur de puissance', text: ZERO_HOW, go: 'Étalonner', later: 'Plus tard' };
    case 'running':
      return { title: 'Étalonnage en cours…', text: 'Ne touche pas au vélo.' };
    case 'done':
      return { title: 'Capteur étalonné', text: 'Tu peux pédaler.', later: 'OK' };
    case 'failed':
      return { title: 'Étalonnage refusé', text: `${zeroing.message}.`, go: 'Réessayer', later: 'Plus tard' };
  }
}

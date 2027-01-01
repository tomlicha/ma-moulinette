import { tr } from '../../shared/i18n/tr';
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
  if (asksSide) return { title: tr('Quelle jambe mesure ton capteur ?'), text: tr('Il n’envoie pas l’équilibre : dis-le pour le voir.'), sides: true, later: tr('Plus tard') };
  switch (zeroing.step) {
    case 'none':
      return undefined;
    case 'invite':
      return { title: tr('Étalonne ton capteur de puissance'), text: ZERO_HOW, go: tr('Étalonner'), later: tr('Plus tard') };
    case 'running':
      return { title: tr('Étalonnage en cours…'), text: tr('Ne touche pas au vélo.') };
    case 'done':
      return { title: tr('Capteur étalonné'), text: tr('Tu peux pédaler.'), later: 'OK' };
    case 'failed':
      return { title: tr('Étalonnage refusé'), text: `${zeroing.message}.`, go: tr('Réessayer'), later: tr('Plus tard') };
  }
}

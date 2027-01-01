/**
 * Les modèles de lunettes du vestiaire : le grand écran d'origine, deux autres formes, ou rien. La couleur du verre est un
 * autre emplacement (« Verres ») : elle va sur tous les modèles.
 */
import { tr } from '../../../shared/i18n/tr';

export const GLASSES = ['shield', 'half', 'round', 'none'] as const;
export type Glasses = (typeof GLASSES)[number];

export const GLASSES_NAME: Record<Glasses, string> = {
  shield: tr('Grand écran'),
  half: tr('Demi-cerclées'),
  round: tr('Rondes'),
  none: tr('Sans lunettes'),
};

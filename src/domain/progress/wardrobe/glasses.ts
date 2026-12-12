/**
 * Les modèles de lunettes du vestiaire : le grand écran d'origine, deux autres formes, ou rien. La couleur du verre est un
 * autre emplacement (« Verres ») : elle va sur tous les modèles.
 */
export const GLASSES = ['shield', 'half', 'round', 'none'] as const;
export type Glasses = (typeof GLASSES)[number];

export const GLASSES_NAME: Record<Glasses, string> = {
  shield: 'Grand écran',
  half: 'Demi-cerclées',
  round: 'Rondes',
  none: 'Sans lunettes',
};

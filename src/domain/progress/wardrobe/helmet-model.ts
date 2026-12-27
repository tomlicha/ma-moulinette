/**
 * Les modèles de casque du vestiaire : l'aéro d'origine et les autres coques. La couleur est un autre emplacement
 * (« Casque ») : elle va sur tous les modèles.
 */
export const HELMET_MODELS = ['aero', 'climb', 'fairing'] as const;
export type HelmetModel = (typeof HELMET_MODELS)[number];
/** Les modèles à charger à part : l'aéro est déjà dans les personnages. */
export type OtherHelmet = Exclude<HelmetModel, 'aero'>;

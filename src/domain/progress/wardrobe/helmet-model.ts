/**
 * Les modèles de casque du vestiaire : l'aéro d'origine et les autres coques. La couleur est un autre emplacement
 * (« Casque ») : elle va sur tous les modèles.
 */
export const HELMET_MODELS = ['aero', 'climb', 'chrono', 'screen', 'leather', 'retro', 'tt89'] as const;
export type HelmetModel = (typeof HELMET_MODELS)[number];
/** Les modèles à charger à part : l'aéro est déjà dans les personnages. */
export type OtherHelmet = Exclude<HelmetModel, 'aero'>;
/** Les casques à grande visière : elle prend la teinte des verres et remplace les lunettes. */
export const VISORED: readonly HelmetModel[] = ['chrono', 'screen'];
/** Les casques de contre-la-montre : le vestiaire les réunit en une case « Casque chrono ». */
export const CHRONO_HELMETS: readonly HelmetModel[] = ['chrono', 'screen', 'tt89'];

/** Les modèles de vélo du vestiaire : le vélo de route d'origine, ou celui de triathlon (contre-la-montre). */
export const BIKE_MODELS = ['road', 'tri'] as const;
export type BikeModel = (typeof BIKE_MODELS)[number];

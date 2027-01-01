/** Les modèles de vélo du vestiaire : le vélo de route d'origine, celui de triathlon (contre-la-montre), « La Classique ». */
export const BIKE_MODELS = ['road', 'tri', 'classic'] as const;
export type BikeModel = (typeof BIKE_MODELS)[number];

/** Les roues en vente à part, qui remplacent celles d'un vélo. */
export const WHEEL_MODELS = ['deep'] as const;
export type WheelModel = (typeof WHEEL_MODELS)[number];

/** La monture : un vélo, avec ou sans d'autres roues. Le triathlon garde les siennes. */
export type BikeBuild = BikeModel | `${Exclude<BikeModel, 'tri'>}+${WheelModel}`;

export function bikeBuildOf({ bike = 'road', wheels }: { bike?: BikeModel; wheels?: WheelModel }): BikeBuild {
  return bike === 'tri' || !wheels ? bike : `${bike}+${wheels}`;
}

export function partsOfBuild(build: BikeBuild): { bike: BikeModel; wheels?: WheelModel } {
  const [bike, wheels] = build.split('+') as [BikeModel, WheelModel?];
  return wheels ? { bike, wheels } : { bike };
}

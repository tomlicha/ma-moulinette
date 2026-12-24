/**
 * La place du monde sur la Terre (docs/superpowers/specs/2026-12-23-atlantide-gps-design.md) : le garage, à l'origine du
 * monde, est sur le mont sous-marin Atlantis, au sud des Açores. 1 m du jeu = 1 m sur le globe.
 */
export interface GeoPoint {
  latitudeDeg: number;
  longitudeDeg: number;
}

/** 34°05′ N, 30°15′ O. */
export const GARAGE_GEO: GeoPoint = { latitudeDeg: 34 + 5 / 60, longitudeDeg: -(30 + 15 / 60) };

/** Longueur d'un degré à la latitude du garage, en m (ellipsoïde WGS 84). */
const M_PER_DEG_LAT = 110_924;
const M_PER_DEG_LON = 92_297;

/** La position d'un point du monde (x vers l'est, z vers le sud, en m). */
export function geoAt(x: number, z: number): GeoPoint {
  return { latitudeDeg: GARAGE_GEO.latitudeDeg - z / M_PER_DEG_LAT, longitudeDeg: GARAGE_GEO.longitudeDeg + x / M_PER_DEG_LON };
}

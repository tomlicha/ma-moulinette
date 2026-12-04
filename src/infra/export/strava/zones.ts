import { hrScale, type HrZonesBySport } from '../../../domain/hr/hr-zones.ts';

/**
 * Les zones cardiaques de Strava (`GET /athlete/zones`) : `heart_rate.zones`, des bornes `{ min, max }`, la dernière
 * sans plafond (`max: -1`). Strava n'en a qu'un jeu : il vaut pour le vélo comme pour la course.
 */
export function mapStravaHrZones(body: unknown): HrZonesBySport | undefined {
  const zones = (body as { heart_rate?: { zones?: unknown } } | undefined)?.heart_rate?.zones;
  if (!Array.isArray(zones)) return undefined;
  const scale = hrScale(zones.slice(0, -1).map((z) => (z as { max?: unknown } | null)?.max));
  return scale ? { bike: scale, run: scale } : undefined;
}

import { hrScale, hrZonesBySport, type HrScale, type HrZonesBySport } from '../../../domain/hr/hr-zones.ts';
import type { IntervalsRecord } from './types.ts';

const BIKE = ['Ride', 'VirtualRide'];
const RUN = ['Run', 'VirtualRun'];

/**
 * Les zones cardiaques des réglages par sport d'intervals.icu (`GET /athlete/0/sport-settings`) : `types` dit les sports
 * d'un réglage, `hr_zones` les plafonds en bpm, le dernier étant la fréquence maximale (la dernière zone n'en a pas).
 */
export function mapIntervalsHrZones(settings: readonly IntervalsRecord[]): HrZonesBySport | undefined {
  const scaleOf = (sports: string[]): HrScale | undefined => {
    const entry = settings.find((s) => Array.isArray(s.types) && s.types.some((t) => sports.includes(String(t))));
    return Array.isArray(entry?.hr_zones) ? hrScale(entry.hr_zones.slice(0, -1)) : undefined;
  };
  return hrZonesBySport({ bike: scaleOf(BIKE), run: scaleOf(RUN) });
}

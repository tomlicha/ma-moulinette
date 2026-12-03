import { describe, expect, it } from 'vitest';
import { mapIntervalsHrZones } from '../../integrations/intervals/hr-zones';
import { mapStravaHrZones } from './zones';

describe('zones cardiaques des plateformes', () => {
  it('Strava : les plafonds, la dernière zone sans le sien, pour les deux sports', () => {
    const body = { heart_rate: { custom_zones: false, zones: [{ min: 0, max: 120 }, { min: 120, max: 150 }, { min: 150, max: -1 }] } };
    expect(mapStravaHrZones(body)).toEqual({ bike: [120, 150], run: [120, 150] });
    expect(mapStravaHrZones({})).toBeUndefined();
  });

  it('intervals.icu : chaque sport les siennes, la fréquence maximale mise à part', () => {
    const settings = [
      { types: ['Ride', 'VirtualRide'], hr_zones: [130, 145, 160, 185] },
      { types: ['Run', 'TrailRun'], hr_zones: [142, 158, 172, 192] },
      { types: ['Swim'], hr_zones: null },
    ];
    expect(mapIntervalsHrZones(settings)).toEqual({ bike: [130, 145, 160], run: [142, 158, 172] });
    expect(mapIntervalsHrZones([{ types: ['Swim'] }])).toBeUndefined();
  });
});

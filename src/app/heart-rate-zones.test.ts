import { describe, expect, it, vi } from 'vitest';
import type { HrZonesResult } from '../infra/net/hr-zones';
import { HeartRateZones } from './heart-rate-zones';

const memory = () => {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) };
};

describe('HeartRateZones', () => {
  it('garde les zones importées, propres à chaque sport', async () => {
    const store = memory();
    const fetch = vi.fn(async (): Promise<HrZonesResult> => ({ ok: true, zones: { bike: [130, 145], run: [140, 160] } }));
    const zones = new HeartRateZones({ store, fetch, log: () => {} });
    expect(zones.label(150, 'run')).toBeUndefined();
    await zones.import('intervals');
    expect(zones.label(138, 'bike')).toBe('Z2');
    expect(zones.label(138, 'run')).toBe('Z1');
    const again = new HeartRateZones({ store, fetch, log: () => {} });
    expect(again.current()).toEqual({ source: 'intervals', bike: [130, 145], run: [140, 160] });
    again.clear();
    expect(new HeartRateZones({ store, fetch, log: () => {} }).current()).toBeUndefined();
  });

  it('les zones de course saisies à la main laissent celles du vélo', async () => {
    const zones = new HeartRateZones({ store: memory(), fetch: async () => ({ ok: true, zones: { bike: [130], run: [140] } }), log: () => {} });
    await zones.import('intervals');
    zones.setRun([150, 165]);
    expect(zones.current()).toEqual({ source: 'manual', bike: [130], run: [150, 165] });
    zones.setRun(undefined);
    expect(zones.current()).toEqual({ source: 'manual', bike: [130] });
  });

  it('un import raté n’efface pas les zones en place', async () => {
    const answers: HrZonesResult[] = [{ ok: true, zones: { run: [140] } }, { ok: false, reason: 'unavailable' }];
    const zones = new HeartRateZones({ store: memory(), fetch: async () => answers.shift()!, log: () => {} });
    await zones.import('strava');
    await zones.import('intervals');
    expect(zones.current()).toEqual({ source: 'strava', run: [140] });
  });
});

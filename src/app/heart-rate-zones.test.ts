import { describe, expect, it, vi } from 'vitest';
import type { HrZonesResult } from '../infra/net/hr-zones';
import { HeartRateZones, HR_ZONES_KEY } from './heart-rate-zones';

const memory = () => {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) };
};

describe('HeartRateZones', () => {
  it('garde les zones importées, propres à chaque sport', async () => {
    const store = memory();
    const fetch = vi.fn(async (): Promise<HrZonesResult> => ({ ok: true, zones: { bike: [130, 145], run: [140, 160] } }));
    const zones = new HeartRateZones({ store, fetch, log: () => {}, now: () => 0 });
    expect(zones.label(150, 'run')).toBeUndefined();
    await zones.import('intervals');
    expect(zones.label(138, 'bike')).toBe('Z2');
    expect(zones.label(138, 'run')).toBe('Z1');
    const again = new HeartRateZones({ store, fetch, log: () => {}, now: () => 0 });
    expect(again.current()).toEqual({ source: 'intervals', bike: [130, 145], run: [140, 160] });
    again.clear();
    expect(new HeartRateZones({ store, fetch, log: () => {}, now: () => 0 }).current()).toBeUndefined();
  });

  it('les zones de course saisies à la main laissent celles du vélo', async () => {
    const zones = new HeartRateZones({ store: memory(), fetch: async () => ({ ok: true, zones: { bike: [130], run: [140] } }), log: () => {}, now: () => 0 });
    await zones.import('intervals');
    zones.set('run', [150, 165]);
    expect(zones.current()).toEqual({ source: 'manual', bike: [130], run: [150, 165] });
    zones.set('run', undefined);
    expect(zones.current()).toEqual({ source: 'manual', bike: [130] });
  });

  it('les zones de vélo saisies à la main laissent celles de course', async () => {
    const zones = new HeartRateZones({ store: memory(), fetch: async () => ({ ok: true, zones: { bike: [130], run: [140] } }), log: () => {}, now: () => 0 });
    await zones.import('intervals');
    zones.set('bike', [125, 150]);
    expect(zones.current()).toEqual({ source: 'manual', bike: [125, 150], run: [140] });
    expect(zones.label(130, 'bike')).toBe('Z2');
    zones.set('bike', undefined);
    expect(zones.current()).toEqual({ source: 'manual', run: [140] });
  });

  it('un import raté n’efface pas les zones en place', async () => {
    const answers: HrZonesResult[] = [{ ok: true, zones: { run: [140] } }, { ok: false, reason: 'unavailable' }];
    const zones = new HeartRateZones({ store: memory(), fetch: async () => answers.shift()!, log: () => {}, now: () => 0 });
    await zones.import('strava');
    await zones.import('intervals');
    expect(zones.current()).toEqual({ source: 'strava', run: [140] });
  });
});

describe('zones venues de Strava : jamais plus de 7 jours sans être relues', () => {
  const DAY = 86_400_000;
  const READ: HrZonesResult = { ok: true, zones: { bike: [120, 150], run: [120, 150] } };

  function rider(store = memory()) {
    const clock = { t: 1000 * DAY };
    const platform = { answer: READ };
    const fetch = vi.fn(async () => platform.answer);
    const start = () => new HeartRateZones({ store, fetch, log: () => {}, now: () => clock.t });
    return { store, clock, platform, fetch, start };
  }

  it('sont relues après un jour, pas avant', async () => {
    const r = rider();
    const zones = r.start();
    await zones.import('strava');
    r.clock.t += DAY - 1;
    expect(await zones.refresh()).toBe(false);
    expect(r.fetch).toHaveBeenCalledTimes(1);
    r.clock.t += 1;
    r.platform.answer = { ok: true, zones: { bike: [125, 155], run: [125, 155] } };
    expect(await zones.refresh()).toBe(true);
    expect(zones.current()).toEqual({ source: 'strava', bike: [125, 155], run: [125, 155] });
    // La relecture repart pour sept jours.
    r.clock.t += 7 * DAY;
    expect(zones.label(130, 'bike')).toBe('Z2');
  });

  it('sans relecture, elles disparaissent après 7 jours, du stockage aussi, et reviennent dès que le compte le permet', async () => {
    const r = rider();
    await r.start().import('strava');
    r.clock.t += 7 * DAY + 1;
    const later = r.start();
    expect(later.current()).toBeUndefined();
    expect(later.label(130, 'bike')).toBeUndefined();
    expect(r.store.getItem(HR_ZONES_KEY)).not.toContain('120');
    r.platform.answer = { ok: false, reason: 'unavailable' };
    expect(await later.refresh()).toBe(false);
    r.platform.answer = READ;
    const again = r.start();
    expect(await again.refresh()).toBe(true);
    expect(again.current()).toEqual({ source: 'strava', bike: [120, 150], run: [120, 150] });
  });

  it('expirent aussi pendant que l’application reste ouverte', async () => {
    const r = rider();
    const zones = r.start();
    await zones.import('strava');
    r.clock.t += 7 * DAY + 1;
    expect(zones.label(130, 'run')).toBeUndefined();
  });

  it('les zones saisies à la main restent, seules celles de Strava partent', async () => {
    const r = rider();
    const zones = r.start();
    await zones.import('strava');
    zones.set('run', [140, 160]);
    r.clock.t += 2 * DAY;
    r.platform.answer = { ok: true, zones: { bike: [126, 156], run: [126, 156] } };
    await zones.refresh();
    expect(zones.current()).toEqual({ source: 'manual', bike: [126, 156], run: [140, 160] });
    r.clock.t += 8 * DAY;
    expect(zones.current()).toEqual({ source: 'manual', run: [140, 160] });
  });

  it('celles d’intervals.icu ou saisies à la main n’expirent pas et ne sont pas relues', async () => {
    const r = rider();
    const zones = r.start();
    await zones.import('intervals');
    r.clock.t += 60 * DAY;
    expect(await zones.refresh()).toBe(false);
    expect(r.fetch).toHaveBeenCalledTimes(1);
    expect(zones.current()?.source).toBe('intervals');
  });

  it('gardées avant cette règle, sans date : effacées à l’ouverture, puis relues', async () => {
    const r = rider();
    r.store.setItem(HR_ZONES_KEY, JSON.stringify({ source: 'strava', bike: [100, 130], run: [100, 130] }));
    const zones = r.start();
    expect(zones.current()).toBeUndefined();
    expect(await zones.refresh()).toBe(true);
    expect(zones.current()).toEqual({ source: 'strava', bike: [120, 150], run: [120, 150] });
  });

  it('Strava n’en a plus : effacées aussitôt', async () => {
    const r = rider();
    const zones = r.start();
    await zones.import('strava');
    r.clock.t += DAY;
    r.platform.answer = { ok: false, reason: 'empty' };
    await zones.refresh();
    expect(zones.current()).toBeUndefined();
    expect(r.store.getItem(HR_ZONES_KEY)).toBeNull();
  });

  it('accès refusé : gardées jusqu’à leur terme, puis on cesse de demander', async () => {
    const r = rider();
    const zones = r.start();
    await zones.import('strava');
    r.platform.answer = { ok: false, reason: 'authorize' };
    r.clock.t += DAY;
    await zones.refresh();
    expect(zones.current()?.source).toBe('strava');
    r.clock.t += 7 * DAY;
    await zones.refresh();
    expect(zones.current()).toBeUndefined();
    expect(r.store.getItem(HR_ZONES_KEY)).toBeNull();
    await zones.refresh();
    expect(r.fetch).toHaveBeenCalledTimes(3);
  });
});

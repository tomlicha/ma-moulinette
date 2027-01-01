import { afterEach, describe, expect, it, vi } from 'vitest';
import dict from '../../shared/i18n/en.json';
import { longDay, shortDay } from './schedule-labels';

afterEach(() => {
  globalThis.__mmLang = undefined;
  vi.resetModules();
});

describe('séances en anglais', () => {
  it('les jours planifiés se disent en anglais, sans « 1er »', () => {
    globalThis.__mmLang = { lang: 'en', dict };
    expect(longDay('2026-12-03')).toBe('Thursday 3 December');
    expect(shortDay('2026-12-01')).toBe('Tue 1 Dec');
  });

  it('les modèles livrés portent leur nom et leurs messages anglais, et se lisent toujours', async () => {
    vi.resetModules();
    globalThis.__mmLang = { lang: 'en', dict };
    const { SAMPLE_WORKOUTS } = await import('./samples');
    const text = (id: string) => SAMPLE_WORKOUTS.find((s) => s.id === id)!.text;
    expect(text('decouverte')).toContain('<name>Intro &amp; threshold</name>');
    expect(text('decouverte')).toContain('message="Last effort!"');
    expect(text('rampe')).toContain('DESCRIPTION = Ramp 100 to 250 W');
    expect(text('course-footing')).toContain('<name>Progressive easy run</name>');
  });

  it('une balade reçue du réseau porte le nom de la langue de qui la lit', async () => {
    vi.resetModules();
    globalThis.__mmLang = { lang: 'en', dict };
    const { readWireWorkout } = await import('./wire');
    const steps = [{ kind: 'free', durationS: 1800, target: { kind: 'free' } }];
    expect(readWireWorkout({ name: 'Balade libre', freeRide: true, steps })?.name).toBe('Free group ride');
    expect(readWireWorkout({ name: 'Balade libre', steps })?.name).toBe('Balade libre');
  });
});

import { describe, expect, it } from 'vitest';
import { localDay, planReturnTarget } from './plan-return';

// 25 novembre 2026, 18 h 30 à l'heure de l'appareil.
const evening = new Date(2026, 10, 25, 18, 30).getTime();

describe('renvoi d’une séance planifiée', () => {
  it('donne le jour civil à l’heure de l’appareil', () => {
    expect(localDay(evening)).toBe('2026-11-25');
    expect(localDay(new Date(2026, 0, 3, 0, 5).getTime())).toBe('2026-01-03');
  });

  it('pose la sortie sur la séance quand elle est roulée le jour prévu', () => {
    expect(planReturnTarget({ provider: 'trainingpeaks', externalId: '11', scheduledAt: '2026-11-25' }, evening)).toEqual({
      workoutDay: '2026-11-25',
      workoutKey: '11',
    });
  });

  it('accepte une date prévue avec son heure', () => {
    expect(planReturnTarget({ provider: 'trainingpeaks', externalId: '11', scheduledAt: '2026-11-25T00:00:00' }, evening).workoutKey).toBe('11');
  });

  it('crée une séance du jour quand elle est roulée un autre jour, ou sans date prévue', () => {
    expect(planReturnTarget({ provider: 'trainingpeaks', externalId: '11', scheduledAt: '2026-11-26' }, evening)).toEqual({ workoutDay: '2026-11-25' });
    expect(planReturnTarget({ provider: 'final-surge', externalId: 'k1' }, evening)).toEqual({ workoutDay: '2026-11-25' });
  });
});

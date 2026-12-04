import { describe, expect, it } from 'vitest';
import { toNolioWorkout } from '../../../../domain/workout/nolio.ts';
import { cyclingSports, diagnoseNolioWorkout, mapNolioWorkout, sendSports } from '../mapper.ts';

const step = (seconds: number, target: object, extra: object = {}) => ({ kind: 'step', duration: { value: seconds, unit: 's' }, targets: [target], ...extra });
const percent = (value: number, max?: number) => ({ type: 'metric', metric: 'FTP', percent: value, ...(max ? { percent_max: max } : {}) });
const training = (workout: unknown[]) => ({ id: 'ptrn_1', name: 'Seuil', date_start: '2026-11-30', description: 'Assis dans les bosses.', workout });

describe('lecture d’une séance Nolio', () => {
  it('déplie les répétitions, saute la dernière récupération et garde la source', () => {
    const { workout, source } = mapNolioWorkout(training([
      { kind: 'repeat', times: 2, skip_last: true, steps: [step(180, percent(105)), step(120, percent(50), { intensity: 'rest' })] },
    ]));
    expect(workout.steps.map((s) => s.durationS)).toEqual([180, 120, 180]);
    expect(workout.description).toBe('Assis dans les bosses.');
    expect(source).toEqual({ provider: 'nolio', workoutKey: 'ptrn_1', scheduledAt: '2026-11-30' });
  });

  it('lit les rampes (échauffement en tête, retour au calme en queue), les plages et la cadence', () => {
    const { workout } = mapNolioWorkout(training([
      step(600, percent(40, 75), { intensity: 'ramp_up' }),
      { kind: 'step', duration: { value: 10, unit: 'min' }, targets: [percent(90, 95), { type: 'raw', value: 85, value_max: 95, unit: 'rpm' }] },
      step(300, percent(40, 70), { intensity: 'ramp_down' }),
    ]));
    expect(workout.steps).toMatchObject([
      { kind: 'warmup', target: { from: 0.4, to: 0.75 } },
      { kind: 'steady', durationS: 600, targetRange: true, cadenceRpm: 85, cadenceRpmTo: 95 },
      { kind: 'cooldown', target: { from: 0.7, to: 0.4 } },
    ]);
  });

  it('convertit watts et zones, et dit ce qu’il remplace par un palier libre', () => {
    const { workout } = mapNolioWorkout(training([
      step(60, { type: 'raw', value: 0, value_max: 200, unit: 'W' }),
      step(60, { type: 'zone', zone: 'Z4' }),
      step(60, { type: 'zone', zone: 2, stream: 'heartrate' }),
      { kind: 'exercise', exercise: 'exf_1', sets: [] },
    ]));
    expect(workout.steps).toMatchObject([
      { target: { kind: 'watts', from: 200, to: 200 } },
      { target: { kind: 'ftp', from: 0.98 } },
      { kind: 'free' },
    ]);
    expect(workout.warnings).toHaveLength(3);
  });

  it('écarte une séance sans structure ou sans cible de puissance', () => {
    expect(diagnoseNolioWorkout(training([]))).toMatchObject({ accepted: false, reason: 'no-structure' });
    expect(diagnoseNolioWorkout(training([step(60, { type: 'rpe', rpe: 5 })]))).toMatchObject({ accepted: false, reason: 'no-power-target' });
  });

  it('relit ce que l’envoi écrit, aux mêmes durées et puissances', () => {
    const original = mapNolioWorkout(training([
      step(600, percent(40, 75), { intensity: 'ramp_up' }),
      { kind: 'repeat', times: 4, steps: [step(240, percent(100)), step(120, percent(55), { intensity: 'rest' })] },
    ])).workout;
    const again = mapNolioWorkout(training(toNolioWorkout(original).workout)).workout;
    expect(again.steps.map((s) => [s.durationS, s.target])).toEqual(original.steps.map((s) => [s.durationS, s.target]));
  });

  it('reconnaît les sports à vélo et propose d’abord le vélo virtuel', () => {
    const sports = ['course-a-pied', 'velo-de-route', 'velo-elliptique', 'vtt', 'velo-virtuel', 'cyclo-cross', 'developpe-couche'].map((slug) => ({ id: slug, slug, name: slug }));
    expect(cyclingSports(sports).map((s) => s.id)).toEqual(['velo-de-route', 'vtt', 'velo-virtuel', 'cyclo-cross']);
    expect(sendSports(sports).map((s) => s.id).slice(0, 2)).toEqual(['velo-virtuel', 'velo-de-route']);
  });
});

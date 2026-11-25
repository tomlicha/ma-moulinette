import { describe, expect, it } from 'vitest';
import { diagnoseIntervalsWorkout, mapIntervalsWorkout } from '../index.ts';

const event = (steps: unknown[], extra: Record<string, unknown> = {}) => ({
  id: 4242, category: 'WORKOUT', type: 'Ride', name: 'Seuil 2×10', start_date_local: '2026-11-26T00:00:00', workout_doc: { steps }, ...extra,
});
const pct = (value: number, extra: Record<string, unknown> = {}) => ({ power: { value, units: '%ftp' }, ...extra });

describe('séances d’intervals.icu vers le modèle interne', () => {
  it('lit les paliers, les répétitions dépliées et la date', () => {
    const mapped = mapIntervalsWorkout(event([
      { duration: 600, warmup: true, power: { start: 50, end: 75, units: '%ftp' } },
      { reps: 2, steps: [{ duration: 600, ...pct(95), cadence: { value: 90, units: 'rpm' } }, { duration: 300, ...pct(55) }] },
      { duration: 300, cooldown: true, power: { start: 70, end: 45, units: '%ftp' } },
    ]));
    expect(mapped.source).toEqual({ provider: 'intervals', workoutKey: '4242', scheduledAt: '2026-11-26' });
    expect(mapped.workout.name).toBe('Seuil 2×10');
    expect(mapped.workout.steps.map((s) => [s.kind, s.durationS])).toEqual([['warmup', 600], ['steady', 600], ['steady', 300], ['steady', 600], ['steady', 300], ['cooldown', 300]]);
    expect(mapped.workout.steps[0]!.target).toEqual({ kind: 'ftp', from: 0.5, to: 0.75 });
    expect(mapped.workout.steps[1]).toMatchObject({ target: { kind: 'ftp', from: 0.95, to: 0.95 }, cadenceRpm: 90 });
    expect(mapped.workout.steps[5]!.target).toEqual({ kind: 'ftp', from: 0.7, to: 0.45 });
  });

  it('lit les watts, une bande de consigne et une rampe', () => {
    const { workout } = mapIntervalsWorkout(event([
      { duration: 300, power: { value: 250, units: 'w' } },
      { duration: 300, power: { start: 95, end: 105, units: '%ftp' } },
      { duration: 300, ramp: true, power: { start: 60, end: 100, units: '%ftp' } },
    ]));
    expect(workout.steps[0]!.target).toEqual({ kind: 'watts', from: 250, to: 250 });
    expect(workout.steps[1]).toMatchObject({ kind: 'steady', targetRange: true });
    expect(workout.steps[2]).toMatchObject({ kind: 'ramp' });
  });

  it('convertit une zone en % de FTP et le dit', () => {
    const { workout } = mapIntervalsWorkout(event([{ duration: 600, power: { value: 2, units: 'power_zone' } }]));
    expect(workout.steps[0]!.target).toEqual({ kind: 'ftp', from: 0.65, to: 0.65 });
    expect(workout.warnings).toHaveLength(1);
  });

  it('remplace une cible de fréquence cardiaque par un palier libre et ignore une étape en distance', () => {
    const { workout } = mapIntervalsWorkout(event([
      { duration: 300, hr: { value: 70, units: '%lthr' }, power: { value: 70, units: '%lthr' } },
      { distance: 1000 },
      { duration: 300, freeride: true },
    ]));
    expect(workout.steps.map((s) => s.target.kind)).toEqual(['free', 'free']);
    expect(workout.warnings).toHaveLength(2);
  });

  it('limite les répétitions démesurées', () => {
    const { workout, } = mapIntervalsWorkout(event([{ reps: 500, steps: [{ duration: 10, ...pct(100) }] }]));
    expect(workout.steps).toHaveLength(50);
    expect(workout.warnings[0]).toMatch(/limité/);
  });

  it('explique pourquoi une séance est écartée', () => {
    expect(diagnoseIntervalsWorkout(event([{ duration: 60, ...pct(100) }]))).toMatchObject({ accepted: true, sport: 'Ride', stepCount: 1 });
    expect(diagnoseIntervalsWorkout(event([{ duration: 60, ...pct(100) }], { type: 'Run' })).reason).toBe('not-cycling');
    expect(diagnoseIntervalsWorkout({ id: 1, type: 'Ride' }).reason).toBe('no-structure');
    expect(diagnoseIntervalsWorkout(event([{ duration: 600, freeride: true }])).reason).toBe('no-power-target');
    expect(diagnoseIntervalsWorkout(event([{ duration: 60, ...pct(100) }], { type: 'VirtualRide' })).accepted).toBe(true);
  });

  it('n’invente pas d’identifiant', () => {
    expect(mapIntervalsWorkout(event([{ duration: 60, ...pct(100) }], { id: undefined })).source.workoutKey).toBeUndefined();
  });
});

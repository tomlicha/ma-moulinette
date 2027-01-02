import { describe, expect, it } from 'vitest';
import { diagnoseFinalSurgeWorkout, isCyclingIntervalWorkout, mapFinalSurgeWorkout } from '../mapper.ts';

const power = (value: number) => [{ targetType: 'power', targetOption: 'percentFTP', targetLow: value, targetHigh: value }];

describe('mapFinalSurgeWorkout', () => {
  it('preserves Final Surge Zone Index targets for rider-specific resolution during import', () => {
    const result = mapFinalSurgeWorkout({ Title: 'Zones' }, { target_options: [{ sport: 'cycling', target: 'power', steps: [
      { type: 'step', durationType: 'TIME', duration: '15:00', target: [{ targetType: 'power', targetOption: 'Zone Index 2' }] },
      { type: 'step', durationType: 'TIME', duration: '2:00', target: [] },
    ] }] });
    expect(result.workout.steps[0]).toMatchObject({ kind: 'steady', durationS: 900, zoneIndex: 2, target: { kind: 'free' } });
    expect(result.workout.steps[1]).toMatchObject({ target: { kind: 'free' } });
  });

  it('uses the midpoint of %FTP ranges as a fixed ERG target', () => {
    const result = mapFinalSurgeWorkout({ Title: 'ERG range' }, { target_options: [{ sport: 'cycling', target: 'power', steps: [
      { type: 'step', intensity: 'ACTIVE', durationType: 'TIME', duration: '8:00', target: [{ targetType: 'power', targetOption: 'percentFTP', targetLow: 80, targetHigh: 90 }] },
    ] }] });
    expect(result.workout.steps[0]).toMatchObject({ kind: 'steady', durationS: 480, target: { kind: 'ftp', from: 0.8, to: 0.9 }, targetRange: true });
  });

  it('converts fractional warmup ranges to a fixed midpoint', () => {
    const result = mapFinalSurgeWorkout({ Title: 'Warmup' }, { target_options: [{ sport: 'cycling', target: 'power', steps: [
      { type: 'step', intensity: 'WARMUP', durationType: 'TIME', duration: '15:00', target: [{ targetType: 'power', targetOption: 'percentFTP', targetLow: 0.55, targetHigh: 0.70 }] },
    ] }] });
    expect(result.workout.steps[0]).toMatchObject({ kind: 'warmup', durationS: 900, target: { kind: 'ftp', from: 0.625, to: 0.625 } });
  });

  it('reads power bounds written with their unit', () => {
    const result = mapFinalSurgeWorkout({ Title: 'Units' }, { target_options: [{ sport: 'cycling', target: 'power', steps: [
      { type: 'step', durationType: 'TIME', duration: '4:00', target: [{ targetType: 'power', targetOption: 'watts', targetLow: '180 watts', targetHigh: '220W' }] },
      { type: 'step', durationType: 'TIME', duration: '4:00', target: [{ targetType: 'power', targetOption: 'percentFTP', targetLow: '80%', targetHigh: '90 %' }] },
    ] }] });
    expect(result.workout.steps[0]).toMatchObject({ target: { kind: 'watts', from: 180, to: 220 } });
    expect(result.workout.steps[1]).toMatchObject({ target: { kind: 'ftp', from: 0.8, to: 0.9 } });
  });

  it('uses midpoint of absolute watt ranges', () => {
    const result = mapFinalSurgeWorkout({ Title: 'Watts' }, { target_options: [{ sport: 'cycling', target: 'power', steps: [
      { type: 'step', durationType: 'TIME', duration: '4:00', target: [{ targetType: 'power', targetOption: 'watts', targetLow: 180, targetHigh: 220 }] },
    ] }] });
    expect(result.workout.steps[0]).toMatchObject({ target: { kind: 'watts', from: 180, to: 220 }, targetRange: true });
  });

  it('expands repetitions and maps warmup, rest and cooldown', () => {
    const result = mapFinalSurgeWorkout({ WorkoutKey: 'k1', Title: 'Intervals', WorkoutDay: '2026-11-21' }, { target_options: [{ sport: 'cycling', target: 'power', steps: [
      { type: 'step', intensity: 'WARMUP', durationType: 'TIME', duration: '10:00', target: power(60) },
      { type: 'repeat', repeats: 3, data: [
        { type: 'step', intensity: 'ACTIVE', durationType: 'TIME', duration: '05:00', target: power(90) },
        { type: 'step', intensity: 'REST', durationType: 'TIME', duration: '03:00', target: power(50) },
      ] },
      { type: 'step', intensity: 'COOLDOWN', durationType: 'TIME', duration: '5:00', target: power(45) },
    ] }] });
    expect(result.workout.steps).toHaveLength(8);
    expect(result.workout.steps[0]).toMatchObject({ kind: 'warmup', durationS: 600 });
    expect(result.workout.steps[1]).toMatchObject({ kind: 'steady', durationS: 300 });
    expect(result.workout.steps[2]).toMatchObject({ kind: 'off', durationS: 180 });
    expect(result.workout.steps[7]).toMatchObject({ kind: 'cooldown', durationS: 300 });
    expect(result.source).toEqual({ provider: 'final-surge', workoutKey: 'k1', scheduledAt: '2026-11-21' });
  });

  it('skips distance steps and warns rather than inventing a duration', () => {
    const result = mapFinalSurgeWorkout({ Title: 'Distance' }, { target_options: [{ sport: 'cycling', target: 'power', steps: [
      { type: 'step', intensity: 'ACTIVE', durationType: 'DISTANCE', durationDist: 3, distUnit: 'km', target: power(60) },
    ] }] });
    expect(result.workout.steps).toHaveLength(0);
    expect(result.workout.warnings.join(' ')).toContain('DISTANCE non convertible');
  });

  it('does not guess when the power unit is unknown', () => {
    const result = mapFinalSurgeWorkout({ Title: 'Unknown' }, { target_options: [{ sport: 'cycling', target: 'power', steps: [
      { type: 'step', durationType: 'TIME', duration: '4:00', target: [{ targetType: 'power', targetOption: 'unknown-unit', targetLow: 200, targetHigh: 200 }] },
    ] }] });
    expect(result.workout.steps[0]?.target).toEqual({ kind: 'free' });
    expect(result.workout.warnings.join(' ')).toContain('unité de cible de puissance inconnue');
  });


  it('preserves a 95–105% FTP band for ERG or manual-mode resolution at import', () => {
    const result = mapFinalSurgeWorkout({ Title: 'Threshold' }, { target_options: [{ sport: 'cycling', target: 'power', steps: [
      { type: 'step', durationType: 'TIME', duration: '6:00', target: [{ targetType: 'power', targetOption: 'percentFTP', targetLow: 95, targetHigh: 105 }] },
    ] }] });
    expect(result.workout.steps[0]).toMatchObject({ durationS: 360, target: { kind: 'ftp', from: 0.95, to: 1.05 }, targetRange: true });
  });

  it('preserves cadence target bands while preserving the duration', () => {
    const result = mapFinalSurgeWorkout({ Title: 'Cadence' }, { target_options: [{ sport: 'cycling', target: 'power', steps: [
      { type: 'step', durationType: 'TIME', duration: '3:30', target: [
        { targetType: 'power', targetOption: 'percentFTP', targetLow: 80, targetHigh: 80 },
        { targetType: 'cadence', targetLow: 85, targetHigh: 95 },
      ] },
    ] }] });
    expect(result.workout.steps[0]).toMatchObject({ durationS: 210, cadenceRpm: 85, cadenceRpmTo: 95, target: { kind: 'ftp', from: 0.8, to: 0.8 } });
  });

  it('skips malformed duration steps and reports a warning', () => {
    const result = mapFinalSurgeWorkout({ Title: 'Malformed duration' }, { target_options: [{ sport: 'cycling', target: 'power', steps: [
      { type: 'step', durationType: 'TIME', duration: 'not-a-time', target: power(80) },
    ] }] });
    expect(result.workout.steps).toHaveLength(0);
    expect(result.workout.warnings.join(' ')).toContain('durée absente ou invalide');
  });

  it('does not expand a repetition group beyond the configured safety limit', () => {
    const result = mapFinalSurgeWorkout({ Title: 'Repeat limit' }, { target_options: [{ sport: 'cycling', target: 'power', steps: [
      { type: 'repeat', repeats: 51, data: [
        { type: 'step', durationType: 'TIME', duration: '1:00', target: power(80) },
      ] },
    ] }] });
    expect(result.workout.steps).toHaveLength(0);
    expect(result.workout.warnings.join(' ')).toContain('dépasse la limite de 50');
  });

  it('does not invent a target for malformed repetition groups', () => {
    const result = mapFinalSurgeWorkout({ Title: 'Bad repeat' }, { target_options: [{ sport: 'cycling', target: 'power', steps: [
      { type: 'repeat', repeats: 0, data: [
        { type: 'step', durationType: 'TIME', duration: '1:00', target: power(80) },
      ] },
    ] }] });
    expect(result.workout.steps).toHaveLength(0);
    expect(result.workout.warnings.join(' ')).toContain('groupe de répétitions invalide');
  });
});

describe('isCyclingIntervalWorkout', () => {
  it('accepts a cycling workout with repeated intervals', () => {
    expect(isCyclingIntervalWorkout({ target_options: [{ sport: 'cycling', target: 'power', steps: [
      { type: 'step', durationType: 'TIME', duration: '10:00', target: power(60) },
      { type: 'repeat', repeats: 4, data: [
        { type: 'step', durationType: 'TIME', duration: '4:00', target: power(105) },
        { type: 'step', intensity: 'REST', durationType: 'TIME', duration: '2:00', target: power(50) },
      ] },
    ] }] })).toBe(true);
  });

  it('accepts a continuous Z2 cycling workout when its block has a defined power target', () => {
    expect(isCyclingIntervalWorkout({ target_options: [{ sport: 'cycling', target: 'power', steps: [
      { type: 'step', intensity: 'ACTIVE', durationType: 'TIME', duration: '90:00', target: power(65) },
    ] }] })).toBe(true);
  });

  it('accepts watt targets in W without filtering their numeric values', () => {
    expect(isCyclingIntervalWorkout({ target_options: [{ sport: 'cycling', target: 'power', steps: [
      { type: 'step', durationType: 'TIME', duration: '10:00', target: [{ targetType: 'power', targetOption: 'absolute', unit: 'W', targetLow: 12, targetHigh: 34 }] },
      { type: 'step', durationType: 'TIME', duration: '20:00', target: [{ targetType: 'power', targetOption: 'absolute', unit: 'W', targetLow: 0, targetHigh: 0 }] },
    ] }] })).toBe(true);
  });

  it('accepts a No Target recovery step inside a repeated cycling workout', () => {
    const builder = { target_options: [{ sport: 'Bike - Interval', target: 'power', steps: [
      { type: 'step', durationType: 'TIME', duration: '10:00', target: power(60) },
      { type: 'repeat', repeats: 2, data: [
        { type: 'step', durationType: 'TIME', duration: '5:00', target: power(90) },
        { type: 'step', durationType: 'TIME', duration: '2:00', target: [] },
      ] },
    ] }] };
    expect(isCyclingIntervalWorkout(builder)).toBe(true);
    const mapped = mapFinalSurgeWorkout({ Title: 'Free recovery' }, builder);
    expect(mapped.workout.steps).toHaveLength(5);
    expect(mapped.workout.steps[2]).toMatchObject({ durationS: 120, target: { kind: 'free' } });
  });

  it('accepts Final Surge explicit No Target descriptors', () => {
    expect(isCyclingIntervalWorkout({ target_options: [{ sport: 'cycling', target: 'power', steps: [
      { type: 'step', durationType: 'TIME', duration: '2:00', target: [{ targetType: 'none', targetOption: 'No Target' }] },
    ] }] })).toBe(true);
  });

  it('accepts a repeated workout when every step has a power target', () => {
    expect(isCyclingIntervalWorkout({ target_options: [{ sport: 'cycling', target: 'power', steps: [
      { type: 'repeat', repeats: 2, data: [
        { type: 'step', durationType: 'TIME', duration: '10:00', target: [{ targetType: 'power', unit: 'W', targetLow: 12, targetHigh: 34 }] },
        { type: 'step', durationType: 'TIME', duration: '20:00', target: [{ targetType: 'power', unit: 'W', targetLow: 12, targetHigh: 243 }] },
      ] },
    ] }] })).toBe(true);
  });

  it('rejects a free cycling workout without a power target', () => {
    expect(isCyclingIntervalWorkout({ target_options: [{ sport: 'cycling', target: 'power', steps: [
      { type: 'step', durationType: 'TIME', duration: '90:00', target: [{ targetType: 'heartRate', targetLow: 120, targetHigh: 130 }] },
    ] }] })).toBe(false);
  });

  it('rejects running and swimming interval workouts', () => {
    for (const sport of ['running', 'swimming']) {
      expect(isCyclingIntervalWorkout({ target_options: [{ sport, target: 'power', steps: [
        { type: 'repeat', repeats: 5, data: [
          { type: 'step', durationType: 'TIME', duration: '4:00', target: power(105) },
          { type: 'step', intensity: 'REST', durationType: 'TIME', duration: '2:00', target: power(50) },
        ] },
      ] }] })).toBe(false);
    }
  });

  it('accepts consecutive cycling work steps with distinct targets', () => {
    expect(isCyclingIntervalWorkout({ target_options: [{ sport: 'bike', target: 'power', steps: [
      { type: 'step', durationType: 'TIME', duration: '5:00', target: power(90) },
      { type: 'step', durationType: 'TIME', duration: '5:00', target: power(105) },
    ] }] })).toBe(true);
  });

  it('rejects an unknown sport rather than guessing', () => {
    expect(isCyclingIntervalWorkout({ target_options: [{ sport: 'running', target: 'pace', steps: [
      { type: 'step', durationType: 'TIME', duration: '5:00', target: power(90) },
      { type: 'step', durationType: 'TIME', duration: '5:00', target: power(105) },
    ] }] })).toBe(false);
  });

  it('accepts Final Surge sport labels containing bike, such as Bike - Interval', () => {
    const builder = { target_options: [{ sport: 'Bike - Interval', target: 'power', steps: [
      { type: 'step', durationType: 'TIME', duration: '10:00', target: [{ targetType: 'power', targetOption: 'absolute', unit: 'W', targetLow: 12, targetHigh: 34 }] },
      { type: 'repeat', repeats: 2, data: [
        { type: 'step', durationType: 'TIME', duration: '20:00', target: [{ targetType: 'power', targetOption: 'absolute', unit: 'W', targetLow: 12, targetHigh: 243 }] },
      ] },
    ] }] };
    expect(isCyclingIntervalWorkout(builder)).toBe(true);
    const mapped = mapFinalSurgeWorkout({ Title: 'Bike intervals' }, builder);
    expect(mapped.workout.steps).toHaveLength(3);
    expect(mapped.workout.steps[0]).toMatchObject({ target: { kind: 'watts', from: 12, to: 34 }, targetRange: true });
  });

  it('preserves explicit power and cadence bands instead of collapsing them to midpoints', () => {
    const result = mapFinalSurgeWorkout({ Title: 'Power and cadence ranges' }, { target_options: [{ sport: 'cycling', target: 'power', steps: [
      { type: 'step', durationType: 'TIME', duration: '15:00', target: [
        { targetType: 'power', targetOption: 'percentFTP', targetLow: 70, targetHigh: 75 },
        { targetType: 'cadence', targetOption: 'rpm', targetLow: 90, targetHigh: 95 },
      ] },
    ] }] });
    expect(result.workout.steps[0]).toMatchObject({
      target: { kind: 'ftp', from: 0.7, to: 0.75 }, targetRange: true,
      cadenceRpm: 90, cadenceRpmTo: 95,
    });
  });
});


describe('diagnoseFinalSurgeWorkout', () => {
  it('ignores non-cycling options without inspecting their workout structure', () => {
    const diagnostic = diagnoseFinalSurgeWorkout({ target_options: [{ sport: 'running', steps: [
      { type: 'step', durationType: 'TIME', duration: '5:00', target: power(90) },
    ] }] });
    expect(diagnostic).toEqual({ accepted: false, reason: 'no-cycling-option', stepCount: 0 });
  });

  it('reports unsupported cycling targets without changing the existing filter decision', () => {
    const builder = { target_options: [{ sport: 'cycling', steps: [
      { type: 'step', durationType: 'TIME', duration: '10:00', target: [{ targetType: 'heartRate', targetLow: 120, targetHigh: 130 }] },
    ] }] };
    expect(diagnoseFinalSurgeWorkout(builder)).toEqual({
      accepted: false, reason: 'unsupported-step-or-target', sport: 'cycling', stepCount: 1,
    });
    expect(isCyclingIntervalWorkout(builder)).toBe(false);
  });

  it('reports accepted cycling workouts and their step count', () => {
    const builder = { target_options: [{ sport: 'Bike - Interval', steps: [
      { type: 'step', durationType: 'TIME', duration: '10:00', target: power(60) },
      { type: 'repeat', repeats: 3, data: [
        { type: 'step', durationType: 'TIME', duration: '1:00', target: power(100) },
      ] },
    ] }] };
    expect(diagnoseFinalSurgeWorkout(builder)).toEqual({ accepted: true, sport: 'Bike - Interval', stepCount: 4 });
  });
});


describe('Final Surge Workout Builder power_threshold format', () => {
  const builder = {
    target_options: [{
      name: "3x3' FORCE+6X1'/1' +6X15\"/45' VO2",
      sport: 'cycling',
      target: 'power',
      steps: [
        { type: 'step', intensity: 'WARMUP', durationType: 'TIME', duration: '15:00', target: [
          { targetType: 'power_threshold', targetLow: '70', targetHigh: '75' },
          { targetType: 'cadence', targetLow: '90', targetHigh: '95' },
        ] },
        { type: 'repeat', repeats: 1, data: [
          ...[90, 95, 100, 105].map((cadence) => ({ type: 'step', intensity: 'ACTIVE', durationType: 'TIME', duration: '1:00', target: [
            { targetType: 'power_threshold', targetLow: '75', targetHigh: '80' },
            { targetType: 'cadence', targetLow: String(cadence), targetHigh: String(cadence) },
          ] })),
        ] },
        { type: 'step', intensity: 'ACTIVE', durationType: 'TIME', duration: '2:00', target: [
          { targetType: 'power_threshold', targetLow: '50', targetHigh: '60' },
          { targetType: 'open', targetOption: '', targetLow: '0', targetHigh: '0' },
        ] },
        { type: 'repeat', repeats: 3, data: [
          { type: 'step', durationType: 'TIME', duration: '3:00', target: [
            { targetType: 'power_threshold', targetLow: '85', targetHigh: '90' },
            { targetType: 'cadence', targetLow: '60', targetHigh: '65' },
          ] },
          { type: 'step', durationType: 'TIME', duration: '1:00', target: [
            { targetType: 'power_threshold', targetLow: '50', targetHigh: '60' },
            { targetType: 'cadence', targetLow: '90', targetHigh: '95' },
          ] },
        ] },
        { type: 'step', durationType: 'TIME', duration: '2:00', target: [
          { targetType: 'power_threshold', targetLow: '50', targetHigh: '60' },
          { targetType: 'cadence', targetLow: '90', targetHigh: '95' },
        ] },
        { type: 'repeat', repeats: 6, data: [
          { type: 'step', durationType: 'TIME', duration: '1:00', target: [
            { targetType: 'power_threshold', targetLow: '100', targetHigh: '105' },
            { targetType: 'cadence', targetLow: '90', targetHigh: '95' },
          ] },
          { type: 'step', durationType: 'TIME', duration: '1:00', target: [
            { targetType: 'power_threshold', targetLow: '45', targetHigh: '55' },
            { targetType: 'cadence', targetLow: '90', targetHigh: '95' },
          ] },
        ] },
        { type: 'step', durationType: 'TIME', duration: '2:00', target: [
          { targetType: 'power_threshold', targetLow: '50', targetHigh: '60' },
          { targetType: 'open', targetOption: '', targetLow: '0', targetHigh: '0' },
        ] },
        { type: 'repeat', repeats: 6, data: [
          { type: 'step', durationType: 'TIME', duration: '00:15', target: [
            { targetType: 'power_threshold', targetLow: '115', targetHigh: '120' },
            { targetType: 'open', targetOption: '', targetLow: '0', targetHigh: '0' },
          ] },
          { type: 'step', durationType: 'TIME', duration: '00:45', target: [
            { targetType: 'power_threshold', targetLow: '45', targetHigh: '55' },
            { targetType: 'open', targetOption: '', targetLow: '0', targetHigh: '0' },
          ] },
        ] },
        { type: 'step', intensity: 'COOLDOWN', durationType: 'TIME', duration: '5:00', target: [
          { targetType: 'power_threshold', targetLow: '50', targetHigh: '60' },
          { targetType: 'open', targetOption: '', targetLow: '0', targetHigh: '0' },
        ] },
      ],
    }],
  };

  it('accepts and correctly maps the real Final Surge power_threshold targets and repeated steps', () => {
    expect(diagnoseFinalSurgeWorkout(builder)).toEqual({
      accepted: true, sport: 'cycling', stepCount: 39,
    });

    const result = mapFinalSurgeWorkout({ Title: '3x3 FORCE + VO2' }, builder);
    expect(result.workout.steps).toHaveLength(39);
    expect(result.workout.steps[0]).toMatchObject({
      kind: 'warmup', durationS: 900, target: { kind: 'ftp', from: 0.725, to: 0.725 },
      cadenceRpm: 90, cadenceRpmTo: 95,
    });
    expect(result.workout.steps[1]).toMatchObject({
      kind: 'steady', durationS: 60, target: { kind: 'ftp', from: 0.75, to: 0.8 },
      targetRange: true, cadenceRpm: 90,
    });
    expect(result.workout.steps[5]).toMatchObject({
      durationS: 120, target: { kind: 'ftp', from: 0.5, to: 0.6 },
    });
    expect(result.workout.steps[26]).toMatchObject({
      durationS: 15, target: { kind: 'ftp', from: 1.15, to: 1.2 },
    });
    expect(result.workout.warnings).toEqual([
      "Un groupe de 1 répétitions a été déplié en étapes individuelles pour l'exécution.",
      "Un groupe de 3 répétitions a été déplié en étapes individuelles pour l'exécution.",
      "Un groupe de 6 répétitions a été déplié en étapes individuelles pour l'exécution.",
    ]);
  });
});

import { describe, expect, it } from 'vitest';
import type { Workout, WorkoutStep } from './model';
import { NOLIO_MAX_STEPS, NolioConversionError, toNolioWorkout } from './nolio';

const workout = (steps: WorkoutStep[], extra: Partial<Workout> = {}): Workout => ({ name: 'T', steps, messages: [], warnings: [], ...extra });
const ftp = (from: number, to = from): WorkoutStep['target'] => ({ kind: 'ftp', from, to });

describe('séance au format Nolio', () => {
  it('regroupe les répétitions et écrit les % de FTP', () => {
    const on: WorkoutStep = { kind: 'on', durationS: 180, target: ftp(1.05) };
    const off: WorkoutStep = { kind: 'off', durationS: 120, target: ftp(0.5) };
    expect(toNolioWorkout(workout([on, off, on, off, on, off])).workout).toEqual([
      {
        kind: 'repeat', times: 3, steps: [
          { kind: 'step', duration: { value: 180, unit: 's' }, targets: [{ type: 'metric', metric: 'FTP', percent: 105 }], intensity: 'work' },
          { kind: 'step', duration: { value: 120, unit: 's' }, targets: [{ type: 'metric', metric: 'FTP', percent: 50 }], intensity: 'rest' },
        ],
      },
    ]);
  });

  it('distingue rampe (montante, descendante) et plage de puissance', () => {
    const nodes = toNolioWorkout(workout([
      { kind: 'warmup', durationS: 600, target: ftp(0.4, 0.75) },
      { kind: 'steady', durationS: 600, target: ftp(0.9, 0.95), targetRange: true },
      { kind: 'cooldown', durationS: 300, target: ftp(0.7, 0.4) },
    ])).workout;
    expect(nodes).toMatchObject([
      { intensity: 'ramp_up', targets: [{ percent: 40, percent_max: 75 }] },
      { intensity: 'work', targets: [{ percent: 90, percent_max: 95 }] },
      { intensity: 'ramp_down', targets: [{ percent: 40, percent_max: 70 }] },
    ]);
  });

  it('écrit les watts, la cadence, le palier libre et l’effort maximal', () => {
    const out = toNolioWorkout(workout([
      { kind: 'steady', durationS: 60, target: { kind: 'watts', from: 250, to: 250 }, cadenceRpm: 85, cadenceRpmTo: 95 },
      { kind: 'free', durationS: 60, target: { kind: 'free' } },
      { kind: 'max', durationS: 15, target: { kind: 'free' } },
    ], { messages: [{ atS: 0, text: 'Allez', durationS: 5 }] }));
    expect(out.workout).toMatchObject([
      { targets: [{ type: 'raw', value: 250, unit: 'W' }, { type: 'raw', value: 85, value_max: 95, unit: 'rpm' }] },
      { targets: [{ type: 'no_target' }], intensity: 'freeride' },
      { targets: [{ type: 'no_target' }], intensity: 'max_effort' },
    ]);
    expect(out.notes).toEqual(['Les efforts maximaux partent sans consigne de puissance.', 'Les messages texte de la séance ne sont pas envoyés.']);
  });

  it('refuse une séance vide ou trop longue', () => {
    expect(() => toNolioWorkout(workout([]))).toThrow(NolioConversionError);
    const steps = Array.from({ length: NOLIO_MAX_STEPS + 1 }, (): WorkoutStep => ({ kind: 'steady', durationS: 1, target: ftp(0.5) }));
    expect(() => toNolioWorkout(workout(steps))).toThrow(/plus de 300/);
  });
});

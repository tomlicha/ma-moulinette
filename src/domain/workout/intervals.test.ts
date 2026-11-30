import { describe, expect, it } from 'vitest';
import type { Workout, WorkoutStep } from './model';
import { groupRepeats } from './group-repeats';
import { IntervalsConversionError, intervalsDuration, toIntervalsText } from './intervals';

const ftp = (durationS: number, v: number, extra: Partial<WorkoutStep> = {}): WorkoutStep => ({ kind: 'steady', durationS, target: { kind: 'ftp', from: v, to: v }, ...extra });
const workout = (steps: WorkoutStep[], messages: Workout['messages'] = []): Workout => ({ name: 'Test', steps, messages, warnings: [] });

describe('séance au format texte d’intervals.icu', () => {
  it('écrit les durées comme intervals.icu les lit', () => {
    expect(intervalsDuration(300)).toBe('5m');
    expect(intervalsDuration(90)).toBe('1m30s');
    expect(intervalsDuration(3600)).toBe('1h');
    expect(intervalsDuration(3900)).toBe('1h5m');
  });

  it('écrit un palier en % de FTP, en watts, une bande et une rampe', () => {
    const { text } = toIntervalsText(workout([
      ftp(600, 0.55),
      { kind: 'steady', durationS: 300, target: { kind: 'watts', from: 250, to: 250 } },
      { kind: 'steady', durationS: 300, target: { kind: 'ftp', from: 0.95, to: 1.05 }, targetRange: true },
      { kind: 'warmup', durationS: 480, target: { kind: 'ftp', from: 0.5, to: 0.75 } },
    ]));
    expect(text).toBe(['- 10m 55%', '- 5m 250w', '- 5m 95-105%', '- 8m ramp 50-75%'].join('\n'));
  });

  it('ajoute la cadence, et écrit un palier libre', () => {
    const { text } = toIntervalsText(workout([ftp(300, 0.9, { cadenceRpm: 90 }), ftp(300, 0.9, { cadenceRpm: 85, cadenceRpmTo: 95 }), { kind: 'free', durationS: 120, target: { kind: 'free' } }]));
    expect(text).toBe(['- 5m 90% 90rpm', '- 5m 90% 85-95rpm', '- 2m freeride'].join('\n'));
  });

  it('regroupe les répétitions', () => {
    const rep = [ftp(300, 1), ftp(180, 0.5)];
    const { text } = toIntervalsText(workout([ftp(600, 0.6), ...rep, ...rep, ...rep, ftp(300, 0.4)]));
    expect(text).toBe(['- 10m 60%', '', '3x', '- 5m 100%', '- 3m 50%', '', '- 5m 40%'].join('\n'));
  });

  it('ne regroupe pas des étapes qui diffèrent', () => {
    expect(groupRepeats([ftp(60, 1), ftp(60, 1.1), ftp(60, 1)]).map((g) => g.reps)).toEqual([1, 1, 1]);
  });

  it('dit ce qui ne passe pas', () => {
    const { notes } = toIntervalsText(workout([ftp(60, 1), { kind: 'max', durationS: 30, target: { kind: 'free' } }], [{ atS: 0, text: 'Go', durationS: 5 }]));
    expect(notes).toHaveLength(3);
  });

  it('refuse une séance vide ou démesurée', () => {
    expect(() => toIntervalsText(workout([]))).toThrow(IntervalsConversionError);
    expect(() => toIntervalsText(workout(Array.from({ length: 301 }, (_, i) => ftp(60 + i, 0.5))))).toThrow(IntervalsConversionError);
  });
});

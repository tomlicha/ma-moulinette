import { describe, expect, it } from 'vitest';
import { blocksToWorkout } from './blocks';
import { GARMIN_MAX_STEPS, GarminConversionError, toGarminWorkout, type GarminRepeatStep, type GarminWorkoutStep } from './garmin';
import type { Workout } from './model';

const FTP = 200;
const only = (steps: Workout['steps']): Workout => ({ name: 'T', steps, messages: [], warnings: [] });
const first = (w: ReturnType<typeof toGarminWorkout>) => w.workout.segments[0].steps[0] as GarminWorkoutStep;

describe('toGarminWorkout', () => {
  it('envoie une séance de vélo avec l’identité de l’application', () => {
    const { workout } = toGarminWorkout(only([{ kind: 'steady', durationS: 300, target: { kind: 'ftp', from: 1, to: 1 } }]), FTP);
    expect(workout).toMatchObject({ sport: 'CYCLING', workoutProvider: 'Ma Moulinette', workoutSourceId: 'Ma Moulinette', isSessionTransitionEnabled: false });
    expect(workout.segments[0].segmentOrder).toBe(1);
    expect(workout.workoutProvider.length).toBeLessThanOrEqual(20);
  });

  it('transforme une consigne en % de FTP en plage de watts', () => {
    const step = first(toGarminWorkout(only([{ kind: 'steady', durationS: 300, target: { kind: 'ftp', from: 0.9, to: 0.9 } }]), FTP));
    expect(step).toMatchObject({ intensity: 'ACTIVE', durationType: 'TIME', durationValue: 300, targetType: 'POWER', targetValueLow: 175, targetValueHigh: 185 });
  });

  it('garde les watts tels quels et n’exige pas de FTP', () => {
    const step = first(toGarminWorkout(only([{ kind: 'steady', durationS: 60, target: { kind: 'watts', from: 250, to: 250 } }]), 0));
    expect(step.targetValueLow).toBe(243);
    expect(step.targetValueHigh).toBe(258);
  });

  it('refuse une consigne en FTP quand la FTP est inconnue', () => {
    expect(() => toGarminWorkout(only([{ kind: 'steady', durationS: 60, target: { kind: 'ftp', from: 1, to: 1 } }]), 0)).toThrow(GarminConversionError);
  });

  it('refuse une séance vide', () => {
    expect(() => toGarminWorkout(only([]), FTP)).toThrow('aucune étape');
  });

  it('découpe une rampe en paliers d’une minute et le dit', () => {
    const r = toGarminWorkout(only([{ kind: 'ramp', durationS: 300, target: { kind: 'ftp', from: 0.5, to: 1 } }]), FTP);
    const steps = r.workout.segments[0].steps as GarminWorkoutStep[];
    expect(steps).toHaveLength(5);
    expect(steps.reduce((t, s) => t + s.durationValue, 0)).toBe(300);
    const mids = steps.map((s) => (s.targetValueLow! + s.targetValueHigh!) / 2);
    expect(mids).toEqual([...mids].sort((a, b) => a - b));
    expect(mids[0]!).toBeLessThan(mids[4]!);
    expect(r.notes.join(' ')).toMatch(/rampe/);
  });

  it('garde la somme des durées d’une rampe qui ne tombe pas juste', () => {
    const r = toGarminWorkout(only([{ kind: 'ramp', durationS: 250, target: { kind: 'ftp', from: 0.5, to: 1 } }]), FTP);
    expect((r.workout.segments[0].steps as GarminWorkoutStep[]).reduce((t, s) => t + s.durationValue, 0)).toBe(250);
  });

  it('envoie une plage de consigne telle quelle, sans la découper', () => {
    const r = toGarminWorkout(only([{ kind: 'steady', durationS: 600, target: { kind: 'ftp', from: 0.8, to: 0.9 }, targetRange: true }]), FTP);
    expect(r.workout.segments[0].steps).toHaveLength(1);
    expect(first(r)).toMatchObject({ targetValueLow: 160, targetValueHigh: 180 });
  });

  it('traduit les types de palier en intensités Garmin', () => {
    const kinds = ['warmup', 'cooldown', 'off', 'on'] as const;
    const steps = kinds.map((kind) => ({ kind, durationS: 60, target: { kind: 'ftp' as const, from: 0.6, to: 0.6 } }));
    expect(toGarminWorkout(only(steps), FTP).workout.segments[0].steps.map((s) => (s as GarminWorkoutStep).intensity)).toEqual(['WARMUP', 'COOLDOWN', 'RECOVERY', 'INTERVAL']);
  });

  it('un palier libre devient une cible ouverte', () => {
    const step = first(toGarminWorkout(only([{ kind: 'free', durationS: 120, target: { kind: 'free' } }]), FTP));
    expect(step).toMatchObject({ targetType: 'OPEN', targetValueLow: null, targetValueHigh: null, durationValue: 120 });
  });

  it('ajoute la cadence en cible secondaire, seulement avec une cible de puissance', () => {
    const r = toGarminWorkout(only([
      { kind: 'steady', durationS: 60, target: { kind: 'ftp', from: 1, to: 1 }, cadenceRpm: 90, cadenceRpmTo: 100 },
      { kind: 'free', durationS: 60, target: { kind: 'free' }, cadenceRpm: 90 },
    ]), FTP);
    const [a, b] = r.workout.segments[0].steps as GarminWorkoutStep[];
    expect(a).toMatchObject({ secondaryTargetType: 'CADENCE', secondaryTargetValueLow: 90, secondaryTargetValueHigh: 100 });
    expect(b).toMatchObject({ secondaryTargetType: null, secondaryTargetValueLow: null });
  });

  it('numérote les étapes dans l’ordre, répétition comprise', () => {
    const w = blocksToWorkout('x', undefined, [
      { type: 'warmup', durationS: 300, from: 0.5, to: 0.7 },
      { type: 'intervals', repeat: 4, onS: 30, offS: 30, onPower: 1.2, offPower: 0.5 },
      { type: 'cooldown', durationS: 300, from: 0.6, to: 0.5 },
    ]);
    const steps = toGarminWorkout(w, FTP).workout.segments[0].steps;
    const orders: number[] = [];
    for (const s of steps) {
      orders.push(s.stepOrder);
      if (s.type === 'WorkoutRepeatStep') orders.push(...s.steps.map((c) => c.stepOrder));
    }
    expect(orders).toEqual([...orders].sort((a, b) => a - b));
    expect(new Set(orders).size).toBe(orders.length);
  });

  it('regroupe les intervalles identiques en une étape de répétition', () => {
    const w = blocksToWorkout('x', undefined, [{ type: 'intervals', repeat: 20, onS: 30, offS: 30, onPower: 1.2, offPower: 0.5 }]);
    const steps = toGarminWorkout(w, FTP).workout.segments[0].steps;
    expect(steps).toHaveLength(1);
    const repeat = steps[0] as GarminRepeatStep;
    expect(repeat).toMatchObject({ type: 'WorkoutRepeatStep', repeatType: 'REPEAT_UNTIL_STEPS_CMPLT', repeatValue: 20 });
    expect(repeat.steps.map((s) => s.intensity)).toEqual(['INTERVAL', 'RECOVERY']);
  });

  it('ne regroupe pas des intervalles qui diffèrent', () => {
    const a = { kind: 'on' as const, durationS: 30, target: { kind: 'ftp' as const, from: 1.2, to: 1.2 } };
    const b = { kind: 'off' as const, durationS: 30, target: { kind: 'ftp' as const, from: 0.5, to: 0.5 } };
    const steps = toGarminWorkout(only([a, b, { ...a, durationS: 45 }, b]), FTP).workout.segments[0].steps;
    expect(steps.every((s) => s.type === 'WorkoutStep')).toBe(true);
    expect(steps).toHaveLength(4);
  });

  it('refuse une séance de plus de 100 étapes, et passe sous la limite grâce aux répétitions', () => {
    const odd = Array.from({ length: GARMIN_MAX_STEPS + 1 }, (_, i) => ({ kind: 'steady' as const, durationS: 60, target: { kind: 'watts' as const, from: 100 + i, to: 100 + i } }));
    expect(() => toGarminWorkout(only(odd), FTP)).toThrow(/100 étapes/);
    const many = blocksToWorkout('x', undefined, [{ type: 'intervals', repeat: 60, onS: 20, offS: 20, onPower: 1, offPower: 0.5 }]);
    expect(() => toGarminWorkout(many, FTP)).not.toThrow();
  });

  it('borne le nom et la description, et signale ce qui n’est pas envoyé', () => {
    const w: Workout = { name: 'N'.repeat(200), description: 'D'.repeat(2000), steps: [{ kind: 'steady', durationS: 60, target: { kind: 'ftp', from: 1, to: 1 } }], messages: [{ atS: 0, text: 'Allez', durationS: 5 }], warnings: [] };
    const r = toGarminWorkout(w, FTP);
    expect(r.workout.workoutName).toHaveLength(80);
    expect(r.workout.description).toHaveLength(1024);
    expect(r.notes.join(' ')).toMatch(/messages/);
    expect(r.notes.join(' ')).toMatch(/200 W/);
  });
});

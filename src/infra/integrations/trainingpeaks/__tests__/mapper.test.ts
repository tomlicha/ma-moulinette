import { describe, expect, it } from 'vitest';
import { diagnoseTrainingPeaksWorkout, mapTrainingPeaksWorkout } from '../mapper.ts';
import { echauffementEtRetour, endurance, palierRepete, plages } from './real-workouts.ts';

// Les cas `watts`, `heartrate` et distance sont construits à la main (non observés dans le compte d'essai) ; les séances de
// `real-workouts.ts` sont de vraies réponses TrainingPeaks anonymisées.
const structure = (metric: string, items: unknown[]) => ({ primaryLengthMetric: 'duration', primaryIntensityMetric: metric, structure: items });
const step = (name: string, seconds: number, min: number, max: number, intensityClass: string) => ({
  name, length: { value: seconds, unit: 'second' }, targets: [{ minValue: min, maxValue: max }], intensityClass,
});
const group = (repeats: number, steps: unknown[]) => ({ type: 'repetition', length: { value: repeats, unit: 'repetition' }, steps });
const single = (s: unknown) => ({ type: 'step', length: { value: 1, unit: 'repetition' }, steps: [s] });
const record = (over: Record<string, unknown> = {}) => ({
  workoutId: 987654321, workoutDay: '2026-11-26T00:00:00', title: 'Sweet spot', description: 'Tenir la cadence', workoutTypeValueId: 2,
  structure: structure('percentOfThresholdPower', [
    single(step('Échauffement', 600, 50, 60, 'warmUp')),
    group(3, [step('Effort', 480, 88, 94, 'active'), step('Repos', 180, 55, 55, 'rest')]),
    single(step('Retour au calme', 300, 60, 50, 'coolDown')),
  ]),
  ...over,
});

describe('mapTrainingPeaksWorkout', () => {
  it('déplie les répétitions et convertit les % de seuil en fractions de FTP', () => {
    const { workout, source } = mapTrainingPeaksWorkout(record());
    expect(workout.name).toBe('Sweet spot');
    expect(workout.steps).toHaveLength(1 + 3 * 2 + 1);
    expect(workout.steps[0]).toMatchObject({ kind: 'warmup', durationS: 600, target: { kind: 'ftp', from: 0.5, to: 0.6 } });
    expect(workout.steps[0]!.targetRange).toBeUndefined();
    expect(workout.steps[1]).toMatchObject({ kind: 'steady', durationS: 480, targetRange: true });
    expect(workout.steps[1]!.target).toMatchObject({ kind: 'ftp', from: 0.88, to: 0.94 });
    expect(workout.steps[2]).toMatchObject({ durationS: 180, target: { kind: 'ftp', from: 0.55, to: 0.55 } });
    expect(workout.steps[2]!.targetRange).toBeUndefined();
    expect(workout.steps.at(-1)).toMatchObject({ kind: 'cooldown', target: { kind: 'ftp', from: 0.6, to: 0.5 } });
    expect(source).toEqual({ provider: 'trainingpeaks', workoutKey: '987654321', scheduledAt: '2026-11-26' });
  });

  it('lit la structure sérialisée en texte et les cibles en watts', () => {
    const { workout } = mapTrainingPeaksWorkout(record({ structure: JSON.stringify(structure('watts', [single(step('Palier', 300, 200, 220, 'active'))])) }));
    expect(workout.steps[0]!.target).toEqual({ kind: 'watts', from: 200, to: 220 });
  });

  it('laisse libre une cible qui n’est pas en puissance, avec un avertissement', () => {
    const { workout } = mapTrainingPeaksWorkout(record({ structure: structure('heartrate', [single(step('Z2', 600, 120, 140, 'active'))]) }));
    expect(workout.steps[0]!.target).toEqual({ kind: 'free' });
    expect(workout.warnings.join(' ')).toMatch(/non exprimées en puissance/);
  });

  it('ignore une étape en distance sans en inventer la durée', () => {
    const km = { name: 'Côte', length: { value: 5, unit: 'kilometer' }, targets: [{ minValue: 90, maxValue: 90 }], intensityClass: 'active' };
    const { workout } = mapTrainingPeaksWorkout(record({ structure: structure('percentOfThresholdPower', [single(km), single(step('Palier', 300, 70, 70, 'active'))]) }));
    expect(workout.steps).toHaveLength(1);
    expect(workout.warnings.join(' ')).toMatch(/Étape 1 : durée non chronométrée/);
  });

  it('borne les répétitions démesurées', () => {
    const { workout } = mapTrainingPeaksWorkout(record({ structure: structure('percentOfThresholdPower', [group(500, [step('x', 10, 100, 100, 'active')])]) }), { maxRepeatCount: 20 });
    expect(workout.steps).toHaveLength(20);
    expect(workout.warnings.join(' ')).toMatch(/limité à 20/);
  });

  it('signale une structure absente', () => {
    const { workout } = mapTrainingPeaksWorkout({ workoutId: 1, title: 'Libre', workoutTypeValueId: 2 });
    expect(workout.steps).toEqual([]);
    expect(workout.warnings[0]).toMatch(/absente ou non reconnue/);
  });
});

describe('diagnoseTrainingPeaksWorkout', () => {
  it('accepte une séance vélo chronométrée avec cible de puissance', () => {
    expect(diagnoseTrainingPeaksWorkout(record())).toMatchObject({ accepted: true, stepCount: 8 });
  });
  it('refuse la course, la structure absente, la FC et les blocs sans puissance', () => {
    expect(diagnoseTrainingPeaksWorkout(record({ workoutTypeValueId: 3 }))).toMatchObject({ accepted: false, reason: 'not-cycling' });
    expect(diagnoseTrainingPeaksWorkout(record({ structure: null }))).toMatchObject({ accepted: false, reason: 'no-structure' });
    expect(diagnoseTrainingPeaksWorkout(record({ structure: structure('heartrate', [single(step('Z2', 600, 120, 140, 'active'))]) }))).toMatchObject({ accepted: false, reason: 'unsupported-metric' });
    expect(diagnoseTrainingPeaksWorkout(record({ structure: structure('watts', [single({ name: 'x', length: { value: 5, unit: 'kilometer' }, targets: [{ minValue: 200, maxValue: 200 }] })]) }))).toMatchObject({ accepted: false, reason: 'no-timed-power-step' });
  });
  it('accepte le vélo de montagne', () => {
    expect(diagnoseTrainingPeaksWorkout(record({ workoutTypeValueId: 8 })).accepted).toBe(true);
  });
});

describe('séances réelles TrainingPeaks (24/11/2026)', () => {
  const real = (w: { workoutTypeValueId: number; totalTimePlanned: number; structure: unknown }) => ({ workoutId: 1, workoutDay: '2026-11-27T00:00:00', title: 'Réelle', ...w });
  const total = (w: Parameters<typeof real>[0]) => mapTrainingPeaksWorkout(real(w)).workout.steps.reduce((s, x) => s + x.durationS, 0);

  it('une durée convertie égale à celle que TrainingPeaks a planifiée', () => {
    for (const w of [endurance, palierRepete, echauffementEtRetour, plages]) expect(total(w)).toBe(Math.round(w.totalTimePlanned * 3600));
  });

  it('endurance : un seul palier de 2 h à 66 % du FTP', () => {
    const { workout } = mapTrainingPeaksWorkout(real(endurance));
    expect(workout.steps).toEqual([{ kind: 'steady', durationS: 7200, target: { kind: 'ftp', from: 0.66, to: 0.66 } }]);
  });

  it('échauffement, 4 efforts répétés, retour au calme', () => {
    const { workout, } = mapTrainingPeaksWorkout(real(echauffementEtRetour));
    expect(workout.steps.map((s) => s.kind)).toEqual(['warmup', ...Array(8).fill('steady'), 'cooldown']);
    expect(workout.steps.filter((s) => s.durationS === 600)).toHaveLength(4);
    expect(workout.warnings).toEqual([]);
  });

  it('plages : rampes d’échauffement et de retour, bandes de consigne sur les paliers', () => {
    const { workout } = mapTrainingPeaksWorkout(real(plages));
    expect(workout.steps.map((s) => [s.kind, s.targetRange ?? false])).toEqual([['warmup', false], ['steady', true], ['steady', true], ['steady', true], ['cooldown', false]]);
    expect(workout.steps[0]!.target).toMatchObject({ kind: 'ftp', from: 0.5, to: 0.6 });
    expect(workout.steps[1]!.target).toMatchObject({ kind: 'ftp', from: 1.2, to: 1.6 });
  });

  it('toutes les séances réelles sont acceptées', () => {
    for (const w of [endurance, palierRepete, echauffementEtRetour, plages]) expect(diagnoseTrainingPeaksWorkout(real(w)).accepted).toBe(true);
  });
});

import { tr, trn } from '../../shared/i18n/tr';
import type { Workout, WorkoutStep } from './model';

/**
 * Séance au format de la Training API de Garmin Connect (un seul sport : le vélo). Pure : elle ne sait rien du réseau.
 * Ce que Garmin ne sait pas faire est dit dans `notes`, pour que le cycliste le voie avant l'envoi :
 * - une rampe devient une suite de paliers d'au plus `RAMP_SLICE_S` secondes (le format n'a pas de rampe) ;
 * - une consigne en fraction de FTP est envoyée en watts, d'après la FTP du cycliste au moment de l'envoi ;
 * - une séance de plus de `GARMIN_MAX_STEPS` étapes est refusée (limite de Garmin pour un seul sport).
 */

export const GARMIN_MAX_STEPS = 100;
export const RAMP_SLICE_S = 60;
/** Marge autour d'une consigne fixe : Garmin demande une plage de puissance, pas un point. */
const TOLERANCE = 0.03;
const PROVIDER = 'Ma Moulinette';

export class GarminConversionError extends Error {}

type Intensity = 'WARMUP' | 'COOLDOWN' | 'RECOVERY' | 'ACTIVE' | 'INTERVAL';

export interface GarminWorkoutStep {
  type: 'WorkoutStep';
  stepOrder: number;
  intensity: Intensity;
  description: string | null;
  durationType: 'TIME';
  durationValue: number;
  durationValueType: null;
  targetType: 'POWER' | 'OPEN';
  targetValue: null;
  targetValueLow: number | null;
  targetValueHigh: number | null;
  targetValueType: null;
  secondaryTargetType: 'CADENCE' | null;
  secondaryTargetValue: null;
  secondaryTargetValueLow: number | null;
  secondaryTargetValueHigh: number | null;
  secondaryTargetValueType: null;
  strokeType: null;
  drillType: null;
  equipmentType: null;
  exerciseCategory: null;
  exerciseName: null;
  weightValue: null;
  weightDisplayUnit: null;
}

export interface GarminRepeatStep {
  type: 'WorkoutRepeatStep';
  stepOrder: number;
  repeatType: 'REPEAT_UNTIL_STEPS_CMPLT';
  repeatValue: number;
  steps: GarminWorkoutStep[];
}

export interface GarminWorkout {
  workoutName: string;
  description: string;
  sport: 'CYCLING';
  workoutProvider: string;
  workoutSourceId: string;
  isSessionTransitionEnabled: false;
  segments: [{ segmentOrder: 1; sport: 'CYCLING'; steps: (GarminWorkoutStep | GarminRepeatStep)[] }];
}

/** Étape sans son rang : le rang se donne à la fin, une fois les répétitions repérées. */
type Draft = Omit<GarminWorkoutStep, 'stepOrder'>;

const INTENSITY: Record<WorkoutStep['kind'], Intensity> = {
  warmup: 'WARMUP', cooldown: 'COOLDOWN', off: 'RECOVERY', steady: 'ACTIVE', ramp: 'ACTIVE', on: 'INTERVAL', free: 'ACTIVE', max: 'INTERVAL',
};

const watts = (step: WorkoutStep, fraction: number, ftpW: number) => (step.target.kind === 'ftp' ? fraction * ftpW : fraction);

function draft(step: WorkoutStep, durationS: number, low: number | null, high: number | null): Draft {
  const power = low !== null && high !== null;
  const cadence = step.cadenceRpm;
  return {
    type: 'WorkoutStep', intensity: INTENSITY[step.kind], description: null,
    durationType: 'TIME', durationValue: Math.round(durationS), durationValueType: null,
    targetType: power ? 'POWER' : 'OPEN', targetValue: null, targetValueLow: low, targetValueHigh: high, targetValueType: null,
    // Cadence : cible secondaire, permise en vélo quand la cible principale n'est pas « libre ».
    secondaryTargetType: power && cadence ? 'CADENCE' : null, secondaryTargetValue: null,
    secondaryTargetValueLow: power && cadence ? Math.round(cadence) : null,
    secondaryTargetValueHigh: power && cadence ? Math.round(step.cadenceRpmTo ?? cadence) : null,
    secondaryTargetValueType: null,
    strokeType: null, drillType: null, equipmentType: null, exerciseCategory: null, exerciseName: null, weightValue: null, weightDisplayUnit: null,
  };
}

/** Un palier de notre séance, en une ou plusieurs étapes Garmin ; `ramped` dit si une rampe a été découpée. */
function convertStep(step: WorkoutStep, ftpW: number): { drafts: Draft[]; ramped: boolean } {
  const t = step.target;
  if (t.kind === 'free') return { drafts: [draft(step, step.durationS, null, null)], ramped: false };
  const band = (a: number, b: number) => [Math.round(Math.min(a, b)), Math.round(Math.max(a, b))] as const;
  const around = (w: number) => band(w * (1 - TOLERANCE), w * (1 + TOLERANCE));
  if (step.targetRange) {
    const [low, high] = band(watts(step, t.from, ftpW), watts(step, t.to, ftpW));
    return { drafts: [draft(step, step.durationS, low, high)], ramped: false };
  }
  if (t.from === t.to) {
    const [low, high] = around(watts(step, t.from, ftpW));
    return { drafts: [draft(step, step.durationS, low, high)], ramped: false };
  }
  const slices = Math.max(2, Math.ceil(step.durationS / RAMP_SLICE_S));
  const drafts: Draft[] = [];
  let left = step.durationS;
  for (let i = 0; i < slices; i++) {
    const length = i === slices - 1 ? left : Math.round(step.durationS / slices);
    left -= length;
    const fraction = t.from + ((t.to - t.from) * (i + 0.5)) / slices;
    const [low, high] = around(watts(step, fraction, ftpW));
    drafts.push(draft(step, length, low, high));
  }
  return { drafts, ramped: true };
}

const sameDraft = (a: Draft[], b: Draft[]) => JSON.stringify(a) === JSON.stringify(b);

/**
 * Convertit la séance. Les paires effort/récupération identiques et consécutives deviennent une étape de répétition :
 * c'est ce qui garde une séance de 20 × 30 s sous la limite de 100 étapes.
 */
export function toGarminWorkout(workout: Workout, ftpW: number): { workout: GarminWorkout; notes: string[] } {
  if (!workout.steps.length) throw new GarminConversionError(tr('La séance ne contient aucune étape.'));
  if (workout.steps.some((s) => s.target.kind === 'ftp') && !(ftpW > 0)) throw new GarminConversionError(tr('La FTP du cycliste est nécessaire pour envoyer cette séance.'));

  const notes: string[] = [];
  let ramps = 0;
  const converted = workout.steps.map((s) => {
    const c = convertStep(s, ftpW);
    if (c.ramped) ramps++;
    return c.drafts;
  });

  type Item = { repeat: number; drafts: Draft[] };
  const items: Item[] = [];
  for (let i = 0; i < converted.length; i++) {
    const on = workout.steps[i]!;
    const off = workout.steps[i + 1];
    if (on.kind === 'on' && off?.kind === 'off') {
      const pair = [...converted[i]!, ...converted[i + 1]!];
      let repeat = 1;
      while (converted[i + 2 * repeat] && converted[i + 2 * repeat + 1] && sameDraft([...converted[i + 2 * repeat]!, ...converted[i + 2 * repeat + 1]!], pair)) repeat++;
      if (repeat > 1) {
        items.push({ repeat, drafts: pair });
        i += 2 * repeat - 1;
        continue;
      }
    }
    for (const d of converted[i]!) items.push({ repeat: 1, drafts: [d] });
  }

  let order = 0;
  const steps: (GarminWorkoutStep | GarminRepeatStep)[] = [];
  for (const item of items) {
    if (item.repeat === 1) {
      steps.push({ ...item.drafts[0]!, stepOrder: ++order });
      continue;
    }
    const stepOrder = ++order;
    steps.push({ type: 'WorkoutRepeatStep', stepOrder, repeatType: 'REPEAT_UNTIL_STEPS_CMPLT', repeatValue: item.repeat, steps: item.drafts.map((d) => ({ ...d, stepOrder: ++order })) });
  }
  if (order > GARMIN_MAX_STEPS) throw new GarminConversionError(tr('Garmin accepte {GARMIN_MAX_STEPS} étapes au plus par séance ; celle-ci en demande {order}.', { GARMIN_MAX_STEPS, order }));

  if (ramps) notes.push(trn(ramps, '{n} rampe deviendra une suite de paliers d’une minute chez Garmin.', '{n} rampes deviendront des paliers d’une minute chez Garmin.'));
  if (workout.steps.some((s) => s.target.kind === 'ftp')) notes.push(tr('Les puissances sont envoyées en watts, d’après ta FTP de {ftpW} W.', { ftpW: Math.round(ftpW) }));
  if (workout.messages.length) notes.push(tr('Les messages affichés pendant la séance ne sont pas envoyés.'));

  return {
    workout: {
      workoutName: workout.name.slice(0, 80),
      description: (workout.description ?? '').slice(0, 1024),
      sport: 'CYCLING', workoutProvider: PROVIDER, workoutSourceId: PROVIDER, isSessionTransitionEnabled: false,
      segments: [{ segmentOrder: 1, sport: 'CYCLING', steps }],
    },
    notes,
  };
}

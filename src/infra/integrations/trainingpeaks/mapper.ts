import { tr } from '../../../shared/i18n/tr';
import type { StepKind, Target, Workout, WorkoutStep } from '../../../domain/workout/model.ts';
import type { MappedTrainingPeaksWorkout, TrainingPeaksMapperOptions, TrainingPeaksRecord } from './types.ts';

const DEFAULT_MAX_REPEAT = 50;
const DEFAULT_MAX_STEPS = 2_000;
/** Types de séance TrainingPeaks : 2 = vélo, 8 = vélo de montagne. */
const BIKE_TYPE_IDS = [2, 8];
const POWER_PERCENT_METRICS = ['percentofthresholdpower', 'percentofftp'];
const POWER_WATT_METRICS = ['watts', 'power'];
type RecordLike = Record<string, unknown>;

const isRecord = (value: unknown): value is RecordLike => value !== null && typeof value === 'object' && !Array.isArray(value);
const num = (value: unknown): number | undefined => {
  const n = typeof value === 'string' && value.trim() ? Number(value) : value;
  return typeof n === 'number' && Number.isFinite(n) ? n : undefined;
};
function text(value: unknown): string | undefined {
  if (typeof value === 'string' && value.trim()) return value.trim();
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  return undefined;
}

/** Le champ `structure` d'une séance est un objet, ou le même objet sérialisé en texte. */
function readStructure(record: TrainingPeaksRecord): { metric: string; items: unknown[] } | undefined {
  let raw: unknown = record.structure;
  if (typeof raw === 'string') {
    try { raw = JSON.parse(raw); } catch { return undefined; }
  }
  if (!isRecord(raw) || !Array.isArray(raw.structure)) return undefined;
  return { metric: (text(raw.primaryIntensityMetric) ?? '').toLowerCase(), items: raw.structure };
}

export function isBikeWorkout(record: TrainingPeaksRecord): boolean {
  const id = num(record.workoutTypeValueId);
  if (id !== undefined) return BIKE_TYPE_IDS.includes(id);
  const label = (text(record.workoutType) ?? text(record.sport) ?? '').toLowerCase();
  return label === 'bike' || label === 'cycling' || label === 'mtb';
}

const isPowerMetric = (metric: string) => POWER_PERCENT_METRICS.includes(metric) || POWER_WATT_METRICS.includes(metric);

interface Leaf { name?: string; durationS?: number; low?: number; high?: number; intensityClass: string }

function lengthSeconds(length: unknown): number | undefined {
  if (!isRecord(length)) return undefined;
  const value = num(length.value);
  if (value === undefined || value <= 0) return undefined;
  switch ((text(length.unit) ?? '').toLowerCase()) {
    case 'second': return Math.round(value);
    case 'minute': return Math.round(value * 60);
    case 'hour': return Math.round(value * 3_600);
    default: return undefined;
  }
}

function toLeaf(step: RecordLike): Leaf {
  const target = Array.isArray(step.targets) ? step.targets.find(isRecord) : undefined;
  const low = target ? num(target.minValue) : undefined;
  const high = target ? num(target.maxValue) : undefined;
  const durationS = step.openDuration === true ? undefined : lengthSeconds(step.length);
  return {
    ...(text(step.name) ? { name: text(step.name)! } : {}),
    ...(durationS !== undefined ? { durationS } : {}),
    ...(low !== undefined || high !== undefined ? { low: low ?? high!, high: high ?? low! } : {}),
    intensityClass: (text(step.intensityClass) ?? 'active').toLowerCase(),
  };
}

/** Déplie les groupes (`steps` + longueur en répétitions) en étapes individuelles, dans l'ordre de la séance. */
function expand(items: unknown[], out: Leaf[], warnings: string[], limits: Required<TrainingPeaksMapperOptions>, depth = 0): void {
  if (depth > 8) { warnings.push(tr('Imbrication de répétitions trop profonde : séance tronquée.')); return; }
  for (const item of items) {
    if (!isRecord(item) || out.length >= limits.maxSteps) continue;
    if (Array.isArray(item.steps)) {
      const length = isRecord(item.length) ? item.length : undefined;
      const asked = length && (text(length.unit) ?? '').toLowerCase() === 'repetition' ? Math.floor(num(length.value) ?? 1) : 1;
      const repeats = Math.min(Math.max(asked, 1), limits.maxRepeatCount);
      if (asked > limits.maxRepeatCount) warnings.push(tr('Un groupe de {asked} répétitions a été limité à {maxRepeatCount}.', { asked, maxRepeatCount: limits.maxRepeatCount }));
      for (let i = 0; i < repeats; i += 1) expand(item.steps, out, warnings, limits, depth + 1);
    } else {
      out.push(toLeaf(item));
    }
  }
  if (out.length >= limits.maxSteps) warnings.push(tr('Séance limitée à {maxSteps} étapes.', { maxSteps: limits.maxSteps }));
}

export interface TrainingPeaksWorkoutDiagnostic {
  accepted: boolean;
  reason?: 'not-cycling' | 'no-structure' | 'unsupported-metric' | 'no-timed-power-step';
  sport?: string;
  stepCount: number;
}

/** Explique pourquoi l'import accepte ou refuse une séance : vélo, structurée, avec au moins un bloc chronométré à cible de puissance. */
export function diagnoseTrainingPeaksWorkout(record: TrainingPeaksRecord): TrainingPeaksWorkoutDiagnostic {
  const sport = text(record.workoutTypeValueId) ?? text(record.workoutType) ?? text(record.sport);
  const base = sport ? { sport } : {};
  if (!isBikeWorkout(record)) return { accepted: false, reason: 'not-cycling', ...base, stepCount: 0 };
  const structure = readStructure(record);
  if (!structure) return { accepted: false, reason: 'no-structure', ...base, stepCount: 0 };
  const leaves: Leaf[] = [];
  expand(structure.items, leaves, [], { maxRepeatCount: DEFAULT_MAX_REPEAT, maxSteps: DEFAULT_MAX_STEPS });
  if (!isPowerMetric(structure.metric)) return { accepted: false, reason: 'unsupported-metric', ...base, stepCount: leaves.length };
  if (!leaves.some((l) => l.durationS !== undefined && l.low !== undefined && l.low > 0)) {
    return { accepted: false, reason: 'no-timed-power-step', ...base, stepCount: leaves.length };
  }
  return { accepted: true, ...base, stepCount: leaves.length };
}

const KIND: Record<string, StepKind> = { warmup: 'warmup', cooldown: 'cooldown' };

/** Convertit une séance planifiée TrainingPeaks vers le modèle Workout de Ma Moulinette. */
export function mapTrainingPeaksWorkout(record: TrainingPeaksRecord, options: TrainingPeaksMapperOptions = {}): MappedTrainingPeaksWorkout {
  const warnings: string[] = [];
  const limits: Required<TrainingPeaksMapperOptions> = {
    maxRepeatCount: options.maxRepeatCount ?? DEFAULT_MAX_REPEAT,
    maxSteps: options.maxSteps ?? DEFAULT_MAX_STEPS,
  };
  const structure = readStructure(record);
  const leaves: Leaf[] = [];
  if (structure) expand(structure.items, leaves, warnings, limits);
  else warnings.push(tr('Structure TrainingPeaks absente ou non reconnue.'));

  const percent = structure ? POWER_PERCENT_METRICS.includes(structure.metric) : false;
  const watts = structure ? POWER_WATT_METRICS.includes(structure.metric) : false;
  if (structure && !percent && !watts) warnings.push(tr('Cibles TrainingPeaks non exprimées en puissance : consignes laissées libres.'));

  const steps: WorkoutStep[] = [];
  leaves.forEach((leaf, index) => {
    if (leaf.durationS === undefined) {
      warnings.push(tr('Étape {n} : durée non chronométrée (distance ou ouverte), étape ignorée.', { n: index + 1 }));
      return;
    }
    const kind: StepKind = KIND[leaf.intensityClass.replace(/[ _-]/g, '')] ?? 'steady';
    let target: Target = { kind: 'free' };
    let targetRange = false;
    if (leaf.low !== undefined && leaf.high !== undefined && leaf.low > 0 && (percent || watts)) {
      const scale = (v: number) => (percent ? v / 100 : v);
      target = { kind: percent ? 'ftp' : 'watts', from: scale(leaf.low), to: scale(leaf.high) };
      // Une plage sur un palier est une bande de consigne ; sur un échauffement ou un retour au calme, c'est une rampe.
      targetRange = leaf.low !== leaf.high && kind === 'steady';
    } else if (percent || watts) {
      warnings.push(tr('Étape {n} : cible de puissance TrainingPeaks absente ou illisible, consigne laissée libre.', { n: index + 1 }));
    }
    steps.push({ kind, durationS: leaf.durationS, target, ...(targetRange ? { targetRange } : {}) });
  });

  const name = text(record.title) ?? tr('Séance TrainingPeaks');
  const description = text(record.description);
  const workout: Workout = { name, ...(description ? { description } : {}), steps, messages: [], warnings: [...new Set(warnings)] };
  const key = text(record.workoutId);
  const scheduledAt = text(record.workoutDay)?.slice(0, 10);
  return {
    workout,
    source: { provider: 'trainingpeaks', ...(key ? { workoutKey: key } : {}), ...(scheduledAt ? { scheduledAt } : {}) },
  };
}

import { tr } from '../../../shared/i18n/tr';
import type { StepKind, Target, Workout, WorkoutStep } from '../../../domain/workout/model.ts';
import type { IntervalsRecord, MappedIntervalsWorkout } from './types.ts';

const MAX_REPEAT = 50;
const MAX_STEPS = 2_000;
/** Milieu des zones de puissance par défaut d'intervals.icu (Z1 à Z7), en fraction de FTP. */
const ZONE_MIDPOINT = [0.45, 0.65, 0.83, 0.98, 1.13, 1.35, 1.6];

const isRecord = (v: unknown): v is IntervalsRecord => v !== null && typeof v === 'object' && !Array.isArray(v);
const num = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);
const text = (v: unknown): string | undefined => (typeof v === 'string' && v.trim() ? v.trim() : undefined);

/** Une séance vélo : le type d'activité d'intervals.icu finit par « Ride » (Ride, VirtualRide, GravelRide…). */
export const isBikeEvent = (event: IntervalsRecord): boolean => /ride$/i.test(text(event.type) ?? '');

interface Leaf {
  durationS?: number;
  kind: StepKind;
  target: Target;
  targetRange?: boolean;
  cadence?: { from: number; to: number };
}

function readTarget(power: unknown, step: IntervalsRecord, warnings: string[]): { target: Target; targetRange?: boolean; kind: StepKind } | undefined | null {
  const warmup = step.warmup === true;
  const cooldown = step.cooldown === true;
  const base: StepKind = warmup ? 'warmup' : cooldown ? 'cooldown' : 'steady';
  if (!isRecord(power)) return undefined;
  const units = (text(power.units) ?? '').toLowerCase();
  const value = num(power.value);
  const start = num(power.start) ?? value;
  const end = num(power.end) ?? value;
  if (start === undefined || end === undefined) return null;
  let from: number;
  let to: number;
  let kind: Target['kind'];
  if (units === '%ftp') { kind = 'ftp'; from = start / 100; to = end / 100; }
  else if (units === 'w' || units === 'watts') { kind = 'watts'; from = start; to = end; }
  else if (units === 'power_zone') {
    const lo = ZONE_MIDPOINT[Math.round(start) - 1];
    const hi = ZONE_MIDPOINT[Math.round(end) - 1];
    if (lo === undefined || hi === undefined) return null;
    kind = 'ftp'; from = lo; to = hi;
    warnings.push(tr('Une zone de puissance a été convertie en % de FTP (zones par défaut d’intervals.icu).'));
  } else return null;
  if (from === to) return { kind: base, target: { kind, from, to } };
  // Une plage sur un échauffement, un retour au calme ou une rampe est une rampe ; sur un palier, une bande de consigne.
  if (warmup || cooldown || step.ramp === true) return { kind: warmup ? 'warmup' : cooldown ? 'cooldown' : 'ramp', target: { kind, from, to } };
  return { kind: 'steady', target: { kind, from, to }, targetRange: true };
}

function toLeaf(step: IntervalsRecord, warnings: string[]): Leaf | undefined {
  const durationS = num(step.duration) !== undefined && num(step.duration)! > 0 ? Math.round(num(step.duration)!) : undefined;
  if (durationS === undefined) {
    if (num(step.distance) !== undefined) warnings.push(tr('Une étape en distance a été ignorée : seule la durée est lue.'));
    return undefined;
  }
  const read = readTarget(step.power, step, warnings);
  const cadence = isRecord(step.cadence) ? step.cadence : undefined;
  const cFrom = cadence ? num(cadence.start) ?? num(cadence.value) : undefined;
  const cTo = cadence ? num(cadence.end) ?? cFrom : undefined;
  const leaf: Leaf = read
    ? { durationS, kind: read.kind, target: read.target, ...(read.targetRange ? { targetRange: true } : {}) }
    : { durationS, kind: 'free', target: { kind: 'free' } };
  if (read === null) warnings.push(tr('Une cible qui n’est pas une puissance (fréquence cardiaque, allure…) a été remplacée par un palier libre.'));
  if (cFrom !== undefined && cTo !== undefined) leaf.cadence = { from: cFrom, to: cTo };
  return leaf;
}

function expand(steps: unknown[], out: Leaf[], warnings: string[], depth = 0): void {
  if (depth > 8) { warnings.push(tr('Imbrication de répétitions trop profonde : séance tronquée.')); return; }
  for (const step of steps) {
    if (!isRecord(step) || out.length >= MAX_STEPS) continue;
    if (Array.isArray(step.steps)) {
      const asked = Math.floor(num(step.reps) ?? 1);
      if (asked > MAX_REPEAT) warnings.push(tr('Un groupe de {asked} répétitions a été limité à {MAX_REPEAT}.', { asked, MAX_REPEAT }));
      for (let i = 0; i < Math.min(Math.max(asked, 1), MAX_REPEAT); i += 1) expand(step.steps, out, warnings, depth + 1);
    } else {
      const leaf = toLeaf(step, warnings);
      if (leaf) out.push(leaf);
    }
  }
}

function leaves(event: IntervalsRecord): { leaves: Leaf[]; warnings: string[] } {
  const warnings: string[] = [];
  const out: Leaf[] = [];
  const doc = event.workout_doc;
  if (isRecord(doc) && Array.isArray(doc.steps)) expand(doc.steps, out, warnings);
  return { leaves: out, warnings: [...new Set(warnings)] };
}

export interface IntervalsDiagnostic { accepted: boolean; reason?: string; sport?: string; stepCount: number }

/** Une séance entre dans l'application si c'est du vélo et qu'elle a au moins une étape chronométrée avec une cible de puissance. */
export function diagnoseIntervalsWorkout(event: IntervalsRecord): IntervalsDiagnostic {
  const sport = text(event.type);
  const { leaves: all } = leaves(event);
  const base = { ...(sport ? { sport } : {}), stepCount: all.length };
  if (!isBikeEvent(event)) return { accepted: false, reason: 'not-cycling', ...base };
  if (!all.length) return { accepted: false, reason: 'no-structure', ...base };
  if (!all.some((l) => l.target.kind !== 'free')) return { accepted: false, reason: 'no-power-target', ...base };
  return { accepted: true, ...base };
}

export function mapIntervalsWorkout(event: IntervalsRecord): MappedIntervalsWorkout {
  const { leaves: all, warnings } = leaves(event);
  const steps: WorkoutStep[] = all.map((l) => ({
    kind: l.kind, durationS: l.durationS!, target: l.target,
    ...(l.targetRange ? { targetRange: true } : {}),
    ...(l.cadence ? { cadenceRpm: Math.round(l.cadence.from), ...(l.cadence.to > l.cadence.from ? { cadenceRpmTo: Math.round(l.cadence.to) } : {}) } : {}),
  }));
  const id = event.id;
  const day = text(event.start_date_local)?.slice(0, 10);
  const workout: Workout = { name: text(event.name) ?? tr('Séance intervals.icu'), steps, messages: [], warnings };
  return {
    workout,
    source: { provider: 'intervals', ...((typeof id === 'string' || typeof id === 'number') && String(id) ? { workoutKey: String(id) } : {}), ...(day ? { scheduledAt: day } : {}) },
  };
}

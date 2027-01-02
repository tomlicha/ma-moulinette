import { tr } from '../../../shared/i18n/tr';
import type { StepKind, Target, Workout, WorkoutStep } from '../../../domain/workout/model.ts';
import type { MappedNolioWorkout, NolioRecord, NolioSport } from './types.ts';

const MAX_REPEAT = 50;
const MAX_STEPS = 2_000;
/** Milieu des zones de puissance usuelles (Z1 à Z7), en fraction de FTP : chez Nolio, chacun règle les siennes. */
const ZONE_MIDPOINT = [0.45, 0.65, 0.83, 0.98, 1.13, 1.35, 1.6];

const isRecord = (v: unknown): v is NolioRecord => v !== null && typeof v === 'object' && !Array.isArray(v);
const num = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);
const text = (v: unknown): string | undefined => (typeof v === 'string' && v.trim() ? v.trim() : undefined);
const unitOf = (t: NolioRecord) => text(t.unit)?.toLowerCase();
const isCadence = (t: NolioRecord) => t.type === 'raw' && unitOf(t) === 'rpm';

/**
 * Les sports où l'on pédale, parmi le catalogue de Nolio. `slug` y est dérivé du nom français (« velo-… », « cyclisme-… »,
 * « vtt », « gravel »…) quelle que soit la langue du compte.
 */
export function cyclingSports(sports: NolioSport[]): NolioSport[] {
  return sports.filter((s) => /(^|-)(velo|cycl|vtt|gravel|home-?trainer)/.test(s.slug) && !/elliptique/.test(s.slug));
}

/** Les sports à essayer, dans l'ordre, pour placer une séance de home trainer : Nolio refuse un sport désactivé sur le profil. */
export function sendSports(sports: NolioSport[]): NolioSport[] {
  const rank = (s: NolioSport) => (/virtuel/.test(s.slug) ? 0 : /home-?trainer/.test(s.slug) ? 1 : /route|^velo$|^cyclisme$/.test(s.slug) ? 2 : 3);
  return cyclingSports(sports).sort((a, b) => rank(a) - rank(b));
}

interface Leaf {
  durationS: number;
  kind: StepKind;
  target: Target;
  targetRange?: boolean;
  cadence?: { from: number; to: number };
}

function seconds(duration: unknown): number | undefined {
  if (!isRecord(duration)) return undefined;
  const value = num(duration.value);
  const factor = duration.unit === 'h' ? 3600 : duration.unit === 'min' ? 60 : 1;
  return value !== undefined && value > 0 ? Math.round(value * factor) : undefined;
}

/** La consigne de puissance d'une cible, bornes dans l'ordre croissant ; `undefined` si ce n'est pas une puissance lisible. */
function powerOf(target: NolioRecord): { kind: 'ftp' | 'watts'; low: number; high: number; zone?: boolean } | undefined {
  if (target.type === 'metric') {
    const percent = num(target.percent);
    if (text(target.metric)?.toUpperCase() !== 'FTP' || percent === undefined) return undefined;
    return { kind: 'ftp', low: percent / 100, high: (num(target.percent_max) ?? percent) / 100 };
  }
  if (target.type === 'raw') {
    const value = num(target.value);
    if (unitOf(target) !== 'w' || value === undefined) return undefined;
    const max = num(target.value_max) ?? value;
    // « 0 à max » est un plafond chez Nolio : on vise le plafond.
    return { kind: 'watts', low: value === 0 ? max : value, high: max };
  }
  if (target.type === 'zone') {
    if (target.stream !== undefined && target.stream !== 'watts') return undefined;
    const index = typeof target.zone === 'number' ? target.zone : Number(/^z(?:one)?\s*(\d)/i.exec(text(target.zone) ?? '')?.[1]);
    const mid = ZONE_MIDPOINT[index - 1];
    return mid === undefined ? undefined : { kind: 'ftp', low: mid, high: mid, zone: true };
  }
  return undefined;
}

function cadenceOf(targets: NolioRecord[]): { from: number; to: number } | undefined {
  const c = targets.find(isCadence);
  const from = num(c?.value);
  return from === undefined ? undefined : { from, to: num(c?.value_max) ?? from };
}

function toLeaf(step: NolioRecord, warnings: string[]): Leaf | undefined {
  const durationS = seconds(step.duration);
  if (durationS === undefined) {
    // Sans durée ni distance, c'est une note : rien à rouler.
    if (isRecord(step.distance)) warnings.push(tr('Une étape en distance a été ignorée : seule la durée est lue.'));
    return undefined;
  }
  const targets = Array.isArray(step.targets) ? step.targets.filter(isRecord) : [];
  const intensity = text(step.intensity);
  const cadence = cadenceOf(targets);
  const base: Pick<Leaf, 'durationS' | 'cadence'> = { durationS, ...(cadence ? { cadence } : {}) };
  if (intensity === 'max_effort') return { ...base, kind: 'max', target: { kind: 'free' } };
  const power = targets.map(powerOf).find((p) => p !== undefined);
  if (!power) {
    if (targets.some((t) => t.type !== 'no_target' && !isCadence(t))) {
      warnings.push(tr('Une cible qui n’est pas une puissance (fréquence cardiaque, ressenti, allure…) a été remplacée par un palier libre.'));
    }
    return { ...base, kind: 'free', target: { kind: 'free' } };
  }
  if (power.zone) warnings.push(tr('Une zone de puissance a été convertie en % de FTP (zones usuelles).'));
  const { kind, low, high } = power;
  if (intensity === 'ramp_up' || intensity === 'ramp_down') {
    const down = intensity === 'ramp_down';
    return { ...base, kind: 'ramp', target: { kind, from: down ? high : low, to: down ? low : high } };
  }
  const stepKind: StepKind = intensity === 'warmup' ? 'warmup' : intensity === 'cooldown' ? 'cooldown' : 'steady';
  return { ...base, kind: stepKind, target: { kind, from: low, to: high }, ...(high > low ? { targetRange: true } : {}) };
}

function expand(nodes: unknown[], out: Leaf[], warnings: string[], depth = 0): void {
  if (depth > 8) { warnings.push(tr('Imbrication de répétitions trop profonde : séance tronquée.')); return; }
  for (const node of nodes) {
    if (!isRecord(node) || out.length >= MAX_STEPS) continue;
    if (node.kind === 'step') {
      const leaf = toLeaf(node, warnings);
      if (leaf) out.push(leaf);
    } else if (node.kind === 'repeat' && Array.isArray(node.steps)) {
      const asked = Math.floor(num(node.times) ?? 1);
      if (asked > MAX_REPEAT) warnings.push(tr('Un groupe de {asked} répétitions a été limité à {MAX_REPEAT}.', { asked, MAX_REPEAT }));
      const times = Math.min(Math.max(asked, 1), MAX_REPEAT);
      const last: unknown = node.steps.at(-1);
      for (let i = 0; i < times; i += 1) {
        // `skip_last` : la dernière répétition saute sa récupération finale.
        const skip = node.skip_last === true && i === times - 1 && isRecord(last) && last.intensity === 'rest';
        expand(skip ? node.steps.slice(0, -1) : node.steps, out, warnings, depth + 1);
      }
    } else {
      warnings.push(tr('Un bloc qui n’est pas du vélo (renforcement, circuit) a été ignoré.'));
    }
  }
}

function leaves(training: NolioRecord): { leaves: Leaf[]; warnings: string[] } {
  const warnings: string[] = [];
  const out: Leaf[] = [];
  if (Array.isArray(training.workout)) expand(training.workout, out, warnings);
  // Une montée qui ouvre la séance est un échauffement, une descente qui la ferme un retour au calme.
  const first = out[0];
  const last = out.at(-1);
  if (first?.kind === 'ramp' && first.target.kind !== 'free' && first.target.to >= first.target.from) first.kind = 'warmup';
  if (last?.kind === 'ramp' && last.target.kind !== 'free' && last.target.to < last.target.from) last.kind = 'cooldown';
  return { leaves: out, warnings: [...new Set(warnings)] };
}

export interface NolioDiagnostic { accepted: boolean; reason?: string; stepCount: number }

/** Une séance entre dans l'application si elle a au moins une étape chronométrée avec une cible de puissance (le sport est filtré avant). */
export function diagnoseNolioWorkout(training: NolioRecord): NolioDiagnostic {
  const { leaves: all } = leaves(training);
  const stepCount = all.length;
  if (!stepCount) return { accepted: false, reason: 'no-structure', stepCount };
  if (!all.some((l) => l.target.kind !== 'free')) return { accepted: false, reason: 'no-power-target', stepCount };
  return { accepted: true, stepCount };
}

export function mapNolioWorkout(training: NolioRecord): MappedNolioWorkout {
  const { leaves: all, warnings } = leaves(training);
  const steps: WorkoutStep[] = all.map((l) => ({
    kind: l.kind, durationS: l.durationS, target: l.target,
    ...(l.targetRange ? { targetRange: true } : {}),
    ...(l.cadence ? { cadenceRpm: Math.round(l.cadence.from), ...(l.cadence.to > l.cadence.from ? { cadenceRpmTo: Math.round(l.cadence.to) } : {}) } : {}),
  }));
  const id = text(training.id);
  const day = text(training.date_start)?.slice(0, 10);
  const description = text(training.description);
  const workout: Workout = { name: text(training.name) ?? tr('Séance Nolio'), ...(description ? { description } : {}), steps, messages: [], warnings };
  return { workout, source: { provider: 'nolio', ...(id ? { workoutKey: id } : {}), ...(day ? { scheduledAt: day } : {}) } };
}

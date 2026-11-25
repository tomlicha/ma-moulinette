import type { Workout, WorkoutStep } from './model';

/**
 * Séance au format texte d'intervals.icu (celui de son éditeur de séances : « - 10m 55% », « 3x » puis les étapes).
 * Pure : elle ne sait rien du réseau. Ce qui ne passe pas est dit dans `notes`, pour que le cycliste le voie avant l'envoi.
 * Les pourcentages de FTP se calculent chez intervals.icu avec la FTP qui y est réglée, pas celle de l'application.
 */

export const INTERVALS_MAX_STEPS = 300;

export class IntervalsConversionError extends Error {}

export interface IntervalsText { text: string; notes: string[] }

export function intervalsDuration(totalS: number): string {
  const s = Math.max(1, Math.round(totalS));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const x = s % 60;
  return `${h ? `${h}h` : ''}${m ? `${m}m` : ''}${x ? `${x}s` : ''}`;
}

const sameStep = (a: WorkoutStep, b: WorkoutStep) =>
  a.kind === b.kind && a.durationS === b.durationS && JSON.stringify(a.target) === JSON.stringify(b.target) &&
  !!a.targetRange === !!b.targetRange && a.cadenceRpm === b.cadenceRpm && a.cadenceRpmTo === b.cadenceRpmTo;

interface Group { reps: number; steps: WorkoutStep[] }

/** Regroupe les motifs de 1 à 4 étapes répétés d'affilée : « 10 × (3 min + 2 min) » ne devient pas 20 lignes. */
export function groupRepeats(steps: WorkoutStep[]): Group[] {
  const out: Group[] = [];
  let i = 0;
  while (i < steps.length) {
    let best = { p: 1, n: 1 };
    for (let p = 1; p <= 4 && i + 2 * p <= steps.length; p++) {
      let n = 1;
      while (i + (n + 1) * p <= steps.length && Array.from({ length: p }, (_, k) => sameStep(steps[i + k]!, steps[i + n * p + k]!)).every(Boolean)) n++;
      if (n >= 2 && n * p > best.n * best.p) best = { p, n };
    }
    if (best.n >= 2) {
      out.push({ reps: best.n, steps: steps.slice(i, i + best.p) });
      i += best.p * best.n;
    } else {
      out.push({ reps: 1, steps: [steps[i]!] });
      i++;
    }
  }
  return out;
}

const pct = (v: number) => Math.round(v * 100);
const rpm = (s: WorkoutStep) =>
  s.cadenceRpm === undefined ? '' : ` ${Math.round(s.cadenceRpm)}${s.cadenceRpmTo !== undefined && s.cadenceRpmTo > s.cadenceRpm ? `-${Math.round(s.cadenceRpmTo)}` : ''}rpm`;

function stepLine(s: WorkoutStep): string {
  const t = s.target;
  let target: string;
  if (t.kind === 'free') target = 'freeride';
  else {
    const unit = t.kind === 'ftp' ? '%' : 'w';
    const a = t.kind === 'ftp' ? pct(t.from) : Math.round(t.from);
    const b = t.kind === 'ftp' ? pct(t.to) : Math.round(t.to);
    if (a === b) target = `${a}${unit}`;
    else target = s.targetRange ? `${a}-${b}${unit}` : `ramp ${a}-${b}${unit}`;
  }
  return `- ${intervalsDuration(s.durationS)} ${target}${t.kind === 'free' ? '' : rpm(s)}`;
}

export function toIntervalsText(workout: Workout): IntervalsText {
  if (!workout.steps.length) throw new IntervalsConversionError('La séance n’a aucune étape.');
  if (workout.steps.length > INTERVALS_MAX_STEPS) throw new IntervalsConversionError(`La séance a plus de ${INTERVALS_MAX_STEPS} étapes : intervals.icu ne la prendrait pas.`);
  const notes: string[] = [];
  if (workout.steps.some((s) => s.target.kind === 'ftp')) notes.push('Les pourcentages de FTP suivent la FTP réglée dans intervals.icu.');
  if (workout.steps.some((s) => s.kind === 'max')) notes.push('Les efforts maximaux partent sans consigne (libres).');
  if (workout.messages.length) notes.push('Les messages texte de la séance ne sont pas envoyés.');

  const lines: string[] = [];
  for (const g of groupRepeats(workout.steps)) {
    if (g.reps > 1) {
      if (lines.length) lines.push('');
      lines.push(`${g.reps}x`, ...g.steps.map(stepLine), '');
    } else lines.push(stepLine(g.steps[0]!));
  }
  return { text: lines.join('\n').trim(), notes };
}

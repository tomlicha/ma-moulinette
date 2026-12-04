import type { WorkoutStep } from './model';

/** Regroupement des étapes répétées, pour les plateformes qui savent écrire « N × ( … ) ». */
const sameStep = (a: WorkoutStep, b: WorkoutStep) =>
  a.kind === b.kind && a.durationS === b.durationS && JSON.stringify(a.target) === JSON.stringify(b.target) &&
  !!a.targetRange === !!b.targetRange && a.cadenceRpm === b.cadenceRpm && a.cadenceRpmTo === b.cadenceRpmTo;

export interface Group { reps: number; steps: WorkoutStep[] }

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

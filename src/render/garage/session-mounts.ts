/**
 * La séance en montagnes, pour son affiche (docs/superpowers/specs/2026-12-30-sorties-au-mur-design.md) : la hauteur suit
 * l'intensité, la largeur la durée. Des nombres seulement : le dessin est dans `ride-poster.ts`.
 */

import type { Target, Workout } from '../../domain/workout/model';

/** `points` : [x de 0 à 1 dans la largeur, hauteur de 0 à 1] ; `snow` : sommet enneigé. */
export interface Mount {
  points: readonly (readonly [number, number])[];
  snow: boolean;
}

interface Block {
  durationS: number;
  /** En part de FTP. */
  power: number;
}

/** Un palier libre se dessine comme une allure tranquille. */
const FREE_POWER = 0.55;
/** En deçà de cette part de la séance, des paliers voisins se réunissent. */
const CHOPPED = 0.04;
/** En deçà de cette part, un bloc n'est qu'une épaule. */
const SHORT = 0.09;
const SNOW_POWER = 0.85;
/** Les flancs et le sommet d'une montagne : [part de la largeur du bloc, part de sa hauteur]. */
const PROFILE = [[0.04, 0.62], [0.3, 0.9], [0.52, 1], [0.7, 0.86], [0.96, 0.6]] as const;

function powerOf(t: Target, ftpW: number): number {
  if (t.kind === 'free') return FREE_POWER;
  const mean = (t.from + t.to) / 2;
  return t.kind === 'ftp' ? mean : mean / ftpW;
}

export function sessionMounts(workout: Workout, ftpW: number): Mount[] {
  const steps = workout.steps.filter((s) => s.durationS > 0);
  const total = steps.reduce((sum, s) => sum + s.durationS, 0);
  const blocks: (Block & { short: boolean })[] = [];
  for (const s of steps) {
    const power = powerOf(s.target, ftpW);
    const short = s.durationS < CHOPPED * total;
    const last = blocks.at(-1);
    if (short && last?.short) {
      last.power = (last.power * last.durationS + power * s.durationS) / (last.durationS + s.durationS);
      last.durationS += s.durationS;
    } else blocks.push({ durationS: s.durationS, power, short });
  }
  let start = 0;
  return blocks.map(({ durationS, power }) => {
    const share = durationS / total;
    const height = Math.min(1, Math.max(0.1, (power - 0.25) / 0.73));
    const at = start;
    start += share;
    const points = share < SHORT ? [[at + share / 2, 0.62 * height] as const] : PROFILE.map(([x, h]) => [at + x * share, h * height] as const);
    return { points, snow: power >= SNOW_POWER - 1e-9 };
  });
}

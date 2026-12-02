/**
 * Ce que coûte la course ou la marche selon la pente : coût énergétique net (au-dessus du repos), en J par kg et par
 * mètre, d'après Minetti et al., « Energy cost of walking and running at extreme uphill and downhill slopes »,
 * J. Appl. Physiol. 93 (2002). Polynômes mesurés de −45 % à +45 % ; au-delà, la pente est bornée.
 *
 * Il en découle l'énergie dépensée, l'allure ajustée à la pente (l'allure qu'on tiendrait à plat pour le même effort)
 * et une puissance de course estimée, à la manière des capteurs de foulée qui en affichent une.
 */
export type Gait = 'stand' | 'walk' | 'run';

const MAX_GRADE = 0.45;
const clampGrade = (gradePct: number): number => Math.min(MAX_GRADE, Math.max(-MAX_GRADE, (Number.isFinite(gradePct) ? gradePct : 0) / 100));

/** Coût net de la course à pente `gradePct` (%), en J/kg/m. 3,6 à plat. */
export function runningCost(gradePct: number): number {
  const i = clampGrade(gradePct);
  return 155.4 * i ** 5 - 30.4 * i ** 4 - 43.3 * i ** 3 + 46.3 * i ** 2 + 19.5 * i + 3.6;
}

/** Coût net de la marche à pente `gradePct` (%), en J/kg/m. 2,5 à plat. */
export function walkingCost(gradePct: number): number {
  const i = clampGrade(gradePct);
  return 280.5 * i ** 5 - 58.7 * i ** 4 - 76.8 * i ** 3 + 51.9 * i ** 2 + 19.6 * i + 2.5;
}

export const FLAT_RUNNING_COST = runningCost(0);

/** Puissance métabolique nette (W) : ce que le corps dépense au-delà du repos pour avancer à `speedMs`. */
export function metabolicPowerW(speedMs: number, gradePct: number, massKg: number, gait: Gait): number {
  if (gait === 'stand' || speedMs <= 0) return 0;
  const cost = gait === 'walk' ? walkingCost(gradePct) : runningCost(gradePct);
  return Math.max(0, cost) * massKg * speedMs;
}

/**
 * Vitesse à plat qui demande le même effort que `speedMs` à la pente `gradePct` : 3 m/s à +5 % valent environ 3,9 m/s
 * à plat. On la calcule sur le coût de la course, même en marchant : c'est une allure de coureur.
 */
export function gradeAdjustedSpeed(speedMs: number, gradePct: number): number {
  return (speedMs * runningCost(gradePct)) / FLAT_RUNNING_COST;
}

/**
 * Coût mécanique de la course à plat retenu pour la puissance, en J/kg/m : 70 kg à 4 m/s donnent 280 W, l'ordre de
 * grandeur des capteurs de foulée. La puissance suit ensuite la pente comme le coût métabolique.
 */
export const RUNNING_POWER_COST = 1.0;

/** Puissance de course estimée (W) : la puissance métabolique ramenée à l'échelle des capteurs de foulée. */
export function runningPowerW(speedMs: number, gradePct: number, massKg: number, gait: Gait): number {
  return (metabolicPowerW(speedMs, gradePct, massKg, gait) * RUNNING_POWER_COST) / FLAT_RUNNING_COST;
}

/** Joules en kilocalories. */
export const kcal = (joules: number): number => joules / 4184;

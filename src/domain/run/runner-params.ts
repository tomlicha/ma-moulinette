import { clampValue } from '../sim/rider-limits';
import { speedFromPace } from './pace';

/**
 * Ce que la simulation sait du coureur à pied. Pas de traînée ni de rendement : sur un tapis, la vitesse est imposée
 * par la bande et le coureur ne se déplace pas dans l'air. La masse sert à l'énergie dépensée, la taille à la foulée.
 */
export interface RunnerParams {
  /** Masse du coureur, en kg (sans vélo). */
  massKg: number;
  /** Taille, en m : longueur de jambe, passage de la marche à la course, cadence estimée. */
  heightM: number;
  /** Allure au seuil, en s/km : l'équivalent de la FTP, base des zones d'allure. */
  thresholdPaceSPerKm: number;
}

export const DEFAULT_RUNNER: RunnerParams = {
  massKg: 70,
  heightM: 1.75,
  thresholdPaceSPerKm: 300, // 5:00 /km
};

/** Bornes des réglages du coureur à pied, imposées à la saisie comme à la synchronisation. */
export const RUNNER_MASS_LIMITS = { min: 30, max: 200 } as const;
/** Taille en cm (saisie entière). */
export const HEIGHT_LIMITS_CM = { min: 120, max: 220 } as const;
/** Allure au seuil, en s/km : de 2:30 (élite) à 10:00 (marche rapide). */
export const THRESHOLD_PACE_LIMITS = { min: 150, max: 600 } as const;

/** Vitesse au seuil, en m/s. */
export const thresholdSpeed = (p: RunnerParams): number => speedFromPace(p.thresholdPaceSPerKm);

/** Ramène des réglages saisis ou reçus dans leurs bornes ; une valeur illisible redonne celle du coureur par défaut. */
export function normalizeRunner(raw: Partial<RunnerParams>): RunnerParams {
  const d = DEFAULT_RUNNER;
  const heightCm = clampValue((raw.heightM ?? NaN) * 100, HEIGHT_LIMITS_CM.min, HEIGHT_LIMITS_CM.max, d.heightM * 100);
  return {
    massKg: clampValue(raw.massKg ?? NaN, RUNNER_MASS_LIMITS.min, RUNNER_MASS_LIMITS.max, d.massKg),
    heightM: heightCm / 100,
    thresholdPaceSPerKm: clampValue(raw.thresholdPaceSPerKm ?? NaN, THRESHOLD_PACE_LIMITS.min, THRESHOLD_PACE_LIMITS.max, d.thresholdPaceSPerKm),
  };
}

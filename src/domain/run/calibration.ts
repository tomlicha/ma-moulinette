/**
 * Étalonnage du capteur de foulée : il estime la vitesse d'après le mouvement du pied et se trompe de quelques pour cent
 * selon le coureur et sa chaussure. On le corrige par un facteur, mesuré en courant une distance connue (une piste de
 * 400 m, la distance affichée par le tapis).
 */
import { RUN_CALIBRATION_LIMITS } from '../sim/rider-limits';

/** Facteur sans correction. */
export const NO_CALIBRATION = 1;
/** Au-delà de ±20 %, la mesure est fausse (capteur mal fixé, mauvaise distance saisie), pas le capteur. */
export const CALIBRATION_LIMITS = RUN_CALIBRATION_LIMITS;
/** Distance minimale pour étalonner : sur moins, l'erreur de lecture pèse plus que celle du capteur. */
export const MIN_CALIBRATION_DISTANCE_M = 200;

/**
 * Facteur d'étalonnage d'après la distance réellement courue et celle que le capteur a comptée. `undefined` si la
 * mesure est trop courte ou hors des bornes plausibles.
 */
export function calibrationFactor(actualM: number, measuredM: number): number | undefined {
  if (!(actualM >= MIN_CALIBRATION_DISTANCE_M) || !(measuredM > 0)) return undefined;
  const f = actualM / measuredM;
  if (f < CALIBRATION_LIMITS.min || f > CALIBRATION_LIMITS.max) return undefined;
  return Math.round(f * 1000) / 1000;
}

/** Vitesse corrigée par le facteur d'étalonnage ; un facteur hors bornes est ignoré. */
export function calibratedSpeed(rawMs: number, factor: number): number {
  const f = factor >= CALIBRATION_LIMITS.min && factor <= CALIBRATION_LIMITS.max ? factor : NO_CALIBRATION;
  return Number.isFinite(rawMs) ? Math.max(0, rawMs) * f : 0;
}

/**
 * Facteur d'étalonnage d'après deux allures du même moment (s/km) : celle que le capteur fait afficher, correction
 * `current` comprise, et celle de référence (le tapis, une distance mesurée). `undefined` hors des bornes plausibles.
 */
export function calibrationFromPaces(shownSPerKm: number, referenceSPerKm: number, current = NO_CALIBRATION): number | undefined {
  if (!(shownSPerKm > 0) || !(referenceSPerKm > 0)) return undefined;
  return boundedFactor((current * shownSPerKm) / referenceSPerKm);
}

/** Le facteur au millième, s'il est plausible. */
export function boundedFactor(factor: number): number | undefined {
  const f = Math.round(factor * 1000) / 1000;
  return f >= CALIBRATION_LIMITS.min && f <= CALIBRATION_LIMITS.max ? f : undefined;
}

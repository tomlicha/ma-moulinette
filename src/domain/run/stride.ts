import { G } from '../sim/physics';
import type { Gait } from './energetics';

/**
 * La foulée : marche ou course, cadence et longueur de pas. Elle anime l'avatar (comme la cadence fait tourner les
 * pédales) et remplace la cadence quand ni le tapis ni le capteur de foulée ne la donnent.
 *
 * Le passage de la marche à la course suit le nombre de Froude v² / (g L), L la longueur de jambe : on se met à
 * courir vers 0,5, on se remet à marcher vers 0,4. L'écart évite que l'avatar hésite entre les deux à une vitesse donnée.
 */

/** Sous cette vitesse (m/s), le coureur est à l'arrêt. */
export const STAND_SPEED_MS = 0.3;
const RUN_FROUDE = 0.5;
const WALK_FROUDE = 0.4;
/** Longueur de jambe (hanche au sol) rapportée à la taille. */
const LEG_RATIO = 0.53;
const REF_HEIGHT_M = 1.75;

export const legLength = (heightM: number): number => LEG_RATIO * heightM;

/** Allure suivante d'après la vitesse et l'allure en cours (hystérésis entre marche et course). */
export function nextGait(current: Gait, speedMs: number, heightM: number): Gait {
  if (speedMs < STAND_SPEED_MS) return 'stand';
  const froude = (speedMs * speedMs) / (G * legLength(heightM));
  if (current === 'run') return froude < WALK_FROUDE ? 'walk' : 'run';
  return froude > RUN_FROUDE ? 'run' : 'walk';
}

/**
 * Cadence usuelle (pas par minute) à `speedMs` : vers 115 en marchant à 5 km/h, 170 en courant à 12 km/h, 180 à
 * 18 km/h. Un grand coureur fait des pas plus longs, donc moins nombreux.
 */
export function estimatedCadence(speedMs: number, gait: Gait, heightM: number): number {
  if (gait === 'stand') return 0;
  const scale = Math.sqrt(REF_HEIGHT_M / heightM);
  const base = gait === 'walk' ? 95 + 15 * speedMs : 150 + 6 * speedMs;
  return Math.min(210, Math.max(gait === 'walk' ? 80 : 140, base * scale));
}

/** Longueur d'un pas (m) : la distance couverte entre deux appuis. */
export function stepLength(speedMs: number, cadenceSpm: number): number | undefined {
  return cadenceSpm > 0 && speedMs > 0 ? (speedMs * 60) / cadenceSpm : undefined;
}

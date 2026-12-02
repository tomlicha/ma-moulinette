/**
 * Allure du coureur : le temps qu'il met à couvrir un kilomètre, en secondes. C'est l'unité du coureur à pied, comme
 * le watt est celle du cycliste ; la vitesse (m/s) reste celle de la simulation.
 */

/** Sous cette vitesse, l'allure n'a pas de sens (plus de 55 min au kilomètre) : le coureur est arrêté. */
export const MIN_PACE_SPEED_MS = 0.3;

/** Allure en s/km pour une vitesse en m/s ; `undefined` quand le coureur est presque arrêté. */
export function paceFromSpeed(speedMs: number): number | undefined {
  if (!Number.isFinite(speedMs) || speedMs < MIN_PACE_SPEED_MS) return undefined;
  return 1000 / speedMs;
}

/** Vitesse en m/s pour une allure en s/km. */
export function speedFromPace(paceSPerKm: number): number {
  return paceSPerKm > 0 ? 1000 / paceSPerKm : 0;
}

/** Allure lisible, à la seconde : « 4:35 » (l'unité « /km » est à l'écran de la dire). */
export function formatPace(paceSPerKm: number): string {
  const total = Math.round(paceSPerKm);
  const min = Math.floor(total / 60);
  const sec = total % 60;
  return `${min}:${String(sec).padStart(2, '0')}`;
}

/** Lit une allure saisie : « 4:35 », « 4'35 », « 4.35 » ou « 4 » (minutes rondes). `undefined` si illisible. */
export function parsePace(text: string): number | undefined {
  const m = /^\s*(\d{1,2})(?:\s*[:'’.,h]\s*(\d{1,2}))?\s*(?:"|''|\/km)?\s*$/.exec(text);
  if (!m) return undefined;
  const min = Number(m[1]);
  const sec = m[2] === undefined ? 0 : Number(m[2]);
  if (sec >= 60) return undefined;
  const total = min * 60 + sec;
  return total > 0 ? total : undefined;
}

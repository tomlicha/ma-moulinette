/**
 * La balade de groupe (docs/design/groupe.md) : une sortie libre à plusieurs. Elle voyage comme une séance d'un seul bloc
 * libre marqué `freeRide`, de sorte que le rendez-vous, la salle et la salle d'attente la portent sans rien de plus.
 */
import { tr } from '../../shared/i18n/tr';
import type { Workout } from '../workout/model';

/** Les durées proposées à la création, en s. */
export const BALADE_DURATIONS_S = [1800, 3600, 5400, 7200] as const;
export const BALADE_NAME = tr('Balade libre');

/** La valeur d'une balade dans la liste « Séance ». */
export const baladeValue = (durationS: number) => `balade:${durationS}`;

export const baladeWorkout = (durationS: number): Workout => ({
  name: BALADE_NAME,
  freeRide: true,
  steps: [{ kind: 'free', durationS, target: { kind: 'free' } }],
  messages: [],
  warnings: [],
});

/** Les balades, en tête de la liste « Séance ». */
export const BALADE_CHOICES = BALADE_DURATIONS_S.map((s) => ({ value: baladeValue(s), label: `${BALADE_NAME} · ${{ 1800: '30 min', 3600: '1 h', 5400: '1 h 30', 7200: '2 h' }[s]}` }));

/** La balade choisie dans la liste ; `undefined` si la valeur désigne une séance. */
export function baladeFromValue(value: string): Workout | undefined {
  const durationS = BALADE_DURATIONS_S.find((s) => baladeValue(s) === value);
  return durationS === undefined ? undefined : baladeWorkout(durationS);
}

import { describe, expect, it } from 'vitest';
import { totalDurationS } from '../workout/model';
import { BALADE_CHOICES, BALADE_DURATIONS_S, baladeFromValue, baladeValue, baladeWorkout } from './balade';

describe('balade', () => {
  it('est une séance d’un seul bloc libre, marquée « balade »', () => {
    const b = baladeWorkout(3600);
    expect(b.name).toBe('Balade libre');
    expect(b.freeRide).toBe(true);
    expect(b.steps).toEqual([{ kind: 'free', durationS: 3600, target: { kind: 'free' } }]);
    expect(totalDurationS(b)).toBe(3600);
  });

  it('se choisit par sa durée, parmi les quatre proposées seulement', () => {
    expect(BALADE_DURATIONS_S).toEqual([1800, 3600, 5400, 7200]);
    for (const s of BALADE_DURATIONS_S) expect(baladeFromValue(baladeValue(s))).toEqual(baladeWorkout(s));
    expect(baladeFromValue('balade:12')).toBeUndefined();
    expect(baladeFromValue('sample:3600')).toBeUndefined();
  });
});

it('les choix de la liste « Séance » : quatre durées', () => {
  expect(BALADE_CHOICES).toEqual([
    { value: 'balade:1800', label: 'Balade libre · 30 min' },
    { value: 'balade:3600', label: 'Balade libre · 1 h' },
    { value: 'balade:5400', label: 'Balade libre · 1 h 30' },
    { value: 'balade:7200', label: 'Balade libre · 2 h' },
  ]);
});

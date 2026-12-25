import { describe, expect, it } from 'vitest';
import { workoutSlot } from './trip-bar-view';

const card = { name: 'Sweet spot 2×20', line: '50 min · 207 W' };

describe('la case « Séance » de la barre', () => {
  it('dit la séance choisie, et si elle est prévue aujourd’hui', () => {
    expect(workoutSlot(card, false, false)).toEqual({ label: 'Séance', value: 'Sweet spot 2×20', detail: '50 min · 207 W' });
    expect(workoutSlot(card, true, false).label).toBe('Aujourd’hui');
  });

  it('sans séance : sortie ou course libre', () => {
    expect(workoutSlot(undefined, false, false)).toEqual({ label: 'Séance', value: 'Sortie libre', detail: 'sans consigne' });
    expect(workoutSlot(undefined, false, true).value).toBe('Course libre');
  });
});

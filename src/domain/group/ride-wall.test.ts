import { describe, expect, it } from 'vitest';
import { wallPage, wallRides, wallSelection, wallStep } from './ride-wall';

const NOW = new Date(2026, 11, 30, 12).getTime();
const HOUR = 3_600_000;
const ride = (id: string, startAt: number, over: object = {}) => ({ id, startAt, durationS: 3600, joined: false, cancelled: false, ...over });
const five = ['a', 'b', 'c', 'd', 'e'].map((id, i) => ride(id, NOW + (i + 1) * HOUR));
const [a, b, c, d, e] = five;

describe('les sorties au mur', () => {
  it('montre celles qui ne sont pas finies, par heure de départ, annulées comprises', () => {
    const late = ride('late', NOW + 3 * HOUR);
    const over = ride('over', NOW - 2 * HOUR);
    const soon = ride('soon', NOW + HOUR);
    const cancelled = ride('cancelled', NOW + 2 * HOUR, { cancelled: true });
    expect(wallRides([late, over, soon, cancelled], NOW).map((x) => x.id)).toEqual(['soon', 'cancelled', 'late']);
  });

  it('garde la sortie choisie, sinon celle de l’enseigne, sinon la première', () => {
    expect(wallSelection(['a', 'b'], 'b', 'a')).toBe('b');
    expect(wallSelection(['a', 'b'], 'gone', 'b')).toBe('b');
    expect(wallSelection(['a', 'b'], undefined, 'gone')).toBe('a');
    expect(wallSelection([], 'a', 'a')).toBeUndefined();
  });

  it('en accroche trois : la page de la sortie choisie', () => {
    expect(wallPage(five, 'd')).toEqual({ rides: [d, e], hasPrev: true, hasNext: false });
    expect(wallPage(five, undefined)).toEqual({ rides: [a, b, c], hasPrev: false, hasNext: true });
    expect(wallPage([], undefined)).toEqual({ rides: [], hasPrev: false, hasNext: false });
  });

  it('passe à la première sortie de la page voisine', () => {
    expect(wallStep(five, 'b', 1)).toBe('d');
    expect(wallStep(five, 'e', -1)).toBe('a');
    expect(wallStep(five, 'a', -1)).toBeUndefined();
    expect(wallStep(five, 'd', 1)).toBeUndefined();
  });
});

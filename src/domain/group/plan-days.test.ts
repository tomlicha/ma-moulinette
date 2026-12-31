import { describe, expect, it } from 'vitest';
import { planDays } from './plan-days';

const at = (y: number, m: number, d: number, h = 12, min = 0) => new Date(y, m - 1, d, h, min).getTime();

describe('les jours qu’on peut proposer', () => {
  it('commencent aujourd’hui, tant qu’un départ reste possible', () => {
    expect(planDays(at(2027, 1, 9)).slice(0, 3)).toEqual(['2027-01-09', '2027-01-10', '2027-01-11']);
    expect(planDays(at(2027, 1, 9, 23, 50))[0]).toBe('2027-01-09');
    expect(planDays(at(2027, 1, 9, 23, 56))[0]).toBe('2027-01-10');
  });

  it('vont jusqu’à 60 jours, sans doublon au changement d’heure', () => {
    const days = planDays(at(2027, 3, 1));
    expect(days.at(-1)).toBe('2027-04-30');
    expect(days).toHaveLength(61);
    expect(new Set(days).size).toBe(days.length);
  });
});

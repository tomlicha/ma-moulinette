import { describe, expect, it } from 'vitest';
import { MIN_AHEAD_MS, roomWindow } from '../../shared/protocol/events';
import { planDays, SOON_VALUES, soonStart } from './plan-days';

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

describe('« Dans 5 min », « Dans 10 min »', () => {
  it('comptent depuis maintenant, à la minute ronde', () => {
    expect(SOON_VALUES).toEqual(['in:5', 'in:10']);
    expect(soonStart('in:5', at(2027, 1, 9) + 20_000)).toBe(at(2027, 1, 9, 12, 6));
    expect(soonStart('in:10', at(2027, 1, 9))).toBe(at(2027, 1, 9, 12, 10));
    expect(soonStart('in:10', at(2027, 1, 9, 23, 55))).toBe(at(2027, 1, 10, 0, 5));
  });

  it('la salle est ouverte dès l’envoi, à toute seconde de la minute', () => {
    for (const ms of [0, 1, 20_000, 59_999]) {
      const now = at(2027, 1, 9) + ms;
      for (const value of SOON_VALUES) {
        const startAt = soonStart(value, now)!;
        expect([value, ms, roomWindow({ startAt, durationS: 3600 }, now)]).toEqual([value, ms, 'open']);
        expect(startAt - now).toBeGreaterThanOrEqual(MIN_AHEAD_MS);
      }
    }
  });

  it('un jour n’en est pas un', () => {
    expect(soonStart('2027-01-09', at(2027, 1, 9))).toBeUndefined();
    expect(soonStart('in:1', at(2027, 1, 9))).toBeUndefined();
  });
});

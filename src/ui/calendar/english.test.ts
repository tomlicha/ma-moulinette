import { afterEach, describe, expect, it, vi } from 'vitest';
import dict from '../../shared/i18n/en.json';
import { panelScreen, planHint, ridersText, shortDay } from './calendar-model';
import { wallSubtitle } from './wall-model';

const at = (day: number) => new Date(2027, 0, day, 18, 30).getTime();

afterEach(() => {
  globalThis.__mmLang = undefined;
  vi.resetModules();
});

describe('calendrier en anglais', () => {
  it('« Today » et « Tomorrow » restent des mots, pas la date courte', () => {
    globalThis.__mmLang = { lang: 'en', dict };
    expect(shortDay(at(2), at(2))).toBe('Today');
    expect(shortDay(at(3), at(2))).toBe('Tomorrow');
    expect(shortDay(at(9), at(2))).toMatch(/^Sat/);
  });

  it('les comptes et les phrases composées se disent en anglais', () => {
    globalThis.__mmLang = { lang: 'en', dict };
    expect(ridersText(['a'])).toBe('1 rider');
    expect(ridersText(['a', 'b'])).toBe('2 riders');
    expect(wallSubtitle(true, 2)).toBe('2 friends online');
    expect(planHint('', true)).toBe('The room opens right away. The group rides at your effort (your FTP and weight today).');
    expect(panelScreen({ friends: false, listing: false, planning: true }).title).toBe('Schedule a workout');
  });
});

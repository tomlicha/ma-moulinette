import { describe, expect, it } from 'vitest';
import { readComputerScreen } from './garage-computer';

/** Un compte factice : chaque sélecteur rend son élément, ou rien. */
function account(found: Record<string, { textContent: string; hidden?: boolean }>): ParentNode {
  return { querySelector: (sel: string) => found[sel] ?? null } as unknown as ParentNode;
}

describe('readComputerScreen', () => {
  it('sans compte : Strava, à relier', () => {
    expect(readComputerScreen(account({}))).toEqual({ title: 'Connexions', lines: [{ name: 'Strava', color: '#FC5200', on: false }] });
  });

  it('connecté : le nom, puis les services du menu, reliés ou à relier ; une ligne cachée ne compte pas', () => {
    const s = readComputerScreen(
      account({
        '.account-who b': { textContent: 'Tom L.' },
        '.account-menu-strava': { textContent: 'Strava connecté' },
        '.account-menu-trainingpeaks': { textContent: 'Connecter TrainingPeaks' },
        '.account-menu-garmin': { textContent: 'Connecter Garmin Connect', hidden: true },
        '.account-menu-intervals': { textContent: 'intervals.icu connecté' },
      }),
    );
    expect(s.title).toBe('Tom L.');
    expect(s.lines.map((l) => [l.name, l.on])).toEqual([
      ['Strava', true],
      ['intervals.icu', true],
      ['TrainingPeaks', false],
    ]);
  });
});

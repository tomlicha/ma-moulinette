import { describe, expect, it } from 'vitest';
import { checkLastRideMeta, supersedes, type LastRideMeta } from './last-ride';

const NOW = Date.UTC(2026, 11, 23, 12);
const START = NOW - 3_600_000;
const meta = (over: Partial<LastRideMeta> = {}): LastRideMeta => ({ startMs: START, endMs: START + 600_000, timerS: 600, name: 'Ma Moulinette - Col', description: '🚴 Col', ...over });

describe('dernière sortie : quelle sortie remplace l’autre', () => {
  it('la première, une plus récente, ou la même en plus longue', () => {
    expect(supersedes(meta(), undefined)).toBe(true);
    expect(supersedes(meta({ startMs: START + 1000 }), meta())).toBe(true);
    expect(supersedes(meta({ endMs: START + 700_000 }), meta())).toBe(true);
    expect(supersedes(meta(), meta())).toBe(false);
    expect(supersedes(meta({ startMs: START - 1000, endMs: START + 900_000 }), meta())).toBe(false);
    expect(supersedes(meta({ endMs: START + 500_000 }), meta())).toBe(false);
  });
});

describe('dernière sortie : ce qu’on accepte', () => {
  it('garde les champs connus seulement', () => {
    expect(checkLastRideMeta({ ...meta({ sport: 'run' }), autre: 1, fit: 'AAAA' }, NOW)).toEqual(meta({ sport: 'run' }));
  });

  it('refuse ce qui ne tient pas debout', () => {
    for (const bad of [
      null,
      meta({ name: '' }),
      meta({ name: 'x'.repeat(201) }),
      meta({ description: 'x'.repeat(501) }),
      meta({ endMs: START }),
      meta({ startMs: NOW + 2 * 86_400_000, endMs: NOW + 2 * 86_400_000 + 600_000 }),
      meta({ timerS: -1 }),
      meta({ timerS: Number.NaN }),
      { ...meta(), sport: 'bike' },
    ]) {
      expect(checkLastRideMeta(bad, NOW), JSON.stringify(bad)).toBeUndefined();
    }
  });
});

import { readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';

const { SCENARIOS, selectScenarios, splitSteps, globToRegExp, THREE_D, LONG, SMOKE } = createRequire(import.meta.url)('./impact.cjs');

const files = readdirSync(new URL('./scenarios', import.meta.url))
  .filter((f) => f.endsWith('.cjs'))
  .map((f) => f.replace(/\.cjs$/, ''));

describe('carte fichiers → scénarios e2e', () => {
  it('chaque scénario de scenarios/ a son bloc, et inversement', () => {
    expect(Object.keys(SCENARIOS).sort()).toEqual([...files].sort());
  });

  it('les scénarios à part (3D, longs, fumée) existent', () => {
    for (const n of [...THREE_D, ...LONG, ...SMOKE]) expect(SCENARIOS).toHaveProperty(n);
  });

  it('globs : * ne traverse pas, ** traverse, {a,b}, !(x)', () => {
    expect(globToRegExp('src/app/*.ts').test('src/app/a.ts')).toBe(true);
    expect(globToRegExp('src/app/*.ts').test('src/app/x/a.ts')).toBe(false);
    expect(globToRegExp('src/ui/**').test('src/ui/a/b/c.ts')).toBe(true);
    expect(globToRegExp('**/*.test.ts').test('src/app/a.test.ts')).toBe(true);
    expect(globToRegExp('src/{a,b}.ts').test('src/b.ts')).toBe(true);
    expect(globToRegExp('.github/workflows/!(e2e).yml').test('.github/workflows/ci.yml')).toBe(true);
    expect(globToRegExp('.github/workflows/!(e2e).yml').test('.github/workflows/e2e.yml')).toBe(false);
  });

  it('docs, tests unitaires, nouveautés, autres workflows : aucun scénario', () => {
    const r = selectScenarios([
      'docs/design/x.md',
      'src/app/ride-session.test.ts',
      'src/domain/whatsnew/catalog/2026-12-01-x.ts',
      '.github/workflows/ci.yml',
    ]);
    expect(r.names).toEqual([]);
  });

  it('un fichier propre à une fonction ne réveille que ses scénarios', () => {
    const r = selectScenarios(['src/ui/account/garmin-dialog.ts']);
    expect(r.all).toBe(false);
    expect(r.names).toEqual(['account', 'garmin']);
  });

  it('un scénario modifié se rejoue ; bluefy réveille aussi bluetooth qui le réutilise', () => {
    expect(selectScenarios(['tools/e2e/scenarios/devices.cjs']).names).toEqual(['devices']);
    expect(selectScenarios(['tools/e2e/scenarios/bluefy.cjs']).names).toEqual(['bluetooth', 'bluefy']);
  });

  it('le cœur (composition, outillage e2e, workflow) rejoue tout', () => {
    for (const f of ['src/composition/index.ts', 'src/shared/x.ts', 'tools/e2e/lib.cjs', '.github/workflows/e2e.yml', 'package-lock.json']) {
      const r = selectScenarios([f]);
      expect(r.all, f).toBe(true);
      expect([...r.names].sort()).toEqual(Object.keys(SCENARIOS).sort());
    }
  });

  it('un fichier de src/ que personne ne désigne rejoue la fumée', () => {
    expect([...selectScenarios(['src/domain/season/christmas.ts']).names].sort()).toEqual([...SMOKE].sort());
  });

  it('les chemins Windows sont acceptés', () => {
    expect(selectScenarios(['src\\ui\\account\\garmin-dialog.ts']).names).toEqual(['account', 'garmin']);
  });

  it('découpe en rapides, vue 3D et longs', () => {
    expect(splitSteps(['boot', 'app', 'gpu', 'recap', 'editor'])).toEqual({
      fast: ['boot', 'editor'],
      threeD: ['app', 'gpu'],
      long: ['recap'],
    });
  });
});

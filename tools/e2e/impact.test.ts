import { readFileSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';

const { SCENARIOS, changedBlocks, packageMatters, selectScenarios, splitSteps, buildMatrix, RAPIDES_WORKERS, globToRegExp, THREE_D, LONG, ALONE, AFTER_GPU, HEAVY, SMOKE } = createRequire(import.meta.url)('./impact.cjs');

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

  const pkg = (over: object = {}) => JSON.stringify({ scripts: { e2e: 'node run', assets: 'a' }, devDependencies: { vite: '1' }, ...over });
  const source: string = readFileSync(new URL('./impact.cjs', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  const withBlock = source.replace('const SCENARIOS = {\n', "const SCENARIOS = {\n  neuf: ['src/domain/neuf/**'],\n");
  const reading = (before: string, after: string) => ({ read: () => ({ before, after }) });

  it('package.json : un script que les e2e n’exécutent pas ne réveille rien', () => {
    const after = pkg({ scripts: { e2e: 'node run', assets: 'b' } });
    expect(packageMatters(pkg(), after)).toBe(false);
    expect(selectScenarios(['package.json'], reading(pkg(), after)).names).toEqual([]);
  });

  it('package.json : dépendances, script e2e ou contenu illisible rejouent tout', () => {
    for (const after of [pkg({ devDependencies: { vite: '2' } }), pkg({ scripts: { e2e: 'autre', assets: 'a' } }), 'pas du JSON']) {
      expect(selectScenarios(['package.json'], reading(pkg(), after)).all, after).toBe(true);
    }
    expect(selectScenarios(['package.json']).all).toBe(true);
  });

  it('impact.cjs : un bloc ajouté ou modifié ne rejoue que son scénario', () => {
    expect(changedBlocks(source, withBlock)).toEqual(['neuf']);
    expect(changedBlocks(withBlock, source)).toEqual([]);
    const edited = source.replace("  boot: ['src/composition/**', ", '  boot: [');
    const r = selectScenarios(['tools/e2e/impact.cjs'], reading(source, edited));
    expect(r.all).toBe(false);
    expect(r.names).toEqual(['boot']);
  });

  it('impact.cjs : une règle de sélection modifiée rejoue tout', () => {
    const edited = source.replace("const SMOKE = ['boot', 'autostart'];", "const SMOKE = ['boot'];");
    expect(changedBlocks(source, edited)).toBeNull();
    expect(selectScenarios(['tools/e2e/impact.cjs'], reading(source, edited)).all).toBe(true);
  });

  it('les réglages du coureur réveillent leurs écrans, pas seulement la fumée', () => {
    expect(selectScenarios(['src/app/settings-store.ts']).names).toEqual(['boot', 'app', 'account', 'devices', 'runzones', 'runcalib']);
  });

  it('les chemins Windows sont acceptés', () => {
    expect(selectScenarios(['src\\ui\\account\\garmin-dialog.ts']).names).toEqual(['account', 'garmin']);
  });

  it('découpe en rapides, vue 3D, scénarios joués seuls et longs', () => {
    expect(splitSteps(['boot', 'app', 'gpu', 'recap', 'editor', 'route', 'passing'])).toEqual({
      fast: ['boot', 'editor'],
      threeD: ['app', 'gpu'],
      alone: ['route', 'passing'],
      long: ['recap'],
    });
  });

  it('matrice de CI : un job par appareil et par étape, le récapitulatif sur desktop seulement', () => {
    const { include } = buildMatrix({ fast: ['boot'], threeD: ['app', 'gpu'], long: ['recap'] });
    expect(include).toHaveLength(5 + 5 + 5 + 1);
    expect(include.filter((j) => j.part === 'récapitulatif').map((j) => j.profile)).toEqual(['desktop']);
    expect(include.filter((j) => j.part === 'seuls').map((j) => `${j.profile}:${j.engine}`)).toEqual([
      'desktop:chromium', 'mac:chromium', 'pixel9:chromium', 'iphone13:webkit', 'ipad:webkit',
    ]);
    expect(include.find((j) => j.part === 'seuls').scenarios).toBe('app');
    expect(include.find((j) => j.part === 'perte GPU').scenarios).toBe('gpu');
  });

  it('matrice de CI : les scénarios de l’horloge réelle rejoignent la vue 3D, hors du pool des rapides', () => {
    const { include } = buildMatrix({ fast: ['boot'], threeD: ['app', 'gpu'], alone: ['route', 'group'], long: [] });
    expect(include.find((j) => j.part === 'seuls').scenarios).toBe('app route group');
    expect(include.find((j) => j.part === 'rapides').scenarios).toBe('boot');
    expect(include.find((j) => j.part === 'seuls').workers).toBe(1);
    for (const n of ALONE) expect(SCENARIOS).toHaveProperty(n);
  });

  it('ceux qui échouaient à 3 par processeur (mac bluetooth, vue de Montréal sous WebKit) se jouent seuls', () => {
    expect(splitSteps(['boot', 'bluetooth', 'montreal', 'hiver'])).toMatchObject({
      fast: ['boot'],
      alone: ['bluetooth', 'montreal', 'hiver'],
    });
  });

  it('sous WebKit et sur mac, les scénarios seuls les plus longs ont leur propre job : ensemble ils dépassaient les 60 min', () => {
    const { include } = buildMatrix(splitSteps(['app', 'cabines', 'route', 'resolution', 'levelup']));
    const of = (profile: string) => include.filter((j) => j.profile === profile).map((j) => [j.part, j.scenarios, j.out]);
    expect(of('ipad')).toEqual([
      ['seuls', 'app route', '.e2e/3d'],
      ['seuls lourds', 'cabines resolution levelup', '.e2e/3d-lourds'],
    ]);
    expect(of('mac')).toEqual(of('ipad'));
    expect(of('desktop')).toEqual([['seuls', 'app cabines route resolution levelup', '.e2e/3d']]);
    expect(buildMatrix(splitSteps(['levelup'])).include.filter((j) => j.profile === 'ipad').map((j) => j.part)).toEqual(['seuls lourds']);
    for (const n of HEAVY) expect([...THREE_D, ...ALONE]).toContain(n);
  });

  it('tenue se joue seul à la suite de la perte GPU : le job « seuls » approche déjà du délai sur iPad', () => {
    const { include } = buildMatrix(splitSteps(['boot', 'route', 'tenue', 'gpu']));
    expect(include.find((j) => j.part === 'seuls').scenarios).toBe('route');
    expect(include.find((j) => j.part === 'perte GPU')).toMatchObject({ scenarios: 'gpu tenue', workers: 1 });
    for (const n of AFTER_GPU) expect(ALONE).toContain(n);
  });

  it('progress attend 30 s de sortie comptées (le bandeau du défi) : joué seul, sinon il dépasse 3 min à 3 par processeur', () => {
    expect(splitSteps(['boot', 'progress'])).toMatchObject({ fast: ['boot'], alone: ['progress'] });
  });

  it('online suit l’horloge réelle (invitation de 20 s, décompte de 10 s) : joué seul', () => {
    expect(splitSteps(['boot', 'online'])).toMatchObject({ fast: ['boot'], alone: ['online'] });
  });

  it('le départ d’un groupe (bascule, échauffement, lot chargé à la demande) réveille ses scénarios', () => {
    for (const f of ['src/app/group-departure.ts', 'src/composition/online-kit.ts', 'src/composition/group-ride-kit.ts']) {
      expect(selectScenarios([f]).names, f).toEqual(expect.arrayContaining(['group', 'online', 'route']));
    }
    expect(selectScenarios(['src/app/warm-up.ts']).names).toEqual(['group', 'online']);
  });

  it('matrice de CI : les scénarios rapides se jouent à plusieurs, les autres étapes un seul à la fois', () => {
    const { include } = buildMatrix({ fast: ['boot'], threeD: ['app', 'gpu'], long: ['recap'] });
    for (const j of include) expect(j.workers).toBe(j.part === 'rapides' ? RAPIDES_WORKERS : 1);
    expect(RAPIDES_WORKERS).toBeGreaterThan(1);
  });

  it('durations.json : ne nomme que des scénarios qui existent (un scénario sans durée part avec 60 s)', () => {
    const durations = JSON.parse(readFileSync(new URL('./durations.json', import.meta.url), 'utf8'));
    for (const name of Object.keys(durations)) expect(files).toContain(name);
  });

  it('matrice de CI : une étape sans scénario n’a pas de job', () => {
    expect(buildMatrix({ fast: [], threeD: [], long: [] }).include).toEqual([]);
    expect(buildMatrix({ fast: ['boot'], threeD: [], long: [] }).include.map((j) => j.part)).toEqual(Array(5).fill('rapides'));
  });
});

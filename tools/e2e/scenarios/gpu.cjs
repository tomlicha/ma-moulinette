'use strict';
// Perte du GPU : on coupe le contexte WebGL de la vue 3D (extension WEBGL_lose_context). L'application doit reprendre sur
// un canevas neuf, trois fois au plus, puis annoncer que la vue 3D est indisponible, sans plus rien casser.
const { openPage, sleep } = require('../lib.cjs');

module.exports = async function gpu({ browser, url }) {
  // `?renderer=webgl2` : WebGL2 dès le départ, pour que l'extension de perte existe (WebGPU n'en a pas).
  const { page, errors } = await openPage(browser, { viewport: { width: 1280, height: 800 }, fullRender: true }, `${url}?renderer=webgl2`);
  const failures = [];
  const renderLines = async () =>
    page.evaluate(() =>
      (document.getElementById('log')?.textContent ?? '')
        .split('\n')
        .filter(Boolean)
        .map((l) => l.replace(/^\d\d:\d\d:\d\d\s+/, ''))
        .filter((l) => l.startsWith('rendu 3D')),
    );
  // Sans GPU, la vue se dessine par le processeur : sous WebKit sur un runner, chaque construction dure des minutes, et deux
  // fois plus d'une machine à l'autre. Mesures du 24 décembre 2026 (ipad) : de 464 à 1179 s pour les quatre constructions
  // d'un scénario réussi, soit jusqu'à ~300 s chacune ; la limite d'alors (300 s) a été dépassée sur `main`. D'où la marge,
  // et la durée de chaque construction écrite au journal, pour voir venir le prochain dépassement.
  const BUILD_MS = 600_000;
  async function waitFor(pred, ms = BUILD_MS) {
    const t0 = Date.now();
    while (Date.now() - t0 < ms) {
      if (pred(await renderLines())) return true;
      await sleep(200);
    }
    return false;
  }
  const overlay = () =>
    page.evaluate(() => ({
      hidden: document.getElementById('ride-loading')?.hidden,
      state: document.getElementById('ride-loading')?.dataset.state ?? null,
      canvases: document.querySelectorAll('canvas#view').length,
    }));
  const lose = () =>
    page.evaluate(() => {
      const gl = document.getElementById('view').getContext('webgl2');
      gl?.getExtension('WEBGL_lose_context')?.loseContext();
      return !!gl;
    });
  const built = (n) => (lines) => lines.filter((l) => l.startsWith('rendu 3D : WebGL2')).length >= n;
  // La `n`ième vue est prête : construite et sa première image dessinée (l'écran de chargement s'efface). Couper le contexte
  // avant, en pleine construction, ne dit rien de la reprise.
  async function ready(n) {
    const t0 = Date.now();
    while (Date.now() - t0 < BUILD_MS) {
      if (built(n)(await renderLines()) && (await overlay()).hidden) {
        console.log(`    gpu : vue n° ${n} prête en ${Math.round((Date.now() - t0) / 1000)} s`);
        return true;
      }
      await sleep(200);
    }
    return false;
  }
  // Ce que l'écran de chargement montrait quand on a renoncé : une construction qui avance n'est pas une construction bloquée.
  const stuckAt = () => page.evaluate(() => document.getElementById('ride-loading')?.textContent.replace(/\s+/g, ' ').trim() || 'écran de chargement vide');

  // La construction se presse quand l'écran Sortie s'ouvre.
  await page.evaluate(() => (location.hash = '#sortie'));
  const steps = { overlays: [] };
  // Sans première vue, rien à couper : on s'arrête là plutôt que d'enchaîner des attentes vouées à l'échec.
  if (!(await ready(1))) return { trace: { errors, log: await renderLines() }, failures: [`la vue 3D ne s’est pas construite en ${BUILD_MS / 1000} s (${await stuckAt()})`] };
  await sleep(1000);
  steps.overlays.push(await overlay());
  for (let loss = 1; loss <= 3; loss++) {
    if (!(await lose())) failures.push(`perte ${loss} : pas de contexte WebGL2 à couper`);
    if (!(await ready(loss + 1))) {
      // Les reprises suivantes en dépendent : on ne rejoue pas trois fois la même attente.
      failures.push(`reprise ${loss} : la vue 3D ne s’est pas reconstruite en ${BUILD_MS / 1000} s (${await stuckAt()})`);
      return { trace: { errors, steps, log: await renderLines() }, failures };
    }
    await sleep(1000);
    steps.overlays.push(await overlay());
  }
  await lose(); // la quatrième dépasse le maximum
  if (!(await waitFor((l) => l.some((x) => x.startsWith('rendu 3D indisponible'))))) failures.push('la vue n’a pas été déclarée indisponible');
  steps.final = await overlay();
  steps.stats = await page.evaluate(() => document.getElementById('view-stats')?.textContent);

  const log = await renderLines();
  // Le GPU (` · GPU nom`) s'ajoute à la ligne quand le navigateur le dit : SwiftShader sur un runner, rien ailleurs.
  const expected = [
    /^rendu 3D : WebGL2 · qualité \w+(?: · GPU [^·]+?)?$/,
    /^rendu 3D : GPU perdu \(.+\), reprise 1\/3$/,
    /^rendu 3D : WebGL2 · qualité \w+(?: · GPU [^·]+?)? · reprise n° 1$/,
    /^rendu 3D : GPU perdu \(.+\), reprise 2\/3$/,
    /^rendu 3D : WebGL2 · qualité \w+(?: · GPU [^·]+?)? · reprise n° 2$/,
    /^rendu 3D : GPU perdu \(.+\), reprise 3\/3$/,
    /^rendu 3D : WebGL2 · qualité \w+(?: · GPU [^·]+?)? · reprise n° 3$/,
    /^rendu 3D : GPU perdu \(.+\), reprise 4\/3$/,
    /^rendu 3D indisponible : GPU perdu trop souvent$/,
  ];
  if (log.length !== expected.length) failures.push(`journal : ${log.length} lignes « rendu 3D », ${expected.length} attendues : ${log.join(' | ')}`);
  expected.forEach((re, i) => {
    if (!re.test(log[i] ?? '')) failures.push(`journal ligne ${i + 1} : « ${log[i]} », attendu ${re}`);
  });
  for (const [i, o] of steps.overlays.entries()) {
    if (!o.hidden || o.state !== null || o.canvases !== 1) failures.push(`après la construction ${i + 1} : écran de chargement ${JSON.stringify(o)}, attendu masqué avec un seul canevas`);
  }
  if (steps.final.hidden || steps.final.state !== 'error') failures.push(`état final : ${JSON.stringify(steps.final)}, attendu l’écran d’erreur affiché`);
  if (steps.stats !== 'rendu 3D indisponible') failures.push(`statistiques : « ${steps.stats} »`);
  // three.js signale lui-même chaque perte par une erreur de console : seules celles-là sont normales.
  const unexpected = errors.filter((e) => !/WebGL Device Lost/.test(e));
  if (unexpected.length) failures.push(`erreurs de la page : ${unexpected.join(' | ')}`);

  return { trace: { errors, steps, log }, failures };
};

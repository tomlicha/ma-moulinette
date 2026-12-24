'use strict';
// La route qui se cabre (docs/superpowers/specs/2026-12-24-route-qui-se-cabre-design.md), sur la vraie vue 3D du Col des
// Érables posée à l'arrêt (tools/perf/ride-bench.html?pose) : plate au départ, relevée en côte, abaissée en descente
// (hauteur lue par `data-bend` sur le canevas), sans erreur de la page ni des shaders. Captures `.e2e/pente-<profil>-*.png`.
// L'appareil est celui du profil demandé (lib.cjs).
const path = require('node:path');
const { ROOT, newContext, watchErrors, sleep, Steps, screenshot, activeProfile } = require('../lib.cjs');

/** Distance sur le parcours (m), hauteur attendue au loin (m) et nom de la capture. */
const SPOTS = [
  [0, (bend) => bend === 0, 'depart'],
  [7800, (bend) => bend >= 9, 'cote'],
  [11600, (bend) => bend <= -11, 'descente'],
];

module.exports = async function pente({ browser, url }) {
  const errors = [];
  const context = await newContext(browser, { fullRender: true, viewport: { width: 1280, height: 800 } });
  const page = await context.newPage();
  watchErrors(page, errors);
  await page.goto(`${url}tools/perf/ride-bench.html?pose&speed=0&quality=low`, { waitUntil: 'load', timeout: 60_000 });
  await page.waitForFunction(() => window.__ready, null, { timeout: 480_000 });
  const bend = () => page.evaluate(() => Number(document.getElementById('view')?.dataset.bend ?? Number.NaN));
  const steps = new Steps(async (label) => ({ label }));
  for (const [m, wanted, name] of SPOTS) {
    await page.evaluate((m) => window.__goto(m), m);
    // La déformation arrive en douceur, image après image : sans carte graphique, cela peut prendre des minutes.
    const end = Date.now() + 240_000;
    let got = await bend();
    while (Date.now() < end && !wanted(got)) {
      await sleep(500);
      got = await bend();
    }
    if (!wanted(got)) steps.fail(`${name} (${m} m) : data-bend = ${got}`);
    steps.list.push({ label: name, ok: wanted(got) });
    await screenshot(page, path.join(ROOT, '.e2e', `pente-${activeProfile()?.name ?? 'defaut'}-${name}.png`));
  }
  await context.close();

  const failures = [...steps.failures];
  if (errors.length) failures.push(`erreurs de la page : ${errors.join(' | ')}`);
  return { trace: { errors, steps: steps.list }, failures };
};

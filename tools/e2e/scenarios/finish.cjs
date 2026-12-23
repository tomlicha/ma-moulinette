'use strict';
// Porte d'arrivée (docs/design/hud.md) : une séance très courte menée au bout avec le trainer simulé. La guirlande est sur
// la route avant la fin, et le récapitulatif attend qu'on soit passé dessous avant de s'ouvrir. Le dessin et la portée de
// vue sont couverts par src/render/world/interval-gate.test.ts. En route, la barre du palier en cours a la couleur de sa zone. Captures `.e2e/finish-<profil>-*.png`.
const path = require('node:path');
const { ROOT, openPage, sleep, screenshot, activeProfile } = require('../lib.cjs');

const step = { type: 'steady', durationS: 35, power: 0.6 };
const LIBRARY = [{ id: 'courte', name: 'courte', updatedAt: 1, blocks: [step, step] }];

module.exports = async function finish({ browser, url }) {
  const { page, errors } = await openPage(browser, { viewport: { width: 1280, height: 800 } }, url);
  const failures = [];
  const steps = [];
  const click = (sel) => page.evaluate((sel) => document.querySelector(sel)?.click(), sel);
  const recapOpen = () => page.evaluate(() => document.querySelector('#recap')?.open === true);
  const ended = () => page.evaluate(() => /séance terminée/.test(document.getElementById('log')?.textContent ?? ''));
  const capture = (name) => screenshot(page, path.join(ROOT, '.e2e', `finish-${activeProfile()?.name ?? 'defaut'}-${name}.png`));
  const waitFor = async (what, test, ms) => {
    const t0 = Date.now();
    while (Date.now() - t0 < ms) {
      if (await test()) return Date.now();
      await sleep(100);
    }
    failures.push(`jamais arrivé : ${what}`);
    return Date.now();
  };

  try {
    await page.evaluate((library) => localStorage.setItem('mamoulinette.workouts', JSON.stringify(library)), LIBRARY);
    await page.reload();
    await sleep(1500);
    await click('#connect-sim');
    await sleep(1000);
    await click('[data-wo="lib:courte"]');
    await sleep(300);
    await click('#wo-start');
    await sleep(500);
    await page.evaluate(() => (location.hash = '#sortie'));
    // La barre du palier en cours porte la couleur de sa zone, celle de la pastille.
    const t0 = await waitFor('la zone du palier au HUD', () => page.evaluate(() => Boolean(document.querySelector('#hud [data-h="woZone"]')?.dataset.z)), 30_000);
    const colors = await page.evaluate(() => ['stepProg', 'woZone'].map((k) => getComputedStyle(document.querySelector(`#hud [data-h="${k}"]`)).backgroundColor));
    if (colors[0] !== colors[1]) failures.push(`barre du palier ${colors[0]}, zone ${colors[1]}`);
    else steps.push('barre du palier à la couleur de la zone');
    await capture('palier');
    await sleep(Math.max(0, 45_000 - (Date.now() - t0)));
    await capture('en-vue');
    steps.push('arrivée en vue');

    const endMs = await waitFor('fin de la séance', ended, 90_000);
    await sleep(1500);
    if (await recapOpen()) failures.push('le récapitulatif s’ouvre avant qu’on soit passé sous la guirlande');
    await capture('passage');
    const openMs = await waitFor('récapitulatif', recapOpen, 15_000);
    steps.push('récapitulatif ouvert');
    if (openMs - endMs < 2500) failures.push(`récapitulatif ouvert ${openMs - endMs} ms après la fin`);
  } finally {
    await page.context().close();
  }
  if (errors.length) failures.push(`erreurs de la page : ${errors.join(' | ')}`);
  return { trace: { errors, steps }, failures };
};

'use strict';
// Le monde se peuple (docs/superpowers/specs/2026-12-19-etape-graphique-design.md) : une sortie au Col des Érables avec le
// trainer simulé, puis, une fois la vue 3D construite, des arbres, des buissons, des herbes et des rochers semés autour du
// cycliste (lus par `__moulinetteDecor`, en développement seulement), sans erreur de la page. Capture `.e2e/monde-<profil>.png`.
// L'appareil est celui du profil demandé (lib.cjs).
const path = require('node:path');
const { ROOT, openPage, sleep, Steps, screenshot, activeProfile } = require('../lib.cjs');

module.exports = async function monde({ browser, url }) {
  const { page, errors } = await openPage(browser, {}, url);
  await sleep(1500);
  const click = (id) => page.evaluate((id) => document.getElementById(id)?.click(), id);
  const decor = () => page.evaluate(() => globalThis.__moulinetteDecor?.() ?? null);
  // Le relevé jugé est celui qui a mis fin à l'attente, pas un second relevé pris plus tard : à moins d'une image par seconde
  // (WebKit sans carte graphique), le cycliste avance de dizaines de mètres entre deux images, les morceaux semés sortent du
  // rayon et les herbes, semées après les arbres, peuvent être à zéro à ce moment-là.
  let d = null;
  const steps = new Steps(async (label) => {
    return { label, trees: (d?.trees ?? 0) > 0, bushes: (d?.bushes ?? 0) > 0, tufts: (d?.tufts ?? 0) > 0, rocks: (d?.rocks ?? 0) > 0 };
  });

  await click('connect-sim');
  const t0 = Date.now();
  while (Date.now() - t0 < 8000 && (await page.evaluate(() => document.getElementById('state')?.textContent?.trim())) !== 'Connecté') await sleep(100);

  await click('ride-toggle');
  await page.evaluate(() => (location.hash = '#sortie'));
  // La vue 3D se construit, puis le décor se sème autour du cycliste : au plus 480 s (WebKit est lent à la première vue :
  // sur iPad, à 3 scénarios par processeur, elle n'était pas prête au bout de 300 s ; le scénario est joué avec la vue 3D).
  const t = Date.now();
  while (Date.now() - t < 480_000) {
    d = await decor();
    if (d && d.trees > 0 && d.bushes > 0 && d.tufts > 0 && d.rocks > 0) break;
    await sleep(500);
  }
  await sleep(1500);
  await steps.mark('le Col des Érables se peuple', { trees: true, bushes: true, tufts: true, rocks: true });
  await screenshot(page, path.join(ROOT, '.e2e', `monde-${activeProfile()?.name ?? 'defaut'}.png`));
  await click('ride-toggle');

  const failures = [...steps.failures];
  if (errors.length) failures.push(`erreurs de la page : ${errors.join(' | ')}`);
  return { trace: { errors, steps: steps.list }, failures };
};

'use strict';
// Les cabines célestes (docs/design/route-arc-en-ciel.md, « L'ascenseur céleste ») : dans l'application, une sortie de la
// Route Arc-en-Ciel avec le trainer simulé jusqu'à l'ascenseur, le ciel qui passe à la galaxie pendant la montée (lu par
// `data-cosmos` sur le canevas), le bandeau « Gare céleste », puis le ciel du parcours à l'arrivée. Le téléphérique de
// l'Alpe est à 14 km : il se vérifie sur la vraie vue 3D posée à mi-trajet (tools/perf/lift-bench.html). Captures
// `.e2e/cabines-<profil>-*.png`. L'appareil est celui du profil demandé (lib.cjs).
const path = require('node:path');
const { ROOT, openPage, newContext, watchErrors, sleep, Steps, screenshot, activeProfile, waitForRender } = require('../lib.cjs');

module.exports = async function cabines({ browser, url }) {
  const shot = (page, name) => screenshot(page, path.join(ROOT, '.e2e', `cabines-${activeProfile()?.name ?? 'defaut'}-${name}.png`));

  // ── L'ascenseur, dans l'application ──────────────────────────────────────────────────────────────────────────────
  const { page, errors } = await openPage(browser, { viewport: { width: 1280, height: 800 } }, url);
  await sleep(1500);
  const click = (id) => page.evaluate((id) => document.getElementById(id)?.click(), id);
  // Sur téléphone couché, les vignettes sont masquées : on feuillette avec ›, jusqu'au parcours voulu.
  await page.evaluate(() => {
    const thumb = document.querySelector('.course-thumb[data-course="arc-en-ciel"]');
    if (thumb?.getClientRects().length) return thumb.click();
    const next = document.getElementById('home-course-next');
    for (let i = document.querySelectorAll('.course-thumb').length; i > 0 && thumb?.getAttribute('aria-checked') !== 'true'; i--) next?.click();
  });

  const state = () =>
    page.evaluate(() => ({
      cosmos: document.querySelector('canvas[data-cosmos]')?.dataset.cosmos ?? null,
      hud: document.getElementById('hud')?.innerText?.replace(/\s+/g, ' ') ?? '',
    }));
  const steps = new Steps(async (label) => ({ label, ...(await state()) }));
  const until = async (wanted, ms) => {
    const end = Date.now() + ms;
    while (Date.now() < end) {
      if (wanted(await state())) return true;
      await sleep(500);
    }
    return false;
  };

  // La vue 3D d'abord, sur l'écran Sortie où sa construction se presse : sans carte graphique, WebKit met plusieurs minutes,
  // et le cycliste aurait passé l'ascenseur avant la première image.
  await page.evaluate(() => (location.hash = '#sortie'));
  if (!(await waitForRender(page, 420_000))) steps.fail('la vue 3D ne s’est pas construite');
  await click('connect-sim');
  // Sur cet écran, le premier coup de pédale du trainer simulé lance la sortie. Le bouton dit si elle tourne : on ne le
  // touche que si elle ne tourne pas, sinon le clic l'arrêterait.
  const rideOn = () => page.evaluate(() => document.getElementById('ride-toggle')?.textContent?.trim() === 'Arrêter la sortie');
  const autoStartBy = Date.now() + 20_000;
  while (Date.now() < autoStartBy && !(await rideOn())) await sleep(500);
  // Regard et clic d'un seul tenant : sinon le départ automatique peut passer entre les deux, et le clic arrêterait la sortie.
  await page.evaluate(() => {
    const toggle = document.getElementById('ride-toggle');
    if (toggle?.textContent?.trim() !== 'Arrêter la sortie') toggle?.click();
  });
  // Le pied de l'ascenseur est à 480 m, à quelque 25 km/h.
  await until((s) => Number(s.cosmos) >= 0.9, 420_000);
  await steps.mark('dans l’ascenseur, en pleine galaxie', { cosmos: (c) => Number(c) >= 0.9, hud: /Gare céleste dans/ });
  await shot(page, 'ascenseur');
  // Le ciel revient un peu avant la fin du trajet : sur une machine lente, on attend aussi que le bandeau s'efface.
  await until((s) => s.cosmos === '0.0' && !/Gare céleste dans/.test(s.hud), 120_000);
  await sleep(1000);
  await steps.mark('arrivé à la Gare céleste, le ciel du parcours revenu', { cosmos: '0.0', hud: (h) => !/Gare céleste dans/.test(h) });
  await click('ride-toggle');
  await page.context().close();

  // ── Le téléphérique, sur la vraie vue 3D posée à mi-trajet ───────────────────────────────────────────────────────
  const context = await newContext(browser, { fullRender: true, viewport: { width: 1280, height: 800 } });
  const bench = await context.newPage();
  watchErrors(bench, errors);
  await bench.goto(`${url}tools/perf/lift-bench.html?ride=cable&p=0`, { waitUntil: 'load', timeout: 60_000 });
  await bench.waitForFunction(() => window.__ready, null, { timeout: 480_000 });
  const cosmos = () => bench.evaluate(() => document.querySelector('canvas[data-cosmos]')?.dataset.cosmos ?? null);
  for (const [p, want, name] of [[-20, '0.0', 'gare'], [0.5, '1.0', 'telepherique'], [0.999, '0.0', 'arrivee']]) {
    await bench.evaluate((p) => window.__goto(p), p);
    const end = Date.now() + 60_000;
    while (Date.now() < end && (await cosmos()) !== want) await sleep(500);
    const got = await cosmos();
    if (got !== want) steps.fail(`téléphérique à ${p} : data-cosmos = ${got}, attendu ${want}`);
    steps.list.push({ label: `téléphérique ${name}`, cosmos: got });
    await sleep(1500);
    await shot(bench, name);
  }
  await context.close();

  const failures = [...steps.failures];
  if (errors.length) failures.push(`erreurs de la page : ${errors.join(' | ')}`);
  return { trace: { errors, steps: steps.list }, failures };
};

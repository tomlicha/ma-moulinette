'use strict';
// Panneau du palier en séance (docs/design/hud.md) : il garde la même taille du premier au dernier palier, que le palier ait
// une cadence ou non, et que la liste « À suivre » montre des séries, des paliers seuls ou plus rien. La séance est passée
// palier par palier (« Bloc suivant ») avec le trainer simulé.
const path = require('node:path');
const { ROOT, openPage, sleep, screenshot, activeProfile, Steps } = require('../lib.cjs');

const steady = (durationS, power, cadence) => ({ type: 'steady', durationS, power, ...(cadence ? { cadenceRpm: 105, cadenceRpmTo: 110 } : {}) });
const series = (repeat, onS, onPower) => ({ type: 'intervals', repeat, onS, offS: 60, onPower, offPower: 0.6 });
const WORKOUT = {
  id: 'e2e-panneau',
  name: 'Panneau constant',
  updatedAt: 1,
  blocks: [steady(120, 0.6), steady(60, 0.6, true), steady(120, 0.6), series(3, 180, 0.95), steady(120, 0.6), series(6, 60, 1.1), steady(120, 0.6, true)],
};

module.exports = async function panneauSeance({ browser, url }) {
  const { page, errors } = await openPage(browser, { viewport: { width: 1280, height: 800 } }, url);
  const profile = activeProfile()?.name ?? 'desktop';
  const click = (id) => page.evaluate((id) => document.getElementById(id)?.click(), id);
  await page.evaluate((w) => localStorage.setItem('mamoulinette.workouts', JSON.stringify([w])), WORKOUT);
  await page.reload();
  await click('connect-sim');
  await page.waitForFunction(() => document.getElementById('state')?.textContent?.trim() === 'Connecté', null, { timeout: 30_000 });
  await page.evaluate(() => document.querySelector('[data-wo="lib:e2e-panneau"]').click());
  await sleep(300);
  await click('wo-start');
  await page.evaluate(() => (location.hash = '#sortie'));
  await page.waitForFunction(() => document.querySelector('#hud [data-h="upList"]')?.children.length > 0, null, { timeout: 30_000 });

  const steps = new Steps((label) =>
    page.evaluate((label) => {
      const panel = document.querySelector('#hud .hud-left');
      const h = (k) => document.querySelector(`#hud [data-h="${k}"]`);
      return {
        label,
        height: panel.offsetHeight,
        step: h('stepName').textContent,
        next: h('upTitle').textContent,
        cadence: h('stepCadence').textContent.trim(),
        // Le bas du panneau reste au-dessus du bandeau de la séance.
        clear: panel.getBoundingClientRect().bottom <= document.querySelector('#hud .hud-bottom').getBoundingClientRect().top,
      };
    }, label),
  );

  const left = () => page.evaluate(() => {
    const [m, sec] = document.querySelector('#hud [data-h="woLeft"]').textContent.split(':').map(Number);
    return m * 60 + sec;
  });

  // La liste « À suivre » prend sa longueur au rafraîchissement qui suit la mise à l'échelle du HUD (sur un téléphone, deux
  // éléments tant qu'il est masqué, trois ensuite) : on mesure une fois la hauteur posée.
  await page.waitForFunction(() => {
    const height = document.querySelector('#hud .hud-left').offsetHeight;
    const seen = (window.__panneau ??= { height: 0, since: 0 });
    if (height !== seen.height) Object.assign(seen, { height, since: performance.now() });
    return height > 0 && performance.now() - seen.since >= 2000;
  }, null, { polling: 200, timeout: 30_000 });
  const first = await steps.mark('palier 1', { height: (v) => v > 0 });
  let cadences = first.cadence ? 1 : 0;
  for (let i = 2; i <= 40 && steps.last.next !== 'Dernier palier'; i++) {
    const before = await left();
    await click('wo-skip');
    // Tous les paliers durent au moins 60 s : le temps restant de la séance en perd bien plus de 30 quand on en passe un.
    await page.waitForFunction((b) => {
      const [m, sec] = document.querySelector('#hud [data-h="woLeft"]').textContent.split(':').map(Number);
      return m * 60 + sec < b - 30;
    }, before, { timeout: 30_000 });
    await sleep(300);
    const s = await steps.mark(`palier ${i}`, { height: first.height, clear: true });
    if (s.cadence) cadences++;
    if (i === 2) await screenshot(page, path.join(ROOT, '.e2e', `panneau-seance-${profile}-2.png`));
  }
  await screenshot(page, path.join(ROOT, '.e2e', `panneau-seance-${profile}-fin.png`));
  if (steps.last.next !== 'Dernier palier') steps.fail('le dernier palier n’a pas été atteint');
  if (!cadences) steps.fail('aucun palier avec cadence : le scénario ne vérifie pas ce cas');

  await page.context().close();
  const failures = [...steps.failures];
  if (errors.length) failures.push(`erreurs de la page : ${errors.join(' | ')}`);
  return { trace: { errors, steps: steps.list }, failures };
};

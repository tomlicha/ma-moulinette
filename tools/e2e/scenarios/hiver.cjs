'use strict';
// L'hiver à Montréal et à Mont-Tremblant (docs/superpowers/specs/2026-12-18-hiver-design.md) : forcé par `?hiver=1` (en
// développement seulement), l'accueil annonce « Mont Royal · Hiver » ; une sortie à Montréal avec le trainer simulé, la
// vue 3D construite et la neige qui tombe autour de la caméra (capture `.e2e/hiver-<profil>-montreal.png`) ; puis une
// sortie au Col des Érables, du même monde, où il ne neige pas. L'appareil est celui du profil demandé (lib.cjs).
const path = require('node:path');
const { ROOT, openPage, sleep, Steps, waitForRender, screenshot, activeProfile } = require('../lib.cjs');

module.exports = async function hiver({ browser, url }) {
  const winter = `${url}${url.includes('?') ? '&' : '?'}hiver=1`;
  const { page, errors } = await openPage(browser, {}, winter);
  await sleep(1500);

  const click = (id) => page.evaluate((id) => document.getElementById(id)?.click(), id);
  // Sur téléphone couché, les vignettes sont masquées : on feuillette avec ›, jusqu'au parcours voulu.
  const pick = (course) =>
    page.evaluate((c) => {
      const thumb = document.querySelector(`.course-thumb[data-course="${c}"]`);
      if (thumb?.getClientRects().length) return thumb.click();
      const next = document.getElementById('home-course-next');
      for (let i = document.querySelectorAll('.course-thumb').length; i > 0 && thumb?.getAttribute('aria-checked') !== 'true'; i--) next?.click();
    }, course);
  const steps = new Steps((label) =>
    page.evaluate((label) => {
      const state = globalThis.__moulinetteWinter?.();
      return {
        label,
        kicker: document.getElementById('home-world-kicker')?.textContent?.trim() ?? null,
        active: state?.active ?? null,
        snowing: state?.snowing ?? null,
      };
    }, label),
  );
  // Une sortie depuis l'accueil, sur le parcours choisi, jusqu'à la vue 3D dessinée ; puis l'arrêt et le retour à l'accueil.
  const ride = async (label, expect, shot) => {
    await click('ride-toggle');
    await page.evaluate(() => (location.hash = '#sortie'));
    await sleep(2500);
    if (!(await waitForRender(page))) steps.failures.push(`${label} : la vue 3D ne s’est pas construite`);
    // « rendu 3D » est déjà dans le journal depuis la sortie précédente : sous WebKit, plus lent, la vue du parcours choisi
    // arrive bien après. On attend qu'elle dise ce qu'on attend (au plus 150 s), puis on relève l'état tel qu'il est.
    const t = Date.now();
    while (Date.now() - t < 150_000) {
      const s = await page.evaluate(() => globalThis.__moulinetteWinter?.() ?? null);
      if (s && s.active === expect.active && s.snowing === expect.snowing) break;
      await sleep(500);
    }
    await sleep(1500);
    await steps.mark(label, expect);
    if (shot) await screenshot(page, path.join(ROOT, '.e2e', shot));
    await click('ride-toggle'); // arrêt : le récapitulatif s'ouvre
    await sleep(500);
    await page.evaluate(() => document.querySelector('#recap')?.close?.());
    await page.evaluate(() => (location.hash = '#accueil'));
    await sleep(300);
  };

  await pick('montreal');
  await sleep(400);
  await steps.mark('Montréal en hiver', { kicker: 'Monde · Mont Royal · Hiver' });
  await pick('tremblant');
  await sleep(400);
  await steps.mark('Mont-Tremblant en hiver', { kicker: 'Monde · Laurentides · Hiver' });
  await pick('col');
  await sleep(400);
  await steps.mark('les Érables ne changent pas', { kicker: 'Monde · Automne' });

  await click('connect-sim');
  const t0 = Date.now();
  while (Date.now() - t0 < 8000 && (await page.evaluate(() => document.getElementById('state')?.textContent?.trim())) !== 'Connecté') await sleep(100);

  await pick('montreal');
  await sleep(400);
  await ride('il neige à Montréal', { active: true, snowing: true }, `hiver-${activeProfile()?.name ?? 'defaut'}-montreal.png`);
  await pick('col');
  await sleep(400);
  await ride('pas de neige au Col des Érables', { active: true, snowing: false });

  const failures = [...steps.failures];
  if (errors.length) failures.push(`erreurs de la page : ${errors.join(' | ')}`);
  return { trace: { errors, steps: steps.list }, failures };
};
